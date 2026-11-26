/**
 * Approved Kite / Gilead taxonomy formulas — Campaign Name level.
 * Source: "Kite taxonomy formula.xlsx" (approved). Placement + Creative levels
 * are defined in the sheet but not yet built into the portal.
 *
 * Field-kind suffixes used in the source formulas:
 *   (c) controlled vocabulary   (v) variable / asset-derived
 *   (m) machine-generated code   (f) free text
 */

import { MediaChannelType } from '../types';
export type { MediaChannelType };


export type TokenKind = 'c' | 'v' | 'm' | 'f';

/** How a token's value is resolved in the builder. */
export type TokenSource =
  | 'input' // planner picks it
  | 'brand' // = brand.code
  | 'ta'; // = therapeutic area

export interface FormulaToken {
  key: string;
  /** the token's name exactly as written in the approved formula (e.g. `productcode`) */
  name: string;
  label: string;
  kind: TokenKind;
  source: TokenSource;
  /** options when kind === 'c' and source === 'input' */
  options?: string[];
}

// The allowed values of every dropdown field live in the Kite dictionary (kiteDictionary.ts) — the
// forms read them from there, so nothing is hardcoded here.

// ---- Campaign Name formula (same for every channel) ----------------------------
//
//   country_TA_productcode_indication_messagingtype_audience_segmentname_segmentvalue_campaigntype_objective_date
//
// Channel is deliberately NOT part of it, and neither is a machine code (client: "Channel removed —
// same campaign formula across channels … Code excluded"). Segment is split into name + value so a
// delimiter inside the value can't break the string. `date` is always a range, YYYYMM-YYYYMM, taken from
// the campaign's start and end dates (an always-on campaign runs to December of its year).

export const CAMPAIGN_FORMULA: FormulaToken[] = [
  { key: 'country', name: 'country', label: 'Country', kind: 'c', source: 'input' },
  { key: 'ta', name: 'TA', label: 'Therapeutic area', kind: 'c', source: 'ta' },
  { key: 'product', name: 'productcode', label: 'Product code', kind: 'c', source: 'brand' },
  { key: 'indication', name: 'indication', label: 'Indication', kind: 'c', source: 'input' },
  { key: 'messagingType', name: 'messagingtype', label: 'Messaging type', kind: 'c', source: 'input' },
  { key: 'audience', name: 'audience', label: 'Audience', kind: 'c', source: 'input' },
  { key: 'segmentName', name: 'segmentname', label: 'Segment name', kind: 'c', source: 'input' },
  { key: 'segmentValue', name: 'segmentvalue', label: 'Segment value', kind: 'c', source: 'input' },
  { key: 'campaignType', name: 'campaigntype', label: 'Campaign type', kind: 'c', source: 'input' },
  { key: 'objective', name: 'objective', label: 'Objective', kind: 'c', source: 'input' },
  { key: 'date', name: 'date', label: 'Date', kind: 'v', source: 'input' },
];

/** The formula as the client writes it: country_TA_productcode_…_objective_date */
export const FORMULA_TEMPLATE = CAMPAIGN_FORMULA.map(t => t.name).join('_');

/** Human-readable formula template shown in the breakdown panel. */
export function formulaTemplate(): string {
  return FORMULA_TEMPLATE;
}

// ---- sub-channels & their extra fields -------------------------------------

export const SUB_CHANNELS: Record<MediaChannelType, string[]> = {
  Digital: ['3P Email', '3P SMS', 'Display'],
  Social: [],
  Search: [],
  Email: [],
  IVA: [],
  Website: [],
};

// ---- assembler ------------------------------------------------------------

