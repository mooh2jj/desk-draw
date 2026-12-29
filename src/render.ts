import { getStroke } from 'perfect-freehand';
import rough from 'roughjs';
import type { Drawable } from 'roughjs/bin/core';
import { bounds } from './geometry';
import { CARD, onDark, strokeHalo, textHalo } from './palette';
import { cardPadding, fontCss, fontPx, LINE_HEIGHT } from './text';
import type { BoardTheme, El, ShapeElement, StrokeElement, TextElement } from './types';

type Ctx = CanvasRenderingContext2D;

const generator = rough.generator();
const strokeCache = new WeakMap<object, { size: number; path: Path2D }>();
const shapeCache = new WeakMap<
  object,
  { theme: BoardTheme | undefined; main: Drawable[]; halo: Drawable[] }
>();

export function strokePath(points: number[][], options: Parameters<typeof getStroke>[1]) {
  const outline = getStroke(points, options);
  const path = new Path2D();
  if (!outline.length) return path;
  const mid = (a: number[], b: number[]) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
  path.moveTo(...mid(outline[outline.length - 1], outline[0]));
  outline.forEach((p, i) => {
    path.quadraticCurveTo(p[0], p[1], ...mid(p, outline[(i + 1) % outline.length]));
  });
  path.closePath();
  return path;
}

function buildStroke(el: StrokeElement, done: boolean) {
  const pen = el.type === 'pen';
  return strokePath(el.points, {
    size: el.strokeWidth,
    thinning: pen ? 0.55 : 0,
    smoothing: 0.6,
    streamline: 0.45,
    simulatePressure: pen && el.simulatePressure,
    last: done,
  });
}

function drawStroke(ctx: Ctx, el: StrokeElement, live: boolean, boardTheme?: BoardTheme) {
  let path: Path2D;
  if (live) {
    path = buildStroke(el, false);
  } else {
    // 이동해도 points 배열은 그대로라 경로를 다시 계산하지 않는다.
    let hit = strokeCache.get(el.points);
    if (!hit || hit.size !== el.strokeWidth) {
      hit = { size: el.strokeWidth, path: buildStroke(el, true) };
      strokeCache.set(el.points, hit);
    }
    path = hit.path;
  }
  const halo = el.type === 'pen' && strokeHalo(el.color, boardTheme);
  if (halo) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = 2.5;
    ctx.lineJoin = 'round';
    ctx.stroke(path);
  }
  ctx.fillStyle = el.color;
  ctx.fill(path);
}

function buildShape(el: ShapeElement, stroke: string, strokeWidth: number): Drawable[] {
  const o = { seed: el.seed, stroke, strokeWidth, roughness: 1.15, bowing: 1.2 };
  const { width: w, height: h } = el;
  switch (el.type) {
    case 'rect':
      return [generator.rectangle(0, 0, w, h, o)];
    case 'ellipse':
      return [generator.ellipse(w / 2, h / 2, Math.abs(w), Math.abs(h), o)];
    case 'line':
      return [generator.line(0, 0, w, h, o)];
    case 'arrow': {
      const len = Math.hypot(w, h);
      const head = Math.min(16 + el.strokeWidth * 3, len * 0.5);
      const angle = Math.atan2(h, w);
      const tip = (d: number) =>
        [w - head * Math.cos(angle + d), h - head * Math.sin(angle + d)] as const;
      return [
        generator.line(0, 0, w, h, o),
        generator.line(...tip(0.45), w, h, { ...o, roughness: 0.7 }),
        generator.line(...tip(-0.45), w, h, { ...o, roughness: 0.7 }),
      ];
    }
  }
}

function drawShape(ctx: Ctx, el: ShapeElement, boardTheme?: BoardTheme) {
  let drawables = shapeCache.get(el);
  if (!drawables || drawables.theme !== boardTheme) {
    const halo = strokeHalo(el.color, boardTheme);
    drawables = {
      theme: boardTheme,
      main: buildShape(el, el.color, el.strokeWidth),
      halo: halo ? buildShape(el, halo, el.strokeWidth + 2.5) : [],
    };
    shapeCache.set(el, drawables);
  }
  const rc = rough.canvas(ctx.canvas);
  ctx.lineCap = 'round';
  [...drawables.halo, ...drawables.main].forEach((d) => rc.draw(d));
}

function drawText(ctx: Ctx, el: TextElement, boardTheme?: BoardTheme) {
  if (el.backgroundStyle !== 'none') {
    const p = cardPadding(el);
    ctx.fillStyle = CARD[el.backgroundStyle];
    ctx.beginPath();
    ctx.roundRect(-p.x, -p.y, el.width + p.x * 2, el.height + p.y * 2, el.fontSize * 0.4);
    ctx.fill();
  }
  ctx.font = fontCss(el);
  ctx.textBaseline = 'alphabetic';
  ctx.lineJoin = 'round';
  const line = fontPx(el) * LINE_HEIGHT;
  const m = ctx.measureText('가');
  const ascent = m.fontBoundingBoxAscent;
  const baseline = (line - ascent - m.fontBoundingBoxDescent) / 2 + ascent;
  const lines = el.text.split('\n');
  const halo = textHalo(el.color, el.backgroundStyle, boardTheme);
  if (halo) {
    ctx.strokeStyle = halo;
    ctx.lineWidth = haloWidth(el);
    lines.forEach((t, i) => ctx.strokeText(t, 0, baseline + i * line));
  }
  ctx.fillStyle = textColor(el);
  lines.forEach((t, i) => ctx.fillText(t, 0, baseline + i * line));
}

export const textColor = (el: TextElement) =>
  el.backgroundStyle === 'dark-card' ? onDark(el.color) : el.color;
export const haloWidth = (el: TextElement) => Math.max(3, el.fontSize * 0.13);

/** `live`: 아직 그리는 중이라 캐시하면 안 되는 요소 */
export function drawElement(ctx: Ctx, el: El, live = false, boardTheme?: BoardTheme) {
  ctx.save();
  ctx.translate(el.x, el.y);
  ctx.globalAlpha = el.opacity;
  if (el.type === 'text') drawText(ctx, el, boardTheme);
  else if ('points' in el) drawStroke(ctx, el, live, boardTheme);
  else drawShape(ctx, el, boardTheme);
  ctx.restore();
}

export function drawSelection(ctx: Ctx, el: El) {
  const b = bounds(el);
  ctx.save();
  ctx.strokeStyle = '#5b6abf';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.beginPath();
  ctx.roundRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8, 6);
  ctx.stroke();
  ctx.restore();
}
