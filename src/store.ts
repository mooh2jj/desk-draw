import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import {
  FONT_SIZES,
  HIGHLIGHT,
  HIGHLIGHT_WIDTHS,
  INK,
  LASER,
  luminance,
  PEN_WIDTHS,
  shadeIndex,
  SHAPE_WIDTHS,
} from './palette';
import type { ScreenPixels } from './native';
import { measureText } from './text';
import type {
  BackgroundStyle,
  BoardPattern,
  BoardTheme,
  El,
  FontFamily,
  ShapeType,
  TextElement,
  Tool,
  WhiteboardMeta,
} from './types';

/** 요소 배열을 통째로 바꾸는 명령. 요소는 불변이라 스냅샷끼리 구조를 공유한다. */
interface Command {
  before: El[];
  after: El[];
}
interface Board {
  elements: El[];
  undo: Command[];
  redo: Command[];
}
const HISTORY_LIMIT = 200;
const emptyBoard = (elements: El[] = []): Board => ({ elements, undo: [], redo: [] });

export interface Prefs {
  tool: Tool;
  lastTool: Tool;
  shape: ShapeType;
  ink: string;
  highlight: string;
  laser: string;
  /** 도크에 고정한 빠른 선택 색 */
  inkPins: string[];
  highlightPins: string[];
  laserPins: string[];
  /** 굵기 단계 (0~2) */
  weight: number;
  size: number;
  fontFamily: FontFamily;
  background: BackgroundStyle;
  /** 화면 크기에 대한 도크 중심의 비율. null이면 중앙 하단 */
  dock: { x: number; y: number } | null;
  /** W 키 빠른 토글 대상 화이트보드 */
  lastWhiteboardId: string | null;
}

interface State extends Prefs {
  annotate: boolean;
  keepVisible: boolean;
  shortcut: string;
  /** 사진 저장 폴더. null이면 기본 폴더 */
  saveDir: string | null;
  defaultSaveDir: string;
  monitor: string;
  boards: Record<string, Board>;
  whiteboards: WhiteboardMeta[];
  /** null이면 투명 오버레이(monitor 키), 값이 있으면 독립 화이트보드(wb:<id> 키) */
  activeWhiteboardId: string | null;
  selection: string[];
  editing: { el: TextElement; isNew: boolean } | null;
  /** 화면 캡처 중에는 도크와 테두리를 숨긴다 */
  capturing: boolean;
  settingsPanel: boolean;
  exportMenu: boolean;
  colorPanel: boolean;
  boardPanel: boolean;
  /** 스포이드로 색을 고르는 동안의 화면 픽셀 */
  picker: ScreenPixels | null;
  toast: string | null;
}

export const useStore = create<State>()(
  persist(
    (): State => ({
      tool: 'text',
      lastTool: 'text',
      shape: 'arrow',
      ink: INK[1],
      highlight: HIGHLIGHT[0],
      laser: LASER[0],
      inkPins: INK,
      highlightPins: HIGHLIGHT,
      laserPins: LASER,
      weight: 1,
      size: 1,
      fontFamily: 'sans',
      background: 'light-card',
      dock: null,
      lastWhiteboardId: null,
      annotate: false,
      keepVisible: true,
      shortcut: 'Alt+KeyD',
      saveDir: null,
      defaultSaveDir: '',
      monitor: '',
      boards: {},
      whiteboards: [],
      activeWhiteboardId: null,
      selection: [],
      editing: null,
      capturing: false,
      settingsPanel: false,
      exportMenu: false,
      colorPanel: false,
      boardPanel: false,
      picker: null,
      toast: null,
    }),
    {
      name: 'deskdraw-prefs',
      version: 1,
      // 버전 0은 색을 4색 팔레트의 번호로 저장했다.
      migrate: (saved) => {
        if (!saved || typeof saved !== 'object') return {};
        const old = saved as Omit<Prefs, 'ink' | 'highlight'> & { ink: number; highlight: number };
        return {
          ...old,
          ink: INK[old.ink] ?? INK[1],
          highlight: HIGHLIGHT[old.highlight] ?? HIGHLIGHT[0],
        };
      },
      partialize: (s): Prefs => ({
        tool: s.tool,
        lastTool: s.lastTool,
        shape: s.shape,
        ink: s.ink,
        highlight: s.highlight,
        laser: s.laser,
        inkPins: s.inkPins,
        highlightPins: s.highlightPins,
        laserPins: s.laserPins,
        weight: s.weight,
        size: s.size,
        fontFamily: s.fontFamily,
        background: s.background,
        dock: s.dock,
        lastWhiteboardId: s.lastWhiteboardId,
      }),
    },
  ),
);

