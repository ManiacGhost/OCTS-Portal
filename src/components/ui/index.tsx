import React from 'react';
import { Loader2 } from 'lucide-react';

/**
 * Tagging360 building blocks: one look for buttons, fields, cards, badges and page headers. Pages use these instead
 * of styling their own, so sizes, weights, colours and corners match everywhere.
 *
 *   sizes   control height 32px (sm) / 36px (md); text 13px; labels 12px; captions 11px (text-2xs)
 *   corners controls rounded-xl (8px), cards rounded-2xl (12px)
 */

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

// ------------------------------------------------------------------------------------------------ Button
type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'link';
type ButtonSize = 'xs' | 'sm' | 'md' | 'icon-xs' | 'icon-sm';

const BTN_BASE =
  'inline-flex items-center justify-center gap-1.5 whitespace-nowrap font-semibold transition-colors disabled:opacity-50 disabled:pointer-events-none';
const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: 'bg-navy-700 text-white hover:bg-navy-800 shadow-sm',
  secondary: 'bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 hover:text-navy-800 shadow-sm',
  ghost: 'text-slate-600 hover:bg-slate-100 hover:text-navy-800',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  link: 'text-navy-700 hover:text-navy-900 hover:underline underline-offset-2',
};
const BTN_SIZE: Record<ButtonSize, string> = {
  xs: 'h-7 px-2 text-2xs rounded-lg',
  sm: 'h-8 px-3 text-xs rounded-lg',
  'icon-xs': 'h-7 w-7 text-2xs rounded-lg',
  'icon-sm': 'h-8 w-8 text-xs rounded-lg',
  md: 'h-9 px-4 text-[13px] rounded-xl',
};

/** The class string of a button, for links styled as buttons. */
export const buttonClass = (variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', extra = '') =>
  cx(BTN_BASE, BTN_VARIANT[variant], variant === 'link' ? 'text-[13px]' : BTN_SIZE[size], extra);

export const Button: React.FC<
  React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: ButtonVariant; size?: ButtonSize; icon?: React.ReactNode; loading?: boolean }
> = ({ variant = 'secondary', size = 'md', icon, loading, className = '', children, type = 'button', disabled, ...rest }) => (
  <button type={type} disabled={disabled || loading} className={buttonClass(variant as ButtonVariant, size as ButtonSize, className)} {...rest}>
    {loading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : icon}
    {children}
  </button>
);

// ------------------------------------------------------------------------------------------------ fields
/** Inputs, selects and textareas share one look. */
export const fieldClass = (invalid = false, extra = '') =>
  cx(
    'w-full bg-white border rounded-xl px-3 py-2 text-[13px] text-slate-900 transition-colors',
    'disabled:bg-slate-50 disabled:text-slate-500',
    invalid ? 'border-red-400 ring-1 ring-red-100' : 'border-slate-300 hover:border-slate-400',
    extra
  );

export const Label: React.FC<React.LabelHTMLAttributes<HTMLLabelElement> & { required?: boolean }> = ({ required, className = '', children, ...rest }) => (
  <label className={cx('block text-xs font-semibold text-slate-700 mb-1', className)} {...rest}>
    {children}
    {required && <span className="text-navy-500"> *</span>}
  </label>
);

/** Label, control, then a hint or an error under it. */
export const Field: React.FC<{ label?: React.ReactNode; htmlFor?: string; required?: boolean; hint?: React.ReactNode; error?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  label,
  htmlFor,
  required,
  hint,
  error,
  className = '',
  children,
}) => (
  <div className={className}>
    {label && (
      <Label htmlFor={htmlFor} required={required}>
        {label}
      </Label>
    )}
    {children}
    {error ? <p className="text-2xs font-semibold text-red-600 mt-1">{error}</p> : hint ? <p className="text-2xs text-slate-500 mt-1">{hint}</p> : null}
  </div>
);

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }>(
  ({ invalid, className = '', ...rest }, ref) => <input ref={ref} className={fieldClass(invalid, className)} {...rest} />
);
export const Select = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }>(
  ({ invalid, className = '', children, ...rest }, ref) => (
    <select ref={ref} className={fieldClass(invalid, className)} {...rest}>
      {children}
    </select>
  )
);
export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }>(
  ({ invalid, className = '', ...rest }, ref) => <textarea ref={ref} className={fieldClass(invalid, cx('min-h-[80px]', className))} {...rest} />
);

// ------------------------------------------------------------------------------------------------ surfaces
export const Card: React.FC<React.HTMLAttributes<HTMLDivElement> & { padded?: boolean }> = ({ padded = true, className = '', children, ...rest }) => (
  <div className={cx('bg-white border border-slate-200 rounded-2xl shadow-sm', padded && 'p-5', className)} {...rest}>
    {children}
  </div>
);

