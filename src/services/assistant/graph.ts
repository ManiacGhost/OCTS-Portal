/**
 * The assistant's knowledge graph: every record the portal holds, as linked nodes, built in the browser from the same
 * stores the pages read (so answers match what the pages show) and rebuilt whenever a tool runs.
 *
 * Nodes: campaigns, tactics, placements, creatives, assets, emails, dictionary fields and their values, dictionary
 * change requests and history, PLD template fields, Content MDM and Journey Metadata records, IVA slides and HVA
 * elements, tagging-strategy scopes and taxonomy dimensions, key-message topics, programs and analytics.
 * Edges join them (campaign -> tactic -> placement, tactic -> creative -> asset, campaign -> the dictionary values it
 * uses, MDM record <-> journey record by asset ...), and every edge can be walked both ways.
 */
import { CampaignTaxonomy, Brand, Topic, ProgramOverview, AnalyticsSummary } from '../../types';
import { Placement, Creative, placementsOfTactic, rootCampaignId } from '../../data/placementCreativeStore';
import { BrevoEmailRecord } from '../brevo/client';
import { LibraryAsset } from '../assets/assetLibrary';
import { campaignIdOf, campaignDates, hasTactic, tacticCode, channelLabel, statusLabel } from '../../data/approvalStatus';
import { DictField, DictChange, DictLogEntry, FORMULA_FIELD_KEY, canonicalizeFormulaInputs } from '../../data/kiteDictionary';
import { PLD_SEED } from '../../data/pldSeed';
import { KITE_CHANNELS, KITE_DIMENSIONS, kiteSubChannels } from '../../data/kiteTaxonomy';
import { getSelectedDimensions } from '../../data/brandStrategyStore';
import { buildMetadataRecords } from '../../components/common/MetadataRecordsTable';
import { CONTENT_MDM_COLUMNS, CONTENT_MDM_COUNT } from '../../pages/ContentMdmPage';
import { JOURNEY_COLUMNS, JOURNEY_COUNT } from '../../pages/JourneyMetadataPage';
import { IVA_ROWS, HVA_TABLE_ROWS } from '../../pages/IvaPage';
import { fuzzyFilter } from '../../components/common/fuzzy';
import { highlightLink } from '../../components/common/recordHighlight';

export interface GraphData {
  /** the signed-in brand's records (campaigns and the extra records that hold more tactics) */
  records: CampaignTaxonomy[];
  placements: Placement[];
  creatives: Creative[];
  emails: Record<string, BrevoEmailRecord>;
  assets: LibraryAsset[];
  brand: Brand | null;
  brands: Brand[];
  dict: { fields: DictField[]; changes: DictChange[]; log: DictLogEntry[] };
  keyMessages: Topic[];
  programs: ProgramOverview[];
  analytics: AnalyticsSummary | null;
}

export type NodeType =
  | 'campaign'
  | 'tactic'
  | 'placement'
  | 'creative'
  | 'asset'
  | 'email'
  | 'dict_field'
  | 'dict_value'
  | 'dict_change'
  | 'dict_history'
  | 'template_field'
  | 'content_mdm'
  | 'journey'
  | 'iva_slide'
  | 'hva_element'
  | 'strategy_scope'
  | 'dimension'
  | 'topic'
  | 'subtopic'
  | 'program'
  | 'analytics';

