/**
 * A campaign being drafted in the chat. The assistant fills what the user said (propose_campaign), the card lets the
 * user change any field with a click, and Create builds the campaign exactly as the campaign form does
 * (AgencyDashboard): same formula inputs, taxonomy string, dates and quarter.
 *
 * A draft is never refused for missing fields: whatever is missing is simply left for the user to pick on the card.
 */
import { Brand, CampaignTaxonomy } from '../../types';
import { dictValues, dictBrandValue, isAlwaysOnType, canonicalizeFormulaInputs } from '../../data/kiteDictionary';
import { buildCampaignTaxonomy } from '../../data/taxonomyFormulas';
import { campaignIdOf, campaignDates } from '../../data/approvalStatus';

export const CAMPAIGN_FIELDS = [
  { field: 'country', dict: 'country', label: 'Country', key: 'country' },
  { field: 'ta', dict: 'ta', label: 'Therapeutic area', key: 'ta' },
  { field: 'indication', dict: 'indc', label: 'Indication', key: 'indication' },
  { field: 'messaging_type', dict: 'messaging_type', label: 'Messaging type', key: 'messagingType' },
  { field: 'audience', dict: 'target', label: 'Audience', key: 'audience' },
  { field: 'segment_name', dict: 'segment_name', label: 'Segment name', key: 'segmentName' },
  { field: 'segment_value', dict: 'segment_value', label: 'Segment value', key: 'segmentValue' },
  { field: 'campaign_type', dict: 'alrt_typ', label: 'Campaign type', key: 'campaignType' },
  { field: 'objective', dict: 'objective', label: 'Objective', key: 'objective' },
] as const;
export type CampaignField = (typeof CAMPAIGN_FIELDS)[number]['field'];
export const fieldMeta = (f: string) => CAMPAIGN_FIELDS.find(m => m.field === f);

/** fields with no form default: the user has to choose them */
export const REQUIRED_FIELDS: CampaignField[] = ['segment_name', 'segment_value', 'objective'];

/** where a value came from, shown on the card */
export type FieldSource = 'you' | 'default' | 'copied';

export interface DraftFields {
  /** free-text marketing name, not part of the formula */
  name: string;
  /** true while the name is the suggested one: it then follows the fields as they change */
  nameAuto: boolean;
  values: Record<string, string>;
  /** YYYY-MM-DD; for Always On only the month counts (it runs to 31 December) */
  start: string;
  /** YYYY-MM-DD; unused for Always On */
  end: string;
  source: Record<string, FieldSource>;
  /** the campaign this one was copied from */
  basedOn?: string;
}

const ci = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const pad = (n: number) => String(n).padStart(2, '0');
const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** The campaign form's defaults (AgencyDashboard). */
function defaultValue(field: string): string {
  const meta = fieldMeta(field)!;
  const v = dictValues(meta.dict);
  const pick = (want: string) => v.find(x => ci(x, want));
  switch (field) {
    case 'country':
      return pick('US') || v[0] || '';
    case 'messaging_type':
      return pick('Branded') || v[0] || '';
    case 'audience':
      return pick('HCP') || v[0] || '';
    case 'campaign_type':
      return v.find(isAlwaysOnType) || v[0] || '';
    default:
      return REQUIRED_FIELDS.includes(field as CampaignField) ? '' : v[0] || '';
  }
}

/** A blank draft: the form's defaults, starting on the 1st of next month. */
export function blankDraft(today = new Date()): DraftFields {
  const values: Record<string, string> = {};
  const source: Record<string, FieldSource> = {};
  for (const m of CAMPAIGN_FIELDS) {
    values[m.field] = defaultValue(m.field);
    if (values[m.field]) source[m.field] = 'default';
  }
  const y = today.getFullYear();
  const m = today.getMonth() + 2; // next month, 1-based
  const start = m > 12 ? `${y + 1}-01-01` : `${y}-${pad(m)}-01`;
  return { name: '', nameAuto: true, values, start, end: '', source };
}

