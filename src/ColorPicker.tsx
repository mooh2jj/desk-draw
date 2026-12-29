import { useEffect, useRef, useState } from 'react';
import type { ScreenPixels } from './native';
import { toHex } from './palette';
import { setColor, useStore } from './store';

/** 돋보기에 보이는 한 변의 픽셀 수(홀수)와 배율 */
const CELLS = 11;
const ZOOM = 12;
const SIZE = CELLS * ZOOM;
const GAP = 20;

const close = () => useStore.setState({ picker: null });

/** 스포이드. 캡처해 둔 화면 픽셀을 포인터 옆 돋보기로 보여주고, 누르면 그 색을 고른다. */
export function ColorPicker({ screen }: { screen: ScreenPixels }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  const pixel = (x: number, y: number) => ({
    px: Math.min(screen.width - 1, Math.floor((x * screen.width) / window.innerWidth)),
    py: Math.min(screen.height - 1, Math.floor((y * screen.height) / window.innerHeight)),
  });
  const colorAt = (px: number, py: number) => {
    if (px < 0 || py < 0 || px >= screen.width || py >= screen.height) return null;
    const i = (py * screen.width + px) * 4;
    return toHex(screen.data.subarray(i, i + 3));
  };
  const colorUnder = (p: { x: number; y: number }) => {
    const { px, py } = pixel(p.x, p.y);
    return colorAt(px, py);
  };

  useEffect(() => {
    // 고르는 동안 키 입력이 글상자나 도구 단축키로 가지 않게 한다.
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  useEffect(() => {
    const ctx = canvas.current?.getContext('2d');
    if (!at || !ctx) return;
    const { px, py } = pixel(at.x, at.y);
    const half = (CELLS - 1) / 2;
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        ctx.fillStyle = colorAt(px + x - half, py + y - half) ?? '#64748b';
        ctx.fillRect(x * ZOOM, y * ZOOM, ZOOM, ZOOM);
      }
    ctx.strokeStyle = '#1e1e1e';
    ctx.strokeRect(half * ZOOM - 1.5, half * ZOOM - 1.5, ZOOM + 3, ZOOM + 3);
    ctx.strokeStyle = '#ffffff';
    ctx.strokeRect(half * ZOOM - 0.5, half * ZOOM - 0.5, ZOOM + 1, ZOOM + 1);
  }, [at]);

  const color = at && colorUnder(at);
  return (
    <div
      className="absolute inset-0 cursor-crosshair touch-none"
      onMouseDown={(e) => e.preventDefault()}
      onPointerMove={(e) => setAt({ x: e.clientX, y: e.clientY })}
      onPointerDown={(e) => setAt({ x: e.clientX, y: e.clientY })}
      onClick={(e) => {
        const picked = colorUnder({ x: e.clientX, y: e.clientY });
        close();
        if (picked) setColor(picked);
      }}
      onContextMenu={close}
    >
      <p className="absolute left-1/2 top-8 -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm text-white shadow-lg">
        화면에서 원하는 색을 클릭하세요 · Esc로 취소
      </p>
      {at && color && (
        <div
          className="pointer-events-none absolute overflow-hidden rounded-xl border-2 border-white bg-white shadow-xl"
          style={{
            left: at.x + GAP + SIZE + 4 > window.innerWidth ? at.x - GAP - SIZE - 4 : at.x + GAP,
            top: at.y + GAP + SIZE + 32 > window.innerHeight ? at.y - GAP - SIZE - 32 : at.y + GAP,
          }}
        >
          <canvas ref={canvas} width={SIZE} height={SIZE} className="block" />
          <div className="flex h-7 items-center justify-center gap-2 text-xs font-medium text-slate-800">
            <span className="h-4 w-4 rounded border border-black/15" style={{ background: color }} />
            {color}
          </div>
        </div>
      )}
    </div>
  );
}
