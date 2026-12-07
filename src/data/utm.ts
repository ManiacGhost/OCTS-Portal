import { CampaignTaxonomy } from '../types';
import { tacticCode, campaignIdOf, channelLabel } from './approvalStatus';

/**
 * A tactic's UTM parameters and tracking URL. Shared by the UTM Generator and the CM360 sync (the tracking URL is
 * the ads' click-through URL there), so both always agree.
 */

const hashOf = (seed: string): number => {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  return h >>> 0;
};

/**
 * The content ID for utm_content, system generated like the campaign ID: us (the market) + ct + year + month +
 * a number, e.g. usct202608201. The month is the tactic's; the number comes from its tactic ID, so it never changes.
 */
export const contentIdOf = (t: CampaignTaxonomy): string => {
  const d = new Date(t.createdAt || t.tactic?.startDate || Date.now());
  const when = isNaN(d.getTime()) ? new Date() : d;
  const digits = (tacticCode(t).match(/\d+/g) || []).join('');
  const n = digits ? Number(digits.slice(-3)) || 1 : (hashOf(t.id) % 999) + 1;
  return `usct${when.getFullYear()}${String(when.getMonth() + 1).padStart(2, '0')}${String(n).padStart(3, '0')}`;
};

/** A sample user ID for utm_term (the sending platform puts each recipient's own ID here), e.g. u40718263. */
export const sampleUserIdOf = (t: CampaignTaxonomy): string => `u${String(hashOf(`user|${t.id}`) % 100000000).padStart(8, '0')}`;

export const utmSlug = (v: string | undefined | null): string =>
  String(v ?? '')
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2') // split camelCase BEFORE lowercasing
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '') || 'na';

export interface UtmParam {
  name: string;
  value: string;
  from: string;
}

/** Only four UTM parameters go into the link: more would make the URL too long (client's call). */
export function utmParamsOf(tactic: CampaignTaxonomy, campaign: CampaignTaxonomy): UtmParam[] {
  return [
    { name: 'utm_medium', value: utmSlug(channelLabel(tactic)), from: 'Channel' },
    { name: 'utm_campaign', value: utmSlug(campaignIdOf(campaign)), from: 'Campaign ID' },
    // utm_term carries the user's ID (not their name); the sending platform puts each recipient's own ID here
    { name: 'utm_term', value: sampleUserIdOf(tactic), from: 'User ID (sample, each recipient gets their own)' },
    { name: 'utm_content', value: contentIdOf(tactic), from: 'Content ID (system generated)' },
  ];
}

/** The tactic's landing page (or the brand's HCP site) with its UTM parameters. */
export function trackingUrlOf(tactic: CampaignTaxonomy, campaign: CampaignTaxonomy, brandCode?: string): string {
  const query = utmParamsOf(tactic, campaign)
    .map(p => `${p.name}=${encodeURIComponent(p.value)}`)
    .join('&');
  const landing = tactic.tactic?.landingPageUrl?.trim();
  const base = landing && /^https?:\/\//i.test(landing) ? landing : `https://hcp.kitepharma.com/${utmSlug(brandCode || 'brand')}`;
  try {
    const u = new URL(base);
    const existing = u.search.replace(/^\?/, '');
    u.search = '';
    return `${u.toString()}?${[existing, query].filter(Boolean).join('&')}`;
  } catch {
    return `${base}${base.includes('?') ? '&' : '?'}${query}`;
  }
}
