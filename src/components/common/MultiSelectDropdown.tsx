import React, { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';

export interface MultiOption {
  id: string;
  /** shown in bold, and on the chip once chosen */
  label: string;
  /** a second, smaller line */
  detail?: string;
}

/**
 * A dropdown that picks several options: the chosen ones show as chips in the box, the list opens below with a
 * search box and a tick per option. Closes on an outside click or Escape.
 */
export const MultiSelectDropdown: React.FC<{
  options: MultiOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder?: string;
  invalid?: boolean;
  ariaLabel: string;
}> = ({ options, value, onChange, placeholder = 'Select…', invalid, ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const toggle = (id: string) => onChange(value.includes(id) ? value.filter(x => x !== id) : [...value, id]);
  const chosen = value.map(id => options.find(o => o.id === id)).filter((o): o is MultiOption => !!o);
  const q = query.trim().toLowerCase();
  const shown = options.filter(o => !q || `${o.label} ${o.detail || ''}`.toLowerCase().includes(q));

  return (
    <div ref={ref} className="relative">
      <div
        role="combobox"
        aria-expanded={open}
        aria-label={ariaLabel}
        tabIndex={0}
        onClick={() => setOpen(o => !o)}
        onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), setOpen(o => !o))}
        className={`w-full min-h-[2.6rem] flex items-center gap-2 bg-white border rounded-xl pl-2.5 pr-2.5 py-1.5 cursor-pointer text-xs transition ${
          invalid ? 'border-red-400 ring-1 ring-red-100' : open ? 'border-navy-500' : 'border-slate-200 hover:border-slate-300'
        }`}
      >
        <div className="flex-1 min-w-0 flex flex-wrap gap-1.5">
          {chosen.length === 0 && <span className="px-1 py-1 text-slate-400 font-medium">{placeholder}</span>}
          {chosen.map(o => (
            <span key={o.id} className="inline-flex items-center gap-1 rounded-lg bg-navy-50 border border-navy-200 pl-2 pr-1 py-0.5 font-mono text-[11px] font-bold text-navy-700">
              {o.label}
              <button
                type="button"
                aria-label={`Remove ${o.label}`}
                onClick={e => {
                  e.stopPropagation();
                  toggle(o.id);
                }}
                className="p-0.5 rounded hover:bg-navy-100"
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
      </div>

      {open && (
        <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
          <div className="relative border-b border-slate-100">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
            <input
              autoFocus
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search…"
              aria-label={`Search ${ariaLabel}`}
              className="w-full pl-8 pr-3 py-2 text-xs focus:outline-none"
            />
          </div>
          <ul role="listbox" aria-multiselectable className="max-h-60 overflow-y-auto divide-y divide-slate-100">
            {shown.length === 0 && <li className="px-3 py-3 text-xs text-slate-400">Nothing matches.</li>}
            {shown.map(o => {
              const on = value.includes(o.id);
              return (
                <li key={o.id} role="option" aria-selected={on}>
                  <button
                    type="button"
                    onClick={() => toggle(o.id)}
                    className={`w-full flex items-start gap-2.5 px-3 py-2 text-left transition ${on ? 'bg-navy-50' : 'hover:bg-slate-50'}`}
                  >
                    <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-navy-600 border-navy-600 text-white' : 'bg-white border-slate-300'}`}>
                      {on && <Check className="w-3 h-3" />}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11px] font-mono font-bold text-navy-700">{o.label}</span>
                      {o.detail && <span className="block text-[10px] font-mono text-slate-500 break-all">{o.detail}</span>}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          {value.length > 0 && (
            <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 bg-slate-50 text-[11px]">
              <span className="text-slate-500">{value.length} selected</span>
              <button type="button" onClick={() => onChange([])} className="font-bold text-navy-600 hover:text-navy-800">
                Clear
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
