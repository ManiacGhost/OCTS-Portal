/**
 * The assistant's tools, run in the browser against the portal's own data (the server only relays Claude). Every tool
 * reads; none writes. propose_campaign only checks a campaign and returns a draft: the user creates it from the draft
 * card in the chat, through the same addCampaign the campaign form uses.
 */
import { CampaignTaxonomy, Brand } from '../../types';
import { Placement, Creative, placementsOfTactic, rootCampaignId } from '../../data/placementCreativeStore';
import { BrevoEmailRecord } from '../brevo/client';
import { campaignIdOf, campaignDates, hasTactic, tacticCode, channelLabel, statusLabel, isApproved } from '../../data/approvalStatus';
import { dictValues, dictBrandValue, isAlwaysOnType, canonicalizeFormulaInputs } from '../../data/kiteDictionary';
import { buildCampaignTaxonomy } from '../../data/taxonomyFormulas';
import { fuzzyFilter } from '../../components/common/fuzzy';

export interface ToolData {
  /** the signed-in brand's records (campaigns and the extra records that hold more tactics) */
  records: CampaignTaxonomy[];
  placements: Placement[];
  creatives: Creative[];
  emails: Record<string, BrevoEmailRecord>;
  brand: Brand | null;
  canCreate: boolean;
  canAuthor: boolean;
}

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
const byNewest = (a: { createdAt?: string; updatedAt?: string }, b: { createdAt?: string; updatedAt?: string }) =>
  (b.updatedAt || b.createdAt || '').localeCompare(a.updatedAt || a.createdAt || '');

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

function tacticSummary(t: CampaignTaxonomy, d: ToolData, full = false) {
  const root = d.records.find(x => x.id === rootCampaignId(t));
  const placements = placementsOfTactic(d.placements, t);
  const creatives = (t.tactic?.creativeIds || []).map(id => d.creatives.find(c => c.id === id)).filter(Boolean) as Creative[];
  const email = d.emails[t.id];
  const base = {
    tactic_id: tacticCode(t),
    campaign_id: root ? campaignIdOf(root) : '',
    channel: channelLabel(t),
    sub_channel: t.subChannel || '',
    publisher: t.tactic?.publisher || '',
    link: root ? campaignLink(root) : '',
  };
  if (!full) return { ...base, placements: placements.length, creatives: creatives.length, email_status: email?.status || undefined };
  return {
    ...base,
    audience: t.tactic?.targetAudience || '',
    email_audience: t.tactic?.emailAudience?.name,
    landing_page: t.tactic?.landingPageUrl || '',
    dates: t.tactic?.startDate ? `${t.tactic.startDate} to ${t.tactic.endDate}` : '',
    placements: placements.map(p => ({ placement_id: p.placementId, name: p.name })),
    creatives: creatives.map(c => ({ creative_id: c.creativeId, name: c.name, asset_id: c.fields.assetId || '' })),
    email: email
      ? {
          status: email.status,
          subject: email.subject,
          audience: email.listName,
          asset_id: email.assetId,
          sent_at: email.sentAt || undefined,
          scheduled_at: email.scheduledAt || undefined,
          stats: email.stats,
        }
      : undefined,
  };
}

const placementSummary = (p: Placement, d: ToolData) => {
  const root = d.records.find(x => x.id === p.campaignId);
  return {
    placement_id: p.placementId,
    name: p.name,
    campaign_id: root ? campaignIdOf(root) : '',
    tactics: p.tacticIds.map(id => d.records.find(r => r.id === id)).filter(Boolean).map(t => tacticCode(t!)),
    created: shortDate(p.createdAt),
    link: root ? campaignLink(root) : '',
  };
};

const creativeSummary = (c: Creative, d: ToolData) => ({
  creative_id: c.creativeId,
  name: c.name,
  asset_id: c.fields.assetId || '',
  used_by_tactics: d.records.filter(t => t.tactic?.creativeIds?.includes(c.id)).map(tacticCode),
  created: shortDate(c.createdAt),
  link: '/creatives',
});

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

