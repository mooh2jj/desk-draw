import { useEffect, useRef } from 'react';
import { mountBoard } from './board';
import { ColorPicker } from './ColorPicker';
import { Dock } from './Dock';
import { onKeyDown } from './keyboard';
import { SettingsPanel } from './SettingsPanel';
import { useStore } from './store';
import { TextEditor } from './TextEditor';

const CURSORS: Record<string, string> = { select: 'default', text: 'text', eraser: 'cell' };

export function App() {
  const surface = useRef<HTMLDivElement>(null);
  const staticCanvas = useRef<HTMLCanvasElement>(null);
  const liveCanvas = useRef<HTMLCanvasElement>(null);
  const annotate = useStore((s) => s.annotate);
  const capturing = useStore((s) => s.capturing);
  const tool = useStore((s) => s.tool);
  const editing = useStore((s) => s.editing);
  const settingsPanel = useStore((s) => s.settingsPanel);
  const picker = useStore((s) => s.picker);
  const toast = useStore((s) => s.toast);

  useEffect(() => mountBoard(surface.current!, staticCanvas.current!, liveCanvas.current!), []);
  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const chrome = annotate && !capturing;
  return (
    <div className="fixed inset-0 select-none overflow-hidden" onContextMenu={(e) => e.preventDefault()}>
      <div
        ref={surface}
        className="absolute inset-0 touch-none"
        style={{ cursor: CURSORS[tool] ?? 'crosshair' }}
      >
        <canvas ref={staticCanvas} className="absolute inset-0 h-full w-full" />
        <canvas ref={liveCanvas} className="absolute inset-0 h-full w-full" />
      </div>
      {annotate && editing && <TextEditor key={editing.el.id} el={editing.el} />}
      {chrome && (
        <div className="pointer-events-none absolute inset-0 border-2 border-[#5b6abf]" />
      )}
      {chrome && !picker && <Dock />}
      {chrome && picker && <ColorPicker screen={picker} />}
      {chrome && settingsPanel && <SettingsPanel />}
      {toast && !capturing && (
        <div
          role="status"
          className="pointer-events-none absolute left-1/2 top-8 max-w-[80vw] -translate-x-1/2 rounded-xl bg-slate-800 px-4 py-2.5 text-sm text-white shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
