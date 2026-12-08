import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import { CampaignTaxonomy } from '../../types';
import { campaignIdOf } from '../../data/approvalStatus';

/**
 * Fuzzy match: every word typed must appear in order (letters may be spread out, e.g. "yscr q3" finds
 * "YESCARTA_..._Q3"). Returns a score (higher is better) or -1 when it does not match.
 */
export function fuzzyScore(text: string, query: string): number {
  const hay = text.toLowerCase();
  let total = 0;
  for (const word of query.toLowerCase().split(/\s+/).filter(Boolean)) {
    const exact = hay.indexOf(word);
    if (exact >= 0) {
      total += 100 + word.length * 2 - Math.min(exact, 50) / 10;
      continue;
    }
    let pos = -1;
    let run = 0;
    let score = 0;
    for (const ch of word) {
      const next = hay.indexOf(ch, pos + 1);
      if (next < 0) return -1;
      run = next === pos + 1 ? run + 1 : 0;
      score += 1 + run * 2;
      pos = next;
    }
    total += score;
  }
  return total;
}

/**
 * Pick any number of campaigns: a dropdown with a fuzzy search box, a checkbox per campaign, and
 * "Select all" / "Deselect all" (which act on what the search shows).
 */
export const CampaignMultiPicker: React.FC<{
  campaigns: CampaignTaxonomy[];
  value: string[];
  onChange: (ids: string[]) => void;
}> = ({ campaigns, value, onChange }) => {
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

  const shown = useMemo(() => {
    const q = query.trim();
    if (!q) return campaigns;
    return campaigns
      .map(c => ({ c, s: fuzzyScore(`${campaignIdOf(c)} ${c.taxonomyString} ${c.campaignName}`, q) }))
      .filter(x => x.s >= 0)
      .sort((a, b) => b.s - a.s)
      .map(x => x.c);
  }, [campaigns, query]);

  const picked = new Set(value);
  const toggle = (id: string) => onChange(picked.has(id) ? value.filter(x => x !== id) : [...value, id]);
  const shownIds = shown.map(c => c.id);
  const allShownPicked = shownIds.length > 0 && shownIds.every(id => picked.has(id));
  const selectShown = () => onChange([...new Set([...value, ...shownIds])]);
  const deselectShown = () => onChange(value.filter(id => !shownIds.includes(id)));
  const chosen = campaigns.filter(c => picked.has(c.id));

  const summary =
    chosen.length === 0
      ? 'Choose campaigns…'
      : chosen.length === campaigns.length
        ? `All campaigns (${campaigns.length})`
        : chosen.length === 1
          ? chosen[0].taxonomyString || chosen[0].campaignName
          : `${chosen.length} campaigns selected`;

  return (
    <div className="bg-white border border-slate-200 rounded-2xl p-5 shadow-sm space-y-2">
      <span className="block text-xs font-bold text-slate-700">
        Campaigns <span className="font-normal text-slate-400">(approved campaigns only, pick one or many)</span>
      </span>
      <div ref={ref} className="relative">
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpen(o => !o)}
          className={`w-full flex items-center gap-2 bg-white border rounded-xl px-3.5 py-2.5 text-xs text-left font-medium transition ${open ? 'border-navy-500' : 'border-slate-200 hover:border-slate-300'}`}
        >
          <span className={`flex-1 min-w-0 truncate ${chosen.length ? 'text-slate-900 font-bold' : 'text-slate-400'}`}>{summary}</span>
          {chosen.length > 0 && (
            <span
              role="button"
              tabIndex={0}
              aria-label="Clear selection"
              onClick={e => {
                e.stopPropagation();
                onChange([]);
              }}
              onKeyDown={e => e.key === 'Enter' && (e.stopPropagation(), onChange([]))}
              className="p-0.5 rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} />
        </button>

        {open && (
          <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-xl shadow-lg overflow-hidden">
            <div className="relative border-b border-slate-100">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-400" />
              <input
                autoFocus
                value={query}
                onChange={e => setQuery(e.target.value)}
                placeholder="Search by name or ID, e.g. yescarta q3"
                aria-label="Search campaigns"
                className="w-full pl-8 pr-3 py-2.5 text-xs focus:outline-none"
              />
            </div>
            <div className="flex items-center gap-3 px-3 py-2 border-b border-slate-100 bg-slate-50 text-[11px]">
              <label className="inline-flex items-center gap-2 font-bold text-slate-700 cursor-pointer">
                <input type="checkbox" checked={allShownPicked} onChange={() => (allShownPicked ? deselectShown() : selectShown())} className="w-4 h-4 accent-[var(--color-navy-600)]" />
                {query.trim() ? `Select all matches (${shown.length})` : `Select all (${campaigns.length})`}
              </label>
              <button type="button" onClick={deselectShown} disabled={!shownIds.some(id => picked.has(id))} className="ml-auto font-bold text-navy-600 hover:text-navy-800 disabled:text-slate-300">
                Deselect all
              </button>
            </div>
            <ul role="listbox" aria-multiselectable className="max-h-72 overflow-y-auto divide-y divide-slate-100">
              {shown.length === 0 && <li className="px-3 py-3 text-xs text-slate-400">No campaign matches “{query}”.</li>}
              {shown.map(c => {
                const on = picked.has(c.id);
                return (
                  <li key={c.id} role="option" aria-selected={on}>
                    <button type="button" onClick={() => toggle(c.id)} className={`w-full flex items-start gap-2.5 px-3 py-2 text-left transition ${on ? 'bg-navy-50' : 'hover:bg-slate-50'}`}>
                      <span className={`mt-0.5 w-4 h-4 rounded border flex items-center justify-center shrink-0 ${on ? 'bg-navy-600 border-navy-600 text-white' : 'bg-white border-slate-300'}`}>
                        {on && <Check className="w-3 h-3" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[11px] font-bold text-slate-900 break-all">{c.taxonomyString || c.campaignName}</span>
                        <span className="block text-[10px] font-mono text-slate-500">{campaignIdOf(c)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="flex items-center justify-between px-3 py-2 border-t border-slate-100 text-[11px]">
              <span className="text-slate-500">{value.length} of {campaigns.length} selected</span>
              <button type="button" onClick={() => setOpen(false)} className="font-bold text-navy-600 hover:text-navy-800">Done</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
