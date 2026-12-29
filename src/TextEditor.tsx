import { useLayoutEffect, useRef } from 'react';
import { CARD, textHalo } from './palette';
import { haloWidth, textColor } from './render';
import { activeWhiteboardOf, finishText, registerTextFlusher, useStore } from './store';
import {
  cardPadding,
  fontFamily,
  fontPx,
  fontWeight,
  keepOnScreen,
  LINE_HEIGHT,
  measureText,
} from './text';
import type { TextElement } from './types';

/**
 * 비제어 textarea. 한글 조합 중에 React가 value를 다시 쓰면 조합이 끊기므로
 * 값은 DOM에만 두고, 확정할 때 한 번 읽는다.
 */
export function TextEditor({ el }: { el: TextElement }) {
  const box = useRef<HTMLDivElement>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(el);
  latest.current = el;
  const pad = cardPadding(el);

  const place = () => {
    const current = latest.current;
    const p = cardPadding(current);
    const size = measureText(area.current!.value, current);
    const w = Math.max(size.width, 2);
    const pos = keepOnScreen({
      x: current.x - p.x,
      y: current.y - p.y,
      w: w + p.x * 2,
      h: size.height + p.y * 2,
    });
    area.current!.style.width = `${w + fontPx(current)}px`; // 조합 중 글자가 잘리지 않을 여유
    area.current!.style.height = `${size.height}px`;
    box.current!.style.width = `${w + p.x * 2}px`;
    box.current!.style.height = `${size.height + p.y * 2}px`;
    box.current!.style.transform = `translate(${pos.x}px, ${pos.y}px)`;
    return { x: pos.x + p.x, y: pos.y + p.y };
  };

  useLayoutEffect(() => {
    const node = area.current!;
    node.value = latest.current.text;
    node.focus();
    node.setSelectionRange(node.value.length, node.value.length);
    registerTextFlusher(() => {
      registerTextFlusher(null);
      const pos = place();
      const text = node.value; // 조합 중인 글자도 포함된다.
      node.blur();
      finishText({ ...latest.current, ...pos }, text);
    });
    return () => registerTextFlusher(null);
  }, []);

  useLayoutEffect(() => {
    place();
  });

  const boardTheme = useStore((s) => activeWhiteboardOf(s)?.theme);
  const card = el.backgroundStyle;
  const halo = textHalo(el.color, card, boardTheme);
  return (
    <div
      ref={box}
      className="absolute left-0 top-0 outline-1 outline-dashed outline-[#5b6abf]/70 outline-offset-2"
      style={{
        background: card === 'none' ? undefined : CARD[card],
        borderRadius: el.fontSize * 0.4,
      }}
    >
      <textarea
        ref={area}
        rows={1}
        spellCheck={false}
        autoComplete="off"
        aria-label="텍스트 입력"
        onInput={place}
        className="absolute m-0 block resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 outline-none"
        style={{
          left: pad.x,
          top: pad.y,
          fontFamily: fontFamily(el),
          fontSize: fontPx(el),
          fontWeight: fontWeight(el),
          lineHeight: LINE_HEIGHT,
          color: textColor(el),
          caretColor: textColor(el),
          paintOrder: 'stroke fill',
          WebkitTextStroke: halo ? `${haloWidth(el)}px ${halo}` : undefined,
        }}
      />
    </div>
  );
}
