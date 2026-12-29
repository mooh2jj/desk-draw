import { invoke as tauriInvoke, isTauri } from '@tauri-apps/api/core';
import { listen as tauriListen } from '@tauri-apps/api/event';

export interface InitPayload {
  settings: { shortcut: string; keepVisible: boolean; saveDir: string | null };
  defaultSaveDir: string;
  annotate: boolean;
  monitor: string;
  boards: string | null;
  warning: string | null;
  quiet: boolean;
}

/** RGBA 순서의 화면 픽셀 */
export interface ScreenPixels {
  width: number;
  height: number;
  data: Uint8ClampedArray<ArrayBuffer>;
}

/** `npm run dev`로 일반 브라우저에서 열었을 때 쓰는 값 */
const browserInit: InitPayload = {
  settings: { shortcut: 'Alt+KeyD', keepVisible: true, saveDir: null },
  defaultSaveDir: '',
  annotate: true,
  monitor: 'browser',
  boards: null,
  warning: null,
  quiet: true,
};

const call = <T>(cmd: string, args?: Record<string, unknown> | Uint8Array) =>
  isTauri() ? tauriInvoke<T>(cmd, args) : Promise.resolve(undefined as T);

export const native = {
  init: () => (isTauri() ? tauriInvoke<InitPayload>('init') : Promise.resolve(browserInit)),
  exitAnnotate: () => call<void>('exit_annotate'),
  quitReady: () => call<void>('quit_ready'),
  saveBoards: (json: string) => call<void>('save_boards', { json }),
  setShortcut: (shortcut: string) => call<void>('set_shortcut', { shortcut }),
  /** 폴더 선택 창을 연다. 취소하면 null */
  chooseSaveDir: () => call<string | null>('choose_save_dir'),
  resetSaveDir: () => call<void>('reset_save_dir'),
  openSaveDir: () => call<void>('open_save_dir'),
  copyPng: (bytes: Uint8Array) => call<void>('copy_png', bytes),
  savePng: (bytes: Uint8Array, name: string) =>
    isTauri()
      ? tauriInvoke<string>('save_png', bytes, {
          headers: { 'x-board-name': encodeURIComponent(name) },
        })
      : Promise.reject(new Error('데스크톱 앱에서만 저장할 수 있어요')),
  captureScreen: () => call<string>('capture_screen'),
  /** 응답: 너비와 높이(u32 LE) 다음에 RGBA 픽셀 */
  screenPixels: async (): Promise<ScreenPixels> => {
    const buffer = await call<ArrayBuffer | undefined>('screen_pixels');
    if (!buffer) throw new Error('데스크톱 앱에서만 쓸 수 있어요');
    const head = new DataView(buffer);
    return {
      width: head.getUint32(0, true),
      height: head.getUint32(4, true),
      data: new Uint8ClampedArray(buffer, 8),
    };
  },
  listen: <T>(event: string, handler: (payload: T) => void) =>
    isTauri()
      ? tauriListen<T>(event, (e) => handler(e.payload))
      : Promise.resolve(() => undefined),
};
