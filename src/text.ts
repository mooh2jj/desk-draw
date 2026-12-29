import type { Box, TextElement } from './types';

export const LINE_HEIGHT = 1.35;
const FAMILY = {
  sans: '"Pretendard Variable", "Malgun Gothic", sans-serif',
  hand: '"Nanum Pen Script", "Pretendard Variable", cursive',
};
type TextStyle = Pick<TextElement, 'fontSize' | 'fontFamily'>;

/** 나눔펜은 같은 크기에서 작게 보여 시각적 크기를 맞춘다. */
export const fontPx = (s: TextStyle) => (s.fontFamily === 'hand' ? s.fontSize * 1.25 : s.fontSize);
export const fontWeight = (s: TextStyle) => (s.fontFamily === 'hand' ? 400 : 600);
export const fontFamily = (s: TextStyle) => FAMILY[s.fontFamily];
export const fontCss = (s: TextStyle) => `${fontWeight(s)} ${fontPx(s)}px ${fontFamily(s)}`;
export const cardPadding = (s: TextStyle) => ({ x: s.fontSize * 0.45, y: s.fontSize * 0.18 });

const ctx = document.createElement('canvas').getContext('2d')!;

export function measureText(text: string, style: TextStyle) {
  ctx.font = fontCss(style);
  const lines = text.split('\n');
  return {
    width: Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))),
    height: lines.length * fontPx(style) * LINE_HEIGHT,
  };
}

/** 글상자가 화면 밖으로 나가지 않는 위치 */
export function keepOnScreen(box: Box) {
  const margin = 16;
  return {
    x: Math.max(margin, Math.min(box.x, window.innerWidth - box.w - margin)),
    y: Math.max(margin, Math.min(box.y, window.innerHeight - box.h - margin)),
  };
}

export async function preloadFonts() {
  const sample = '가나다 Aa1';
  await Promise.allSettled([
    document.fonts.load(`600 32px "Pretendard Variable"`, sample),
    document.fonts.load(`400 32px "Nanum Pen Script"`, sample),
  ]);
}
