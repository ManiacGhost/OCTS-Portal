import { useSyncExternalStore } from 'react';
import { Brand, CampaignTaxonomy } from '../../types';
import { fetchCampaigns, fetchTaxonomyMaster } from '../api';
import { Placement, Creative, placementsOfTactic, rootCampaignId } from '../../data/placementCreativeStore';
import { hasTactic, isApproved, campaignIdOf, tacticCode } from '../../data/approvalStatus';
import { Cm360Client, Cm360Error, httpTransport } from './client';
import { CM360_PROFILE_ID } from './config';
import {
  advertiserPayload,
  defaultLandingPagePayload,
  campaignPayload,
  creativePayload,
  placementGroupPayload,
  placementPayload,
  placementSizeOf,
  adPayload,
} from './mapper';

/**
 * Sync one Tagging360 campaign to CM360 through its REST API ("Sync to CM360" in the UTM Generator).
 *
 * It walks the campaign in CM360's hierarchy and makes CM360 match, level by level:
 *   advertiser → landing page → campaign
 *   → sites, sizes and creatives (+ campaign associations), in parallel
 *   → placement groups (one per tactic), in parallel
 *   → placements (one per placement in each tactic it runs under), in parallel
 *   → ads (one per placement, rotating the tactic's creatives), in parallel
 *   → anything of this campaign gone from Tagging360 is archived (CM360 does not delete).
 *
 * Optimised pipeline: calls on the same level run in parallel (a few at a time), each CM360 object is remembered with
 * the id CM360 gave it and a fingerprint of what was last sent, so unchanged objects cost no call, changed ones a
 * single PATCH; lookups (advertiser, site, size) happen once per sync. An object the other side no longer knows
 * (e.g. the mock was reset) is inserted again.
 */

// ------------------------------------------------------------------------------------------------ what was synced
interface MapEntry {
  id: string;
  hash: string;
  archived?: boolean;
  label: string;
}
export interface SyncResult {
  at: string;
  campaign: string; // cp… ID
  cm360CampaignId?: string;
  created: number;
  updated: number;
  unchanged: number;
  archived: number;
  calls: number;
  ms: number;
  errors: string[];
}
interface SyncState {
  map: Record<string, MapEntry>;
  last: Record<string, SyncResult>; // by Tagging360 campaign record id
  running: string | null;
}

const LS_KEY = 'tagging360.cm360sync.v2';
function load(): SyncState {
  try {
    const s = JSON.parse(localStorage.getItem(LS_KEY) || 'null');
    if (s) return { map: s.map || {}, last: s.last || {}, running: null };
  } catch {
    /* fresh */
  }
  return { map: {}, last: {}, running: null };
}
let state: SyncState = load();
const listeners = new Set<() => void>();
function commit(next: Partial<SyncState>) {
  state = { ...state, ...next };
  try {
    localStorage.setItem(LS_KEY, JSON.stringify({ map: state.map, last: state.last }));
  } catch {
    /* storage full */
  }
  listeners.forEach(l => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export const useCm360Sync = (): SyncState => useSyncExternalStore(subscribe, () => state);

// ------------------------------------------------------------------------------------------------ helpers
const fingerprint = (v: unknown) => {
  const s = JSON.stringify(v);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(36);
};

/** Run fn over items, at most `limit` at a time. */
async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(limit, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    })
  );
  return out;
}
const PARALLEL = 4;

const soon = () => new Date(Math.ceil((Date.now() + 10 * 60_000) / 60_000) * 60_000).toISOString();

