import { Brand, CampaignTaxonomy } from '../../types';
import { Placement, Creative } from '../../data/placementCreativeStore';
import { tacticCode, campaignIdOf, campaignDates, channelLabel } from '../../data/approvalStatus';
import { trackingUrlOf, utmSlug } from '../../data/utm';
import {
  Cm360Advertiser,
  Cm360Campaign,
  Cm360LandingPage,
  Cm360Creative,
  Cm360PlacementGroup,
  Cm360Placement,
  Cm360Ad,
  PricingType,
} from './types';

/**
 * Tagging360 → CM360 payloads. The hierarchy maps one to one, with the tactic as CM360's placement group:
 *
 *   Brand                → Advertiser
 *   Campaign (approved)  → Campaign            name = approved Campaign Name taxonomy, externalId = cp… ID
 *   Tactic               → Placement group     (PLACEMENT_PACKAGE) on the tactic's publisher (Site), externalId = TACT-…
 *   Placement            → Placement           in the group of each tactic it runs under, externalId = pl…
 *                          (a placement shared by two tactics becomes one CM360 placement in each group: in CM360 a
 *                          placement belongs to exactly one placement group)
 *   (one per placement)  → Ad                  standard ad assigned to that placement
 *   Creative             → Creative            assigned to the ad through its creative rotation; the click-through
 *                                              URL is the tactic's UTM tracking link
 */

export const ymd = (d?: string) => (d || '').slice(0, 10);
const iso = (date: string, end = false) => (date ? `${date}T${end ? '23:59:00' : '00:00:00'}.000Z` : '');

/** "300 x 250", "300x250" → { width, height }; tracking-only creatives are 1x1 */
export function sizeOf(adSize?: string): { width: number; height: number } {
  const m = /(\d+)\s*x\s*(\d+)/i.exec(adSize || '');
  return m ? { width: Number(m[1]), height: Number(m[2]) } : { width: 1, height: 1 };
}

const isVideo = (c?: Creative) => /video/i.test(c?.fields.creativeType || '');

/** The placement's buy / rate type → CM360 pricing type (CPM unless the placement says otherwise). */
export function pricingTypeOf(buyType?: string): PricingType {
  const b = (buyType || '').toUpperCase().replace(/^D/, '');
  if (b === 'CPC') return 'PRICING_TYPE_CPC';
  if (b === 'CPA') return 'PRICING_TYPE_CPA';
  if (b.startsWith('FLAT')) return 'PRICING_TYPE_FLAT_RATE_IMPRESSIONS';
  return 'PRICING_TYPE_CPM';
}

/** A tactic's flight: its own dates, else its campaign's. */
export function flightOf(tactic: CampaignTaxonomy, campaign: CampaignTaxonomy) {
  const cd = campaignDates(campaign);
  return { start: ymd(tactic.tactic?.startDate) || cd.start, end: ymd(tactic.tactic?.endDate) || cd.end };
}

export function advertiserPayload(brand: Brand): Cm360Advertiser {
  return { kind: 'dfareporting#advertiser', name: brand.name, status: 'APPROVED' };
}

/** The campaign's default landing page: the brand's HCP site (CM360 asks for one per campaign). */
export function defaultLandingPagePayload(brand: Brand, advertiserId: string): Cm360LandingPage {
  return { kind: 'dfareporting#landingPage', advertiserId, name: `${brand.name} HCP site`, url: `https://hcp.kitepharma.com/${utmSlug(brand.code)}`, archived: false };
}

export function campaignPayload(c: CampaignTaxonomy, advertiserId: string, defaultLandingPageId?: string): Cm360Campaign {
  const d = campaignDates(c);
  return {
    kind: 'dfareporting#campaign',
    advertiserId,
    name: c.taxonomyString || c.campaignName,
    startDate: d.start,
    endDate: d.end,
    archived: false,
    externalId: campaignIdOf(c),
    comment: `Tagging360 campaign "${c.campaignName}"`.slice(0, 255),
    ...(defaultLandingPageId ? { defaultLandingPageId } : {}),
  };
}

export function creativePayload(cr: Creative, advertiserId: string): Cm360Creative {
  const video = isVideo(cr);
  const { width, height } = sizeOf(cr.fields.adSize);
  return {
    kind: 'dfareporting#creative',
    advertiserId,
    name: `${cr.creativeId}_${cr.name}`.slice(0, 255),
    type: video ? 'INSTREAM_VIDEO' : 'DISPLAY',
    ...(video ? {} : { size: { kind: 'dfareporting#size' as const, width, height } }),
    active: true,
    archived: false,
    // the files themselves are uploaded by ad ops (creativeAssets.insert); the sync names the primary asset
    creativeAssets: [
      video
        ? { assetIdentifier: { name: `${cr.creativeId}.mp4`, type: 'VIDEO' as const }, role: 'PARENT_VIDEO' as const }
        : { assetIdentifier: { name: `${cr.creativeId}.png`, type: 'HTML_IMAGE' as const }, role: 'PRIMARY' as const },
    ],
  };
}

