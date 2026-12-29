import { Check, Layers, Pencil, Plus, Trash2 } from 'lucide-react';
import { type CSSProperties, type ReactNode, useState } from 'react';
import { BOARD_COLORS } from './background';
import {
  activeWhiteboardOf,
  createWhiteboard,
  deleteWhiteboard,
  selectWhiteboard,
  updateWhiteboard,
  useStore,
} from './store';
import type { BoardPattern, BoardTheme } from './types';

const THEMES: { value: BoardTheme; label: string }[] = [
  { value: 'light', label: '라이트' },
  { value: 'dark', label: '다크' },
];

const PATTERNS: { value: BoardPattern; label: string }[] = [
  { value: 'none', label: '무지' },
  { value: 'dots', label: '도트' },
  { value: 'grid', label: '모눈' },
];

function previewStyle(theme: BoardTheme, pattern: BoardPattern): CSSProperties {
  const c = BOARD_COLORS[theme];
  if (pattern === 'dots') {
    return {
      backgroundColor: c.bg,
      backgroundImage: `radial-gradient(${c.dot} 1px, transparent 1px)`,
      backgroundSize: '6px 6px',
    };
  }
  if (pattern === 'grid') {
    return {
      backgroundColor: c.bg,
      backgroundImage: `linear-gradient(${c.grid} 1px, transparent 1px), linear-gradient(90deg, ${c.grid} 1px, transparent 1px)`,
      backgroundSize: '6px 6px',
    };
  }
  return { backgroundColor: c.bg };
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="mb-1.5 mt-3 text-xs font-medium text-slate-600 first:mt-0">{children}</h3>
);

function SegButton(props: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={props.active}
      onClick={props.onClick}
      className={`h-8 flex-1 rounded-lg px-2 text-xs font-medium transition-colors ${
        props.active
          ? 'bg-[#e4e7fb] text-[#4453ad]'
          : 'bg-slate-50 text-slate-700 hover:bg-slate-100'
      }`}
    >
      {props.children}
    </button>
  );
}

export function BoardPanel({ maxHeight }: { maxHeight: number }) {
  const s = useStore();
  const active = activeWhiteboardOf(s);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const startRename = (id: string, name: string) => {
    setConfirmId(null);
    setRenamingId(id);
    setDraft(name);
  };
  const commitRename = () => {
    if (renamingId) updateWhiteboard(renamingId, { name: draft });
    setRenamingId(null);
  };

  return (
    <div
      role="group"
      aria-label="화이트보드"
      className="w-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
      style={{ maxHeight: Math.max(200, maxHeight) }}
    >
      <div className="flex gap-1.5">
        <button
          type="button"
          aria-pressed={!active}
          onClick={() => selectWhiteboard(null)}
          className={`flex h-9 flex-1 items-center justify-center gap-1.5 rounded-lg px-2 text-xs font-medium transition-colors ${
            !active
              ? 'bg-[#e4e7fb] text-[#4453ad]'
              : 'border border-slate-200 text-slate-700 hover:bg-slate-100'
          }`}
        >
          <Layers size={14} />
          오버레이
        </button>
        <button
          type="button"
          onClick={() =>
            createWhiteboard({ theme: active?.theme ?? 'light', pattern: active?.pattern ?? 'dots' })
          }
          className="flex h-9 flex-1 items-center justify-center gap-1 rounded-lg bg-[#5b6abf] px-2 text-xs font-medium text-white hover:bg-[#4c5aa8]"
        >
          <Plus size={14} />
          새 보드
        </button>
      </div>

      {active && (
        <>
          <Heading>배경</Heading>
          <div className="flex gap-1">
            {THEMES.map((t) => (
              <SegButton
                key={t.value}
                active={active.theme === t.value}
                onClick={() => updateWhiteboard(active.id, { theme: t.value })}
              >
                {t.label}
              </SegButton>
            ))}
          </div>
          <div className="mt-1.5 flex gap-1">
            {PATTERNS.map((p) => (
              <SegButton
                key={p.value}
                active={active.pattern === p.value}
                onClick={() => updateWhiteboard(active.id, { pattern: p.value })}
              >
                {p.label}
              </SegButton>
            ))}
          </div>
        </>
      )}

      <Heading>저장된 화이트보드</Heading>
      {s.whiteboards.length === 0 ? (
        <p className="py-2 text-center text-xs text-slate-500">
          아직 화이트보드가 없어요.
          <br />
          &lsquo;새 보드&rsquo;를 눌러 시작해 보세요.
        </p>
      ) : (
        <ul className="space-y-1">
          {s.whiteboards.map((w) => {
            const isActive = active?.id === w.id;
            const isRenaming = renamingId === w.id;
            const isConfirming = confirmId === w.id;
            return (
              <li
                key={w.id}
                className={`group flex items-center gap-1.5 rounded-lg p-1 transition-colors ${
                  isActive ? 'bg-[#e4e7fb]/70' : 'hover:bg-slate-50'
                }`}
              >
                <span
                  aria-hidden
                  className="h-6 w-8 shrink-0 rounded border border-black/15"
                  style={previewStyle(w.theme, w.pattern)}
                />
                {isRenaming ? (
                  <input
                    autoFocus
                    value={draft}
                    aria-label="화이트보드 이름"
                    onChange={(e) => setDraft(e.target.value)}
                    onBlur={commitRename}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        commitRename();
                      } else if (e.key === 'Escape') {
                        e.preventDefault();
                        e.stopPropagation();
                        setRenamingId(null);
                      }
                    }}
                    className="h-7 min-w-0 flex-1 select-text rounded border border-[#5b6abf] bg-white px-1.5 text-xs text-slate-800 outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => selectWhiteboard(w.id)}
                    onDoubleClick={() => startRename(w.id, w.name)}
                    className={`min-w-0 flex-1 truncate text-left text-xs ${
                      isActive ? 'font-semibold text-[#4453ad]' : 'text-slate-700'
                    }`}
                  >
                    {w.name}
                  </button>
                )}
                {isRenaming ? (
                  <button
                    type="button"
                    aria-label="이름 저장"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={commitRename}
                    className="grid h-7 w-7 shrink-0 place-items-center rounded text-[#4453ad] hover:bg-white"
                  >
                    <Check size={13} />
                  </button>
                ) : isConfirming ? (
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmId(null);
                      deleteWhiteboard(w.id);
                    }}
                    onBlur={() => setConfirmId(null)}
                    className="h-7 shrink-0 rounded bg-red-600 px-2 text-[11px] font-medium text-white hover:bg-red-700"
                  >
                    삭제?
                  </button>
                ) : (
                  <div className="flex shrink-0 items-center opacity-70 group-hover:opacity-100">
                    <button
                      type="button"
                      title="이름 바꾸기"
                      aria-label={`${w.name} 이름 바꾸기`}
                      onClick={() => startRename(w.id, w.name)}
                      className="grid h-7 w-7 place-items-center rounded text-slate-500 hover:bg-slate-200/70 hover:text-slate-700"
                    >
                      <Pencil size={13} />
                    </button>
                    <button
                      type="button"
                      title="삭제"
                      aria-label={`${w.name} 삭제`}
                      onClick={() => setConfirmId(w.id)}
                      className="grid h-7 w-7 place-items-center rounded text-slate-500 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
        <kbd className="rounded bg-slate-100 px-1 py-0.5 font-sans text-slate-600">W</kbd> 키로
        오버레이와 최근 보드를 바로 전환해요.
      </p>
    </div>
  );
}
