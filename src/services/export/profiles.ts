import { useSyncExternalStore } from 'react';
import { CanonicalCampaign, CanonicalTactic, CanonicalPlacement, CanonicalCreative } from './canonical';
import { PLACEMENT_FORMULA, CREATIVE_FORMULA } from '../../data/taxonomyFormulas';

/**
 * Export profiles, kept deliberately simple: a profile is a list of columns. Each column has the name the other
 * system uses and what to fill it with (a Tagging360 field, or fixed text), plus an optional format. The "one row per"
 * setting says how detailed the sheet is. No code or templates: anyone can make a profile for a new system by copying
 * one and renaming / choosing columns.
 */

export type RowLevel = 'campaign' | 'tactic' | 'placement' | 'ad';
export const ROW_LEVELS: { id: RowLevel; label: string; hint: string }[] = [
  { id: 'ad', label: 'Each ad (tactic + placement + creative)', hint: 'Most detailed. Typical for ad server bulk uploads.' },
  { id: 'placement', label: 'Each placement in a tactic', hint: 'Creatives are listed together in one cell.' },
  { id: 'tactic', label: 'Each tactic', hint: 'Placements and creatives are listed together in one cell.' },
  { id: 'campaign', label: 'The whole campaign (one row)', hint: 'A one-line summary.' },
];

export type FormatId = 'asis' | 'upper' | 'lower' | 'date-us' | 'date-compact' | 'nospaces';
export const FORMATS: { id: FormatId; label: string }[] = [
  { id: 'asis', label: 'As it is' },
  { id: 'upper', label: 'UPPER CASE' },
  { id: 'lower', label: 'lower case' },
  { id: 'date-us', label: 'Date as MM/DD/YYYY' },
  { id: 'date-compact', label: 'Date as YYYYMMDD' },
  { id: 'nospaces', label: 'Remove spaces' },
];

export interface ProfileColumn {
  id: string;
  name: string; // the column name the other system expects
  source: string; // a field id from FIELDS, or 'text'
  text?: string; // when source is 'text'
  format?: FormatId;
}
export interface ExportProfile {
  id: string;
  name: string;
  system: string;
  rowLevel: RowLevel;
  columns: ProfileColumn[];
  builtIn?: boolean;
  updatedAt?: string;
}

/* ------------------------------------------------------------------ fields a column can use */

interface Row {
  c: CanonicalCampaign;
  t?: CanonicalTactic;
  p?: CanonicalPlacement;
  cr?: CanonicalCreative;
}
export interface FieldDef {
  id: string;
  group: 'Campaign' | 'Tactic' | 'Tracking (UTM)' | 'Placement' | 'Creative';
  label: string;
  get: (r: Row) => string | string[];
}
const list = <T,>(xs: T[] | undefined, f: (x: T) => string) => (xs || []).map(f).filter(Boolean);
// placement / creative values: the row's own one, else every one of the tactic (or campaign)
const pls = (r: Row) => (r.p ? [r.p] : r.t ? r.t.placements : r.c.placements);
const crs = (r: Row) => (r.cr ? [r.cr] : r.t ? r.t.creatives : r.c.creatives);
const tcs = (r: Row) => (r.t ? [r.t] : r.c.tactics);