/** A card's title row: title (and description) on the left, actions on the right. */
export const CardHeader: React.FC<{ title: React.ReactNode; description?: React.ReactNode; icon?: React.ReactNode; actions?: React.ReactNode; className?: string }> = ({
  title,
  description,
  icon,
  actions,
  className = '',
}) => (
  <div className={cx('flex flex-wrap items-start justify-between gap-3', className)}>
    <div className="min-w-0">
      <h3 className="flex items-center gap-2 text-[15px] font-semibold text-slate-900">
        {icon && <span className="text-navy-600 shrink-0">{icon}</span>}
        {title}
      </h3>
      {description && <p className="text-xs text-slate-500 mt-0.5">{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap items-center gap-2 shrink-0">{actions}</div>}
  </div>
);

/** A small uppercase heading for a group of fields or a panel. */
export const SectionLabel: React.FC<{ icon?: React.ReactNode; children: React.ReactNode; className?: string }> = ({ icon, children, className = '' }) => (
  <div className={cx('flex items-center gap-1.5 text-2xs font-semibold text-slate-500 uppercase tracking-wider', className)}>
    {icon}
    {children}
  </div>
);

/** Page title row: the h1 (styled globally, with its icon) and the subtitle, actions on the right. */
export const PageHeader: React.FC<{ icon?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; actions?: React.ReactNode }> = ({
  icon,
  title,
  description,
  actions,
}) => (
  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
    <div className="min-w-0">
      <h1>
        {icon}
        {title}
      </h1>
      {description && <p>{description}</p>}
    </div>
    {actions && <div className="flex flex-wrap gap-2 shrink-0">{actions}</div>}
  </div>
);

// ------------------------------------------------------------------------------------------------ status
type Tone = 'neutral' | 'navy' | 'green' | 'amber' | 'red' | 'blue';
const TONE: Record<Tone, string> = {
  neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
  navy: 'bg-navy-50 text-navy-800 ring-navy-100',
  green: 'bg-emerald-50 text-emerald-800 ring-emerald-200',
  amber: 'bg-amber-50 text-amber-800 ring-amber-200',
  red: 'bg-red-50 text-red-700 ring-red-200',
  blue: 'bg-sky-50 text-sky-800 ring-sky-200',
};

export const Badge: React.FC<{ tone?: Tone; icon?: React.ReactNode; className?: string; children: React.ReactNode }> = ({ tone = 'neutral', icon, className = '', children }) => (
  <span className={cx('inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-2xs font-semibold ring-1 ring-inset whitespace-nowrap', TONE[tone], className)}>
    {icon}
    {children}
  </span>
);

/** An inline message: info, success, warning or error. */
export const Notice: React.FC<{ tone?: 'info' | 'success' | 'warning' | 'error'; icon?: React.ReactNode; className?: string; children: React.ReactNode }> = ({
  tone = 'info',
  icon,
  className = '',
  children,
}) => {
  const t = {
    info: 'bg-navy-50 border-navy-100 text-navy-900',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-900',
    warning: 'bg-amber-50 border-amber-200 text-amber-900',
    error: 'bg-red-50 border-red-200 text-red-900',
  }[tone];
  return (
    <div className={cx('flex items-start gap-2 rounded-xl border px-3 py-2 text-xs', t, className)}>
      {icon && <span className="mt-0.5 shrink-0">{icon}</span>}
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
};

/** A centred empty state for lists and tables. */
export const EmptyState: React.FC<{ icon?: React.ReactNode; title: React.ReactNode; description?: React.ReactNode; action?: React.ReactNode }> = ({ icon, title, description, action }) => (
  <div className="flex flex-col items-center text-center px-6 py-10">
    {icon && <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-500 flex items-center justify-center mb-3">{icon}</div>}
    <p className="text-sm font-semibold text-slate-800">{title}</p>
    {description && <p className="text-xs text-slate-500 mt-1 max-w-md">{description}</p>}
    {action && <div className="mt-4">{action}</div>}
  </div>
);

// ------------------------------------------------------------------------------------------------ tables
export const TH = 'px-3 py-2.5 text-left text-2xs font-semibold text-slate-500 uppercase tracking-wider whitespace-nowrap';
export const TD = 'px-3 py-2.5 text-[13px] text-slate-700';

// ------------------------------------------------------------------------------------------------ tabs
/** Segmented tabs: one look for every tab strip in the portal. */
export function Tabs<K extends string>({
  tabs,
  value,
  onChange,
  label,
  className = '',
}: {
  tabs: readonly { key: K; label: React.ReactNode; count?: number; icon?: React.ReactNode }[];
  value: K;
  onChange: (k: K) => void;
  label: string;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cx('inline-flex items-center gap-0.5 p-0.5 bg-slate-100 border border-slate-200 rounded-xl', className)}>
      {tabs.map(t => {
        const on = t.key === value;
        return (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={on}
            onClick={() => onChange(t.key)}
            className={cx(
              'inline-flex items-center gap-1.5 h-8 px-3 rounded-lg text-xs font-semibold transition-colors',
              on ? 'bg-white text-navy-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:text-slate-900'
            )}
          >
            {t.icon}
            {t.label}
            {t.count !== undefined && <span className={cx(on ? 'text-navy-600' : 'text-slate-400')}>{t.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------ stats
/** A headline number. Pass onClick to make it a filter; `active` marks the one applied. */
export const StatTile: React.FC<{ label: string; value: React.ReactNode; hint?: string; valueClass?: string; active?: boolean; onClick?: () => void }> = ({
  label,
  value,
  hint,
  valueClass = 'text-slate-900',
  active,
  onClick,
}) => {
  const body = (
    <>
      <div className="text-xs font-medium text-slate-500">{label}</div>
      <div className={cx('text-2xl font-semibold tracking-tight mt-1', valueClass)}>{value}</div>
      {hint && <div className="text-2xs text-slate-400 mt-0.5">{hint}</div>}
    </>
  );
  const base = 'text-left bg-white border rounded-2xl px-4 py-3 shadow-sm transition-colors';
  return onClick ? (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={!!active}
      className={cx(base, active ? 'border-navy-500 ring-1 ring-navy-500' : 'border-slate-200 hover:border-navy-300')}
    >
      {body}
    </button>
  ) : (
    <div className={cx(base, 'border-slate-200')}>{body}</div>
  );
};