export const NODE_TYPES: { type: NodeType; about: string }[] = [
  { type: 'campaign', about: 'campaigns of the signed-in brand (status, dates, formula values)' },
  { type: 'tactic', about: 'tactics under campaigns (channel, publisher, audience, landing page)' },
  { type: 'placement', about: 'placements under tactics' },
  { type: 'creative', about: 'creatives, with the asset they use' },
  { type: 'asset', about: 'asset library files and email mailers (asset IDs)' },
  { type: 'email', about: 'Brevo email sends of email tactics (status, stats)' },
  { type: 'dict_field', about: 'dictionary fields (abbreviation, owner, used in, kind)' },
  { type: 'dict_value', about: 'the approved values of a dictionary field, with abbreviations' },
  { type: 'dict_change', about: 'dictionary change requests (pending, approved, rejected)' },
  { type: 'dict_history', about: 'the dictionary audit log' },
  { type: 'template_field', about: 'PLD Data template fields (Templates tab)' },
  { type: 'content_mdm', about: 'Content MDM (Content Tagging/Mapping) asset records' },
  { type: 'journey', about: 'Journey Metadata records (steps, tactic, platform, creative per asset)' },
  { type: 'iva_slide', about: 'IVA deck slides and their CRM tagging' },
  { type: 'hva_element', about: 'HVA (website) elements and their tagging' },
  { type: 'strategy_scope', about: 'brand tagging strategy: the dimensions chosen per channel / sub-channel' },
  { type: 'dimension', about: 'Kite taxonomy dimensions (what each captures)' },
  { type: 'topic', about: 'key-message topics' },
  { type: 'subtopic', about: 'key-message subtopics' },
  { type: 'program', about: 'programs' },
  { type: 'analytics', about: 'compliance analytics: totals, errors by platform, key-message coverage' },
];

type Prop = string | number;
export interface GNode {
  id: string;
  type: NodeType;
  /** the human id (campaign id, asset id, field key ...) */
  key: string;
  title: string;
  props: Record<string, Prop>;
  link?: string;
  /** what search matches against */
  text: string;
}
interface Edge {
  rel: string;
  to: string;
}

export class KnowledgeGraph {
  nodes = new Map<string, GNode>();
  private out = new Map<string, Edge[]>();
  private byKey = new Map<string, string[]>();

  add(type: NodeType, key: string, title: string, props: Record<string, Prop | undefined | null>, link?: string): GNode {
    const id = `${type}:${key}`;
    const clean: Record<string, Prop> = {};
    for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null && v !== '') clean[k] = v;
    const node: GNode = { id, type, key, title, props: clean, link, text: [key, title, ...Object.values(clean)].join(' ') };
    this.nodes.set(id, node);
    const k = key.toLowerCase();
    this.byKey.set(k, [...(this.byKey.get(k) || []), id]);
    return node;
  }

  /** a link both ways: `rel` from a to b, `back` from b to a */
  link(a: string | undefined, rel: string, b: string | undefined, back: string) {
    if (!a || !b || a === b || !this.nodes.has(a) || !this.nodes.has(b)) return;
    const push = (from: string, e: Edge) => {
      const list = this.out.get(from) || [];
      if (!list.some(x => x.rel === e.rel && x.to === e.to)) list.push(e);
      this.out.set(from, list);
    };
    push(a, { rel, to: b });
    push(b, { rel: back, to: a });
  }

  edges(id: string): Edge[] {
    return this.out.get(id) || [];
  }

  /** a node by graph id ("campaign:cp202608001"), or by its own id / key / exact title */
  resolve(ref: string): GNode[] {
    const r = ref.trim();
    if (this.nodes.has(r)) return [this.nodes.get(r)!];
    const ids = this.byKey.get(r.toLowerCase());
    if (ids?.length) return ids.map(i => this.nodes.get(i)!);
    const lower = r.toLowerCase();
    return [...this.nodes.values()].filter(n => n.title.toLowerCase() === lower);
  }
}

const day = (iso?: string) => (iso || '').slice(0, 10);
const campaignLink = (c: CampaignTaxonomy) => `/overview?campaign=${encodeURIComponent(campaignIdOf(c))}`;
const valueId = (fieldKey: string, value: string) => `dict_value:${fieldKey}=${value}`.toLowerCase();

