'use client';

import { ReactNode, useEffect, useId, useRef } from 'react';
import { AlertCircle, Minus, Plus, X } from 'lucide-react';
import { useI18n } from '../../lib/i18n';
import { Spinner } from '../../lib/useBusy';

type Tone = 'primary' | 'plain' | 'danger';

const TONES: Record<Tone, string> = {
  primary:
    'bg-brand-900 hover:bg-brand-800 text-white border border-brand-900',
  plain: 'bg-white hover:bg-zinc-50 text-zinc-800 border border-zinc-300',
  danger: 'bg-white hover:bg-red-50 text-red-800 border border-red-300',
};

export const iconButton =
  'min-w-[40px] min-h-[40px] px-2.5 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 inline-flex items-center justify-center gap-1.5 transition-colors shadow-2xs disabled:opacity-50';

/** One of a few choices, as a row of buttons. */
export function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className="flex gap-1 p-1 rounded-xl bg-zinc-100 overflow-x-auto no-scrollbar max-w-full"
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-h-[38px] px-3 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors ${
            o.value === value
              ? 'bg-white text-zinc-950 shadow-xs'
              : 'text-zinc-600 hover:text-zinc-950'
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Button({
  tone = 'primary',
  busy = false,
  disabled,
  onClick,
  type = 'button',
  className = '',
  children,
}: {
  tone?: Tone;
  busy?: boolean;
  disabled?: boolean;
  onClick?: () => void;
  type?: 'button' | 'submit';
  className?: string;
  children: ReactNode;
}) {
  return (
    <button
      type={type}
      disabled={disabled || busy}
      aria-busy={busy}
      onClick={onClick}
      className={`min-h-[48px] px-4 py-2 rounded-xl text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-800 focus-visible:ring-offset-2 ${TONES[tone]} ${className}`}
    >
      {busy && <Spinner />}
      {children}
    </button>
  );
}

export function Problem({ children }: { children?: ReactNode }) {
  if (!children) return null;
  return (
    <div
      role="alert"
      className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-900 text-sm flex items-start gap-2"
    >
      <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-700" />
      <span>{children}</span>
    </div>
  );
}

export function Empty({ children }: { children: ReactNode }) {
  return (
    <p className="rounded-xl border border-dashed border-zinc-300 bg-white/60 px-4 py-8 text-center text-sm text-zinc-600">
      {children}
    </p>
  );
}

export function TextField({
  label,
  value,
  onChange,
  required,
  type = 'text',
  hint,
  maxLength,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  type?: 'text' | 'tel';
  hint?: string;
  maxLength?: number;
}) {
  return (
    <label className="block">
      <span className="text-xs font-medium text-zinc-600">{label}</span>
      <input
        type={type}
        inputMode={type === 'tel' ? 'tel' : undefined}
        autoComplete="off"
        required={required}
        maxLength={maxLength}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1.5 w-full min-h-[48px] rounded-xl border border-zinc-300 bg-white px-4 text-base text-zinc-950 focus:outline-none focus:border-brand-800 focus:ring-2 focus:ring-brand-800/20"
      />
      {hint && <span className="block mt-1 text-xs text-zinc-500">{hint}</span>}
    </label>
  );
}

export function Stepper({
  label,
  value,
  onChange,
  min = 1,
  max = 50,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number;
  max?: number;
}) {
  const { t } = useI18n();
  const step =
    'w-12 h-12 rounded-xl border border-zinc-300 bg-white hover:bg-zinc-50 disabled:opacity-40 flex items-center justify-center text-zinc-800';
  return (
    <div role="group" aria-label={label}>
      <p className="text-xs font-medium text-zinc-600">{label}</p>
      <div className="mt-1.5 flex items-center gap-3">
        <button
          type="button"
          aria-label={t('Fewer')}
          disabled={value <= min}
          onClick={() => onChange(value - 1)}
          className={step}
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-10 text-center text-2xl font-bold tabular-nums text-zinc-950">
          {value}
        </span>
        <button
          type="button"
          aria-label={t('More')}
          disabled={value >= max}
          onClick={() => onChange(value + 1)}
          className={step}
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

export function Modal({
  title,
  subtitle,
  onClose,
  footer,
  wide = false,
  children,
}: {
  title: string;
  subtitle?: string;
  onClose: () => void;
  footer?: ReactNode;
  wide?: boolean;
  children: ReactNode;
}) {
  const { t } = useI18n();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close.current();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      before?.focus?.();
    };
  }, []);
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={id}
      className="fixed inset-0 z-50 bg-zinc-950/40 flex items-end sm:items-center justify-center sm:p-4"
    >
      <div
        ref={box}
        tabIndex={-1}
        className={`pos-sheet bg-white rounded-t-2xl sm:rounded-2xl w-full max-h-[92dvh] flex flex-col overflow-hidden shadow-xl focus:outline-none ${
          wide ? 'max-w-[1200px]' : 'max-w-lg'
        }`}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-zinc-200">
          <div className="min-w-0">
            <h2 id={id} className="text-lg font-bold text-zinc-950">
              {title}
            </h2>
            {subtitle && (
              <p className="text-sm text-zinc-600 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Close')}
            className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-zinc-100 flex items-center justify-center text-zinc-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 sm:px-6 py-5 space-y-5">
          {children}
        </div>
        {footer && (
          <div className="px-5 sm:px-6 py-4 border-t border-zinc-200 flex gap-3 [&>*]:flex-1">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
