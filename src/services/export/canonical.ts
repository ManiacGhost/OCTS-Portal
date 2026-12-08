import { Brand, CampaignTaxonomy } from '../../types';
import { Placement, Creative, placementsOfTactic, rootCampaignId } from '../../data/placementCreativeStore';
import { hasTactic, campaignIdOf, campaignDates, tacticCode, channelLabel } from '../../data/approvalStatus';
import { trackingUrlOf, utmParamsOf } from '../../data/utm';

/**
 * The canonical campaign: one neutral, vendor-free JSON shape of everything Tagging360 knows about a campaign.
 * Export profiles (profiles.ts) turn it into whatever a campaign management system expects (CM360, Flashtalking,
 * Innovid, a DSP's bulk sheet…), so adding a system means making a profile, not code.
 *
 *   advertiser, campaign
 *   tactics[]            each with its placements[] and creatives[], tracking URL and UTM parameters
 *   placements[]         every placement of the campaign once, with the tactics it runs under
 *   creatives[]          every creative used by the campaign once
 */

export interface CanonicalPlacement {
  id: string;
  name: string;
  tacticIds: string[];
  fields: Record<string, string>;
}
export interface CanonicalCreative {
  id: string;
  name: string;
  fields: Record<string, string>;
}
export interface CanonicalTactic {
  id: string;
  recordId: string;
  channel: string;
  subChannel: string;
  publisher: string;
  landingPageUrl: string;
  trackingUrl: string;
  startDate: string;
  endDate: string;
  utm: Record<string, string>;
  placements: CanonicalPlacement[];
  creatives: CanonicalCreative[];
}
export interface CanonicalCampaign {
  meta: { source: string; schema: string; generatedAt: string; market: string };
  advertiser: { brandId: string; name: string; code: string };
  campaign: {
    id: string;
    recordId: string;
    name: string;
    taxonomyName: string;
    status: string;
    startDate: string;
    endDate: string;
    quarter: string;
    audience: string;
    fields: Record<string, string>;
  };
  tactics: CanonicalTactic[];
  placements: CanonicalPlacement[];
  creatives: CanonicalCreative[];
}

const ymd = (d?: string) => (d || '').slice(0, 10);

export function buildCanonical(
  campaignRecordId: string,
  data: { campaigns: CampaignTaxonomy[]; brands: Brand[]; placements: Placement[]; creatives: Creative[]; market?: string }
): CanonicalCampaign | null {
  const rec = data.campaigns.find(c => c.id === campaignRecordId);
  if (!rec) return null;
  const c = data.campaigns.find(x => x.id === rootCampaignId(rec)) || rec;
  const brand = data.brands.find(b => b.id === c.brandId);
  const cd = campaignDates(c);
  const tacticRecords = data.campaigns.filter(t => rootCampaignId(t) === c.id && hasTactic(t));

  const toPlacement = (p: Placement): CanonicalPlacement => ({
    id: p.placementId,
    name: p.name,
    tacticIds: tacticRecords.filter(t => placementsOfTactic([p], t).length > 0).map(tacticCode),
    fields: { ...p.fields },
  });
  const toCreative = (cr: Creative): CanonicalCreative => ({ id: cr.creativeId, name: cr.name, fields: { ...cr.fields } });

  const tactics: CanonicalTactic[] = tacticRecords.map(t => ({
    id: tacticCode(t),
    recordId: t.id,
    channel: channelLabel(t),
    subChannel: t.subChannel || '',
    publisher: t.tactic?.publisher || '',
    landingPageUrl: t.tactic?.landingPageUrl || '',
    trackingUrl: trackingUrlOf(t, c, brand?.code),
    startDate: ymd(t.tactic?.startDate) || cd.start,
    endDate: ymd(t.tactic?.endDate) || cd.end,
    utm: Object.fromEntries(utmParamsOf(t, c).map(p => [p.name.replace(/^utm_/, ''), p.value])),
    placements: placementsOfTactic(data.placements, t).map(toPlacement),
    creatives: (t.tactic?.creativeIds || []).map(id => data.creatives.find(x => x.id === id)).filter((x): x is Creative => !!x).map(toCreative),
  }));

  const uniq = <T extends { id: string }>(xs: T[]) => [...new Map(xs.map(x => [x.id, x])).values()];
  return {
    meta: { source: 'Tagging360', schema: 'tagging360.campaign.v1', generatedAt: new Date().toISOString(), market: data.market || 'US Commercial' },
    advertiser: { brandId: c.brandId, name: brand?.name || c.brandId, code: brand?.code || '' },
    campaign: {
      id: campaignIdOf(c),
      recordId: c.id,
      name: c.campaignName,
      taxonomyName: c.taxonomyString,
      status: c.status,
      startDate: cd.start,
      endDate: cd.end,
      quarter: c.quarter,
      audience: c.formulaInputs?.audience || c.targetAudience || '',
      fields: { ...(c.formulaInputs || {}) },
    },
    tactics,
    placements: uniq(tactics.flatMap(t => t.placements)),
    creatives: uniq(tactics.flatMap(t => t.creatives)),
  };
}