const { getState: get, setState: set } = useStore;
const NO_ELEMENTS: El[] = [];

export const whiteboardKey = (id: string) => `wb:${id}`;
export const boardKeyOf = (s: Pick<State, 'monitor' | 'activeWhiteboardId'>) =>
  s.activeWhiteboardId ? whiteboardKey(s.activeWhiteboardId) : s.monitor;
export const activeWhiteboardOf = (s: State) =>
  s.activeWhiteboardId ? (s.whiteboards.find((w) => w.id === s.activeWhiteboardId) ?? null) : null;

export const boardOf = (s: State) => s.boards[boardKeyOf(s)];
export const elementsOf = (s: State) => boardOf(s)?.elements ?? NO_ELEMENTS;
export const elements = () => elementsOf(get());

const setBoard = (board: Board, extra: Partial<State> = {}) =>
  set((s) => ({ boards: { ...s.boards, [boardKeyOf(s)]: board }, ...extra }));

function swapInkForTheme(ink: string, theme: BoardTheme | undefined) {
  if (theme === 'dark' && luminance(ink) < 0.03) return '#ffffff';
  if (theme !== 'dark' && luminance(ink) > 0.85) return '#1e1e1e';
  return ink;
}

function touchWhiteboard(s: State): Partial<State> {
  if (!s.activeWhiteboardId) return {};
  const now = Date.now();
  return {
    whiteboards: s.whiteboards.map((w) =>
      w.id === s.activeWhiteboardId ? { ...w, updatedAt: now } : w,
    ),
  };
}

/** 변경 내용을 Undo 가능한 명령으로 적용한다. */
export function commit(after: El[], extra: Partial<State> = {}) {
  const s = get();
  const board = boardOf(s) ?? emptyBoard();
  const undo = [...board.undo, { before: board.elements, after }].slice(-HISTORY_LIMIT);
  setBoard({ elements: after, undo, redo: [] }, { ...touchWhiteboard(s), ...extra });
}

export function createWhiteboard(options?: {
  theme?: BoardTheme;
  pattern?: BoardPattern;
  name?: string;
}) {
  flushText();
  const s = get();
  const id = crypto.randomUUID();
  const now = Date.now();
  const theme = options?.theme ?? 'light';
  const pattern = options?.pattern ?? 'dots';
  const used = new Set(s.whiteboards.map((w) => w.name));
  let index = s.whiteboards.length + 1;
  while (used.has(`화이트보드 ${index}`)) index++;
  const meta: WhiteboardMeta = {
    id,
    name: options?.name?.trim() || `화이트보드 ${index}`,
    theme,
    pattern,
    createdAt: now,
    updatedAt: now,
  };
  set({
    whiteboards: [...s.whiteboards, meta],
    boards: { ...s.boards, [whiteboardKey(id)]: emptyBoard() },
    activeWhiteboardId: id,
    lastWhiteboardId: id,
    selection: [],
    boardPanel: false,
    exportMenu: false,
    colorPanel: false,
    ink: swapInkForTheme(s.ink, theme),
  });
  return meta;
}

