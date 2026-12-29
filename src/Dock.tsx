import {
  ArrowUpRight,
  Camera,
  Circle,
  Eraser,
  GripVertical,
  Highlighter,
  type LucideIcon,
  Minus,
  MousePointer2,
  MousePointerClick,
  Pencil,
  Presentation,
  Settings,
  Square,
  Trash2,
  Type,
  Wand2,
} from 'lucide-react';
import { createPortal } from 'react-dom';
import { type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { BoardPanel } from './BoardPanel';
import { ColorPanel, type PinDrag } from './ColorPanel';
import { copyTransparentPng, saveScreenshot, saveWhiteboardPng } from './export';
import { native } from './native';
import { colorName, FONT_SIZES } from './palette';
import {
  activeWhiteboardOf,
  clearAll,
  closeColorPanel,
  currentColor,
  elementsOf,
  openSettings,
  pinsOf,
  setColor,
  setTextStyle,
  setTool,
  setWeight,
  useStore,
} from './store';
import type { BackgroundStyle, El, ShapeType, TextElement, Tool } from './types';

const SHAPES: { type: ShapeType; icon: LucideIcon; label: string }[] = [
  { type: 'arrow', icon: ArrowUpRight, label: '화살표 (A)' },
  { type: 'line', icon: Minus, label: '직선 (L)' },
  { type: 'rect', icon: Square, label: '사각형 (R)' },
  { type: 'ellipse', icon: Circle, label: '타원 (O)' },
];

const BACKGROUNDS: { type: BackgroundStyle; label: string; className: string }[] = [
  { type: 'none', label: '배경 없음 (외곽선)', className: 'border border-dashed border-slate-400' },
  { type: 'light-card', label: '밝은 카드', className: 'border border-slate-300 bg-white' },
  { type: 'dark-card', label: '어두운 카드', className: 'bg-slate-800 text-white' },
];

function Button(props: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      title={props.label}
      aria-label={props.label}
      aria-pressed={props.active}
      onClick={props.onClick}
      className={`grid h-9 min-w-9 place-items-center rounded-lg px-1.5 transition-colors ${
        props.active ? 'bg-[#e4e7fb] text-[#4453ad]' : 'text-slate-700 hover:bg-slate-100'
      }`}
    >
      {props.children}
    </button>
  );
}

const Divider = () => <span className="mx-1 h-5 w-px shrink-0 bg-slate-200" />;

function WeightOptions({ current }: { current: number }) {
  return ['가늘게', '보통', '굵게'].map((label, i) => (
    <Button key={label} label={label} active={current === i} onClick={() => setWeight(i)}>
      <span className="w-5 rounded-full bg-current" style={{ height: 2 + i * 2.5 }} />
    </Button>
  ));
}

function TextOptions({ el }: { el?: TextElement }) {
  const s = useStore();
  const size = el ? FONT_SIZES.indexOf(el.fontSize) : s.size;
  const family = el?.fontFamily ?? s.fontFamily;
  const background = el?.backgroundStyle ?? s.background;
  return (
    <>
      {['S', 'M', 'L'].map((label, i) => (
        <Button
          key={label}
          label={`글씨 크기 ${label}`}
          active={size === i}
          onClick={() => setTextStyle({ size: i })}
        >
          <span className="text-sm font-semibold">{label}</span>
        </Button>
      ))}
      <Divider />
      <Button
        label="고딕"
        active={family === 'sans'}
        onClick={() => setTextStyle({ fontFamily: 'sans' })}
      >
        <span className="text-sm font-semibold">고딕</span>
      </Button>
      <Button
        label="손글씨"
        active={family === 'hand'}
        onClick={() => setTextStyle({ fontFamily: 'hand' })}
      >
        <span className="text-xl leading-none" style={{ fontFamily: 'Nanum Pen Script' }}>
          손글씨
        </span>
      </Button>
      <Divider />
      {BACKGROUNDS.map((b) => (
        <Button
          key={b.type}
          label={b.label}
          active={background === b.type}
          onClick={() => setTextStyle({ background: b.type })}
        >
          <span className={`grid h-6 w-7 place-items-center rounded-md text-xs font-bold ${b.className}`}>
            가
          </span>
        </Button>
      ))}
    </>
  );
}

