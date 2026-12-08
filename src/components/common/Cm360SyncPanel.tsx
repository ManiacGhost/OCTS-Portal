import React, { useState } from 'react';
import { CloudUpload, ExternalLink, Loader2, CheckCircle2, AlertTriangle } from 'lucide-react';
import { CampaignTaxonomy } from '../../types';
import { usePlacementsAndCreatives } from '../../data/placementCreativeStore';
import { campaignIdOf } from '../../data/approvalStatus';
import { useCm360Sync, syncCampaignToCm360, cm360CampaignIdOf } from '../../services/cm360/sync';
import { cm360CampaignUrl, CM360_API_BASE } from '../../services/cm360/config';
import { recordExport, useCm360ExportStates } from '../../services/cm360/exportStatus';
import { usePersona } from '../../context/PersonaContext';

/**
 * "Sync to CM360" (bottom of the UTM Generator): sends the tactic's campaign, with all its tactics (placement groups),
 * placements, ads and creatives, to CM360 through its REST API, and links to it in CM360.
 */
export const Cm360SyncPanel: React.FC<{ campaign: CampaignTaxonomy }> = ({ campaign }) => {
  const sync = useCm360Sync();
  const { placements, creatives } = usePlacementsAndCreatives();
  const { campaigns, brands } = usePersona();
  const exportData = { campaigns, brands, placements, creatives };
  const states = useCm360ExportStates(exportData);
  const changedSinceExport = states[campaign.id]?.state === 'changed';
  const [busy, setBusy] = useState(false);
  const last = sync.last[campaign.id];
  const cmId = last?.cm360CampaignId || cm360CampaignIdOf(campaign.id);

  const run = async () => {
    setBusy(true);
    try {
      const result = await syncCampaignToCm360(campaign.id, placements, creatives);
      // remember what was sent, so a later change to the campaign shows as "changed since export"
      recordExport(campaign.id, exportData, result);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border border-[#c6dafc] bg-[#f6f9fe] rounded-xl p-4 space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#1a73e8] uppercase tracking-wider">
            <CloudUpload className="w-3.5 h-3.5" /> Campaign Manager 360
          </div>
          <p className="text-xs text-slate-600 mt-1">
            Sends campaign <span className="font-mono font-bold text-slate-800">{campaignIdOf(campaign)}</span> with all its tactics (placement groups), placements, ads and
            creatives to CM360, with this tracking URL as the ads&apos; click-through.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {cmId && (
            <a
              href={cm360CampaignUrl(cmId)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-xs font-bold text-[#1a73e8] bg-white border border-[#c6dafc] rounded-lg px-3 py-2 hover:bg-[#e8f0fe]"
            >
              <ExternalLink className="w-3.5 h-3.5" /> Open in CM360
            </a>
          )}
          <button
            type="button"
            onClick={run}
            disabled={busy}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-white bg-[#1a73e8] hover:bg-[#1765cc] disabled:opacity-60 rounded-lg px-4 py-2 shadow-sm"
          >
            {busy ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CloudUpload className="w-3.5 h-3.5" />}
            {busy ? 'Syncing…' : 'Sync to CM360'}
          </button>
        </div>
      </div>

      {changedSinceExport && !busy && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            <span className="font-bold">Changed since its last CM360 export.</span> Sync again to send the changes.
          </span>
        </div>
      )}
      {last && !busy && (
        <div className={`rounded-lg border px-3 py-2 text-xs ${last.errors.length ? 'bg-red-50 border-red-200 text-red-900' : 'bg-emerald-50 border-emerald-200 text-emerald-900'}`}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {last.errors.length ? <AlertTriangle className="w-3.5 h-3.5" /> : <CheckCircle2 className="w-3.5 h-3.5" />}
            <span className="font-bold">{last.errors.length ? `Synced with ${last.errors.length} error${last.errors.length === 1 ? '' : 's'}` : 'Synced'}</span>
            <span>
              {last.created} created · {last.updated} updated · {last.unchanged} unchanged · {last.archived} archived
            </span>
            <span className="text-slate-500">
              {last.calls} API call{last.calls === 1 ? '' : 's'} in {last.ms < 1000 ? `${last.ms} ms` : `${(last.ms / 1000).toFixed(1)} s`} · {new Date(last.at).toLocaleString()}
            </span>
          </div>
          {last.errors.length > 0 && (
            <ul className="mt-1.5 space-y-0.5 font-mono text-[11px]">
              {last.errors.map((e, i) => (
                <li key={i}>{e}</li>
              ))}
            </ul>
          )}
        </div>
      )}
      <p className="text-[10px] text-slate-400">CM360 API: {CM360_API_BASE}</p>
    </div>
  );
};