export function selectWhiteboard(id: string | null) {
  flushText();
  const s = get();
  const target = id ? s.whiteboards.find((w) => w.id === id) : null;
  const nextId = target ? target.id : null;
  set({
    activeWhiteboardId: nextId,
    lastWhiteboardId: nextId ?? s.lastWhiteboardId,
    selection: [],
    boardPanel: false,
    exportMenu: false,
    colorPanel: false,
    ink: swapInkForTheme(s.ink, target?.theme),
  });
}

export function updateWhiteboard(
  id: string,
  patch: Partial<Pick<WhiteboardMeta, 'name' | 'theme' | 'pattern'>>,
) {
  const s = get();
  const existing = s.whiteboards.find((w) => w.id === id);
  if (!existing) return;
  const nextName = patch.name !== undefined ? patch.name.trim() || existing.name : existing.name;
  const nextTheme = patch.theme ?? existing.theme;
  const nextPattern = patch.pattern ?? existing.pattern;
  if (
    nextName === existing.name &&
    nextTheme === existing.theme &&
    nextPattern === existing.pattern
  )
    return;
  const now = Date.now();
  set({
    whiteboards: s.whiteboards.map((w) =>
      w.id === id ? { ...w, name: nextName, theme: nextTheme, pattern: nextPattern, updatedAt: now } : w,
    ),
    ...(s.activeWhiteboardId === id && patch.theme ? { ink: swapInkForTheme(s.ink, nextTheme) } : {}),
  });
}

export function deleteWhiteboard(id: string) {
  const s = get();
  if (!s.whiteboards.some((w) => w.id === id)) return;
  flushText();
  const idx = s.whiteboards.findIndex((w) => w.id === id);
  const whiteboards = s.whiteboards.filter((w) => w.id !== id);
  const boards = { ...s.boards };
  delete boards[whiteboardKey(id)];
  const nextActive =
    s.activeWhiteboardId === id
      ? (whiteboards[Math.min(idx, whiteboards.length - 1)]?.id ?? null)
      : s.activeWhiteboardId;
  const nextLast =
    s.lastWhiteboardId === id ? (nextActive ?? whiteboards[0]?.id ?? null) : s.lastWhiteboardId;
  const nextTheme = nextActive ? whiteboards.find((w) => w.id === nextActive)?.theme : undefined;
  set({
    whiteboards,
    boards,
    activeWhiteboardId: nextActive,
    lastWhiteboardId: nextLast,
    selection: s.activeWhiteboardId === id ? [] : s.selection,
    ink: s.activeWhiteboardId === id ? swapInkForTheme(s.ink, nextTheme) : s.ink,
  });
}

/** W 키: 투명 오버레이 <-> 최근 화이트보드 빠른 전환 (없으면 화이트보드 패널 열기) */
export function toggleWhiteboard() {
  const s = get();
  if (s.activeWhiteboardId) {
    selectWhiteboard(null);
    return;
  }
  const target =
    (s.lastWhiteboardId && s.whiteboards.find((w) => w.id === s.lastWhiteboardId)) ||
    s.whiteboards.at(-1);
  if (target) selectWhiteboard(target.id);
  else set({ boardPanel: true, colorPanel: false, exportMenu: false });
}

export function undo() {
  const board = boardOf(get());
  const cmd = board?.undo.at(-1);
  if (!cmd) return;
  setBoard(
    { elements: cmd.before, undo: board.undo.slice(0, -1), redo: [...board.redo, cmd] },
    { selection: [] },
  );
}

export function redo() {
  const board = boardOf(get());
  const cmd = board?.redo.at(-1);
  if (!cmd) return;
  setBoard(
    { elements: cmd.after, undo: [...board.undo, cmd], redo: board.redo.slice(0, -1) },
    { selection: [] },
  );
}

export function clearAll() {
  flushText();
  if (!elements().length) return;
  commit([], { selection: [] });
  showToast('모두 지웠어요 · Ctrl+Z로 되돌리기');
}