function Options() {
  const s = useStore();
  if (s.exportMenu) {
    const wb = activeWhiteboardOf(s);
    const item = 'h-9 whitespace-nowrap rounded-lg px-3 text-sm text-slate-700 hover:bg-slate-100';
    return (
      <>
        <button type="button" className={item} onClick={copyTransparentPng}>
          투명 PNG 복사
        </button>
        {wb ? (
          <button type="button" className={item} onClick={saveWhiteboardPng}>
            배경 포함 PNG 저장
          </button>
        ) : (
          <button type="button" className={item} onClick={saveScreenshot}>
            화면과 함께 저장
          </button>
        )}
      </>
    );
  }
  if (s.editing || s.tool === 'text') return <TextOptions el={s.editing?.el} />;
  if (s.tool === 'pen' || s.tool === 'highlighter' || s.tool === 'laser')
    return <WeightOptions current={s.weight} />;
  if (s.tool === 'shape')
    return (
      <>
        {SHAPES.map(({ type, icon: Icon, label }) => (
          <Button
            key={type}
            label={label}
            active={s.shape === type}
            onClick={() => useStore.setState({ shape: type })}
          >
            <Icon size={18} />
          </Button>
        ))}
        <Divider />
        <WeightOptions current={s.weight} />
      </>
    );
  const selected: El[] = elementsOf(s).filter((e) => s.selection.includes(e.id));
  const text = selected.find((e): e is TextElement => e.type === 'text');
  if (text) return <TextOptions el={text} />;
  if (selected.length) return <WeightOptions current={s.weight} />;
  return null;
}