// everyday words for dictionary values
const SYNONYMS: Record<string, string[]> = {
  audience: ['hcp:doctor', 'hcp:doctors', 'hcp:physician', 'hcp:physicians', 'hcp:oncologist', 'hcp:oncologists', 'hcp:hcps', 'hcp:clinician', 'hcp:clinicians', 'dtc:consumer', 'dtc:consumers', 'dtc:public', 'dtp:patient', 'dtp:patients', 'dtp:caregiver', 'dtp:caregivers', 'managed markets:payer', 'managed markets:payers'],
  campaign_type: ['always on:alwayson', 'always on:evergreen', 'always on:ongoing', 'marketing led:marketing', 'nba:next best action'],
  segment_value: ['p1:priority 1', 'p1:tier 1', 'p2:priority 2', 'p2:tier 2', 'p3:priority 3', 'p3:tier 3'],
  messaging_type: ['unbranded:disease awareness', 'branded:brand'],
};

/** The dictionary value meant by `given` (case, spacing, plurals, abbreviations and everyday words allowed). */
export function matchValue(field: string, given: string): string | undefined {
  const meta = fieldMeta(field);
  if (!meta || !given.trim()) return undefined;
  const allowed = dictValues(meta.dict);
  const g = flat(given);
  const exact = allowed.find(a => ci(a, given)) || allowed.find(a => flat(a) === g);
  if (exact) return exact;
  for (const pair of SYNONYMS[field] || []) {
    const [to, word] = pair.split(':');
    if (flat(word) === g) return allowed.find(a => ci(a, to));
  }
  // plurals and longer phrasings: "treaters", "awareness campaign", "P1 treaters"
  const contained = allowed.filter(a => flat(a).length >= 2 && g.includes(flat(a))).sort((a, b) => flat(b).length - flat(a).length);
  if (contained.length) return contained[0];
  const within = allowed.filter(a => g.length >= 3 && flat(a).includes(g));
  return within.length === 1 ? within[0] : undefined;
}

/** YYYY-MM-DD, YYYY-MM or YYYY-Qn; `asEnd` picks the last day of a month or quarter. */
export function parseDate(s: string, asEnd = false): string | null {
  const t = s.trim().toUpperCase();
  let m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  if (m) return t;
  m = /^(\d{4})-(\d{1,2})$/.exec(t);
  if (m) {
    const y = +m[1], mo = +m[2];
    if (mo < 1 || mo > 12) return null;
    return `${y}-${pad(mo)}-${asEnd ? pad(lastDay(y, mo)) : '01'}`;
  }
  m = /^(\d{4})-?Q([1-4])$/.exec(t);
  if (m) {
    const y = +m[1], q = +m[2];
    const mo = asEnd ? q * 3 : q * 3 - 2;
    return `${y}-${pad(mo)}-${asEnd ? pad(lastDay(y, mo)) : '01'}`;
  }
  return null;
}

export interface DraftCheck {
  /** labels of what is still needed before Create */
  missing: string[];
  ready: boolean;
  alwaysOn: boolean;
  product: string;
  formulaInputs: Record<string, string>;
  taxonomyString: string;
  startDate: string;
  endDate: string;
  quarter: string;
  therapeuticAreaId: string;
  name: string;
}

