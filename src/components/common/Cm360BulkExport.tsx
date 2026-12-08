import React, { useMemo, useState } from 'react';
import { CloudUpload, X, Loader2, CheckCircle2, AlertTriangle, MinusCircle, ExternalLink } from 'lucide-react';
import { usePersona } from '../../context/PersonaContext';
import { usePlacementsAndCreatives } from '../../data/placementCreativeStore';
import { campaignIdOf, isApproved } from '../../data/approvalStatus';
import { useCm360ExportStates, exportCampaignsToCm360, ExportState } from '../../services/cm360/exportStatus';
import { SyncResult } from '../../services/cm360/sync';
import { cm360CampaignUrl, CM360_UI_URL } from '../../services/cm360/config';
import { CampaignTaxonomy } from '../../types';

export const EXPORT_STATE_LABEL: Record<ExportState, { label: string; cls: string }> = {
  never: { label: 'Not in CM360', cls: 'bg-slate-50 text-slate-500 border-slate-200' },
  changed: { label: 'Changed since CM360 export', cls: 'bg-amber-50 text-amber-800 border-amber-300' },
  synced: { label: 'In CM360', cls: 'bg-[#e8f0fe] text-[#1a73e8] border-[#c6dafc]' },
  failed: { label: 'CM360 export had errors', cls: 'bg-red-50 text-red-700 border-red-200' },
};

/** The data the export fingerprints and sends: the brand's campaigns, placements and creatives. */
export function useExportData() {
  const { campaigns, brands } = usePersona();
  const { placements, creatives } = usePlacementsAndCreatives();
  return useMemo(() => ({ campaigns, brands, placements, creatives }), [campaigns, brands, placements, creatives]);
}

/** A small badge with a campaign's CM360 state (nothing for one never exported). */
export const Cm360StateBadge: React.FC<{ state?: ExportState }> = ({ state }) => {
  if (!state || state === 'never') return null;
  const s = EXPORT_STATE_LABEL[state];
  return <span className={`text-[9px] leading-4 font-bold px-1.5 py-px rounded-full border uppercase tracking-wide whitespace-nowrap ${s.cls}`}>{s.label}</span>;
};

/**
 * Bulk "Export to CM360" (Campaign Listing): choose approved campaigns and send them all through the CM360 pipeline.
 * Campaigns needing an export are ticked to begin with; any can be added. Unchanged ones go through too and the
 * pipeline skips them, so nothing is entered twice in CM360.
 */
