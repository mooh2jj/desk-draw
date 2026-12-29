import { createRoot } from 'react-dom/client';
import { App } from './App';
import { native } from './native';
import { shortcutLabel } from './SettingsPanel';
import {
  boardKeyOf,
  elementsOf,
  flushText,
  loadBoards,
  openSettings,
  serializeBoards,
  showToast,
  useStore,
} from './store';
import { preloadFonts } from './text';
import './styles.css';

let saveTimer = 0;
function save(): Promise<void> {
  if (!saveTimer) return Promise.resolve();
  clearTimeout(saveTimer);
  saveTimer = 0;
  return native.saveBoards(serializeBoards()).catch((e) => showToast(`저장하지 못했어요: ${e}`));
}

function setMode({ annotate, monitor }: { annotate: boolean; monitor: string }) {
  flushText();
  useStore.setState((s) => ({
    annotate,
    selection: [],
    exportMenu: false,
    colorPanel: false,
    boardPanel: false,
    picker: null,
    settingsPanel: annotate && s.settingsPanel,
    toast: null,
    // Esc로 선택 도구까지 되돌린 뒤 나갔어도, 다시 들어오면 바로 쓸 수 있게 한다.
    tool: annotate && s.tool === 'select' ? s.lastTool : s.tool,
  }));
  // 진행 중이던 획이 이전 모니터의 판서로 확정된 다음에 판서를 바꾼다.
  useStore.setState({ monitor });
  if (!annotate) void save();
}

async function start() {
  await Promise.all([
    native.listen('mode', setMode),
    native.listen<boolean>('keep-visible', (keepVisible) => useStore.setState({ keepVisible })),
    native.listen('open-settings', openSettings),
    native.listen('flush-save', async () => {
      flushText();
      await save();
      await native.quitReady();
    }),
    preloadFonts(),
  ]);
  const init = await native.init();
  const loaded = loadBoards(init.boards);
  useStore.setState((s) => ({
    ...init.settings,
    defaultSaveDir: init.defaultSaveDir,
    ...loaded,
    lastWhiteboardId: loaded.whiteboards.some((w) => w.id === s.lastWhiteboardId)
      ? s.lastWhiteboardId
      : null,
  }));
  setMode(init);

  useStore.subscribe((s, prev) => {
    const elementsChanged = elementsOf(s) !== elementsOf(prev) && boardKeyOf(s) === boardKeyOf(prev);
    const metaChanged = s.whiteboards !== prev.whiteboards;
    if (!elementsChanged && !metaChanged) return;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => void save(), 400);
  });

  if (init.warning) showToast(init.warning, 7000);
  else if (!init.quiet)
    showToast(`DeskDraw 준비 완료 · ${shortcutLabel(init.settings.shortcut)}로 판서를 시작하세요`, 4500);
}

createRoot(document.getElementById('root')!).render(<App />);
start();