/** Everything Create needs, built as the campaign form builds it. */
export function checkDraft(f: DraftFields, brand: Brand | null): DraftCheck {
  const v = f.values;
  const alwaysOn = isAlwaysOnType(v.campaign_type || '');
  const startDate = f.start ? (alwaysOn ? `${f.start.slice(0, 7)}-01` : f.start) : '';
  const endDate = alwaysOn ? (startDate ? `${startDate.slice(0, 4)}-12-31` : '') : f.end;
  const product = brand ? dictBrandValue(brand.name, brand.code) : '';
  const formulaInputs: Record<string, string> = { product };
  for (const m of CAMPAIGN_FIELDS) formulaInputs[m.key] = v[m.field] || '';
  formulaInputs.date = startDate && endDate ? `${startDate.slice(0, 7).replace('-', '')}-${endDate.slice(0, 7).replace('-', '')}` : '';
  const name = (f.nameAuto ? suggestName(f, brand) : f.name).trim();

  const missing: string[] = [];
  if (!brand) missing.push('Brand');
  for (const m of CAMPAIGN_FIELDS) if (!v[m.field]) missing.push(m.label);
  if (!name) missing.push('Campaign name');
  if (!startDate) missing.push(alwaysOn ? 'Start month' : 'Start date');
  else if (!alwaysOn && (!endDate || endDate < startDate)) missing.push(endDate ? 'An end date after the start' : 'End date');

  return {
    missing,
    ready: missing.length === 0,
    alwaysOn,
    product,
    formulaInputs,
    taxonomyString: buildCampaignTaxonomy(formulaInputs).string,
    startDate,
    endDate,
    quarter: startDate ? `${startDate.slice(0, 4)}-Q${Math.ceil(Number(startDate.slice(5, 7) || '1') / 3)}` : '',
    therapeuticAreaId: /hem/i.test(v.ta || '') ? 'ta-hem' : 'ta-cart',
    name,
  };
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLabel = (iso: string) => (iso ? `${MONTHS[+iso.slice(5, 7) - 1]} ${iso.slice(0, 4)}` : '');

/** e.g. "Yescarta LBCL Treater P1 awareness, Jul 2026" */
export function suggestName(f: DraftFields, brand: Brand | null): string {
  const v = f.values;
  const brandShort = brand?.name.split(/[ (®™]/)[0] || '';
  const seg = [v.segment_name && v.segment_name.charAt(0) + v.segment_name.slice(1).toLowerCase(), v.segment_value].filter(Boolean).join(' ');
  const parts = [brandShort, v.indication, seg, v.objective].filter(Boolean).join(' ');
  if (!parts) return '';
  return `${parts}${f.start ? `, ${isAlwaysOnType(v.campaign_type || '') ? 'Always On from ' : ''}${monthLabel(f.start)}` : ''}`;
}

/** A draft copied from an existing campaign (its fields and dates). */
export function draftFromCampaign(c: CampaignTaxonomy): DraftFields {
  const fi = canonicalizeFormulaInputs(c.formulaInputs || {});
  const values: Record<string, string> = {};
  const source: Record<string, FieldSource> = {};
  for (const m of CAMPAIGN_FIELDS) {
    values[m.field] = matchValue(m.field, fi[m.key] || '') || fi[m.key] || defaultValue(m.field);
    if (values[m.field]) source[m.field] = 'copied';
  }
  const d = campaignDates(c);
  return { name: `${c.campaignName} (copy)`, nameAuto: false, values, start: d.start || '', end: d.end || '', source, basedOn: campaignIdOf(c) };
}

/** Chats saved before the editable card kept the finished draft; read them as fields. */
export function asDraftFields(d: unknown): DraftFields {
  const o = (d || {}) as Record<string, any>;
  if (o.values && typeof o.values === 'object') return o as DraftFields;
  const fi = canonicalizeFormulaInputs(o.formulaInputs || {});
  const values: Record<string, string> = {};
  for (const m of CAMPAIGN_FIELDS) values[m.field] = fi[m.key] || '';
  return { name: o.campaignName || '', nameAuto: false, values, start: o.startDate || '', end: o.endDate || '', source: {} };
}

/** One line per field, for the model's context. */
export function describeDraft(f: DraftFields, brand: Brand | null): string {
  const c = checkDraft(f, brand);
  const vals = CAMPAIGN_FIELDS.map(m => `${m.field}=${f.values[m.field] || '(empty)'}`).join(', ');
  const dates = c.alwaysOn ? `start month ${f.start.slice(0, 7) || '(empty)'}` : `${f.start || '(empty)'} to ${f.end || '(empty)'}`;
  return `name "${c.name || '(empty)'}"; ${vals}; ${dates}${c.missing.length ? `; still needed: ${c.missing.join(', ')}` : '; ready to create'}`;
}

// ------------------------------------------------------------------------------------------- instant drafts
//
// A plain request such as "create an awareness campaign for HCP treaters, P1, in Q3 2027" is read right here, so the
// card appears at once instead of after a round trip to the model. Anything less plain (copying a campaign, editing
// a draft, questions) still goes to the model.

const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*';
const monthNo = (m: string) => ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'].indexOf(m.slice(0, 3).toLowerCase()) + 1;
// dictionary values that are also everyday words: only matched when written exactly as in the dictionary
const CASE_SENSITIVE = new Set(['all', 'multi', 'unknown', 'not applicable', 'oe', 'mm', 'fl', 'portfolio']);
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** propose_campaign input for a plain "create a campaign" request, or null when the model should handle it. */
export function parseCampaignRequest(text: string, today = new Date()): Record<string, unknown> | null {
  const t = text.trim();
  if (!/\b(create|set ?up|make|start|launch|draft|build|new|plan)\b[\s\S]*\bcampaigns?\b/i.test(t)) return null;
  // copies, edits and questions need the model
  if (/\b(like|same as|copy|clone|based on|similar|duplicate|change|update|edit)\b|\bcp\d{6,}|\?\s*$|^(how|what|which|why|can|could|should|is|are|do|does|show|list|tell)\b/i.test(t)) return null;

  const input: Record<string, unknown> = {};
  for (const m of CAMPAIGN_FIELDS) {
    if (m.field === 'country' || m.field === 'ta') continue;
    const words: [string, string][] = dictValues(m.dict).map(v => [v, v]);
    for (const pair of SYNONYMS[m.field] || []) {
      const [to, word] = pair.split(':');
      const v = dictValues(m.dict).find(a => ci(a, to));
      if (v) words.push([v, word]);
    }
    // longest first, so "Managed Markets" wins over "MM" and "DLBCL" over "LBCL"
    words.sort((a, b) => b[1].length - a[1].length);
    for (const [value, word] of words) {
      const exactCase = CASE_SENSITIVE.has(word.toLowerCase());
      const re = new RegExp(`(^|[^A-Za-z0-9])${esc(word).replace(/\\? /g, '[\\s-]?')}s?(?=$|[^A-Za-z0-9])`, exactCase ? '' : 'i');
      if (re.test(t)) {
        input[m.field] = value;
        break;
      }
    }
  }

  // dates
  const thisYear = today.getFullYear();
  const yearFor = (month: number, y?: string) => (y ? +y : month < today.getMonth() + 1 ? thisYear + 1 : thisYear);
  let m: RegExpExecArray | null;
  if ((m = /\bQ([1-4])(?:\s*(?:of\s*)?'?(\d{4}|\d{2}))?\b/i.exec(t))) {
    const q = +m[1];
    const y = m[2] ? (m[2].length === 2 ? `20${m[2]}` : m[2]) : String(yearFor(q * 3));
    input.start_date = `${y}-Q${q}`;
    input.end_date = `${y}-Q${q}`;
  } else if ((m = new RegExp(`\\b${MONTH_RE}\\s*(\\d{4})?\\s*(?:to|-|through|until|till)\\s*${MONTH_RE}\\s*(\\d{4})?`, 'i').exec(t))) {
    const a = monthNo(m[1]), b = monthNo(m[3]);
    const ya = yearFor(a, m[2] || m[4]);
    const yb = m[4] ? +m[4] : b < a ? ya + 1 : ya;
    input.start_date = `${ya}-${pad(a)}`;
    input.end_date = `${yb}-${pad(b)}`;
  } else if ((m = /\bnext quarter\b/i.exec(t))) {
    const q = Math.floor(today.getMonth() / 3) + 2;
    const y = q > 4 ? thisYear + 1 : thisYear;
    input.start_date = input.end_date = `${y}-Q${q > 4 ? 1 : q}`;
  } else if (/\bnext month\b/i.test(t)) {
    const mo = today.getMonth() + 2;
    input.start_date = mo > 12 ? `${thisYear + 1}-01` : `${thisYear}-${pad(mo)}`;
  } else if ((m = new RegExp(`\\b(?:from|starting|start|in|beginning)\\s+(?:in\\s+)?${MONTH_RE}\\s*(\\d{4})?`, 'i').exec(t))) {
    const a = monthNo(m[1]);
    input.start_date = `${yearFor(a, m[2])}-${pad(a)}`;
  }

  if ((m = /\b(?:called|named|name it|titled)\s+["“']?([^"”'\n]+?)["”']?(?=\s*(?:,|\.|;|$|\bfor\b|\bwith\b|\bin\b))/i.exec(t))) input.campaign_name = m[1].trim();
  return input;
}
