import { useSyncExternalStore } from 'react';
import { PLACEMENT_FORMULA, CREATIVE_FORMULA, buildChildName } from './taxonomyFormulas';

/**
 * Placements and creatives, the two levels below the campaign (Kite DSG Taxonomy).
 *
 * - A placement belongs to one campaign, and a campaign can have several. It is created once the campaign is
 *   approved; each tactic picks one placement.
 * - A creative is created on its own (not in the campaign flow) and is global: any number of creatives can be
 *   added to any tactic. It carries the asset ID.
 *
 * Both get a system-generated ID: pl / cr + year + month + a running number for the month, e.g. pl202611001.
 * Kept in the browser (localStorage) like the rest of the portal's data.
 */

export interface Placement {
  id: string;
  /** system-generated, e.g. pl202611001 */
  placementId: string;
  /** the campaign (record id) it was created for */
  campaignId: string;
  brandId: string;
  /** keyed by PLACEMENT_FORMULA token key */
  fields: Record<string, string>;
  /** the placement name built from the formula */
  name: string;
  createdBy: string;
  createdAt: string;
}

export interface Creative {
  id: string;
  /** system-generated, e.g. cr202611001 */
  creativeId: string;
  brandId: string;
  /** keyed by CREATIVE_FORMULA token key */
  fields: Record<string, string>;
  /** the creative name built from the formula */
  name: string;
  createdBy: string;
  createdAt: string;
}

interface State {
  placements: Placement[];
  creatives: Creative[];
}

const LS_KEY = 'tagging360.placementsCreatives.v1';

function load(): State {
  try {
    const raw = localStorage.getItem(LS_KEY);
    const s = raw ? (JSON.parse(raw) as Partial<State>) : {};
    return { placements: Array.isArray(s.placements) ? s.placements : [], creatives: Array.isArray(s.creatives) ? s.creatives : [] };
  } catch {
    return { placements: [], creatives: [] };
  }
}

let state: State = load();
const listeners = new Set<() => void>();

function commit(next: State) {
  state = next;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(state));
  } catch {
    /* storage unavailable: the change lasts until the page is reloaded */
  }
  listeners.forEach(l => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const usePlacementsAndCreatives = (): State => useSyncExternalStore(subscribe, () => state);

/** prefix + YYYYMM + the next running number for that month, over the IDs already issued */
function nextId(prefix: 'pl' | 'cr', issued: string[]): string {
  const now = new Date();
  const head = `${prefix}${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const nums = issued.filter(id => id.startsWith(head)).map(id => Number(id.slice(head.length))).filter(n => !isNaN(n));
  return `${head}${String(Math.max(0, ...nums) + 1).padStart(3, '0')}`;
}

const uid = (p: string) => `${p}-${Date.now()}-${Math.floor(Math.random() * 1e4)}`;

export function createPlacement(campaignId: string, brandId: string, fields: Record<string, string>, by: string): Placement {
  const p: Placement = {
    id: uid('plc'),
    placementId: nextId('pl', state.placements.map(x => x.placementId)),
    campaignId,
    brandId,
    fields,
    name: buildChildName(PLACEMENT_FORMULA, fields),
    createdBy: by,
    createdAt: new Date().toISOString(),
  };
  commit({ ...state, placements: [p, ...state.placements] });
  return p;
}

/** Change a placement's fields: it keeps its ID, and its name follows the new fields. */
export function updatePlacement(id: string, fields: Record<string, string>) {
  commit({
    ...state,
    placements: state.placements.map(p => (p.id === id ? { ...p, fields, name: buildChildName(PLACEMENT_FORMULA, fields) } : p)),
  });
}

export function deletePlacement(id: string) {
  commit({ ...state, placements: state.placements.filter(p => p.id !== id) });
}

export function createCreative(brandId: string, fields: Record<string, string>, by: string): Creative {
  const c: Creative = {
    id: uid('crv'),
    creativeId: nextId('cr', state.creatives.map(x => x.creativeId)),
    brandId,
    fields,
    name: buildChildName(CREATIVE_FORMULA, fields),
    createdBy: by,
    createdAt: new Date().toISOString(),
  };
  commit({ ...state, creatives: [c, ...state.creatives] });
  return c;
}

export function deleteCreative(id: string) {
  commit({ ...state, creatives: state.creatives.filter(c => c.id !== id) });
}

/** The campaign a record belongs to: an extra-tactic record points at its campaign. */
export const rootCampaignId = (c: { id: string; parentCampaignId?: string }) => c.parentCampaignId ?? c.id;