export function buildGraph(d: GraphData): KnowledgeGraph {
  const g = new KnowledgeGraph();

  // ---------------------------------------------------------------- dictionary
  const fieldLabel = (key: string) => d.dict.fields.find(f => f.key === key)?.label || key;
  for (const f of d.dict.fields) {
    g.add(
      'dict_field',
      f.key,
      f.label,
      {
        abbreviation: f.abbreviation,
        kind: f.kind,
        used_in: f.usedIn.join(', '),
        owner: f.owner,
        values: f.attributes.length,
        updated: `${day(f.updatedAt)} by ${f.updatedBy}`,
        note: f.note,
      },
      highlightLink('/dictionary', f.key)
    );
    for (const a of f.attributes) {
      const n = g.add(
        'dict_value',
        `${f.key}=${a.value}`.toLowerCase(),
        a.value,
        {
          field: f.label,
          field_key: f.key,
          abbreviation: a.abbreviation,
          owner: a.owner || f.owner,
          definition: a.definition,
          example: a.example,
          updated: `${day(a.updatedAt)} by ${a.updatedBy}`,
        },
        highlightLink('/dictionary', f.key)
      );
      g.link(`dict_field:${f.key}`, 'has_value', n.id, 'value_of');
    }
  }
  // values that point at other fields' values (links)
  for (const f of d.dict.fields)
    for (const a of f.attributes)
      for (const [k, v] of Object.entries(a.links || {})) g.link(valueId(f.key, a.value), `linked_${k}`, valueId(k, v), `linked_from_${f.key}`);

  d.dict.changes.forEach(c => {
    const label = c.field?.label || fieldLabel(c.fieldKey);
    const what = c.type.replace(/_/g, ' ');
    const n = g.add(
      'dict_change',
      c.id,
      `${what}: ${label}${c.value ? ` "${c.value}"` : ''}${c.newValue ? ` to "${c.newValue}"` : ''}`,
      {
        status: c.status,
        change: what,
        field: label,
        value: c.value,
        new_value: c.newValue,
        abbreviation: c.abbreviation,
        owner: c.owner,
        reason: c.reason,
        requested: `${day(c.requestedAt)} by ${c.requestedBy}`,
        reviewed: c.reviewedBy ? `${day(c.reviewedAt)} by ${c.reviewedBy}` : undefined,
        comment: c.comment,
      },
      '/dictionary'
    );
    g.link(n.id, 'about_field', `dict_field:${c.fieldKey}`, 'change_request');
  });

  [...d.dict.log]
    .sort((a, b) => b.ts.localeCompare(a.ts))
    .slice(0, 150)
    .forEach((l, i) => {
      const n = g.add(
        'dict_history',
        `h${i + 1}`,
        `${l.action}: ${l.fieldLabel}${l.attribute ? ` "${l.attribute}"` : ''}`,
        { when: day(l.ts), field: l.fieldLabel, value: l.attribute, action: l.action, by: l.by, approved_by: l.approvedBy, detail: l.detail },
        '/dictionary'
      );
      g.link(n.id, 'about_field', `dict_field:${l.fieldKey}`, 'history');
    });

  // ---------------------------------------------------------------- PLD template
  PLD_SEED.forEach((r, i) => {
    const n = g.add(
      'template_field',
      `pld${i + 1}`,
      r.name,
      { segment: r.segment, definition: r.definition, required: r.required, metadata: r.metadata, managed_by: r.managedBy, example: r.example },
      '/dictionary'
    );
    if (r.dictField) g.link(n.id, 'from_field', `dict_field:${r.dictField}`, 'in_template');
  });

  // ---------------------------------------------------------------- campaigns and their tree
  const recordById = new Map(d.records.map(r => [r.id, r]));
  for (const c of d.records.filter(r => !r.parentCampaignId)) {
    const f = canonicalizeFormulaInputs(c.formulaInputs || {});
    const dates = campaignDates(c);
    const n = g.add(
      'campaign',
      campaignIdOf(c),
      c.campaignName,
      {
        status: statusLabel(c.status),
        taxonomy_string: c.taxonomyString,
        start: dates.start,
        end: dates.end,
        agency: c.agencyOwner,
        country: f.country,
        therapeutic_area: f.ta,
        product: f.product,
        indication: f.indication,
        messaging_type: f.messagingType,
        audience: f.audience,
        segment_name: f.segmentName,
        segment_value: f.segmentValue,
        campaign_type: f.campaignType,
        objective: f.objective,
        review_notes: c.reviewNotes?.campaign,
        created: day(c.createdAt),
      },
      campaignLink(c)
    );
    for (const [formKey, dictKey] of Object.entries(FORMULA_FIELD_KEY)) if (f[formKey]) g.link(n.id, 'uses_value', valueId(dictKey, f[formKey]), 'used_by_campaign');
  }
  for (const t of d.records.filter(hasTactic)) {
    const root = recordById.get(rootCampaignId(t));
    const n = g.add(
      'tactic',
      tacticCode(t),
      `${channelLabel(t)}${t.tactic?.publisher ? ` / ${t.tactic.publisher}` : ''} tactic of ${root ? campaignIdOf(root) : 'a campaign'}`,
      {
        channel: channelLabel(t),
        sub_channel: t.subChannel,
        publisher: t.tactic?.publisher,
        audience: t.tactic?.targetAudience,
        email_audience: t.tactic?.emailAudience?.name,
        landing_page: t.tactic?.landingPageUrl,
        start: t.tactic?.startDate,
        end: t.tactic?.endDate,
        asset_id: t.assetId,
        campaign: root ? campaignIdOf(root) : undefined,
      },
      root ? campaignLink(root) : undefined
    );
    if (root) g.link(`campaign:${campaignIdOf(root)}`, 'has_tactic', n.id, 'in_campaign');
    for (const p of placementsOfTactic(d.placements, t)) {
      if (!g.nodes.has(`placement:${p.placementId}`)) addPlacement(p);
      g.link(n.id, 'has_placement', `placement:${p.placementId}`, 'under_tactic');
    }
    for (const cid of t.tactic?.creativeIds || []) {
      const cr = d.creatives.find(c => c.id === cid);
      if (cr) {
        if (!g.nodes.has(`creative:${cr.creativeId}`)) addCreative(cr);
        g.link(n.id, 'uses_creative', `creative:${cr.creativeId}`, 'used_by_tactic');
      }
    }
    const e = d.emails[t.id];
    if (e) {
      const en = g.add(
        'email',
        `${tacticCode(t)}-email`,
        e.subject || 'Email send',
        {
          status: e.status,
          subject: e.subject,
          audience: e.listName,
          asset_id: e.assetId,
          sent: e.sentAt,
          scheduled: e.scheduledAt,
          delivered: e.stats?.delivered,
          opens: e.stats?.opens,
          clicks: e.stats?.clicks,
        },
        root ? campaignLink(root) : undefined
      );
      g.link(n.id, 'sends_email', en.id, 'email_of_tactic');
      if (e.assetId) g.link(en.id, 'uses_asset', `asset:${e.assetId}`, 'used_by_email');
    }
  }

  function addPlacement(p: Placement) {
    const root = recordById.get(p.campaignId);
    const n = g.add('placement', p.placementId, p.name, { ...p.fields, campaign: root ? campaignIdOf(root) : undefined, created: day(p.createdAt) }, root ? campaignLink(root) : '/placements');
    if (root) g.link(`campaign:${campaignIdOf(root)}`, 'has_placement', n.id, 'in_campaign');
  }
  function addCreative(c: Creative) {
    const n = g.add('creative', c.creativeId, c.name, { ...c.fields, created: day(c.createdAt) }, highlightLink('/creatives', c.creativeId));
    if (c.fields.assetId) g.link(n.id, 'uses_asset', `asset:${c.fields.assetId}`, 'used_by_creative');
  }
  // assets first would be cleaner, but asset links are re-made below once the assets exist
  for (const a of d.assets) g.add('asset', a.assetId, a.name, { kind: a.kind, brand: a.brand, file: a.fileName, uploaded: a.uploadedAt ? `${day(a.uploadedAt)} by ${a.uploadedBy}` : undefined }, highlightLink('/assets', a.assetId));
  d.placements.filter(p => recordById.has(p.campaignId) && !g.nodes.has(`placement:${p.placementId}`)).forEach(addPlacement);
  d.creatives.filter(c => (!d.brand || c.brandId === d.brand.id) && !g.nodes.has(`creative:${c.creativeId}`)).forEach(addCreative);
  for (const n of g.nodes.values()) {
    const asset = n.props.assetId ?? n.props.asset_id;
    if ((n.type === 'creative' || n.type === 'email' || n.type === 'tactic') && asset) g.link(n.id, 'uses_asset', `asset:${asset}`, `used_by_${n.type}`);
  }

  // ---------------------------------------------------------------- content metadata layers
  const mdm = buildMetadataRecords(d.dict.fields, CONTENT_MDM_COLUMNS, CONTENT_MDM_COUNT, 'mdm');
  const journey = buildMetadataRecords(d.dict.fields, JOURNEY_COLUMNS, JOURNEY_COUNT, 'journey');
  mdm.forEach((row, i) => {
    const n = g.add('content_mdm', `mdm${i + 1}`, row.name || row.vault_asset_id, row, highlightLink('/content-mdm', `mdm${i + 1}`));
    for (const c of CONTENT_MDM_COLUMNS) if (c.dictKey && row[c.field]) g.link(n.id, 'uses_value', valueId(c.dictKey, row[c.field]), 'used_by_content_mdm');
  });
  journey.forEach((row, i) => {
    const n = g.add('journey', `journey${i + 1}`, `${row.vault_asset_id} ${row.step_id || ''}`.trim(), row, highlightLink('/content-metadata', `journey${i + 1}`));
    mdm.forEach((m, j) => {
      if (m.vault_asset_id && m.vault_asset_id === row.vault_asset_id) g.link(n.id, 'same_asset_as', `content_mdm:mdm${j + 1}`, 'journey_of_asset');
    });
  });

  // ---------------------------------------------------------------- IVA / HVA
  IVA_ROWS.forEach((r, i) =>
    g.add('iva_slide', r.hvaId || `iva${i + 1}`, r.element || r.keyMessage, { document: r.document, topic: r.topic, subtopic: r.subtopic, key_message: r.keyMessage, crm_value: r.crmValue, status: r.status, page: r.pageUrl }, highlightLink('/autotag', r.hvaId || `iva${i + 1}`))
  );
  HVA_TABLE_ROWS.forEach((r, i) =>
    g.add('hva_element', r.hvaId || `hva${i + 1}`, r.element, { document: r.document, topic: r.topic, subtopic: r.subtopic, key_message: r.keyMessage, crm_value: r.crmValue, status: r.status, page: r.pageUrl }, highlightLink('/hva', r.hvaId || `hva${i + 1}`))
  );

  // ---------------------------------------------------------------- tagging strategy and dimensions
  for (const dim of KITE_DIMENSIONS) g.add('dimension', dim.code, dim.label, { captures: dim.captures }, '/tagging-strategy');
  const strategyBrands = d.brand ? [d.brand] : d.brands;
  for (const b of strategyBrands)
    for (const ch of KITE_CHANNELS) {
      const subs = kiteSubChannels(ch);
      for (const sub of subs.length ? subs : ['']) {
        const codes = getSelectedDimensions(b.id, ch, sub);
        const n = g.add(
          'strategy_scope',
          `${b.code}:${ch}${sub ? `/${sub}` : ''}`,
          `${b.name.split(/[ (]/)[0]} ${ch}${sub ? ` / ${sub}` : ''} tagging strategy`,
          { brand: b.name, channel: ch, sub_channel: sub, dimension_count: codes.length, dimensions: codes.map(c => KITE_DIMENSIONS.find(x => x.code === c)?.label || c).join(', ') },
          '/tagging-strategy'
        );
        codes.forEach(c => g.link(n.id, 'includes_dimension', `dimension:${c}`, 'in_strategy'));
      }
    }

  // ---------------------------------------------------------------- key messages, programs, analytics
  for (const t of d.keyMessages) {
    const n = g.add('topic', t.code, t.name, { description: t.description, subtopics: t.subtopics.length }, '/autotag');
    for (const s of t.subtopics) {
      const sn = g.add('subtopic', s.code, s.name, { topic: t.name, description: s.description, status: s.status, audience: s.targetAudience.join(', ') }, '/autotag');
      g.link(n.id, 'has_subtopic', sn.id, 'in_topic');
    }
  }
  for (const p of d.programs)
    g.add('program', p.programCode || p.id, p.programName, { brand: p.brand, therapeutic_area: p.therapeuticArea, agency: p.agencyOwner, market: p.market, campaigns: p.campaignCount }, '/overview');
  if (d.analytics) {
    const a = d.analytics;
    g.add(
      'analytics',
      'compliance',
      'Compliance analytics',
      {
        programs: a.totalPrograms,
        campaigns: a.totalCampaigns,
        tactics: a.totalTactics,
        active_agencies: a.activeAgencies,
        compliance_rate_pct: a.overallComplianceRate,
        autotag_accuracy_pct: a.autoTagAccuracyRate,
        errors_by_platform: a.taxonomyErrorsByPlatform.map(p => `${p.platform}: ${p.errorCount} errors, ${p.compliancePct}% compliant`).join('; '),
        key_message_coverage: a.keyMessageCoverage.map(k => `${k.categoryName}: ${k.campaignCount} campaigns (${k.sharePct}%)`).join('; '),
      },
      '/compliance'
    );
  }
  return g;
}