export const Cm360BulkExportDialog: React.FC<{ onClose: () => void }> = ({ onClose }) => {
  const data = useExportData();
  const states = useCm360ExportStates(data);
  const approved = useMemo(
    () =>
      data.campaigns
        .filter(c => !c.parentCampaignId && isApproved(c.status))
        .sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || '')),
    [data.campaigns]
  );
  const needs = (c: CampaignTaxonomy) => states[c.id]?.state !== 'synced';
  const [picked, setPicked] = useState<string[]>(() => approved.filter(needs).map(c => c.id));
  const [running, setRunning] = useState(false);
  const [current, setCurrent] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, SyncResult>>({});
  const done = Object.keys(results).length > 0 && !running;

  const toggle = (id: string) => setPicked(p => (p.includes(id) ? p.filter(x => x !== id) : [...p, id]));
  const run = async () => {
    setRunning(true);
    setResults({});
    const ids = approved.filter(c => picked.includes(c.id)).map(c => c.id);
    await exportCampaignsToCm360(ids, data, p => {
      setCurrent(p.result ? null : p.campaignId);
      if (p.result) setResults(r => ({ ...r, [p.campaignId]: p.result! }));
    });
    setRunning(false);
  };

  const total = (Object.values(results) as SyncResult[]).reduce(
    (t, r: SyncResult) => ({ created: t.created + r.created, updated: t.updated + r.updated, archived: t.archived + r.archived, calls: t.calls + r.calls, errors: t.errors + r.errors.length, skipped: t.skipped + (r.created + r.updated + r.archived === 0 && !r.errors.length ? 1 : 0) }),
    { created: 0, updated: 0, archived: 0, calls: 0, errors: 0, skipped: 0 }
  );

  const outcome = (r: SyncResult) =>
    r.errors.length ? (
      <span className="inline-flex items-center gap-1 text-red-700"><AlertTriangle className="w-3.5 h-3.5" /> {r.errors.length} error{r.errors.length === 1 ? '' : 's'}</span>
    ) : r.created + r.updated + r.archived === 0 ? (
      <span className="inline-flex items-center gap-1 text-slate-500"><MinusCircle className="w-3.5 h-3.5" /> No changes: skipped</span>
    ) : (
      <span className="inline-flex items-center gap-1 text-emerald-700"><CheckCircle2 className="w-3.5 h-3.5" /> {r.created} created · {r.updated} updated{r.archived ? ` · ${r.archived} archived` : ''}</span>
    );

  return (
    <div className="fixed inset-0 z-[130] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-label="Export to CM360">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[88vh] shadow-2xl flex flex-col">
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3 border-b border-slate-100">
          <div>
            <h3 className="text-lg font-extrabold text-slate-900 flex items-center gap-2">
              <CloudUpload className="w-5 h-5 text-[#1a73e8]" /> Export to CM360
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              Sends each campaign with its tactics, placements, ads and creatives. Campaigns with no changes are checked and skipped, so nothing is entered twice.
            </p>
          </div>
          <button type="button" onClick={onClose} disabled={running} aria-label="Close" className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 disabled:opacity-40">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-6 py-2.5 text-[11px] border-b border-slate-100">
          <span className="font-bold text-slate-600">Select:</span>
          <button type="button" disabled={running} onClick={() => setPicked(approved.map(c => c.id))} className="font-bold text-navy-600 hover:underline">All ({approved.length})</button>
          <button type="button" disabled={running} onClick={() => setPicked(approved.filter(needs).map(c => c.id))} className="font-bold text-navy-600 hover:underline">
            Needing export ({approved.filter(needs).length})
          </button>
          <button type="button" disabled={running} onClick={() => setPicked([])} className="font-bold text-navy-600 hover:underline">None</button>
          <span className="ml-auto text-slate-400">{picked.length} selected</span>
        </div>

        <div className="flex-1 overflow-auto px-3 py-2">
          {approved.length === 0 && <p className="py-10 text-center text-sm text-slate-500">No approved campaigns for this brand.</p>}
          {approved.map(c => {
            const st = states[c.id]?.state || 'never';
            const r = results[c.id];
            return (
              <label key={c.id} className={`flex items-center gap-3 px-3 py-2.5 rounded-xl ${picked.includes(c.id) ? 'bg-[#f6f9fe]' : 'hover:bg-slate-50'} cursor-pointer`}>
                <input type="checkbox" checked={picked.includes(c.id)} disabled={running} onChange={() => toggle(c.id)} className="w-4 h-4 accent-[#1a73e8]" />
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-bold text-slate-900 truncate">
                    <span className="font-mono text-navy-700">{campaignIdOf(c)}</span> · {c.campaignName}
                  </span>
                  <span className="block text-[11px] mt-0.5">
                    {r ? outcome(r) : current === c.id ? (
                      <span className="inline-flex items-center gap-1 text-[#1a73e8]"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Exporting…</span>
                    ) : running && picked.includes(c.id) ? (
                      <span className="text-slate-400">Waiting</span>
                    ) : (
                      <span className={`inline-block text-[9px] leading-4 font-bold px-1.5 py-px rounded-full border uppercase tracking-wide ${EXPORT_STATE_LABEL[st].cls}`}>{EXPORT_STATE_LABEL[st].label}</span>
                    )}
                  </span>
                  {r && r.errors.length > 0 && (
                    <span className="block mt-1 text-[10px] font-mono text-red-700">{r.errors.slice(0, 3).join(' · ')}{r.errors.length > 3 ? ' …' : ''}</span>
                  )}
                </span>
                {r?.cm360CampaignId && (
                  <a href={cm360CampaignUrl(r.cm360CampaignId)} target="_blank" rel="noreferrer" onClick={e => e.stopPropagation()} className="shrink-0 inline-flex items-center gap-1 text-[11px] font-bold text-[#1a73e8] hover:underline">
                    Open <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </label>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4 border-t border-slate-100">
          <p className="text-[11px] text-slate-500">
            {done
              ? `Done: ${total.created} created · ${total.updated} updated · ${total.archived} archived · ${total.skipped} skipped (no changes) · ${total.errors} error${total.errors === 1 ? '' : 's'} · ${total.calls} API calls`
              : `Runs one campaign at a time through the CM360 pipeline.`}
          </p>
          <div className="flex gap-2">
            {done && (
              <a href={CM360_UI_URL} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1a73e8] bg-white border border-[#c6dafc] rounded-lg px-3 py-2 hover:bg-[#e8f0fe]">
                <ExternalLink className="w-3.5 h-3.5" /> Open CM360
              </a>
            )}
            <button
              type="button"
              onClick={done ? onClose : run}
              disabled={running || (!done && picked.length === 0)}
              className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#1a73e8] hover:bg-[#1765cc] disabled:opacity-50 rounded-lg px-4 py-2 shadow-sm"
            >
              {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : done ? <CheckCircle2 className="w-3.5 h-3.5" /> : <CloudUpload className="w-3.5 h-3.5" />}
              {running ? 'Exporting…' : done ? 'Close' : `Export ${picked.length} to CM360`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
