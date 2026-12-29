import { X } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { native } from './native';
import { showToast, useStore } from './store';

const MODIFIERS = ['Control', 'Alt', 'Shift', 'Meta'];
/** 설정창 안에서 버튼을 옮겨 다니고 누르는 키 */
const NAVIGATION = ['Tab', 'Enter', 'NumpadEnter', 'Space'];

export const shortcutLabel = (s: string) =>
  s.replace(/Key(?=[A-Z]$)|Digit(?=\d$)/, '').replace('Super', 'Win').split('+').join(' + ');

/** 눌린 키를 전역 단축키 문자열로 바꾼다. 일반 입력을 막는 조합은 null. */
function toShortcut(e: KeyboardEvent): string | null {
  if (MODIFIERS.includes(e.key)) return null;
  const strong = e.ctrlKey || e.altKey || e.metaKey;
  if (!strong && !/^F\d+$/.test(e.code)) return null;
  return [
    e.ctrlKey && 'Ctrl',
    e.altKey && 'Alt',
    e.shiftKey && 'Shift',
    e.metaKey && 'Super',
    e.code,
  ]
    .filter(Boolean)
    .join('+');
}

const close = () => useStore.setState({ settingsPanel: false });

function Action(props: { onClick: () => void; disabled?: boolean; children: ReactNode }) {
  return (
    <button
      type="button"
      disabled={props.disabled}
      onClick={props.onClick}
      className="h-9 shrink-0 rounded-lg border border-slate-200 px-3 text-sm text-slate-700 hover:bg-slate-100 disabled:opacity-50"
    >
      {props.children}
    </button>
  );
}

function Section(props: { title: string; error: string; children: ReactNode }) {
  return (
    <section className="mt-5">
      <h3 className="mb-2 text-sm font-medium text-slate-600">{props.title}</h3>
      {props.children}
      {props.error && (
        <p role="alert" className="mt-2 break-words text-sm text-red-700">
          {props.error}
        </p>
      )}
    </section>
  );
}

function ShortcutSetting() {
  const current = useStore((s) => s.shortcut);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!recording) return;
    const onKey = async (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') return setRecording(false);
      const shortcut = toShortcut(e);
      if (!shortcut) return;
      try {
        await native.setShortcut(shortcut);
        useStore.setState({ shortcut });
        setRecording(false);
        setError('');
        showToast(`단축키를 ${shortcutLabel(shortcut)}(으)로 바꿨어요`);
      } catch (err) {
        setError(String(err));
      }
    };
    // document가 window보다 늦게 받으므로, 설정창의 공통 처리기는 녹화 중인지 표시로 구분한다.
    document.addEventListener('keydown', onKey, true);
    return () => document.removeEventListener('keydown', onKey, true);
  }, [recording]);

  return (
    <Section title="판서 단축키" error={error}>
      <div className="flex items-center gap-2" data-recording={recording || undefined}>
        <p
          className={`flex h-9 min-w-0 flex-1 items-center rounded-lg px-3 text-sm font-semibold ${
            recording ? 'bg-[#e4e7fb] text-[#4453ad]' : 'bg-slate-100'
          }`}
        >
          {recording ? '새 단축키를 누르세요…' : shortcutLabel(current)}
        </p>
        <Action
          onClick={() => {
            setError('');
            setRecording(!recording);
          }}
        >
          {recording ? '취소' : '변경'}
        </Action>
      </div>
      {recording && (
        <p className="mt-2 text-xs text-slate-500">
          Ctrl, Alt, Win 중 하나를 포함하거나 F키를 쓸 수 있어요.
        </p>
      )}
    </Section>
  );
}

function SaveDirSetting() {
  const saveDir = useStore((s) => s.saveDir);
  const defaultSaveDir = useStore((s) => s.defaultSaveDir);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const path = saveDir ?? defaultSaveDir;

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (err) {
      setError(String(err));
    } finally {
      setBusy(false);
    }
  };
  const choose = () =>
    run(async () => {
      const dir = await native.chooseSaveDir();
      if (!dir) return;
      useStore.setState({ saveDir: dir });
      showToast('사진 저장 폴더를 바꿨어요');
    });
  const reset = () =>
    run(async () => {
      await native.resetSaveDir();
      useStore.setState({ saveDir: null });
      showToast('기본 폴더에 저장해요');
    });

  return (
    <Section title="사진 저장 폴더" error={error}>
      <p className="select-text break-all rounded-lg bg-slate-100 px-3 py-2 text-sm">{path || '사진\\DeskDraw'}</p>
      <div className="mt-2 flex gap-2">
        <Action disabled={busy} onClick={choose}>
          폴더 변경
        </Action>
        <Action disabled={busy} onClick={() => run(native.openSaveDir)}>
          폴더 열기
        </Action>
        {saveDir && (
          <Action disabled={busy} onClick={reset}>
            기본 폴더로
          </Action>
        )}
      </div>
    </Section>
  );
}

export function SettingsPanel() {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialog.current!.focus();
    // 설정창이 열린 동안 키 입력이 도구 단축키로 가지 않게 한다.
    const onKey = (e: KeyboardEvent) => {
      if (dialog.current?.querySelector('[data-recording]')) return;
      if (!NAVIGATION.includes(e.code) && !(e.ctrlKey && e.code === 'KeyC')) e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') close();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, []);

  return (
    <div
      className="absolute inset-0 grid place-items-center"
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div
        ref={dialog}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="설정"
        className="w-[420px] max-w-[90vw] rounded-2xl border border-slate-200 bg-white p-6 text-slate-800 shadow-xl outline-none"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">설정</h2>
          <button
            type="button"
            title="닫기 (Esc)"
            aria-label="닫기"
            onClick={close}
            className="grid h-8 w-8 place-items-center rounded-lg text-slate-500 hover:bg-slate-100"
          >
            <X size={18} />
          </button>
        </div>
        <ShortcutSetting />
        <SaveDirSetting />
      </div>
    </div>
  );
}
