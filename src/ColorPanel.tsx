import { Pipette } from 'lucide-react';
import { type ReactNode, useRef, useState } from 'react';
import { startColorPicker } from './export';
import { colorName, FAMILIES, familyOf, luminance, shadeOf } from './palette';
import { currentColor, currentShade, pinColor, resetPins, setColor, useStore } from './store';

/** 빠른 선택 칸으로 끌고 있는 색. `slot`은 포인터 아래의 칸 */
export interface PinDrag {
  color: string;
  x: number;
  y: number;
  slot: number | null;
}
type OnPinDrag = (drag: PinDrag | null) => void;

const DRAG_START = 5;

function slotAt(x: number, y: number) {
  const pin = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-pin]');
  return pin ? Number(pin.dataset.pin) : null;
}

/** 누르면 색을 고르고, 도크의 빠른 선택 칸으로 끌면 고정하는 견본 */
function Swatch(props: {
  color: string;
  label: string;
  active: boolean;
  hint?: string;
  className?: string;
  onPinDrag: OnPinDrag;
}) {
  const { color, onPinDrag } = props;
  const from = useRef<{ x: number; y: number } | null>(null);
  const dragged = useRef(false);
  const end = () => {
    from.current = null;
    onPinDrag(null);
  };
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        from.current = { x: e.clientX, y: e.clientY };
        dragged.current = false;
      }}
      onPointerMove={(e) => {
        if (!from.current) return;
        const { clientX: x, clientY: y } = e;
        dragged.current ||= Math.hypot(x - from.current.x, y - from.current.y) > DRAG_START;
        if (dragged.current) onPinDrag({ color, x, y, slot: slotAt(x, y) });
      }}
      onPointerUp={(e) => {
        const slot = dragged.current ? slotAt(e.clientX, e.clientY) : null;
        if (from.current && slot !== null) pinColor(slot, color);
        end();
      }}
      onPointerCancel={end}
      onClick={(e) => {
        // 끌기를 마칠 때 따라오는 click은 무시한다. 키보드로 누른 click은 detail이 0이다.
        if (e.detail === 0 || !dragged.current) setColor(color);
      }}
      className={`relative touch-none rounded-lg border border-black/10 transition-shadow ${
        props.active ? 'ring-2 ring-[#5b6abf] ring-offset-1' : 'hover:ring-2 hover:ring-slate-300'
      } ${props.className ?? 'h-9 w-9'}`}
      style={{ background: color }}
    >
      {props.hint && (
        <span
          aria-hidden
          className={`absolute bottom-0.5 right-1 text-[10px] leading-none ${
            luminance(color) > 0.4 ? 'text-black/60' : 'text-white/90'
          }`}
        >
          {props.hint}
        </span>
      )}
    </button>
  );
}

function HexField({ color, onPinDrag }: { color: string; onPinDrag: OnPinDrag }) {
  const [draft, setDraft] = useState<string | null>(null);
  const back = useRef<HTMLElement | null>(null);

  const change = (value: string) => {
    const hex = value.replace(/[^0-9a-f]/gi, '').slice(0, 6).toLowerCase();
    setDraft(hex);
    if (hex.length === 6) setColor(`#${hex}`);
  };
  const finish = () => {
    if (draft?.length === 3) setColor(`#${[...draft].map((c) => c + c).join('')}`);
    setDraft(null);
    // 글을 쓰던 중이었다면 이어서 쓸 수 있게 한다.
    if (back.current?.isConnected) back.current.focus();
    back.current = null;
  };

  return (
    <div className="flex h-10 items-center gap-2 rounded-lg border border-slate-200 pl-1.5 pr-1 focus-within:border-[#5b6abf]">
      <Swatch
        color={color}
        label={`현재 색 ${color}`}
        active={false}
        className="h-7 w-7 shrink-0"
        onPinDrag={onPinDrag}
      />
      <span className="text-sm text-slate-500">#</span>
      <input
        value={draft ?? color.slice(1)}
        aria-label="Hex 코드"
        spellCheck={false}
        autoComplete="off"
        onFocus={(e) => {
          back.current = e.relatedTarget instanceof HTMLTextAreaElement ? e.relatedTarget : null;
          e.target.select();
        }}
        onChange={(e) => change(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter') return;
          e.preventDefault(); // 포커스를 돌려받은 글상자에 줄바꿈이 들어가지 않게 한다.
          e.currentTarget.blur();
        }}
        onBlur={finish}
        className="w-full min-w-0 select-text bg-transparent text-sm text-slate-800 outline-none"
      />
      <span className="h-5 w-px shrink-0 bg-slate-200" />
      <button
        type="button"
        title="스포이드 · 화면에서 색 고르기"
        aria-label="스포이드"
        onClick={startColorPicker}
        className="grid h-8 w-8 shrink-0 place-items-center rounded-md text-slate-700 hover:bg-slate-100"
      >
        <Pipette size={16} />
      </button>
    </div>
  );
}

const Heading = ({ children }: { children: ReactNode }) => (
  <h3 className="mb-1.5 mt-3 text-xs font-medium text-slate-600 first:mt-0">{children}</h3>
);

export function ColorPanel(props: { maxHeight: number; onPinDrag: OnPinDrag }) {
  const s = useStore();
  const { onPinDrag } = props;
  const color = currentColor(s);
  const family = familyOf(color);
  const shade = currentShade(s);
  // 글을 쓰는 중에는 글자 키가 입력으로 가므로 단축키를 보여주지 않는다.
  const hints = !s.editing;

  return (
    <div
      role="group"
      aria-label="색상 선택"
      className="mr-5 w-max self-end overflow-y-auto rounded-xl border border-slate-200 bg-white p-3 shadow-lg"
      style={{ maxHeight: props.maxHeight }}
    >
      <Heading>색상</Heading>
      <div className="grid grid-cols-5 gap-1.5">
        {FAMILIES.map((f) => {
          const c = shadeOf(f.shades, shade);
          const key = f.code.slice(3);
          return (
            <Swatch
              key={f.name}
              color={c}
              label={hints ? `${f.name} (${key})` : f.name}
              hint={hints ? key.toLowerCase() : undefined}
              active={f === family}
              onPinDrag={onPinDrag}
            />
          );
        })}
      </div>
      <Heading>색조</Heading>
      <div className="grid h-9 grid-cols-5 gap-1.5">
        {family && family.shades.length > 1 ? (
          family.shades.map((c, i) => (
            <Swatch
              key={i}
              color={c}
              label={hints ? `${colorName(c)} (Shift+${i + 1})` : colorName(c)}
              hint={hints ? `⇧${i + 1}` : undefined}
              active={c === color}
              onPinDrag={onPinDrag}
            />
          ))
        ) : (
          <p className="col-span-5 self-center text-xs text-slate-500">이 색에는 색조가 없어요</p>
        )}
      </div>
      <Heading>Hex 코드</Heading>
      <div className="w-[204px]">
        <HexField color={color} onPinDrag={onPinDrag} />
        <p className="mt-3 break-keep text-xs leading-relaxed text-slate-500">
          색을 도크의 동그란 칸으로 끌면 고정돼요 ·{' '}
          <button type="button" onClick={resetPins} className="text-[#4453ad] hover:underline">
            초기화
          </button>
        </p>
      </div>
    </div>
  );
}