export function Dock() {
  const s = useStore();
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef<{ dx: number; dy: number } | null>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const [pinDrag, setPinDrag] = useState<PinDrag | null>(null);
  const color = currentColor(s);
  const activeBoard = activeWhiteboardOf(s);
  const shapeIcon = SHAPES.find((x) => x.type === s.shape)!.icon;

  const tools: { tool: Tool; icon: LucideIcon; label: string }[] = [
    { tool: 'select', icon: MousePointer2, label: '선택 / 이동 (V)' },
    { tool: 'text', icon: Type, label: '텍스트 (T)' },
    { tool: 'pen', icon: Pencil, label: '펜 (P)' },
    { tool: 'highlighter', icon: Highlighter, label: '형광펜 (H)' },
    { tool: 'shape', icon: shapeIcon, label: '화살표 / 도형 (S)' },
    { tool: 'eraser', icon: Eraser, label: '지우개 (E)' },
    { tool: 'laser', icon: Wand2, label: '레이저 포인터 (K)' },
  ];

  // 저장된 비율을 현재 화면 좌표로 바꾸고 화면 안으로 제한한다.
  useLayoutEffect(() => {
    const place = () => {
      const { width, height } = ref.current!.getBoundingClientRect();
      const [vw, vh] = [window.innerWidth, window.innerHeight];
      const cx = s.dock ? s.dock.x * vw : vw / 2;
      const cy = s.dock ? s.dock.y * vh : vh - 84;
      setPos({
        x: Math.round(Math.max(8, Math.min(cx - width / 2, vw - width - 8))),
        y: Math.round(Math.max(8, Math.min(cy - height / 2, vh - height - 8))),
      });
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [s.dock]);

  const onGripMove = (e: React.PointerEvent) => {
    if (!drag.current) return;
    const { width, height } = ref.current!.getBoundingClientRect();
    useStore.setState({
      dock: {
        x: (e.clientX - drag.current.dx + width / 2) / window.innerWidth,
        y: (e.clientY - drag.current.dy + height / 2) / window.innerHeight,
      },
    });
  };

  const panel = 'flex items-center gap-0.5 rounded-xl border border-slate-200 bg-white p-1 shadow-lg';
  // 색상/화이트보드 패널은 높아서 위가 모자라면 더 넓은 쪽으로 연다.
  const room = pos && { above: pos.y - 16, below: window.innerHeight - pos.y - 46 - 16 };
  const tallPanel = s.colorPanel || s.boardPanel;
  const below = !!room && room.above < (tallPanel ? 430 : 48) && room.below > room.above;

  return (
    <div
      ref={ref}
      // 버튼을 눌러도 편집 중인 글상자의 포커스(한글 조합)를 유지한다.
      onMouseDown={(e) => {
        if (e.target instanceof HTMLInputElement) return;
        e.preventDefault();
        if (document.activeElement instanceof HTMLInputElement) document.activeElement.blur();
      }}
      className="absolute left-0 top-0"
      style={{
        transform: pos ? `translate(${pos.x}px, ${pos.y}px)` : undefined,
        visibility: pos ? 'visible' : 'hidden',
      }}
    >
      <div
        className={`pointer-events-none absolute inset-x-0 flex items-center gap-2 *:pointer-events-auto ${
          below ? 'top-full mt-2 flex-col-reverse' : 'bottom-full mb-2 flex-col'
        }`}
      >
        {s.colorPanel && (
          <ColorPanel
            maxHeight={Math.max(room?.above ?? 0, room?.below ?? 0) - 54}
            onPinDrag={setPinDrag}
          />
        )}
        {s.boardPanel && (
          <div className="self-end">
            <BoardPanel maxHeight={Math.max(room?.above ?? 0, room?.below ?? 0) - 54} />
          </div>
        )}
        <div className={`w-max empty:hidden ${panel}`}>
          <Options />
        </div>
      </div>
      <div role="toolbar" aria-label="판서 도구" className={panel}>
        <div
          title="드래그해서 이동 · 더블클릭하면 제자리로"
          className="grid h-9 w-5 cursor-grab touch-none place-items-center text-slate-300 active:cursor-grabbing"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { dx: e.clientX - pos!.x, dy: e.clientY - pos!.y };
          }}
          onPointerMove={onGripMove}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
          onDoubleClick={() => useStore.setState({ dock: null })}
        >
          <GripVertical size={16} />
        </div>
        {tools.map(({ tool, icon: Icon, label }) => (
          <Button key={tool} label={label} active={s.tool === tool} onClick={() => setTool(tool)}>
            <Icon size={18} />
          </Button>
        ))}
        <Divider />
        {pinsOf(s).map((pin, i) => (
          <button
            key={i}
            type="button"
            data-pin={i}
            title={colorName(pin)}
            aria-label={colorName(pin)}
            aria-pressed={color === pin}
            onClick={() => setColor(pin)}
            className="grid h-9 w-7 place-items-center"
          >
            <span
              className={`h-5 w-5 rounded-full border border-black/15 transition-shadow ${
                pinDrag
                  ? pinDrag.slot === i
                    ? 'scale-125 ring-2 ring-[#5b6abf] ring-offset-2'
                    : 'outline-1 outline-dashed outline-[#5b6abf] outline-offset-2'
                  : color === pin
                    ? 'ring-2 ring-[#5b6abf] ring-offset-2'
                    : 'hover:ring-2 hover:ring-slate-200'
              }`}
              style={{ background: pin }}
            />
          </button>
        ))}
        <Button
          label={`다른 색상 (C) · 현재 ${colorName(color)}`}
          active={s.colorPanel}
          onClick={() =>
            s.colorPanel
              ? closeColorPanel()
              : useStore.setState({ colorPanel: true, exportMenu: false, boardPanel: false })
          }
        >
          <span
            className="h-6 w-6 rounded-md border border-black/15"
            style={{ background: color }}
          />
        </Button>
        <Divider />
        <Button
          label={activeBoard ? `화이트보드 · ${activeBoard.name} (W)` : '화이트보드 (W)'}
          active={s.boardPanel || !!activeBoard}
          onClick={() => {
            closeColorPanel();
            useStore.setState({ boardPanel: !s.boardPanel, exportMenu: false });
          }}
        >
          <Presentation size={18} />
        </Button>
        <Button
          label="이미지로 내보내기"
          active={s.exportMenu}
          onClick={() => {
            closeColorPanel();
            useStore.setState({ exportMenu: !s.exportMenu, boardPanel: false });
          }}
        >
          <Camera size={18} />
        </Button>
        <Button label="전체 지우기 (Ctrl+Shift+C)" onClick={clearAll}>
          <Trash2 size={18} />
        </Button>
        <Button label="설정" active={s.settingsPanel} onClick={openSettings}>
          <Settings size={18} />
        </Button>
        <Button label="투과 모드로 돌아가기 (Esc)" onClick={() => native.exitAnnotate()}>
          <MousePointerClick size={18} />
        </Button>
      </div>
      {pinDrag &&
        createPortal(
          <span
            className="pointer-events-none fixed h-8 w-8 -translate-x-1/2 -translate-y-1/2 rounded-lg border-2 border-white shadow-lg"
            style={{ left: pinDrag.x, top: pinDrag.y, background: pinDrag.color }}
          />,
          document.body,
        )}
    </div>
  );
}
