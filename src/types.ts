export type ShapeType = 'rect' | 'ellipse' | 'line' | 'arrow';
export type ElementType = 'pen' | 'highlighter' | 'text' | ShapeType;
export type Tool = 'select' | 'text' | 'pen' | 'highlighter' | 'shape' | 'eraser' | 'laser';
export type FontFamily = 'sans' | 'hand';
export type BackgroundStyle = 'none' | 'light-card' | 'dark-card';
export type BoardTheme = 'light' | 'dark';
export type BoardPattern = 'none' | 'dots' | 'grid';

export interface WhiteboardMeta {
  id: string;
  name: string;
  theme: BoardTheme;
  pattern: BoardPattern;
  createdAt: number;
  updatedAt: number;
}

interface BaseElement {
  id: string;
  type: ElementType;
  x: number;
  y: number;
  color: string;
  opacity: number;
  strokeWidth: number;
  /** rough.js 스케치 모양 고정용 시드 */
  seed: number;
  createdAt: number;
}

export interface TextElement extends BaseElement {
  type: 'text';
  text: string;
  fontSize: number;
  fontFamily: FontFamily;
  backgroundStyle: BackgroundStyle;
  width: number;
  height: number;
}

export interface StrokeElement extends BaseElement {
  type: 'pen' | 'highlighter';
  /** (x, y) 기준 상대 좌표와 필압 */
  points: [number, number, number][];
  /** 필압이 없는 입력 장치(마우스)는 속도로 굵기를 만든다 */
  simulatePressure: boolean;
}

export interface ShapeElement extends BaseElement {
  type: ShapeType;
  /** 시작점에서 끝점까지의 벡터 (음수 가능) */
  width: number;
  height: number;
}

export type El = TextElement | StrokeElement | ShapeElement;
export type Point = { x: number; y: number };
export type Box = { x: number; y: number; w: number; h: number };