export function normalizeToken(v: string | undefined | null): string {
  return String(v ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'na';
}

export interface BuiltToken {
  key: string;
  label: string;
  kind: TokenKind;
  raw: string;
  value: string;
}

/**
 * Assemble the Campaign Name taxonomy string from resolved inputs.
 * `inputs` is keyed by token key (country, ta, product, indication, messagingType, audience,
 * segmentName, segmentValue, campaignType, objective, date) with already-resolved values.
 * The formula is the same for every channel and carries no channel token.
 */
export function buildCampaignTaxonomy(
  inputs: Record<string, string>,
): { tokens: BuiltToken[]; string: string } {
  const tokens: BuiltToken[] = CAMPAIGN_FORMULA.map(t => {
    const raw = inputs[t.key] ?? '';
    return { key: t.key, label: t.label, kind: t.kind, raw, value: normalizeToken(raw) };
  });
  return { tokens, string: tokens.map(t => t.value).join('_') };
}

// ---- Placement and Creative formulas (Kite DSG Taxonomy, cross-checked against the campaign formula) -----
//
//   Placement (Digital child):
//     channel_tactictype_sitepublisher_packagetype-plc_dataprovider_buyratetype_dsp_inventoryprovider_targeting
//   Creative (Digital):
//     language_assetid/veeva_globalid_topic_creativetype_subtopic_calltoaction_adsize/dimension
//
// "messaging type-target" is left out of the creative formula: the campaign already carries messagingtype and
// audience (client: duplicate). The trailing "free text" token is left out too (user's call, 2026-11-24). Channel and tactic live in the placement (the campaign dropped them).

export interface ChildToken {
  key: string;
  /** the token's name as the approved formula writes it */
  name: string;
  label: string;
  /** the dictionary field that supplies the dropdown; none = free text */
  dictKey?: string;
}

export const PLACEMENT_FORMULA: ChildToken[] = [
  { key: 'channel', name: 'channel', label: 'Channel', dictKey: 'chnl' },
  { key: 'tacticType', name: 'tactic type', label: 'Tactic type', dictKey: 'tactic_type' },
  { key: 'publisher', name: 'site/publisher', label: 'Site / publisher', dictKey: 'src' },
  { key: 'packageType', name: 'package type-plc', label: 'Package type (PLC)', dictKey: 'package_type' },
  { key: 'dataProvider', name: 'data provider', label: 'Data provider', dictKey: 'data_provider' },
  { key: 'buyType', name: 'buy/rate type', label: 'Buy / rate type', dictKey: 'buy_type' },
  { key: 'dsp', name: 'dsp', label: 'DSP', dictKey: 'dsp' },
  { key: 'inventoryProvider', name: 'inventory provider', label: 'Inventory provider', dictKey: 'inventory_provider' },
  { key: 'targeting', name: 'targeting', label: 'Targeting', dictKey: 'targeting_type' },
];

export const CREATIVE_FORMULA: ChildToken[] = [
  { key: 'language', name: 'language', label: 'Language', dictKey: 'language' },
  { key: 'assetId', name: 'assetid/veeva', label: 'Asset ID (Veeva)', dictKey: 'aset_id' },
  { key: 'globalId', name: 'Global ID', label: 'Global ID', dictKey: 'global_id' },
  { key: 'topic', name: 'Topic', label: 'Topic', dictKey: 'topic' },
  { key: 'creativeType', name: 'creative type', label: 'Creative type', dictKey: 'creative_type' },
  { key: 'subTopic', name: 'Sub_topic', label: 'Subtopic', dictKey: 'sub_topic' },
  { key: 'cta', name: 'call to action', label: 'Call to action', dictKey: 'cta' },
  { key: 'adSize', name: 'ad size/dimension', label: 'Ad size / dimension', dictKey: 'ad_size' },
];

export const PLACEMENT_TEMPLATE = PLACEMENT_FORMULA.map(t => t.name).join(' _ ');
export const CREATIVE_TEMPLATE = CREATIVE_FORMULA.map(t => t.name).join(' _ ');

/** Assemble a placement / creative name from its fields, the same way as the campaign name. */
export function buildChildName(formula: ChildToken[], inputs: Record<string, string>): string {
  return formula.map(t => normalizeToken(inputs[t.key])).join('_');
}
