/**
 * The assistant's tools, run in the browser against the portal's own data (the server only relays the model).
 * search and get read the knowledge graph (graph.ts), which holds every record the portal has; none of the tools
 * writes. propose_campaign only checks a campaign and returns a draft: the user creates it from the draft card in the
 * chat, through the same addCampaign the campaign form uses.
 */
import { CampaignTaxonomy } from '../../types';
import { rootCampaignId } from '../../data/placementCreativeStore';
import { campaignIdOf, campaignDates, hasTactic, statusLabel } from '../../data/approvalStatus';
import { dictValues, dictBrandValue, isAlwaysOnType } from '../../data/kiteDictionary';
import { buildCampaignTaxonomy } from '../../data/taxonomyFormulas';
import { GraphData, KnowledgeGraph, buildGraph, search, getNodes, graphSummary, NODE_TYPES } from './graph';

export interface ToolData extends GraphData {
  canCreate: boolean;
  canAuthor: boolean;
}

// one graph per data snapshot: every tool call of a round shares it
const graphs = new WeakMap<ToolData, KnowledgeGraph>();
export const graphOf = (d: ToolData): KnowledgeGraph => {
  let g = graphs.get(d);
  if (!g) graphs.set(d, (g = buildGraph(d)));
  return g;
};
/** the summary sent with each question */
export const dataSummary = (d: ToolData) => graphSummary(graphOf(d));

/** A campaign the assistant drafted, waiting for the user's click. */
export interface CampaignDraft {
  campaignName: string;
  /** formula inputs as the campaign form builds them */
  formulaInputs: Record<string, string>;
  taxonomyString: string;
  startDate: string;
  endDate: string;
  therapeuticAreaId: string;
  brandId: string;
  audience: string;
  quarter: string;
  /** label/value pairs shown on the card */
  rows: { label: string; value: string }[];
}

export interface ToolOutcome {
  /** what goes back to Claude */
  result: unknown;
  isError?: boolean;
  /** shown in the chat as a small activity line */
  label: string;
  draft?: CampaignDraft;
}

// ----------------------------------------------------------------------------------------------- helpers

const campaignLink = (c: CampaignTaxonomy) => `/overview?campaign=${encodeURIComponent(campaignIdOf(c))}`;
const shortDate = (iso?: string) => (iso || '').slice(0, 10);
const isCampaign = (c: CampaignTaxonomy) => !c.parentCampaignId;

const str = (v: unknown, max = 200): string | undefined => (typeof v === 'string' ? v.trim().slice(0, max) : undefined);

function campaignSummary(c: CampaignTaxonomy, d: ToolData) {
  const dates = campaignDates(c);
  return {
    campaign_id: campaignIdOf(c),
    name: c.campaignName,
    status: statusLabel(c.status),
    taxonomy_string: c.taxonomyString,
    dates: dates.start ? `${dates.start} to ${dates.end}` : '',
    tactics: d.records.filter(x => hasTactic(x) && rootCampaignId(x) === c.id).length,
    created: shortDate(c.createdAt),
    link: campaignLink(c),
  };
}

// ----------------------------------------------------------------------------------------------- the tools

const FIELD_DICT: Record<string, { dict: string; label: string; key: string }> = {
  country: { dict: 'country', label: 'Country', key: 'country' },
  ta: { dict: 'ta', label: 'Therapeutic area', key: 'ta' },
  indication: { dict: 'indc', label: 'Indication', key: 'indication' },
  messaging_type: { dict: 'messaging_type', label: 'Messaging type', key: 'messagingType' },
  audience: { dict: 'target', label: 'Audience', key: 'audience' },
  segment_name: { dict: 'segment_name', label: 'Segment name', key: 'segmentName' },
  segment_value: { dict: 'segment_value', label: 'Segment value', key: 'segmentValue' },
  campaign_type: { dict: 'alrt_typ', label: 'Campaign type', key: 'campaignType' },
  objective: { dict: 'objective', label: 'Objective', key: 'objective' },
};

