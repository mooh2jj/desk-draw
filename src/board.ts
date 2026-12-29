import { drawBoardBackground } from './background';
import { bounds, boxFrom, hitTest, inBox, intersects, snap } from './geometry';
import { FONT_SIZES, LASER_WIDTHS } from './palette';
import { drawElement, drawSelection, strokePath } from './render';
import {
  activeWhiteboardOf,
  boardKeyOf,
  closeColorPanel,
  commit,
  elements,
  elementsOf,
  flushText,
  useStore,
  widthFor,
} from './store';
import { fontPx, LINE_HEIGHT } from './text';
import type { El, Point, ShapeElement, StrokeElement, TextElement } from './types';

type Gesture =
  | { kind: 'stroke'; el: StrokeElement }
  | { kind: 'shape'; el: ShapeElement; end: Point }
  | { kind: 'move'; from: Point; dx: number; dy: number }
  | { kind: 'marquee'; from: Point; to: Point }
  | { kind: 'erase'; last: Point; erased: Set<string> }
  | { kind: 'laser' };

const LASER_HOLD = 1500;
const LASER_FADE = 500;
const ERASER_REACH = 8;
const SELECT_REACH = 7;

const base = () => ({
  id: crypto.randomUUID(),
  opacity: 1,
  seed: 1 + Math.floor(Math.random() * 2 ** 31),
  createdAt: Date.now(),
});

/**
 * 캔버스 두 장으로 그린다. 확정된 판서는 static, 진행 중인 입력은 live.
 * 드로잉 중에는 React 상태를 건드리지 않고 live 캔버스만 갱신한다.
 */
