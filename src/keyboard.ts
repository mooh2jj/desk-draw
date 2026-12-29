import { copyTransparentPng } from './export';
import { native } from './native';
import { FAMILIES, familyOf, shadeOf } from './palette';
import {
  clearAll,
  closeColorPanel,
  currentColor,
  currentShade,
  deleteSelection,
  flushText,
  redo,
  setColor,
  setTool,
  toggleWhiteboard,
  undo,
  useStore,
} from './store';
import type { ShapeType, Tool } from './types';

// 한글 입력 상태에서도 동작하도록 key가 아니라 물리 키(code)로 비교한다.
const TOOL_KEYS: Record<string, Tool> = {
  KeyV: 'select',
  KeyT: 'text',
  KeyP: 'pen',
  KeyH: 'highlighter',
  KeyS: 'shape',
  KeyE: 'eraser',
  KeyK: 'laser',
};
const SHAPE_KEYS: Record<string, ShapeType> = {
  KeyA: 'arrow',
  KeyL: 'line',
  KeyR: 'rect',
  KeyO: 'ellipse',
};
/** 글상자 안에서 그대로 써야 하는 Ctrl 조합 */
const TEXT_KEYS = ['KeyA', 'KeyC', 'KeyV', 'KeyX', 'KeyZ', 'KeyY', 'Backspace', 'Delete', 'Home', 'End'];

function escape() {
  const s = useStore.getState();
  if (s.colorPanel) closeColorPanel();
  else if (s.boardPanel) useStore.setState({ boardPanel: false });
  else if (s.editing) flushText();
  else if (s.exportMenu) useStore.setState({ exportMenu: false });
  else if (s.selection.length) useStore.setState({ selection: [] });
  else if (s.tool !== 'select') setTool('select');
  else native.exitAnnotate();
}

/** 색상 패널이 열려 있는 동안의 단축키: 글자는 색, Shift+숫자는 색조 */
function colorKey(e: KeyboardEvent) {
  const s = useStore.getState();
  const current = currentColor(s);
  if (e.shiftKey) {
    const shades = familyOf(current)?.shades ?? [];
    const shade = shades[Number(/^Digit([1-5])$/.exec(e.code)?.[1]) - 1];
    if (shade && shades.length > 1) setColor(shade);
    return !!shade;
  }
  const family = FAMILIES.find((f) => f.code === e.code);
  if (family) setColor(shadeOf(family.shades, currentShade(s)));
  return !!family;
}

export function onKeyDown(e: KeyboardEvent) {
  const s = useStore.getState();
  if (!s.annotate) return;
  if (e.code === 'Escape') {
    e.preventDefault();
    if (!e.repeat) escape();
    return;
  }
  // 웹뷰 기본 단축키(새로고침, 찾기, 인쇄 등)를 막는다.
  if (/^F\d+$/.test(e.code)) return e.preventDefault();

  const typing = s.editing || e.target instanceof HTMLInputElement;
  if (e.ctrlKey) {
    if (e.shiftKey && e.code === 'KeyC') {
      e.preventDefault();
      clearAll();
    } else if (e.shiftKey && e.code === 'KeyS') {
      e.preventDefault();
      copyTransparentPng();
    } else if (typing) {
      if (e.code === 'Enter' || e.code === 'NumpadEnter') {
        e.preventDefault();
        flushText();
      } else if (!TEXT_KEYS.includes(e.code) && !e.code.startsWith('Arrow')) {
        e.preventDefault();
      }
    } else {
      e.preventDefault();
      if (e.code === 'KeyZ') (e.shiftKey ? redo : undo)();
      else if (e.code === 'KeyY') redo();
    }
    return;
  }
  if (typing || e.altKey || e.metaKey) return;
  if (s.colorPanel && colorKey(e)) return e.preventDefault();
  if (e.code === 'Delete' || e.code === 'Backspace') deleteSelection();
  else if (e.code === 'KeyC') useStore.setState({ colorPanel: true, exportMenu: false, boardPanel: false });
  else if (e.code === 'KeyW') toggleWhiteboard();
  else if (TOOL_KEYS[e.code]) setTool(TOOL_KEYS[e.code]);
  else if (SHAPE_KEYS[e.code]) {
    setTool('shape');
    useStore.setState({ shape: SHAPE_KEYS[e.code] });
  } else return;
  e.preventDefault();
}