/** Tactic → placement group (a package of the tactic's placements on its publisher). */
export function placementGroupPayload(
  tactic: CampaignTaxonomy,
  campaign: CampaignTaxonomy,
  pls: Placement[],
  ids: { advertiserId: string; campaignId: string; siteId: string }
): Cm360PlacementGroup {
  const f = flightOf(tactic, campaign);
  // the tactic ID as it is, then its channel, sub-channel and publisher
  const name = [tacticCode(tactic), ...[channelLabel(tactic), tactic.subChannel, tactic.tactic?.publisher].filter(Boolean).map(utmSlug)].join('_');
  return {
    kind: 'dfareporting#placementGroup',
    ...ids,
    name: name.slice(0, 255),
    placementGroupType: 'PLACEMENT_PACKAGE',
    pricingSchedule: { startDate: f.start, endDate: f.end, pricingType: pricingTypeOf(pls[0]?.fields.buyType), capCostOption: 'CAP_COST_NONE', flighted: false },
    externalId: tacticCode(tactic),
    comment: `Tagging360 tactic ${tacticCode(tactic)} · ${[channelLabel(tactic), tactic.subChannel, tactic.tactic?.publisher].filter(Boolean).join(' · ')}`.slice(0, 255),
    activeStatus: 'PLACEMENT_STATUS_ACTIVE',
  };
}

/** The size a placement serves: its tactic's first creative (1x1 when the tactic has none yet). */
export function placementSizeOf(tacticCreatives: Creative[]) {
  return sizeOf(tacticCreatives.find(c => !isVideo(c))?.fields.adSize);
}

export function placementPayload(
  pl: Placement,
  tactic: CampaignTaxonomy,
  campaign: CampaignTaxonomy,
  tacticCreatives: Creative[],
  ids: { advertiserId: string; campaignId: string; siteId: string; placementGroupId: string; sizeId: string }
): Cm360Placement {
  const f = flightOf(tactic, campaign);
  const video = tacticCreatives.some(isVideo);
  const { width, height } = placementSizeOf(tacticCreatives);
  return {
    kind: 'dfareporting#placement',
    advertiserId: ids.advertiserId,
    campaignId: ids.campaignId,
    siteId: ids.siteId,
    placementGroupId: ids.placementGroupId,
    name: pl.name.slice(0, 512),
    compatibility: video ? 'IN_STREAM_VIDEO' : 'DISPLAY',
    size: { kind: 'dfareporting#size', id: ids.sizeId, width, height },
    paymentSource: 'PLACEMENT_AGENCY_PAID',
    tagFormats: video
      ? ['PLACEMENT_TAG_INSTREAM_VIDEO_PREFETCH_VAST_4']
      : ['PLACEMENT_TAG_STANDARD', 'PLACEMENT_TAG_IFRAME_JAVASCRIPT', 'PLACEMENT_TAG_JAVASCRIPT', 'PLACEMENT_TAG_TRACKING', 'PLACEMENT_TAG_CLICK_COMMANDS'],
    pricingSchedule: { startDate: f.start, endDate: f.end, pricingType: pricingTypeOf(pl.fields.buyType), capCostOption: 'CAP_COST_NONE', flighted: false },
    externalId: pl.placementId,
    comment: `Tagging360 placement ${pl.placementId} under tactic ${tacticCode(tactic)}`.slice(0, 255),
    activeStatus: 'PLACEMENT_STATUS_ACTIVE',
  };
}

/** One standard ad per placement, rotating the tactic's creatives; each click goes to the tactic's UTM link. */
export function adPayload(
  pl: Placement,
  tactic: CampaignTaxonomy,
  campaign: CampaignTaxonomy,
  brand: Brand | undefined,
  ids: { advertiserId: string; campaignId: string; placementId: string; creativeIds: string[] }
): Cm360Ad {
  const f = flightOf(tactic, campaign);
  const click = trackingUrlOf(tactic, campaign, brand?.code);
  return {
    kind: 'dfareporting#ad',
    advertiserId: ids.advertiserId,
    campaignId: ids.campaignId,
    name: `${pl.name}_ad`.slice(0, 255),
    active: ids.creativeIds.length > 0,
    archived: false,
    comments: `Tagging360 ${tacticCode(tactic)} / ${pl.placementId}`,
    type: 'AD_SERVING_STANDARD_AD',
    startTime: iso(f.start),
    endTime: iso(f.end, true),
    deliverySchedule: { impressionRatio: '1', priority: 'AD_PRIORITY_15', hardCutoff: false },
    placementAssignments: [{ placementId: ids.placementId, active: true }],
    creativeRotation: {
      type: 'CREATIVE_ROTATION_TYPE_RANDOM',
      weightCalculationStrategy: 'WEIGHT_STRATEGY_EQUAL',
      creativeAssignments: ids.creativeIds.map(creativeId => ({
        creativeId,
        active: true,
        weight: 1,
        clickThroughUrl: { defaultLandingPage: false, customClickThroughUrl: click },
      })),
    },
  };
}