// ------------------------------------------------------------------------------------------------ querying

/** a node as a search result: its id, title, link and the props that say most about it */
export function compact(n: GNode, maxProps = 8) {
  const props: Record<string, Prop> = {};
  for (const [k, v] of Object.entries(n.props).slice(0, maxProps)) props[k] = typeof v === 'string' && v.length > 140 ? `${v.slice(0, 137)}...` : v;
  return { id: n.id, title: n.title, ...props, ...(n.link ? { link: n.link } : {}) };
}

const norm = (v: unknown) => String(v ?? '').toLowerCase().trim();

export interface SearchInput {
  query?: string;
  types?: string[];
  /** prop -> value: equal (case ignored), or contained when the value starts with "~" */
  where?: Record<string, string>;
  /** only nodes linked to this node (any direction) */
  linked_to?: string;
  /** count by this prop instead of listing */
  group_by?: string;
  limit?: number;
}

export function search(g: KnowledgeGraph, input: SearchInput) {
  let list = [...g.nodes.values()];
  const types = (input.types || []).filter(Boolean);
  if (types.length) list = list.filter(n => types.includes(n.type));
  if (input.linked_to) {
    const anchor = g.resolve(input.linked_to)[0];
    if (!anchor) return { error: `Nothing called ${input.linked_to} in the graph.` };
    const near = new Set(g.edges(anchor.id).map(e => e.to));
    list = list.filter(n => near.has(n.id));
  }
  for (const [k, raw] of Object.entries(input.where || {})) {
    const want = norm(raw);
    const contains = want.startsWith('~');
    const w = contains ? want.slice(1) : want;
    list = list.filter(n => {
      const v = k === 'title' ? n.title : k === 'key' ? n.key : n.props[k];
      return contains ? norm(v).includes(w) : norm(v) === w;
    });
  }
  const q = (input.query || '').trim();
  if (q) {
    let hits = fuzzyFilter(list, q, n => n.text, true).map(r => r.item);
    if (!hits.length) hits = fuzzyFilter(list, q, n => n.text, false).map(r => r.item);
    // an exact id / key / title match goes first
    const exact = list.filter(n => norm(n.key) === norm(q) || norm(n.title) === norm(q));
    list = [...exact, ...hits.filter(h => !exact.includes(h))];
  }
  if (input.group_by) {
    const counts: Record<string, number> = {};
    for (const n of list) {
      const v = String(input.group_by === 'type' ? n.type : (n.props[input.group_by] ?? '(none)'));
      counts[v] = (counts[v] || 0) + 1;
    }
    return { total: list.length, counts };
  }
  const limit = Math.min(40, Math.max(1, input.limit || 15));
  const byType: Record<string, number> = {};
  for (const n of list) byType[n.type] = (byType[n.type] || 0) + 1;
  return { total: list.length, by_type: byType, results: list.slice(0, limit).map(n => compact(n)) };
}

