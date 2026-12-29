import type { BoardPattern, BoardTheme } from './types';

export const BOARD_COLORS: Record<BoardTheme, { bg: string; dot: string; grid: string }> = {
  light: { bg: '#f8f9fa', dot: '#ced4da', grid: '#e9ecef' },
  dark: { bg: '#1e2229', dot: '#3d4554', grid: '#2c323d' },
};

export const PATTERN_STEP = 28;

export function drawBoardBackground(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  theme: BoardTheme,
  pattern: BoardPattern,
) {
  const c = BOARD_COLORS[theme];
  ctx.fillStyle = c.bg;
  ctx.fillRect(0, 0, width, height);
  if (pattern === 'none') return;

  if (pattern === 'dots') {
    ctx.fillStyle = c.dot;
    for (let y = PATTERN_STEP / 2; y < height; y += PATTERN_STEP) {
      for (let x = PATTERN_STEP / 2; x < width; x += PATTERN_STEP) {
        ctx.beginPath();
        ctx.arc(x, y, 1.25, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    return;
  }

  // 모눈: 0.5px 오프셋으로 1x/HiDPI에서 선이 흐려지지 않게 한다.
  ctx.strokeStyle = c.grid;
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= width; x += PATTERN_STEP) {
    ctx.moveTo(x + 0.5, 0);
    ctx.lineTo(x + 0.5, height);
  }
  for (let y = 0; y <= height; y += PATTERN_STEP) {
    ctx.moveTo(0, y + 0.5);
    ctx.lineTo(width, y + 0.5);
  }
  ctx.stroke();
}
