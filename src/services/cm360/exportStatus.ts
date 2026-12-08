import { useMemo, useSyncExternalStore } from 'react';
import { Brand, CampaignTaxonomy } from '../../types';
import { Placement, Creative } from '../../data/placementCreativeStore';
import { isApproved } from '../../data/approvalStatus';
import { buildCanonical } from '../export/canonical';
import { syncCampaignToCm360, SyncResult } from './sync';

/**
 * Which campaigns are in step with CM360. Each export (the UTM Generator's "Sync to CM360" or the Campaign Listing's
 * bulk "Export to CM360") remembers a fingerprint of what the campaign held at that moment: campaign, tactics,
 * placements, creatives, UTMs (the canonical campaign). A campaign whose fingerprint differs now has changed since
 * its export; one never exported has none. The pipeline itself (sync.ts) is untouched: unchanged campaigns still go
 * through it and it skips them, so CM360 never gets a repeated entry.
 */

export type ExportState = 'never' | 'changed' | 'synced' | 'failed';
interface ExportRecord {
  signature: string;
  at: string;
  errors: number;
}

const LS_KEY = 'tagging360.cm360exports.v1';
let records: Record<string, ExportRecord> = (() => {
  try {
    return JSON.parse(localStorage.getItem(LS_KEY) || '{}') || {};
  } catch {
    return {};
  }
})();
const listeners = new Set<() => void>();
function commit(next: Record<string, ExportRecord>) {
  records = next;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(records));
  } catch {
    /* storage full */
  }
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export interface ExportData {
  campaigns: CampaignTaxonomy[];
  brands: Brand[];
  placements: Placement[];
  creatives: Creative[];
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** The content that goes to CM360, fingerprinted (the generation time is left out). */
export function signatureOf(campaignId: string, data: ExportData): string {
  const c = buildCanonical(campaignId, data);
  if (!c) return '';
  const { meta: _m, ...content } = c;
  return hash(JSON.stringify(content));
}

/** Remember what was exported (only when the export got through without errors is the campaign "in step"). */
export function recordExport(campaignId: string, data: ExportData, result: SyncResult) {
  commit({ ...records, [campaignId]: { signature: signatureOf(campaignId, data), at: result.at, errors: result.errors.length } });
}

/** CM360 state of every approved campaign (root records) in `data`. */
export type ExportStates = Record<string, { state: ExportState; at?: string }>;

export function useCm360ExportStates(data: ExportData): ExportStates {
  const recs = useSyncExternalStore(subscribe, () => records);
  return useMemo<ExportStates>(() => {
    const out: ExportStates = {};
    for (const c of data.campaigns) {
      if (c.parentCampaignId || !isApproved(c.status)) continue;
      const r = recs[c.id];
      if (!r) out[c.id] = { state: 'never' };
      else if (r.signature !== signatureOf(c.id, data)) out[c.id] = { state: 'changed', at: r.at };
      else out[c.id] = { state: r.errors ? 'failed' : 'synced', at: r.at };
    }
    return out;
  }, [recs, data.campaigns, data.brands, data.placements, data.creatives]);
}

export interface BulkProgress {
  campaignId: string;
  index: number;
  total: number;
  result?: SyncResult;
}

/**
 * Export several campaigns through the CM360 pipeline, one after another (the pipeline's id bookkeeping is not meant
 * to run two campaigns at once). Unchanged campaigns go through too: the pipeline finds nothing to send for them.
 */
export async function exportCampaignsToCm360(campaignIds: string[], data: ExportData, onProgress?: (p: BulkProgress) => void): Promise<SyncResult[]> {
  const results: SyncResult[] = [];
  for (let i = 0; i < campaignIds.length; i++) {
    const id = campaignIds[i];
    onProgress?.({ campaignId: id, index: i, total: campaignIds.length });
    const result = await syncCampaignToCm360(id, data.placements, data.creatives);
    recordExport(id, data, result);
    results.push(result);
    onProgress?.({ campaignId: id, index: i, total: campaignIds.length, result });
  }
  return results;
}