export function mountBoard(surface: HTMLElement, staticCv: HTMLCanvasElement, liveCv: HTMLCanvasElement) {
  const staticCtx = staticCv.getContext('2d')!;
  const liveCtx = liveCv.getContext('2d')!;
  const get = useStore.getState;

  let gesture: Gesture | null = null;
  let pointerId = -1;
  let shift = false;
  let laser: { x: number; y: number; t: number; start: boolean; color: string; size: number }[] = [];
  let frame = 0;
  let staticDirty = true;

  const schedule = (withStatic = false) => {
    staticDirty ||= withStatic;
    frame ||= requestAnimationFrame(paint);
  };

  const begin = (ctx: CanvasRenderingContext2D) => {
    const dpr = window.devicePixelRatio;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  function paint() {
    frame = 0;
    const s = get();
    const wb = activeWhiteboardOf(s);
    const boardTheme = wb?.theme;
    if (staticDirty) {
      staticDirty = false;
      begin(staticCtx);
      // 화이트보드는 불투명이므로 keepVisible과 무관하게 투과 모드에서 반드시 숨긴다.
      const visible = wb ? s.annotate : s.annotate || s.keepVisible;
      if (visible) {
        if (wb) drawBoardBackground(staticCtx, window.innerWidth, window.innerHeight, wb.theme, wb.pattern);
        for (const el of elementsOf(s)) {
          if (el.id === s.editing?.el.id) continue;
          if (gesture?.kind === 'move' && s.selection.includes(el.id)) continue;
          if (gesture?.kind === 'erase' && gesture.erased.has(el.id)) continue;
          drawElement(staticCtx, el, false, boardTheme);
        }
      }
    }
    begin(liveCtx);
    if (gesture?.kind === 'stroke') drawElement(liveCtx, gesture.el, true, boardTheme);
    if (gesture?.kind === 'shape') drawElement(liveCtx, gesture.el, false, boardTheme);
    if (s.annotate && !s.capturing) paintSelection(s, boardTheme);
    paintLaser();
  }

  function paintSelection(s: ReturnType<typeof get>, boardTheme?: 'light' | 'dark') {
    if (s.selection.length) {
      liveCtx.save();
      if (gesture?.kind === 'move') liveCtx.translate(gesture.dx, gesture.dy);
      for (const el of elementsOf(s)) {
        if (!s.selection.includes(el.id)) continue;
        if (gesture?.kind === 'move') drawElement(liveCtx, el, false, boardTheme);
        drawSelection(liveCtx, el);
      }
      liveCtx.restore();
    }
    if (gesture?.kind === 'marquee') {
      const b = boxFrom(gesture.from, gesture.to);
      liveCtx.fillStyle = 'rgba(91,106,191,0.10)';
      liveCtx.strokeStyle = '#5b6abf';
      liveCtx.lineWidth = 1;
      liveCtx.fillRect(b.x, b.y, b.w, b.h);
      liveCtx.strokeRect(b.x, b.y, b.w, b.h);
    }
  }

  const laserPoint = (p: Point, start: boolean) => {
    const s = get();
    return { ...p, t: performance.now(), start, color: s.laser, size: LASER_WIDTHS[s.weight] };
  };

  function paintLaser() {
    if (!laser.length) return;
    const now = performance.now();
    laser = laser.filter((p) => now - p.t < LASER_HOLD + LASER_FADE);
    // 획마다 나누고, 오래된 점일수록 가늘게 그려 꼬리부터 사라지게 한다.
    const strokes: { pts: number[][]; color: string; size: number }[] = [];
    for (const p of laser) {
      if (p.start || !strokes.length) strokes.push({ pts: [], color: p.color, size: p.size });
      const life = 1 - Math.max(0, now - p.t - LASER_HOLD) / LASER_FADE;
      strokes.at(-1)!.pts.push([p.x, p.y, life]);
    }
    liveCtx.save();
    for (const { pts, color, size } of strokes) {
      liveCtx.shadowColor = liveCtx.fillStyle = color;
      liveCtx.shadowBlur = size * 1.5;
      liveCtx.globalAlpha = Math.max(0, pts.at(-1)![2]);
      liveCtx.fill(
        strokePath(pts, { size, thinning: 0.9, simulatePressure: false, streamline: 0.4, last: true }),
      );
    }
    liveCtx.restore();
    if (laser.length) schedule();
  }

  function resize() {
    const dpr = window.devicePixelRatio;
    for (const cv of [staticCv, liveCv]) {
      cv.width = Math.round(window.innerWidth * dpr);
      cv.height = Math.round(window.innerHeight * dpr);
    }
    // 크기를 바꾸면 내용이 지워지므로 같은 프레임 안에 다시 그린다.
    staticDirty = true;
    paint();
  }

  const topHit = (p: Point, reach = SELECT_REACH) => elements().findLast((e) => hitTest(e, p, reach));
  const at = (e: MouseEvent): Point => ({ x: e.clientX, y: e.clientY });

  function editText(el: TextElement) {
    useStore.setState({ editing: { el, isNew: false }, selection: [] });
  }

  function newText(p: Point) {
    const s = get();
    const style = { fontSize: FONT_SIZES[s.size], fontFamily: s.fontFamily };
    const height = fontPx(style) * LINE_HEIGHT;
    const el: TextElement = {
      ...base(),
      ...style,
      type: 'text',
      x: p.x,
      y: p.y - height / 2,
      color: s.ink,
      strokeWidth: 0,
      text: '',
      backgroundStyle: s.background,
      width: 0,
      height,
    };
    useStore.setState({ editing: { el, isNew: true } });
  }

  function eraseAlong(g: Extract<Gesture, { kind: 'erase' }>, to: Point) {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - g.last.x, to.y - g.last.y) / 5));
    const count = g.erased.size;
    for (let i = 1; i <= steps; i++) {
      const p = {
        x: g.last.x + ((to.x - g.last.x) * i) / steps,
        y: g.last.y + ((to.y - g.last.y) * i) / steps,
      };
      for (const el of elements())
        if (!g.erased.has(el.id) && hitTest(el, p, ERASER_REACH)) g.erased.add(el.id);
    }
    g.last = to;
    if (g.erased.size !== count) schedule(true);
  }

  function down(e: PointerEvent) {
    const s = get();
    if (e.button !== 0 || gesture || !s.annotate) return;
    if (s.exportMenu || s.boardPanel) useStore.setState({ exportMenu: false, boardPanel: false });
    closeColorPanel();
    if (s.editing) {
      flushText(); // 바깥 클릭은 확정만 한다.
      return;
    }
    const p = at(e);
    shift = e.shiftKey;

    switch (s.tool) {
      case 'text': {
        const hit = topHit(p);
        if (hit?.type === 'text') editText(hit);
        else newText(p);
        return;
      }
      case 'select': {
        const selected = elements().filter((el) => s.selection.includes(el.id));
        const hit = topHit(p);
        const inSelection = selected.some((el) => inBox(p, bounds(el), 4));
        if (hit && e.shiftKey) {
          const has = s.selection.includes(hit.id);
          useStore.setState({
            selection: has ? s.selection.filter((id) => id !== hit.id) : [...s.selection, hit.id],
          });
          return;
        }
        if (hit && !s.selection.includes(hit.id)) useStore.setState({ selection: [hit.id] });
        if (hit || inSelection) {
          gesture = { kind: 'move', from: p, dx: 0, dy: 0 };
        } else {
          useStore.setState({ selection: [] });
          gesture = { kind: 'marquee', from: p, to: p };
        }
        break;
      }
      case 'pen':
      case 'highlighter': {
        const pen = s.tool === 'pen';
        gesture = {
          kind: 'stroke',
          el: {
            ...base(),
            type: s.tool,
            ...p,
            color: pen ? s.ink : s.highlight,
            opacity: pen ? 1 : 0.42,
            strokeWidth: widthFor(s.tool, s.weight),
            points: [[0, 0, e.pressure || 0.5]],
            simulatePressure: e.pointerType !== 'pen',
          },
        };
        break;
      }
      case 'shape':
        gesture = {
          kind: 'shape',
          end: p,
          el: {
            ...base(),
            type: s.shape,
            ...p,
            color: s.ink,
            strokeWidth: widthFor(s.shape, s.weight),
            width: 0,
            height: 0,
          },
        };
        break;
      case 'eraser':
        gesture = { kind: 'erase', last: p, erased: new Set() };
        eraseAlong(gesture, p);
        break;
      case 'laser':
        gesture = { kind: 'laser' };
        laser.push(laserPoint(p, true));
        break;
    }
    pointerId = e.pointerId;
    surface.setPointerCapture(pointerId);
    schedule(true);
  }

  function updateShape(g: Extract<Gesture, { kind: 'shape' }>) {
    let w = g.end.x - g.el.x;
    let h = g.end.y - g.el.y;
    if (shift) [w, h] = snap(g.el.type, w, h);
    g.el = { ...g.el, width: w, height: h };
    schedule();
  }

  function move(e: PointerEvent) {
    if (!gesture || e.pointerId !== pointerId) return;
    const p = at(e);
    shift = e.shiftKey;
    switch (gesture.kind) {
      case 'stroke': {
        const { el } = gesture;
        const events = e.getCoalescedEvents();
        for (const c of events.length ? events : [e])
          el.points.push([c.clientX - el.x, c.clientY - el.y, c.pressure || 0.5]);
        break;
      }
      case 'shape':
        gesture.end = p;
        updateShape(gesture);
        break;
      case 'move':
        gesture.dx = p.x - gesture.from.x;
        gesture.dy = p.y - gesture.from.y;
        break;
      case 'marquee': {
        gesture.to = p;
        const box = boxFrom(gesture.from, p);
        const selection = elements().filter((el) => intersects(bounds(el), box)).map((el) => el.id);
        if (selection.join() !== get().selection.join()) useStore.setState({ selection });
        break;
      }
      case 'erase':
        eraseAlong(gesture, p);
        break;
      case 'laser':
        laser.push(laserPoint(p, false));
        break;
    }
    schedule();
  }

  /** 진행 중인 입력을 확정한다. 모드가 바뀔 때도 호출되어 그리던 획을 잃지 않는다. */
  function finish() {
    const g = gesture;
    if (!g) return;
    gesture = null;
    if (surface.hasPointerCapture(pointerId)) surface.releasePointerCapture(pointerId);
    pointerId = -1;
    const all: El[] = elements();
    if (g.kind === 'stroke') commit([...all, g.el]);
    else if (g.kind === 'shape' && Math.hypot(g.el.width, g.el.height) > 5) commit([...all, g.el]);
    else if (g.kind === 'erase' && g.erased.size) commit(all.filter((e) => !g.erased.has(e.id)));
    else if (g.kind === 'move' && Math.hypot(g.dx, g.dy) > 2) {
      const { selection } = get();
      commit(all.map((e) => (selection.includes(e.id) ? { ...e, x: e.x + g.dx, y: e.y + g.dy } : e)));
    }
    schedule(true);
  }

  const up = (e: PointerEvent) => {
    if (e.pointerId === pointerId) finish();
  };
  const dblclick = (e: MouseEvent) => {
    if (get().tool !== 'select') return;
    const hit = topHit(at(e));
    if (hit?.type === 'text') editText(hit);
  };
  const onShift = (e: KeyboardEvent) => {
    if (e.key !== 'Shift' || gesture?.kind !== 'shape') return;
    shift = e.type === 'keydown';
    updateShape(gesture);
  };
  // mousedown 기본 동작이 새 글상자의 포커스를 빼앗지 않게 한다.
  const keepFocus = (e: MouseEvent) => e.preventDefault();
  const onFonts = () => schedule(true);

  surface.addEventListener('pointerdown', down);
  surface.addEventListener('pointermove', move);
  surface.addEventListener('pointerup', up);
  surface.addEventListener('pointercancel', up);
  surface.addEventListener('lostpointercapture', up);
  surface.addEventListener('mousedown', keepFocus);
  surface.addEventListener('dblclick', dblclick);
  window.addEventListener('keydown', onShift);
  window.addEventListener('keyup', onShift);
  window.addEventListener('resize', resize);
  document.fonts.addEventListener('loadingdone', onFonts);

  const unsubscribe = useStore.subscribe((s, prev) => {
    if (prev.annotate && !s.annotate) finish();
    else if (boardKeyOf(s) !== boardKeyOf(prev) && gesture) {
      gesture = null;
      if (surface.hasPointerCapture(pointerId)) surface.releasePointerCapture(pointerId);
      pointerId = -1;
    }
    const wb = activeWhiteboardOf(s);
    const prevWb = activeWhiteboardOf(prev);
    schedule(
      elementsOf(s) !== elementsOf(prev) ||
        boardKeyOf(s) !== boardKeyOf(prev) ||
        wb?.theme !== prevWb?.theme ||
        wb?.pattern !== prevWb?.pattern ||
        s.editing?.el.id !== prev.editing?.el.id ||
        s.annotate !== prev.annotate ||
        s.keepVisible !== prev.keepVisible,
    );
  });
  resize();

  return () => {
    unsubscribe();
    cancelAnimationFrame(frame);
    surface.removeEventListener('pointerdown', down);
    surface.removeEventListener('pointermove', move);
    surface.removeEventListener('pointerup', up);
    surface.removeEventListener('pointercancel', up);
    surface.removeEventListener('lostpointercapture', up);
    surface.removeEventListener('mousedown', keepFocus);
    surface.removeEventListener('dblclick', dblclick);
    window.removeEventListener('keydown', onShift);
    window.removeEventListener('keyup', onShift);
    window.removeEventListener('resize', resize);
    document.fonts.removeEventListener('loadingdone', onFonts);
  };
}