/** full nodes with what they link to, grouped by relation */
export function getNodes(g: KnowledgeGraph, refs: string[], depth: 1 | 2 = 1) {
  return refs.slice(0, 8).map(ref => {
    const found = g.resolve(ref);
    if (!found.length) return { ref, error: 'not found: search for it first' };
    return found.slice(0, 3).map(n => {
      const related: Record<string, unknown[]> = {};
      const counts: Record<string, number> = {};
      for (const e of g.edges(n.id)) {
        counts[e.rel] = (counts[e.rel] || 0) + 1;
        if ((related[e.rel]?.length || 0) >= 30) continue;
        const to = g.nodes.get(e.to)!;
        const item: Record<string, unknown> = compact(to, depth === 2 ? 8 : 4);
        if (depth === 2) {
          const sub: Record<string, string[]> = {};
          for (const e2 of g.edges(to.id)) if (e2.to !== n.id && (sub[e2.rel]?.length || 0) < 10) (sub[e2.rel] ||= []).push(`${g.nodes.get(e2.to)!.id} (${g.nodes.get(e2.to)!.title})`);
          item.related = sub;
        }
        (related[e.rel] ||= []).push(item);
      }
      return { id: n.id, type: n.type, title: n.title, ...n.props, link: n.link, related, related_counts: counts };
    });
  });
}

