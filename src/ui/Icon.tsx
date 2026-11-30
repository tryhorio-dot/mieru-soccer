import { useEffect, useState } from 'react';
import type { ButtonHTMLAttributes, FocusEvent, PointerEvent } from 'react';
import { createPortal } from 'react-dom';
import symbols from './material-symbols.json';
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
