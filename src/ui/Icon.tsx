import { useEffect, useState } from 'react';
import type { ButtonHTMLAttributes, FocusEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import materialSymbols from './material-symbols.json';
// 再生用の単純な幾何アイコンはアプリ独自のSVG。
const playbackPaths = {
  quiz: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm-1 15h2v2h-2zm1-12a4 4 0 0 1 2 7c-1 .6-1 1-1 3h-2c0-3 .3-3.5 2-4.7A2 2 0 1 0 10 8H8a4 4 0 0 1 4-3Z',
  me: 'm12 2 3 6 7 1-5 5 1 7-6-3-6 3 1-7-5-5 7-1z',
  play: 'M8 5v14l11-7z',
  pause: 'M6 5h4v14H6zM14 5h4v14h-4z',
  stop: 'M5 5h14v14H5z',
  previous: 'M5 5h2v14H5zM18 5v14L8 12z',
  next: 'M17 5h2v14h-2zM6 5l10 7-10 7z',
  repeat:
    'M7 5h10V2l5 4-5 4V7H7v4H5V7a2 2 0 0 1 2-2Zm10 14H7v3l-5-4 5-4v3h10v-4h2v4a2 2 0 0 1-2 2Z',
  ghost:
    'M12 2a7 7 0 0 0-7 7v13l4-3 3 3 3-3 4 3V9a7 7 0 0 0-7-7Zm-3 7h2v3H9zm4 0h2v3h-2z',
  present: 'M2 3h20v14h-9v3h4v2H7v-2h4v-3H2zm2 2v10h16V5z',
  // ステップの並べ替え・削除。取り消し／やり直し・ゴミ箱と見分けられる形にする。
  stepEarlier: 'M13 5h8v14h-8zm2 2v10h4V7zM2 12l6-5v3h3v4H8v3z',
  stepLater: 'M3 5h8v14H3zm2 2v10h4V7zM22 12l-6-5v3h-3v4h3v3z',
  // 音のオン・オフ（スピーカーと音の波／スピーカーと ×）。
  soundOn:
    'M3 9h4l5-4v14l-5-4H3zm12.5-.5a5 5 0 0 1 0 7l-1.4-1.4a3 3 0 0 0 0-4.2zm2.9-2.9a9 9 0 0 1 0 12.8L17 17a7 7 0 0 0 0-9.9z',
  soundOff:
    'M3 9h4l5-4v14l-5-4H3zm12 .4L16.4 8l2.1 2.1L20.6 8 22 9.4l-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1z',
  stepDelete:
    'M5 3h14v18H5zm2 2v14h10V5zm1.6 4.4L10 8l2 2 2-2 1.4 1.4-2 2 2 2L14 14.8l-2-2-2 2-1.4-1.4 2-2z',
};
const symbols = {
  ...materialSymbols,
  ...Object.fromEntries(
    Object.entries(playbackPaths).map(([name, d]) => [
      name,
      { viewBox: '0 0 24 24', paths: [d] },
    ]),
  ),
} as typeof materialSymbols &
  Record<keyof typeof playbackPaths, { viewBox: string; paths: string[] }>;

// ダイアログの自動フォーカスでは説明を出さず、キーボード操作時に表示する。
let keyboardInput = false,
  iconUsers = 0;
const keyboard = () => {
  keyboardInput = true;
};
const pointer = () => {
  keyboardInput = false;
};
export type IconName = keyof typeof symbols;
export function Icon({ name }: { name: IconName }) {
  const icon = symbols[name];
  return (
    <svg
      className="material-symbol"
      viewBox={icon.viewBox}
      aria-hidden="true"
      focusable="false"
    >
      {icon.paths.map((d, i) => (
        <path key={i} d={d} />
      ))}
    </svg>
  );
}
export function IconButton({
  icon,
  label,
  badge,
  className = '',
  type = 'button',
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'children' | 'aria-label'> & {
  icon: IconName;
  label: string;
  badge?: string;
}) {
  useEffect(() => {
    if (iconUsers++ === 0) {
      document.addEventListener('keydown', keyboard, true);
      document.addEventListener('pointerdown', pointer, true);
    }
    return () => {
      if (--iconUsers === 0) {
        document.removeEventListener('keydown', keyboard, true);
        document.removeEventListener('pointerdown', pointer, true);
      }
    };
  }, []);
  const [tip, setTip] = useState<{
    left: number;
    top: number;
    below: boolean;
    host: HTMLElement;
  } | null>(null);
  const show = (element: HTMLElement) => {
    const rect = element.getBoundingClientRect(),
      below = rect.top < 48;
    setTip({
      left: Math.max(
        128,
        Math.min(window.innerWidth - 128, rect.left + rect.width / 2),
      ),
      top: below ? rect.bottom + 8 : rect.top - 8,
      below,
      host: element.closest('dialog') ?? document.body,
    });
  };
  const hover = (event: PointerEvent<HTMLSpanElement>) => {
    if (event.pointerType !== 'touch') show(event.currentTarget);
  };
  const focus = (event: FocusEvent<HTMLSpanElement>) => {
    if (keyboardInput && event.target.matches(':focus-visible'))
      show(event.currentTarget);
  };
  return (
    <span
      className="icon-action"
      onPointerEnter={hover}
      onPointerLeave={() => setTip(null)}
      onBlur={() => setTip(null)}
      onFocus={focus}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') setTip(null);
      }}
    >
      <button
        {...props}
        onClick={(event) => {
          setTip(null);
          props.onClick?.(event);
        }}
        type={type}
        className={'material-icon-button ' + className}
        aria-label={label}
      >
        <Icon name={icon} />
        {badge && (
          <span className="icon-badge" aria-hidden="true">
            {badge}
          </span>
        )}
      </button>
      {tip &&
        createPortal(
          <span
            className={'icon-tooltip' + (tip.below ? ' tooltip-below' : '')}
            style={{ left: tip.left, top: tip.top }}
            role="tooltip"
            aria-hidden="true"
          >
            {label}
          </span>,
          tip.host,
        )}
    </span>
  );
}