export function deleteSelection() {
  const { selection } = get();
  if (!selection.length) return;
  commit(elements().filter((e) => !selection.includes(e.id)), { selection: [] });
}

export function setTool(tool: Tool) {
  closeColorPanel();
  flushText();
  set((s) => ({
    tool,
    lastTool: tool === 'select' ? s.lastTool : tool,
    selection: [],
    exportMenu: false,
    boardPanel: false,
  }));
}

/** 선택된 요소에 변경을 적용한다. 바뀌는 요소가 없으면 기록을 남기지 않는다. */
function patchSelection(patch: (el: El) => El) {
  const { selection } = get();
  if (!selection.length) return;
  const before = elements();
  const after = before.map((e) => (selection.includes(e.id) ? patch(e) : e));
  if (after.some((e, i) => e !== before[i])) commit(after);
}

const isHighlighter = (e: El) => e.type === 'highlighter';

/** 지금 도크에서 고르는 색의 종류. 종류마다 현재 색과 빠른 선택 칸을 따로 기억한다. */
function colorKind(s: State): 'ink' | 'highlight' | 'laser' {
  if (s.tool === 'laser') return 'laser';
  if (s.tool !== 'select') return s.tool === 'highlighter' ? 'highlight' : 'ink';
  const selected = elementsOf(s).filter((e) => s.selection.includes(e.id));
  return selected.length > 0 && selected.every(isHighlighter) ? 'highlight' : 'ink';
}

const DEFAULT_PINS = { ink: INK, highlight: HIGHLIGHT, laser: LASER };
const DEFAULT_SHADES = { ink: 4, highlight: 2, laser: 3 };

/** 색상 패널에 보여줄 색조 단계 */
export const currentShade = (s: State) =>
  shadeIndex(currentColor(s), DEFAULT_SHADES[colorKind(s)]);

/** 지금 편집하거나 선택한 요소의 색. 없으면 다음에 그릴 색 */
export function currentColor(s: State) {
  if (s.editing) return s.editing.el.color;
  const selected = elementsOf(s).find((e) => s.selection.includes(e.id));
  return selected?.color ?? s[colorKind(s)];
}

export function setColor(color: string) {
  set({ [colorKind(get())]: color });
  patchEditing({ color });
  patchSelection((e) => (e.color === color ? e : { ...e, color }));
}

export const pinsOf = (s: State) => s[`${colorKind(s)}Pins`];
const setPins = (pins: string[]) => set({ [`${colorKind(get())}Pins`]: pins });

/** 빠른 선택 칸에 색을 고정한다. 이미 다른 칸에 있는 색이면 두 칸을 맞바꾼다. */
export function pinColor(slot: number, color: string) {
  const pins = pinsOf(get());
  setPins(pins.map((c, i) => (i === slot ? color : c === color ? pins[slot] : c)));
}
export const resetPins = () => setPins(DEFAULT_PINS[colorKind(get())]);

export function closeColorPanel() {
  if (!get().colorPanel) return;
  // Hex 입력칸이 쥔 포커스를 편집 중인 글상자로 돌려준다.
  if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
  set({ colorPanel: false });
}

export function openSettings() {
  closeColorPanel();
  flushText();
  set({ settingsPanel: true, exportMenu: false, boardPanel: false });
}

export const widthFor = (type: El['type'], weight: number) =>
  (type === 'pen' ? PEN_WIDTHS : type === 'highlighter' ? HIGHLIGHT_WIDTHS : SHAPE_WIDTHS)[weight];

export function setWeight(weight: number) {
  set({ weight });
  patchSelection((e) =>
    e.type === 'text' ? e : { ...e, strokeWidth: widthFor(e.type, weight) },
  );
}