export function runTool(name: string, rawInput: unknown, d: ToolData): ToolOutcome {
  // inputs stream in as they are written, so check them before use
  const input = rawInput && typeof rawInput === 'object' && !Array.isArray(rawInput) ? (rawInput as Record<string, unknown>) : null;
  if (!input) return { label: 'Tool input was incomplete', isError: true, result: { error: 'INVALID_JSON: the tool input was not a JSON object. Call the tool again.' } };

  const campaigns = d.records.filter(isCampaign).sort(byNewest);
  const tactics = d.records.filter(hasTactic).sort(byNewest);

  switch (name) {
    case 'portal_overview': {
      const count = (s: string) => campaigns.filter(c => c.status === s).length;
      const emails = Object.entries(d.emails).filter(([id]) => d.records.some(r => r.id === id));
      return {
        label: 'Checked the portal overview',
        result: {
          brand: d.brand?.name || 'none chosen',
          campaigns: campaigns.length,
          by_status: { draft: count('draft'), pending_approval: count('submitted'), approved: campaigns.filter(c => isApproved(c.status)).length, rejected: count('rejected') },
          tactics: tactics.length,
          placements: d.placements.filter(p => d.records.some(r => r.id === p.campaignId)).length,
          creatives: d.creatives.filter(c => !d.brand || c.brandId === d.brand.id).length,
          emails: { total: emails.length, sent: emails.filter(([, e]) => e.status === 'sent').length },
          links: { campaigns: '/overview', creatives: '/creatives', placements: '/placements', asset_library: '/assets', approvals: '/approvals' },
        },
      };
    }

    case 'find_records': {
      const type = str(input.type, 20);
      const query = str(input.query, 120) || '';
      const status = str(input.status, 20);
      const limit = Math.min(25, Math.max(1, Number(input.limit) || 10));
      const search = <T,>(list: T[], text: (x: T) => string) => (query ? fuzzyFilter(list, query, text, true).map(r => r.item) : list);
      if (type === 'campaign') {
        let list = campaigns;
        if (status && status !== 'any') list = list.filter(c => (status === 'approved' ? isApproved(c.status) : c.status === status));
        const hits = search(list, c => [campaignIdOf(c), c.campaignName, c.taxonomyString, c.status, c.agencyOwner].join(' '));
        return { label: query ? `Searched campaigns for "${query}"` : 'Listed campaigns', result: { total: hits.length, results: hits.slice(0, limit).map(c => campaignSummary(c, d)) } };
      }
      if (type === 'tactic') {
        const hits = search(tactics, t => [tacticCode(t), channelLabel(t), t.subChannel, t.tactic?.publisher, t.tactic?.placement, t.assetId, t.campaignName].join(' '));
        return { label: query ? `Searched tactics for "${query}"` : 'Listed tactics', result: { total: hits.length, results: hits.slice(0, limit).map(t => tacticSummary(t, d)) } };
      }
      if (type === 'placement') {
        const mine = d.placements.filter(p => d.records.some(r => r.id === p.campaignId)).sort(byNewest);
        const hits = search(mine, p => [p.placementId, p.name, ...Object.values(p.fields)].join(' '));
        return { label: query ? `Searched placements for "${query}"` : 'Listed placements', result: { total: hits.length, results: hits.slice(0, limit).map(p => placementSummary(p, d)) } };
      }
      if (type === 'creative') {
        const mine = d.creatives.filter(c => !d.brand || c.brandId === d.brand.id).sort(byNewest);
        const hits = search(mine, c => [c.creativeId, c.name, ...Object.values(c.fields)].join(' '));
        return { label: query ? `Searched creatives for "${query}"` : 'Listed creatives', result: { total: hits.length, results: hits.slice(0, limit).map(c => creativeSummary(c, d)) } };
      }
      return { label: 'Search', isError: true, result: { error: 'type must be campaign, tactic, placement or creative.' } };
    }

    case 'get_campaign': {
      const id = str(input.id, 60) || '';
      const want = id.toLowerCase();
      let c = campaigns.find(x => campaignIdOf(x).toLowerCase() === want || x.id === id);
      if (!c) {
        const t = tactics.find(x => tacticCode(x).toLowerCase() === want);
        if (t) c = d.records.find(x => x.id === rootCampaignId(t));
      }
      if (!c) return { label: `Looked up ${id}`, isError: true, result: { error: `No campaign or tactic ${id} for this brand. Use find_records to search.` } };
      const f = canonicalizeFormulaInputs(c.formulaInputs || {});
      const own = tactics.filter(t => rootCampaignId(t) === c!.id);
      const links: Record<string, string> = { campaign: campaignLink(c) };
      if (d.canAuthor) {
        links.edit_campaign = `/campaigns/${c.id}/edit`;
        if (isApproved(c.status)) {
          links.add_tactic = `/campaigns/${c.id}/tactic`;
          if (own.length) links.add_placement = `/campaigns/${c.id}/placement`;
        }
      }
      return {
        label: `Opened campaign ${campaignIdOf(c)}`,
        result: {
          ...campaignSummary(c, d),
          formula: f,
          agency: c.agencyOwner,
          review_notes: c.reviewNotes,
          tactics: own.map(t => tacticSummary(t, d, true)),
          links,
          note: isApproved(c.status) ? undefined : 'Tactics can be added once the campaign is approved.',
        },
      };
    }

    case 'get_field_values': {
      const asked = (Array.isArray(input.fields) ? input.fields : [input.field]).map(f => str(f, 40) || '').filter(Boolean).slice(0, 12);
      const unknown = asked.filter(f => !FIELD_DICT[f]);
      if (!asked.length || unknown.length)
        return { label: 'Checked allowed values', isError: true, result: { error: `Unknown field ${unknown.join(', ') || '(none given)'}.`, fields: Object.keys(FIELD_DICT) } };
      const result: Record<string, unknown> = {};
      for (const f of asked) result[f] = { values: dictValues(FIELD_DICT[f].dict).slice(0, 200), form_default: defaultFor(f) };
      const names = asked.map(f => FIELD_DICT[f].label.toLowerCase());
      return { label: `Checked the allowed values for ${names.length > 2 ? `${names.length} fields` : names.join(' and ')}`, result };
    }

    case 'propose_campaign':
      return proposeCampaign(input, d);

    default:
      return { label: `Unknown tool ${name}`, isError: true, result: { error: `There is no tool called ${name}.` } };
  }
}
