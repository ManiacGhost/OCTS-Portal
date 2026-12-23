/**
 * The assistant's tools, run in the browser against the portal's own data (the server only relays the model).
 * search and get read the knowledge graph (graph.ts), which holds every record the portal has; none of the tools
 * writes. propose_campaign fills a campaign draft (campaignDraft.ts) for the card in the chat; the user edits it there and
 * creates it through the same addCampaign the campaign form uses.
 */
import { CampaignTaxonomy } from '../../types';
import { rootCampaignId } from '../../data/placementCreativeStore';
import { campaignIdOf, campaignDates, hasTactic, statusLabel } from '../../data/approvalStatus';
import { dictValues, isAlwaysOnType } from '../../data/kiteDictionary';
import { fuzzyFilter } from '../../components/common/fuzzy';
import { DraftFields, CAMPAIGN_FIELDS, blankDraft, draftFromCampaign, matchValue, parseDate, checkDraft } from './campaignDraft';
import { GraphData, KnowledgeGraph, buildGraph, search, getNodes, graphSummary, NODE_TYPES } from './graph';

export interface ToolData extends GraphData {
  canCreate: boolean;
  canAuthor: boolean;
  /** the newest draft card still open in this chat: propose_campaign updates it */
  openDraft?: DraftFields | null;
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

export type { DraftFields } from './campaignDraft';

export interface ToolOutcome {
  /** what goes back to Claude */
  result: unknown;
  isError?: boolean;
  /** shown in the chat as a small activity line */
  label: string;
  /** a campaign draft for the card */
  draft?: DraftFields;
  /** the draft updates the open card instead of adding one */
  replaceOpen?: boolean;
  /** when every tool of a round gives one, the turn ends with it (no second request to the model) */
  reply?: string;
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

/** propose_campaign: fill a draft from what the user said. Never refuses for missing fields: the card asks for them. */
function proposeCampaign(input: Record<string, unknown>, d: ToolData): ToolOutcome {
  if (!d.canCreate) return { label: 'Drafted a campaign', isError: true, result: { error: "This user's role cannot create campaigns." } };
  if (!d.brand) return { label: 'Drafted a campaign', isError: true, result: { error: 'No brand is chosen. Ask the user to pick one with Switch at the top of the page.' } };

  const updating = !!d.openDraft && input.new_draft !== true;
  const notes: string[] = [];
  let f: DraftFields = updating ? structuredClone(d.openDraft!) : blankDraft();

  // copy an existing campaign
  const basedOn = str(input.based_on, 120);
  if (basedOn) {
    const want = basedOn.toLowerCase();
    const list = d.records.filter(isCampaign);
    const c =
      list.find(x => campaignIdOf(x).toLowerCase() === want || x.id.toLowerCase() === want) ||
      list.find(x => x.campaignName.toLowerCase() === want) ||
      fuzzyFilter(list, basedOn, x => `${campaignIdOf(x)} ${x.campaignName}`, true)[0]?.item;
    if (c) f = draftFromCampaign(c);
    else notes.push(`No campaign matches "${basedOn}" to copy from; started from the defaults.`);
  }

  const filled: string[] = [];
  const unmatched: { field: string; said: string; allowed: string[] }[] = [];
  for (const m of CAMPAIGN_FIELDS) {
    const said = str(input[m.field], 120);
    if (!said) continue;
    const v = matchValue(m.field, said);
    if (v) {
      f.values[m.field] = v;
      f.source[m.field] = 'you';
      filled.push(`${m.label}: ${v}`);
    } else {
      f.values[m.field] = '';
      delete f.source[m.field];
      unmatched.push({ field: m.label, said, allowed: dictValues(m.dict) });
    }
  }
  const name = str(input.campaign_name, 120);
  if (name) {
    f.name = name;
    f.nameAuto = false;
  }
  const start = str(input.start_date, 12);
  const end = str(input.end_date, 12);
  if (start) {
    const p = parseDate(start);
    if (p) f.start = p;
    else notes.push(`Couldn't read the start date "${start}".`);
  }
  if (end) {
    const p = parseDate(end, true);
    if (p) f.end = p;
    else notes.push(`Couldn't read the end date "${end}".`);
  }

  // dates with an end but no campaign type: Always On (the default) would ignore the end, so let the user choose
  if (end && !str(input.campaign_type) && f.source.campaign_type === 'default' && isAlwaysOnType(f.values.campaign_type || '')) {
    f.values.campaign_type = '';
    delete f.source.campaign_type;
  }

  const check = checkDraft(f, d.brand);
  const duplicate = check.ready ? d.records.find(c => isCampaign(c) && c.taxonomyString === check.taxonomyString) : undefined;

  // the reply shown under the card: the turn ends here, without another round trip to the model
  const lines: string[] = [];
  lines.push(updating ? 'I updated the draft.' : basedOn && f.basedOn ? `Here's a copy of ${f.basedOn} to adjust.` : "Here's your campaign draft.");
  if (unmatched.length) lines.push(unmatched.map(u => `"${u.said}" isn't a ${u.field.toLowerCase()} in the dictionary, so pick one on the card.`).join(' '));
  lines.push(...notes);
  if (duplicate) lines.push(`A campaign with the same taxonomy string already exists: ${campaignIdOf(duplicate)}. Change a field to make it different.`);
  else if (check.missing.length) lines.push(`Pick ${listOf(check.missing.map(s => s.toLowerCase()))} on the card, then create it.`);
  else lines.push('Everything is filled in. Check it and click Create, or tell me what to change.');

  return {
    label: updating ? 'Updated the campaign draft' : 'Drafted a campaign',
    draft: f,
    replaceOpen: updating,
    reply: lines.join(' '),
    result: {
      shown_to_user: true,
      note: 'The draft card is shown and the user can edit every field on it. Nothing has been created yet.',
      filled_from_user: filled,
      unmatched,
      still_needed: check.missing,
      duplicate_of: duplicate ? campaignIdOf(duplicate) : undefined,
      taxonomy_string: check.taxonomyString,
    },
  };
}

const listOf = (a: string[]) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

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