export const FIELDS: FieldDef[] = [
  { id: 'campaign.id', group: 'Campaign', label: 'Campaign ID', get: r => r.c.campaign.id },
  { id: 'campaign.taxonomyName', group: 'Campaign', label: 'Campaign name (taxonomy)', get: r => r.c.campaign.taxonomyName },
  { id: 'campaign.name', group: 'Campaign', label: 'Campaign display name', get: r => r.c.campaign.name },
  { id: 'advertiser.name', group: 'Campaign', label: 'Brand / advertiser', get: r => r.c.advertiser.name },
  { id: 'advertiser.code', group: 'Campaign', label: 'Brand code', get: r => r.c.advertiser.code },
  { id: 'campaign.startDate', group: 'Campaign', label: 'Campaign start date', get: r => r.c.campaign.startDate },
  { id: 'campaign.endDate', group: 'Campaign', label: 'Campaign end date', get: r => r.c.campaign.endDate },
  { id: 'campaign.audience', group: 'Campaign', label: 'Audience', get: r => r.c.campaign.audience },

  { id: 'tactic.id', group: 'Tactic', label: 'Tactic ID', get: r => list(tcs(r), t => t.id) },
  { id: 'tactic.channel', group: 'Tactic', label: 'Channel', get: r => list(tcs(r), t => t.channel) },
  { id: 'tactic.subChannel', group: 'Tactic', label: 'Sub-channel', get: r => list(tcs(r), t => t.subChannel) },
  { id: 'tactic.publisher', group: 'Tactic', label: 'Publisher / site', get: r => list(tcs(r), t => t.publisher) },
  { id: 'tactic.startDate', group: 'Tactic', label: 'Tactic start date', get: r => list(tcs(r), t => t.startDate) },
  { id: 'tactic.endDate', group: 'Tactic', label: 'Tactic end date', get: r => list(tcs(r), t => t.endDate) },
  { id: 'tactic.landingPageUrl', group: 'Tactic', label: 'Landing page URL', get: r => list(tcs(r), t => t.landingPageUrl) },
  { id: 'tactic.trackingUrl', group: 'Tracking (UTM)', label: 'Tracking link (URL with UTMs)', get: r => list(tcs(r), t => t.trackingUrl) },
  ...['source', 'medium', 'campaign', 'content', 'term'].map(
    (k): FieldDef => ({ id: `tactic.utm.${k}`, group: 'Tracking (UTM)', label: `utm_${k}`, get: r => list(tcs(r), t => t.utm[k] || '') })
  ),

  { id: 'placement.id', group: 'Placement', label: 'Placement ID', get: r => list(pls(r), p => p.id) },
  { id: 'placement.name', group: 'Placement', label: 'Placement name', get: r => list(pls(r), p => p.name) },
  ...PLACEMENT_FORMULA.filter(f => f.key !== 'channel' && f.key !== 'publisher').map(
    (f): FieldDef => ({ id: `placement.${f.key}`, group: 'Placement', label: f.label, get: r => list(pls(r), p => p.fields[f.key] || '') })
  ),

  { id: 'creative.id', group: 'Creative', label: 'Creative ID', get: r => list(crs(r), x => x.id) },
  { id: 'creative.name', group: 'Creative', label: 'Creative name', get: r => list(crs(r), x => x.name) },
  ...CREATIVE_FORMULA.map((f): FieldDef => ({ id: `creative.${f.key}`, group: 'Creative', label: f.label, get: r => list(crs(r), x => x.fields[f.key] || '') })),
];
export const FIELD_GROUPS = ['Campaign', 'Tactic', 'Tracking (UTM)', 'Placement', 'Creative'] as const;
export const fieldLabel = (id: string) => (id === 'text' ? 'Fixed text' : FIELDS.find(f => f.id === id)?.label || 'Unknown field');

/* ------------------------------------------------------------------ building the sheet */

const applyFormat = (v: string, f?: FormatId) => {
  if (!v || !f || f === 'asis') return v;
  if (f === 'upper') return v.toUpperCase();
  if (f === 'lower') return v.toLowerCase();
  if (f === 'nospaces') return v.replace(/\s+/g, '');
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(v);
  if (!m) return v;
  return f === 'date-us' ? `${m[2]}/${m[3]}/${m[1]}` : `${m[1]}${m[2]}${m[3]}`;
};

export interface Sheet {
  columns: string[];
  rows: string[][];
}

export function buildSheet(profile: Pick<ExportProfile, 'rowLevel' | 'columns'>, c: CanonicalCampaign): Sheet {
  const rows: Row[] = [];
  if (profile.rowLevel === 'campaign') rows.push({ c });
  else
    for (const t of c.tactics) {
      if (profile.rowLevel === 'tactic') rows.push({ c, t });
      else
        for (const p of t.placements.length ? t.placements : [undefined]) {
          if (profile.rowLevel === 'placement') rows.push({ c, t, p });
          else for (const cr of t.creatives.length ? t.creatives : [undefined]) rows.push({ c, t, p, cr });
        }
    }
  const value = (col: ProfileColumn, r: Row) => {
    if (col.source === 'text') return col.text || '';
    const f = FIELDS.find(x => x.id === col.source);
    if (!f) return '';
    const v = f.get(r);
    return applyFormat(Array.isArray(v) ? [...new Set(v)].join(', ') : v, col.format);
  };
  return { columns: profile.columns.map(col => col.name), rows: rows.map(r => profile.columns.map(col => value(col, r))) };
}