/** A short summary sent with every question, so simple ones need no lookup at all. */
export function graphSummary(g: KnowledgeGraph): string {
  const byType: Record<string, number> = {};
  for (const n of g.nodes.values()) byType[n.type] = (byType[n.type] || 0) + 1;
  const all = (t: NodeType) => [...g.nodes.values()].filter(n => n.type === t);
  const countBy = (t: NodeType, p: string) => {
    const c: Record<string, number> = {};
    for (const n of all(t)) c[String(n.props[p] ?? '(none)')] = (c[String(n.props[p] ?? '(none)')] || 0) + 1;
    return Object.entries(c).map(([k, v]) => `${k} ${v}`).join(', ');
  };
  const campaigns = all('campaign').sort((a, b) => String(b.props.created || '').localeCompare(String(a.props.created || '')));
  const lines = [
    `Node counts: ${Object.entries(byType).map(([k, v]) => `${k} ${v}`).join(', ')}.`,
    `Campaigns by status: ${countBy('campaign', 'status') || 'none'}.`,
    `Campaigns (newest first): ${campaigns.slice(0, 12).map(n => `${n.key} "${n.title}" [${n.props.status}]`).join('; ') || 'none'}.`,
    `Tactics by channel: ${countBy('tactic', 'channel') || 'none'}. Emails by status: ${countBy('email', 'status') || 'none'}.`,
    `Dictionary change requests by status: ${countBy('dict_change', 'status') || 'none'}.`,
    `IVA slides by status: ${countBy('iva_slide', 'status')}. HVA elements by status: ${countBy('hva_element', 'status')}.`,
    `Content MDM records by metadata_status: ${countBy('content_mdm', 'metadata_status')}.`,
  ];
  return lines.join('\n');
}