export function setTextStyle(style: {
  size?: number;
  fontFamily?: FontFamily;
  background?: BackgroundStyle;
}) {
  set(style);
  const patch: Partial<TextElement> = {};
  if (style.size !== undefined) patch.fontSize = FONT_SIZES[style.size];
  if (style.fontFamily) patch.fontFamily = style.fontFamily;
  if (style.background) patch.backgroundStyle = style.background;
  patchEditing(patch);
  patchSelection((e) => {
    if (e.type !== 'text') return e;
    const next = { ...e, ...patch };
    return { ...next, ...measureText(next.text, next) };
  });
}

function patchEditing(patch: Partial<TextElement>) {
  const { editing } = get();
  if (editing) set({ editing: { ...editing, el: { ...editing.el, ...patch } } });
}

/** 편집 중인 글상자를 확정하는 함수. TextEditor가 열려 있는 동안 등록한다. */
let textFlusher: (() => void) | null = null;
export const registerTextFlusher = (fn: (() => void) | null) => {
  textFlusher = fn;
};
export const flushText = () => textFlusher?.();

export function finishText(el: TextElement, text: string) {
  const { editing } = get();
  if (!editing) return;
  const all = elements();
  const old = all.find((e) => e.id === el.id);
  if (!text.trim()) {
    if (old) commit(all.filter((e) => e !== old), { editing: null });
    else set({ editing: null });
    return;
  }
  const next: TextElement = { ...el, text, ...measureText(text, el) };
  if (!old) commit([...all, next], { editing: null });
  else if (JSON.stringify(old) !== JSON.stringify(next))
    commit(all.map((e) => (e === old ? next : e)), { editing: null });
  else set({ editing: null });
}

let toastTimer = 0;
export function showToast(toast: string, ms = 2400) {
  clearTimeout(toastTimer);
  set({ toast });
  toastTimer = window.setTimeout(() => set({ toast: null }), ms);
}

const TYPES = ['pen', 'highlighter', 'text', 'rect', 'ellipse', 'line', 'arrow'];
const BOARD_THEMES: BoardTheme[] = ['light', 'dark'];
const BOARD_PATTERNS: BoardPattern[] = ['none', 'dots', 'grid'];

export function loadBoards(json: string | null): {
  boards: Record<string, Board>;
  whiteboards: WhiteboardMeta[];
} {
  if (!json) return { boards: {}, whiteboards: [] };
  try {
    const parsed = JSON.parse(json) as {
      boards?: Record<string, El[]>;
      whiteboards?: unknown[];
    };
    const rawBoards = parsed.boards && typeof parsed.boards === 'object' ? parsed.boards : {};
    const boards = Object.fromEntries(
      Object.entries(rawBoards)
        .filter(([, els]) => Array.isArray(els))
        .map(([key, els]) => [key, emptyBoard(els.filter((e) => TYPES.includes(e?.type)))]),
    );
    const whiteboards = Array.isArray(parsed.whiteboards)
      ? parsed.whiteboards
          .filter((w): w is Record<string, unknown> => !!w && typeof w === 'object' && typeof (w as { id?: unknown }).id === 'string')
          .map((w): WhiteboardMeta => ({
            id: w.id as string,
            name: typeof w.name === 'string' && w.name.trim() ? w.name : '화이트보드',
            theme: BOARD_THEMES.includes(w.theme as BoardTheme) ? (w.theme as BoardTheme) : 'light',
            pattern: BOARD_PATTERNS.includes(w.pattern as BoardPattern) ? (w.pattern as BoardPattern) : 'dots',
            createdAt: typeof w.createdAt === 'number' ? w.createdAt : Date.now(),
            updatedAt: typeof w.updatedAt === 'number' ? w.updatedAt : Date.now(),
          }))
      : [];
    return { boards, whiteboards };
  } catch {
    return { boards: {}, whiteboards: [] };
  }
}

export const serializeBoards = () => {
  const s = get();
  return JSON.stringify({
    version: 2,
    boards: Object.fromEntries(Object.entries(s.boards).map(([k, b]) => [k, b.elements])),
    whiteboards: s.whiteboards,
  });
};