export const sheetToCsv = (s: Sheet) => {
  const esc = (v: string) => (/[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return [s.columns, ...s.rows].map(r => r.map(esc).join(',')).join('\r\n');
};
export const sheetToJson = (s: Sheet) => JSON.stringify(s.rows.map(r => Object.fromEntries(s.columns.map((c, i) => [c, r[i]]))), null, 2);

/* ------------------------------------------------------------------ built-in and saved profiles */

let seq = 0;
const col = (name: string, source: string, format?: FormatId, text?: string): ProfileColumn => ({ id: `c${++seq}`, name, source, format, text });
export const newColumnId = () => `c${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const BUILT_IN_PROFILES: ExportProfile[] = [
  {
    id: 'builtin-cm360-sheet',
    builtIn: true,
    name: 'CM360 bulk sheet',
    system: 'Google Campaign Manager 360',
    rowLevel: 'ad',
    columns: [
      col('Advertiser', 'advertiser.name'),
      col('Campaign Name', 'campaign.taxonomyName'),
      col('Campaign Start Date', 'campaign.startDate', 'date-us'),
      col('Campaign End Date', 'campaign.endDate', 'date-us'),
      col('Placement Group Name', 'tactic.id'),
      col('Site', 'tactic.publisher'),
      col('Placement Name', 'placement.name'),
      col('Placement Start Date', 'tactic.startDate', 'date-us'),
      col('Placement End Date', 'tactic.endDate', 'date-us'),
      col('Size', 'creative.adSize', 'nospaces'),
      col('Pricing Type', 'text', undefined, 'CPM'),
      col('Creative Name', 'creative.name'),
      col('Click-through URL', 'tactic.trackingUrl'),
    ],
  },
  {
    id: 'builtin-generic-sheet',
    builtIn: true,
    name: 'General bulk sheet (every detail)',
    system: 'Any ad server or DSP',
    rowLevel: 'ad',
    columns: [
      col('Campaign ID', 'campaign.id'),
      col('Campaign Name', 'campaign.taxonomyName'),
      col('Brand', 'advertiser.name'),
      col('Tactic ID', 'tactic.id'),
      col('Channel', 'tactic.channel'),
      col('Sub-channel', 'tactic.subChannel'),
      col('Publisher', 'tactic.publisher'),
      col('Start Date', 'tactic.startDate'),
      col('End Date', 'tactic.endDate'),
      col('Placement ID', 'placement.id'),
      col('Placement Name', 'placement.name'),
      col('Buy Type', 'placement.buyType'),
      col('Creative ID', 'creative.id'),
      col('Creative Name', 'creative.name'),
      col('Ad Size', 'creative.adSize'),
      col('Asset ID', 'creative.assetId'),
      col('Tracking URL', 'tactic.trackingUrl'),
    ],
  },
  {
    id: 'builtin-tracking-links',
    builtIn: true,
    name: 'Tracking links per tactic',
    system: 'Publishers / agencies',
    rowLevel: 'tactic',
    columns: [
      col('Campaign', 'campaign.taxonomyName'),
      col('Tactic', 'tactic.id'),
      col('Channel', 'tactic.channel'),
      col('Publisher', 'tactic.publisher'),
      col('Placements', 'placement.name'),
      col('Creatives', 'creative.name'),
      col('Landing Page', 'tactic.landingPageUrl'),
      col('Tracking Link', 'tactic.trackingUrl'),
    ],
  },
];

const LS_KEY = 'tagging360.exportProfiles.v2';
function load(): ExportProfile[] {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || '[]');
    return Array.isArray(s) ? s : [];
  } catch {
    return [];
  }
}
let custom: ExportProfile[] = load();
const listeners = new Set<() => void>();
function commit(next: ExportProfile[]) {
  custom = next;
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(custom));
  } catch {
    /* storage full */
  }
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useCustomProfiles = () => useSyncExternalStore(subscribe, () => custom);

export function saveProfile(p: Omit<ExportProfile, 'id' | 'builtIn'> & { id?: string }): ExportProfile {
  const saved: ExportProfile = { ...p, id: p.id && !p.id.startsWith('builtin-') ? p.id : `profile-${Date.now()}`, builtIn: false, updatedAt: new Date().toISOString() };
  commit(custom.some(x => x.id === saved.id) ? custom.map(x => (x.id === saved.id ? saved : x)) : [...custom, saved]);
  return saved;
}
export const deleteProfile = (id: string) => commit(custom.filter(x => x.id !== id));