/** The campaign form's defaults, used when the user didn't say. */
function defaultFor(field: string): string {
  const v = dictValues(FIELD_DICT[field].dict);
  const pick = (want: string) => v.find(x => x.toLowerCase() === want.toLowerCase());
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
      return v[0] || '';
  }
}

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function proposeCampaign(input: Record<string, unknown>, d: ToolData): ToolOutcome {
  const label = 'Drafted a campaign';
  if (!d.canCreate) return { label, isError: true, result: { error: "This user's role cannot create campaigns." } };
  if (!d.brand) return { label, isError: true, result: { error: 'No brand is chosen. Ask the user to pick one with Switch at the top of the page.' } };

  const problems: string[] = [];
  const defaulted: string[] = [];
  const values: Record<string, string> = {};
  for (const [field, meta] of Object.entries(FIELD_DICT)) {
    const given = str(input[field], 120);
    const allowed = dictValues(meta.dict);
    if (!given) {
      if (['segment_name', 'segment_value', 'objective'].includes(field)) {
        problems.push(`${meta.label} is required. Allowed: ${allowed.slice(0, 40).join(', ')}`);
      } else {
        values[field] = defaultFor(field);
        defaulted.push(`${meta.label}: ${values[field]}`);
      }
      continue;
    }
    const match = allowed.find(a => a.toLowerCase() === given.toLowerCase());
    if (!match) problems.push(`"${given}" is not an allowed ${meta.label.toLowerCase()}. Allowed: ${allowed.slice(0, 40).join(', ')}`);
    else values[field] = match;
  }

  const name = str(input.campaign_name, 120);
  if (!name) problems.push('campaign_name is required.');
  const alwaysOn = isAlwaysOnType(values.campaign_type || '');
  const start = str(input.start_date, 10) || '';
  let end = str(input.end_date, 10) || '';
  if (!ISO.test(start)) problems.push('start_date must be YYYY-MM-DD.');
  if (alwaysOn && ISO.test(start)) {
    end = `${start.slice(0, 4)}-12-31`;
  } else if (!alwaysOn) {
    if (!ISO.test(end)) problems.push('end_date (YYYY-MM-DD) is required unless the campaign type is Always On.');
    else if (ISO.test(start) && end < start) problems.push('end_date is before start_date.');
  }
  if (problems.length) return { label, isError: true, result: { problems, defaults_used: defaulted } };

  // the same inputs the campaign form builds (AgencyDashboard)
  const startDate = alwaysOn ? `${start.slice(0, 7)}-01` : start;
  const formulaInputs: Record<string, string> = {
    country: values.country,
    ta: values.ta,
    product: dictBrandValue(d.brand.name, d.brand.code),
    indication: values.indication,
    messagingType: values.messaging_type,
    audience: values.audience,
    segmentName: values.segment_name,
    segmentValue: values.segment_value,
    campaignType: values.campaign_type,
    objective: values.objective,
    date: `${startDate.slice(0, 7).replace('-', '')}-${end.slice(0, 7).replace('-', '')}`,
  };
  const built = buildCampaignTaxonomy(formulaInputs);
  const duplicate = d.records.find(c => isCampaign(c) && c.taxonomyString === built.string);
  if (duplicate)
    return {
      label,
      isError: true,
      result: { problems: [`A campaign with this exact taxonomy string already exists: ${campaignIdOf(duplicate)} (${duplicate.campaignName}).`], existing: campaignSummary(duplicate, d) },
    };

  const draft: CampaignDraft = {
    campaignName: name!,
    formulaInputs,
    taxonomyString: built.string,
    startDate,
    endDate: end,
    therapeuticAreaId: /hem/i.test(values.ta) ? 'ta-hem' : 'ta-cart',
    brandId: d.brand.id,
    audience: values.audience,
    quarter: `${startDate.slice(0, 4)}-Q${Math.ceil(Number(startDate.slice(5, 7) || '1') / 3)}`,
    rows: [
      { label: 'Product', value: formulaInputs.product },
      ...Object.entries(FIELD_DICT).map(([f, m]) => ({ label: m.label, value: values[f] })),
      { label: 'Dates', value: `${startDate} to ${end}` },
    ],
  };
  return {
    label,
    draft,
    result: {
      shown_to_user: true,
      note: 'A draft card is now shown to the user with Create and Save draft buttons. Nothing has been created yet.',
      taxonomy_string: built.string,
      defaults_used: defaulted,
    },
  };
}

const TYPE_SET = new Set<string>(NODE_TYPES.map(t => t.type));
const strList = (v: unknown, max = 12) => (Array.isArray(v) ? v : typeof v === 'string' ? [v] : []).map(x => str(x, 120) || '').filter(Boolean).slice(0, max);

export function runTool(name: string, rawInput: unknown, d: ToolData): ToolOutcome {
  // inputs stream in as they are written, so check them before use
  const input = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? (rawInput as Record<string, unknown>) : null;
  if (!input) return { label: 'Tool input was incomplete', isError: true, result: { error: 'INVALID_JSON: the tool input was not a JSON object. Call the tool again.' } };

  switch (name) {
    case 'search': {
      const types = strList(input.types);
      const bad = types.filter(t => !TYPE_SET.has(t));
      if (bad.length) return { label: 'Searched the portal', isError: true, result: { error: `Unknown type ${bad.join(', ')}.`, types: [...TYPE_SET] } };
      const where: Record<string, string> = {};
      if (input.where && typeof input.where === 'object' && !Array.isArray(input.where))
        for (const [k, v] of Object.entries(input.where as Record<string, unknown>)) if (typeof v === 'string' || typeof v === 'number') where[k.slice(0, 40)] = String(v).slice(0, 120);
      const query = str(input.query, 160);
      const out = search(graphOf(d), {
        query,
        types,
        where,
        linked_to: str(input.linked_to, 120),
        group_by: str(input.group_by, 40),
        limit: Number(input.limit) || undefined,
      });
      const what = types.length ? types.map(t => t.replace(/_/g, ' ')).join(', ') : 'the portal';
      const label = input.group_by ? `Counted ${what} by ${String(input.group_by).replace(/_/g, ' ')}` : query ? `Searched ${what} for "${query}"` : `Listed ${what}`;
      return { label, isError: 'error' in out || undefined, result: out };
    }

    case 'get': {
      const ids = strList(input.ids, 8);
      if (!ids.length) return { label: 'Opened a record', isError: true, result: { error: 'ids is required: graph ids from search, or record ids such as cp202608001.' } };
      const out = getNodes(graphOf(d), ids, input.depth === 2 ? 2 : 1).flat();
      const titles = out.map(o => ('title' in o ? (o as { title: string }).title : (o as { ref: string }).ref)).slice(0, 2);
      return { label: `Opened ${titles.join(', ')}${out.length > 2 ? ` and ${out.length - 2} more` : ''}`, result: out };
    }

    case 'propose_campaign':
      return proposeCampaign(input, d);

    default:
      return { label: `Unknown tool ${name}`, isError: true, result: { error: `There is no tool called ${name}.` } };
  }
}
