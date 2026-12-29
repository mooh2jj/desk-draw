import { drawBoardBackground } from './background';
import { unionBounds } from './geometry';
import { native } from './native';
import { drawElement } from './render';
import { activeWhiteboardOf, elements, flushText, showToast, useStore } from './store';

async function canvasToPngBytes(canvas: HTMLCanvasElement) {
  const blob = await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG 변환 실패'))), 'image/png'),
  );
  return new Uint8Array(await blob.arrayBuffer());
}

/** 판서만 잘라 투명 배경 PNG로 클립보드에 복사한다. */
export async function copyTransparentPng() {
  flushText();
  useStore.setState({ exportMenu: false });
  const els = elements();
  const box = unionBounds(els);
  if (!box) return showToast('복사할 판서가 없어요');
  const boardTheme = activeWhiteboardOf(useStore.getState())?.theme;
  const margin = 16;
  const scale = Math.max(window.devicePixelRatio, 2);
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil((box.w + margin * 2) * scale);
  canvas.height = Math.ceil((box.h + margin * 2) * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  ctx.translate(margin - box.x, margin - box.y);
  els.forEach((el) => drawElement(ctx, el, false, boardTheme));
  try {
    await native.copyPng(await canvasToPngBytes(canvas));
    showToast('투명 PNG를 클립보드에 복사했어요');
  } catch (e) {
    showToast(`복사하지 못했어요: ${e}`);
  }
}

/** 화이트보드 배경·패턴과 판서를 합성해 PNG로 저장하고 클립보드에 복사한다. */
export async function saveWhiteboardPng() {
  flushText();
  useStore.setState({ exportMenu: false, selection: [] });
  const s = useStore.getState();
  const wb = activeWhiteboardOf(s);
  if (!wb) return saveScreenshot();
  const els = elements();
  const scale = Math.max(window.devicePixelRatio, 2);
  const width = window.innerWidth;
  const height = window.innerHeight;
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(width * scale);
  canvas.height = Math.ceil(height * scale);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(scale, scale);
  drawBoardBackground(ctx, width, height, wb.theme, wb.pattern);
  els.forEach((el) => drawElement(ctx, el, false, wb.theme));
  try {
    const path = await native.savePng(await canvasToPngBytes(canvas), wb.name);
    showToast(`저장하고 복사했어요 · ${path}`, 4000);
  } catch (e) {
    showToast(`저장하지 못했어요: ${e}`);
  }
}

/** 도크를 숨긴 화면을 읽어 스포이드를 시작한다. */
export async function startColorPicker() {
  useStore.setState({ capturing: true, toast: null });
  await new Promise((r) => setTimeout(r, 120));
  try {
    const picker = await native.screenPixels();
    if (useStore.getState().annotate) useStore.setState({ picker });
  } catch (e) {
    showToast(`화면 색을 읽지 못했어요: ${e instanceof Error ? e.message : e}`);
  } finally {
    useStore.setState({ capturing: false });
  }
}

/** 배경 화면과 판서를 함께 캡처해 설정한 폴더에 저장한다. */
export async function saveScreenshot() {
  flushText();
  useStore.setState({ exportMenu: false, selection: [], capturing: true, toast: null });
  // 도크가 사라진 화면이 실제로 합성될 때까지 기다린다.
  await new Promise((r) => setTimeout(r, 120));
  try {
    const path = await native.captureScreen();
    showToast(`저장하고 복사했어요 · ${path}`, 4000);
  } catch (e) {
    showToast(`캡처하지 못했어요: ${e}`);
  } finally {
    useStore.setState({ capturing: false });
  }
}