// ------------------------------------------------------------------------------------------------ the sync
export async function syncCampaignToCm360(campaignRecordId: string, placements: Placement[], creatives: Creative[]): Promise<SyncResult> {
  const [{ campaigns }, { brands }] = await Promise.all([fetchCampaigns(), fetchTaxonomyMaster()]);
  const rec = campaigns.find(c => c.id === campaignRecordId);
  const campaign = rec ? campaigns.find(c => c.id === rootCampaignId(rec)) || rec : undefined;
  const t0 = performance.now();
  const result: SyncResult = { at: new Date().toISOString(), campaign: campaign ? campaignIdOf(campaign) : campaignRecordId, created: 0, updated: 0, unchanged: 0, archived: 0, calls: 0, ms: 0, errors: [] };
  const finish = () => {
    result.ms = Math.round(performance.now() - t0);
    result.calls = client.calls;
    commit({ map, running: null, last: { ...state.last, [campaign?.id || campaignRecordId]: result } });
    return result;
  };

  const client = new Cm360Client(httpTransport, CM360_PROFILE_ID);
  const map = { ...state.map };
  if (!campaign) {
    result.errors.push('Campaign not found.');
    return finish();
  }
  if (!isApproved(campaign.status)) {
    result.errors.push('Only approved campaigns go to CM360.');
    return finish();
  }
  const brand: Brand | undefined = brands.find(b => b.id === campaign.brandId);
  if (!brand) {
    result.errors.push(`Brand ${campaign.brandId} not found.`);
    return finish();
  }
  commit({ running: campaign.id });

  const seen = new Set<string>();
  const fail = (where: string, e: unknown) => result.errors.push(`${where}: ${e instanceof Error ? e.message : String(e)}`);

  /** insert, PATCH or skip one CM360 object; returns its CM360 id */
  async function upsert(
    key: string,
    label: string,
    resource: string,
    payload: Record<string, any>,
    opts: { lookup?: () => Promise<string | undefined>; onInsert?: (p: Record<string, any>) => Record<string, any>; onPatch?: (p: Record<string, any>) => Record<string, any> } = {}
  ): Promise<string> {
    seen.add(key);
    const hash = fingerprint(payload);
    const m = map[key];
    if (m) {
      if (m.hash === hash && !m.archived) {
        result.unchanged++;
        return m.id;
      }
      try {
        await client.patch(resource, m.id, opts.onPatch ? opts.onPatch(payload) : payload);
        map[key] = { id: m.id, hash, label };
        result.updated++;
        return m.id;
      } catch (e) {
        if (!(e instanceof Cm360Error && e.status === 404)) throw e;
        delete map[key]; // CM360 no longer has it (e.g. the mock was reset): insert it again below
      }
    }
    const found = opts.lookup ? await opts.lookup() : undefined;
    if (found) {
      map[key] = { id: found, hash, label };
      result.unchanged++;
      return found;
    }
    const created = await client.insert<{ id: string }>(resource, opts.onInsert ? opts.onInsert(payload) : payload);
    map[key] = { id: created.id, hash, label };
    result.created++;
    return created.id;
  }

  try {
    // ---- advertiser → landing page → campaign
    const advertiserId = await upsert(`advertiser:${brand.id}`, brand.name, 'advertisers', advertiserPayload(brand), {
      lookup: () => client.list<any>('advertisers', 'advertisers', { searchString: brand.name }).then(r => r.find(a => a.name === brand.name)?.id),
    });
    const lpId = await upsert(`lp:${brand.id}`, `${brand.name} HCP site`, 'advertiserLandingPages', defaultLandingPagePayload(brand, advertiserId));
    const campaignId = await upsert(`campaign:${campaign.id}`, campaignIdOf(campaign), 'campaigns', campaignPayload(campaign, advertiserId, lpId));
    result.cm360CampaignId = campaignId;
    const C = campaign.id; // scope of this campaign's keys

    const tactics = campaigns.filter(t => rootCampaignId(t) === campaign.id && hasTactic(t));
    const plsOf = (t: CampaignTaxonomy) => placementsOfTactic(placements, t);
    const crsOf = (t: CampaignTaxonomy) => (t.tactic?.creativeIds || []).map(id => creatives.find(c => c.id === id)).filter((c): c is Creative => !!c);

    // ---- sites, sizes, creatives (+ associations): independent of each other, so in parallel
    const publishers = [...new Set(tactics.map(t => t.tactic?.publisher?.trim()).filter((p): p is string => !!p))];
    const sizes = [...new Map(tactics.map(t => placementSizeOf(crsOf(t))).map(s => [`${s.width}x${s.height}`, s])).values()];
    const usedCreatives = [...new Map(tactics.flatMap(crsOf).map(c => [c.id, c])).values()];

    const siteId: Record<string, string> = {};
    const sizeId: Record<string, string> = {};
    const creativeId: Record<string, string> = {};
    const [associated] = await Promise.all([
      client.campaignCreatives(campaignId),
      pool(publishers, PARALLEL, async pub => {
        try {
          const key = `site:${pub.toLowerCase()}`;
          seen.add(key);
          if (map[key]) {
            result.unchanged++;
            return (siteId[pub] = map[key].id);
          }
          // a site is the publisher: an existing site of the account, or added from Google's publisher directory
          const existing = (await client.list<any>('sites', 'sites', { searchString: pub })).find(x => x.name === pub);
          if (existing) {
            map[key] = { id: existing.id, hash: 'site', label: pub };
            result.unchanged++;
            return (siteId[pub] = existing.id);
          }
          const dir = await client.list<any>('directorySites', 'directorySites', { searchString: pub });
          if (!dir.length) throw new Error(`publisher "${pub}" is not in the CM360 site directory`);
          const site = await client.insert<{ id: string }>('sites', { kind: 'dfareporting#site', name: pub, approved: true, directorySiteId: dir[0].id });
          map[key] = { id: site.id, hash: 'site', label: pub };
          result.created++;
          return (siteId[pub] = site.id);
        } catch (e) {
          fail(`site ${pub}`, e);
        }
      }),
      pool(sizes, PARALLEL, async s => {
        const k = `${s.width}x${s.height}`;
        try {
          sizeId[k] = await upsert(`size:${k}`, k, 'sizes', { kind: 'dfareporting#size', width: s.width, height: s.height }, {
            lookup: () => client.list<any>('sizes', 'sizes', { width: String(s.width), height: String(s.height) }).then(r => r[0]?.id),
          });
        } catch (e) {
          fail(`size ${k}`, e);
        }
      }),
      pool(usedCreatives, PARALLEL, async cr => {
        try {
          creativeId[cr.id] = await upsert(`creative:${advertiserId}:${cr.id}`, cr.creativeId, 'creatives', creativePayload(cr, advertiserId));
        } catch (e) {
          fail(cr.creativeId, e);
        }
      }),
    ]);
    // creatives the campaign does not have yet
    await pool(
      Object.values(creativeId).filter(id => !associated.includes(id)),
      PARALLEL,
      id => client.associateCreative(campaignId, id).catch(e => fail(`associate creative ${id}`, e))
    );

    // ---- placement groups (tactics), in parallel
    const groupId: Record<string, string> = {};
    await pool(tactics, PARALLEL, async tactic => {
      const pub = tactic.tactic?.publisher?.trim();
      if (!pub) return void result.errors.push(`${tacticCode(tactic)}: no publisher, so no CM360 site to put its placement group on`);
      if (!siteId[pub]) return;
      try {
        groupId[tactic.id] = await upsert(`pg:${C}:${tactic.id}`, tacticCode(tactic), 'placementGroups', placementGroupPayload(tactic, campaign, plsOf(tactic), { advertiserId, campaignId, siteId: siteId[pub] }), {
          onPatch: ({ siteId: _s, ...p }) => p, // siteId is read-only after insert
        });
      } catch (e) {
        fail(tacticCode(tactic), e);
      }
    });

    // ---- placements, in parallel (one per placement in each tactic it runs under)
    const jobs = tactics.filter(t => groupId[t.id]).flatMap(t => plsOf(t).map(pl => ({ t, pl })));
    const placementId: Record<string, string> = {};
    await pool(jobs, PARALLEL, async ({ t, pl }) => {
      const size = placementSizeOf(crsOf(t));
      const sid = sizeId[`${size.width}x${size.height}`];
      if (!sid) return;
      try {
        placementId[`${pl.id}:${t.id}`] = await upsert(
          `pl:${C}:${pl.id}:${t.id}`,
          `${pl.placementId} (${tacticCode(t)})`,
          'placements',
          placementPayload(pl, t, campaign, crsOf(t), { advertiserId, campaignId, siteId: siteId[t.tactic!.publisher!.trim()], placementGroupId: groupId[t.id], sizeId: sid }),
          { onPatch: ({ siteId: _s, ...p }) => p }
        );
      } catch (e) {
        fail(`${pl.placementId} (${tacticCode(t)})`, e);
      }
    });

    // ---- ads, in parallel (an ad's start must be in the future when created; once live a past start is kept)
    await pool(jobs.filter(j => placementId[`${j.pl.id}:${j.t.id}`]), PARALLEL, async ({ t, pl }) => {
      try {
        await upsert(
          `ad:${C}:${pl.id}:${t.id}`,
          `${pl.placementId} ad (${tacticCode(t)})`,
          'ads',
          adPayload(pl, t, campaign, brand, { advertiserId, campaignId, placementId: placementId[`${pl.id}:${t.id}`], creativeIds: crsOf(t).map(c => creativeId[c.id]).filter(Boolean) }),
          {
            onInsert: p => (Date.parse(p.startTime) <= Date.now() ? { ...p, startTime: soon() } : p),
            onPatch: p => {
              if (Date.parse(p.startTime) > Date.now()) return p;
              const { startTime: _s, ...rest } = p;
              return rest;
            },
          }
        );
      } catch (e) {
        fail(`${pl.placementId} ad (${tacticCode(t)})`, e);
      }
    });

    // ---- this campaign's objects gone from Tagging360: archived (ads, then placements, then groups)
    for (const [prefix, resource, body] of [
      [`ad:${C}:`, 'ads', { active: false, archived: true }],
      [`pl:${C}:`, 'placements', { activeStatus: 'PLACEMENT_STATUS_ARCHIVED' }],
      [`pg:${C}:`, 'placementGroups', { activeStatus: 'PLACEMENT_STATUS_ARCHIVED' }],
    ] as [string, string, object][]) {
      const gone = Object.entries(map).filter(([k, m]) => k.startsWith(prefix) && !seen.has(k) && !m.archived);
      await pool(gone, PARALLEL, async ([k, m]) => {
        try {
          await client.patch(resource, m.id, body);
          map[k] = { ...m, archived: true, hash: '' };
          result.archived++;
        } catch (e) {
          if (e instanceof Cm360Error && e.status === 404) delete map[k];
          else fail(`archive ${m.label}`, e);
        }
      });
    }
  } catch (e) {
    fail(campaignIdOf(campaign), e);
  }
  return finish();
}

/** The CM360 id of a synced Tagging360 campaign (record id), if it has been synced. */
export const cm360CampaignIdOf = (campaignRecordId: string) => state.map[`campaign:${campaignRecordId}`]?.id;
