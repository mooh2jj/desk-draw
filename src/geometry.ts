import { cardPadding } from './text';
import type { Box, El, Point } from './types';

export function bounds(el: El): Box {
  if (el.type === 'text') {
    const p = cardPadding(el);
    return { x: el.x - p.x, y: el.y - p.y, w: el.width + p.x * 2, h: el.height + p.y * 2 };
  }
  const pad = el.strokeWidth / 2 + 3;
  let [x0, y0, x1, y1] = [0, 0, 0, 0];
  if ('points' in el) {
    for (const [x, y] of el.points) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
  } else {
    x0 = Math.min(0, el.width);
    y0 = Math.min(0, el.height);
    x1 = Math.max(0, el.width);
    y1 = Math.max(0, el.height);
  }
  return { x: el.x + x0 - pad, y: el.y + y0 - pad, w: x1 - x0 + pad * 2, h: y1 - y0 + pad * 2 };
}

export function unionBounds(els: El[]): Box | null {
  if (!els.length) return null;
  const boxes = els.map(bounds);
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    w: Math.max(...boxes.map((b) => b.x + b.w)) - x,
    h: Math.max(...boxes.map((b) => b.y + b.h)) - y,
  };
}

export const inBox = (p: Point, b: Box, pad = 0) =>
  p.x >= b.x - pad && p.x <= b.x + b.w + pad && p.y >= b.y - pad && p.y <= b.y + b.h + pad;

export const intersects = (a: Box, b: Box) =>
  a.x <= b.x + b.w && b.x <= a.x + a.w && a.y <= b.y + b.h && b.y <= a.y + a.h;

export const boxFrom = (a: Point, b: Point): Box => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len)) : 0;
  return Math.hypot(px - ax - t * dx, py - ay - t * dy);
}

/** 점이 요소의 획(또는 글상자) 위에 있는지 검사한다. */
export function hitTest(el: El, p: Point, tolerance: number): boolean {
  if (!inBox(p, bounds(el), tolerance)) return false;
  if (el.type === 'text') return true;
  const reach = tolerance + el.strokeWidth / 2;
  const x = p.x - el.x;
  const y = p.y - el.y;
  const near = (pts: number[][]) =>
    pts.length === 1
      ? Math.hypot(x - pts[0][0], y - pts[0][1]) <= reach
      : pts.some((b, i) => {
          if (i === 0) return false;
          const a = pts[i - 1];
          return distToSegment(x, y, a[0], a[1], b[0], b[1]) <= reach;
        });
  switch (el.type) {
    case 'pen':
    case 'highlighter':
      return near(el.points);
    case 'line':
    case 'arrow':
      return near([[0, 0], [el.width, el.height]]);
    case 'rect':
      return near([[0, 0], [el.width, 0], [el.width, el.height], [0, el.height], [0, 0]]);
    case 'ellipse': {
      const pts = Array.from({ length: 49 }, (_, i) => {
        const a = (i / 48) * Math.PI * 2;
        return [(el.width / 2) * (1 + Math.cos(a)), (el.height / 2) * (1 + Math.sin(a))];
      });
      return near(pts);
    }
  }
}

/** Shift 드래그 보정: 도형은 정사각형/정원, 선은 45도 단위 */
export function snap(shape: string, w: number, h: number): [number, number] {
  if (shape === 'rect' || shape === 'ellipse') {
    const size = Math.max(Math.abs(w), Math.abs(h));
    return [size * (w < 0 ? -1 : 1), size * (h < 0 ? -1 : 1)];
  }
  const angle = (Math.round(Math.atan2(h, w) / (Math.PI / 4)) * Math.PI) / 4;
  const len = w * Math.cos(angle) + h * Math.sin(angle);
  return [len * Math.cos(angle), len * Math.sin(angle)];
}
