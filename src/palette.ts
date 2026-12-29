import type { BoardTheme } from './types';

export const INK = ['#1e1e1e', '#e03131', '#1971c2', '#2f9e44'];
export const HIGHLIGHT = ['#ffd43b', '#ff8fab', '#74c0fc', '#8ce99a'];
export const LASER = ['#fa5252', '#40c057', '#228be6', '#fab005'];

/** 색상 패널의 기본 색. 색조는 밝은 것부터 5단계이고, 색조가 없는 색은 하나만 둔다. */
export const FAMILIES: { name: string; code: string; shades: string[] }[] = [
  { name: '검정', code: 'KeyQ', shades: ['#1e1e1e'] },
  { name: '흰색', code: 'KeyW', shades: ['#ffffff'] },
  { name: '회색', code: 'KeyE', shades: ['#f8f9fa', '#e9ecef', '#ced4da', '#868e96', '#343a40'] },
  { name: '갈색', code: 'KeyR', shades: ['#f8f1ee', '#eaddd7', '#d2bab0', '#a18072', '#846358'] },
  { name: '라임', code: 'KeyT', shades: ['#f4fce3', '#d8f5a2', '#a9e34b', '#82c91e', '#66a80f'] },
  { name: '청록', code: 'KeyA', shades: ['#e3fafc', '#99e9f2', '#3bc9db', '#15aabf', '#0c8599'] },
  { name: '파랑', code: 'KeyS', shades: ['#e7f5ff', '#a5d8ff', '#4dabf7', '#228be6', '#1971c2'] },
  { name: '보라', code: 'KeyD', shades: ['#f3f0ff', '#d0bfff', '#9775fa', '#7950f2', '#6741d9'] },
  { name: '자주', code: 'KeyF', shades: ['#f8f0fc', '#eebefa', '#da77f2', '#be4bdb', '#9c36b5'] },
  { name: '분홍', code: 'KeyG', shades: ['#fff0f6', '#fcc2d7', '#f783ac', '#e64980', '#c2255c'] },
  { name: '초록', code: 'KeyZ', shades: ['#ebfbee', '#b2f2bb', '#69db7c', '#40c057', '#2f9e44'] },
  { name: '민트', code: 'KeyX', shades: ['#e6fcf5', '#96f2d7', '#38d9a9', '#12b886', '#099268'] },
  { name: '노랑', code: 'KeyC', shades: ['#fff9db', '#ffec99', '#ffd43b', '#fab005', '#f08c00'] },
  { name: '주황', code: 'KeyV', shades: ['#fff4e6', '#ffd8a8', '#ffa94d', '#fd7e14', '#e8590c'] },
  { name: '빨강', code: 'KeyB', shades: ['#fff5f5', '#ffc9c9', '#ff8787', '#fa5252', '#e03131'] },
];

export const familyOf = (color: string) => FAMILIES.find((f) => f.shades.includes(color));

/** 색을 바꿔도 유지할 색조 단계. 현재 색에 색조가 없으면 `fallback`에서 시작한다. */
export function shadeIndex(color: string, fallback: number) {
  const shades = familyOf(color)?.shades ?? [];
  return shades.length > 1 ? shades.indexOf(color) : fallback;
}

export const shadeOf = (shades: string[], index: number) => shades[Math.min(index, shades.length - 1)];

export function colorName(color: string) {
  const family = familyOf(color);
  if (!family) return color;
  return family.shades.length > 1
    ? `${family.name} ${family.shades.indexOf(color) + 1}단계`
    : family.name;
}

const channels = (color: string) => [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));

/** 상대 휘도 (0 검정 ~ 1 흰색) */
export function luminance(color: string) {
  const [r, g, b] = channels(color).map((v) => {
    const c = v / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export const toHex = (rgb: ArrayLike<number>) =>
  `#${Array.from(rgb, (v) => v.toString(16).padStart(2, '0')).join('')}`;

/** 어두운 카드 위에서 읽히도록 밝힌 잉크 색 */
const ON_DARK: Record<string, string> = {
  '#1e1e1e': '#ffffff',
  '#e03131': '#ff8787',
  '#1971c2': '#74c0fc',
  '#2f9e44': '#69db7c',
};
export function onDark(color: string) {
  if (ON_DARK[color]) return ON_DARK[color];
  let c = color;
  while (luminance(c) < 0.3) c = toHex(channels(c).map((v) => Math.round(v + (255 - v) * 0.15)));
  return c;
}

export const PEN_WIDTHS = [4, 7, 12];
export const HIGHLIGHT_WIDTHS = [14, 22, 34];
export const SHAPE_WIDTHS = [2, 3.5, 6];
export const LASER_WIDTHS = [5, 8, 14];
export const FONT_SIZES = [20, 32, 48];

export const HALO = 'rgba(255,255,255,0.85)';
const DARK_HALO = 'rgba(24,26,33,0.7)';

/** 배경에 묻히기 쉬운 아주 어둡거나 밝은 선에만 두르는 외곽선 */
export function strokeHalo(color: string, boardTheme?: BoardTheme) {
  const l = luminance(color);
  if (boardTheme === 'dark') return l < 0.03 ? HALO : null;
  if (boardTheme === 'light') return l > 0.8 ? DARK_HALO : null;
  return l < 0.03 ? HALO : l > 0.8 ? DARK_HALO : null;
}

/** 글씨 외곽선. 밝은 글씨는 밝은 카드 위에서도 보이도록 어둡게 두른다. */
export function textHalo(
  color: string,
  background: 'none' | 'light-card' | 'dark-card',
  boardTheme?: BoardTheme,
) {
  if (background === 'dark-card') return null;
  if (background === 'none' && boardTheme === 'dark') return luminance(color) < 0.06 ? HALO : null;
  if (luminance(color) > 0.6) return DARK_HALO;
  return background === 'none' ? HALO : null;
}
export const CARD = { 'light-card': 'rgba(255,255,255,0.88)', 'dark-card': 'rgba(24,26,33,0.84)' };
