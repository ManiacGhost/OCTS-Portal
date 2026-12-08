// CM360 mock core: the Campaign Manager 360 API (dfareporting v4) rules, with no I/O of its own.
//
// Both ways of running the mock use it: server.js (Node, on your machine; data in data/db.json) and worker.js
// (Cloudflare, deployed with Tagging360; data in a Durable Object). `db` is a plain object that the caller loads and
// saves; handleRequest() changes it in place and says whether it changed.

export const API_PREFIX = '/dfareporting/v4';
export const PROFILE_ID = '5551201';
export const ACCOUNT_ID = '817771';
const LOG_MAX = 300;

const RESOURCES = ['advertisers', 'directorySites', 'sites', 'sizes', 'advertiserLandingPages', 'campaigns', 'creatives', 'placementGroups', 'placements', 'ads'];
const KIND = {
  advertisers: 'dfareporting#advertiser',
  directorySites: 'dfareporting#directorySite',
  sites: 'dfareporting#site',
  sizes: 'dfareporting#size',
  advertiserLandingPages: 'dfareporting#landingPage',
  campaigns: 'dfareporting#campaign',
  creatives: 'dfareporting#creative',
  placementGroups: 'dfareporting#placementGroup',
  placements: 'dfareporting#placement',
  ads: 'dfareporting#ad',
};
// the list response's array key, as in the real API
const LIST_KEY = { ...Object.fromEntries(RESOURCES.map(r => [r, r])), advertiserLandingPages: 'landingPages' };

// ------------------------------------------------------------------------------------------------ data
/** A new, empty CM360 account. */
export const emptyDb = () => ({ nextId: 31000001, tables: Object.fromEntries(RESOURCES.map(r => [r, {}])), associations: {}, log: [] });

/** Fill in anything an older saved copy lacks. */
export function normalizeDb(s) {
  const base = emptyDb();
  if (!s || typeof s !== 'object') return base;
  return { ...base, ...s, tables: { ...base.tables, ...(s.tables || {}) }, associations: s.associations || {}, log: s.log || [] };
}

// ------------------------------------------------------------------------------------------------ helpers
const has = v => v !== undefined && v !== null && v !== '';
const info = () => ({ time: String(Date.now()) });
const today = () => new Date().toISOString().slice(0, 10);
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
function apiError(code, message, reason = 'invalid') {
  const status = { 400: 'INVALID_ARGUMENT', 401: 'UNAUTHENTICATED', 403: 'PERMISSION_DENIED', 404: 'NOT_FOUND' }[code] || 'UNKNOWN';
  return { status: code, body: { error: { code, message, status, errors: [{ message, domain: 'global', reason: code === 404 ? 'notFound' : reason }] } } };
}

/** The API's handlers over one account (`db`). */
function api(db) {
  const newId = () => String(db.nextId++);

  /** The fields the real API requires on insert, and a few of its rules. */
  function validateInsert(res, b) {
    const need = fields => {
      const miss = fields.filter(f => !has(get(b, f)));
      return miss.length ? `Required field(s) missing: ${miss.join(', ')}.` : null;
    };
    const exists = (r, id, label) => (has(id) && !db.tables[r][String(id)] ? `${label} ${id} was not found.` : null);
    switch (res) {
      case 'advertisers':
        return need(['name']);
      case 'sites':
        return need(['name', 'directorySiteId']) || exists('directorySites', b.directorySiteId, 'Directory site');
      case 'sizes':
        return need(['width', 'height']);
      case 'advertiserLandingPages':
        return need(['name', 'url', 'advertiserId']) || exists('advertisers', b.advertiserId, 'Advertiser');
      case 'campaigns': {
        const m = need(['advertiserId', 'name', 'startDate', 'endDate']) || exists('advertisers', b.advertiserId, 'Advertiser');
        if (m) return m;
        if (b.endDate < b.startDate) return 'Campaign endDate must be on or after startDate.';
        if (b.endDate < today()) return 'Campaign endDate must be today or a future date when inserting a campaign.';
        if (Object.values(db.tables.campaigns).some(c => c.advertiserId === b.advertiserId && c.name === b.name)) return 'Campaign name must be unique within the advertiser.';
        return exists('advertiserLandingPages', b.defaultLandingPageId, 'Landing page');
      }
      case 'creatives': {
        const m = need(['name', 'advertiserId', 'type']) || exists('advertisers', b.advertiserId, 'Advertiser');
        if (m) return m;
        if (b.type === 'DISPLAY' && !(b.creativeAssets || []).length) return 'DISPLAY creatives need creativeAssets (assetIdentifier and role).';
        return null;
      }
      case 'placementGroups':
        return (
          need(['advertiserId', 'campaignId', 'name', 'siteId', 'pricingSchedule.startDate', 'pricingSchedule.endDate', 'pricingSchedule.pricingType', 'placementGroupType']) ||
          exists('campaigns', b.campaignId, 'Campaign') ||
          exists('sites', b.siteId, 'Site')
        );
      case 'placements': {
        const m =
          need(['campaignId', 'name', 'siteId', 'paymentSource', 'compatibility', 'size', 'pricingSchedule.startDate', 'pricingSchedule.endDate', 'pricingSchedule.pricingType']) ||
          exists('campaigns', b.campaignId, 'Campaign') ||
          exists('sites', b.siteId, 'Site') ||
          exists('placementGroups', b.placementGroupId, 'Placement group');
        if (m) return m;
        if (!(b.tagFormats || []).length) return 'Required field(s) missing: tagFormats.';
        if (!has(b.size && b.size.id)) return 'Placement size must be set by size id (sizes.list / sizes.insert).';
        return exists('sizes', b.size.id, 'Size');
      }
      case 'ads': {
        const m = need(['campaignId', 'advertiserId', 'name', 'startTime', 'endTime', 'type']) || exists('campaigns', b.campaignId, 'Campaign');
        if (m) return m;
        if (b.type === 'AD_SERVING_STANDARD_AD' && !(has(get(b, 'deliverySchedule.priority')) && has(get(b, 'deliverySchedule.impressionRatio'))))
          return 'Standard ads need deliverySchedule.priority and deliverySchedule.impressionRatio.';
        if (Date.parse(b.startTime) < Date.now() - 60000) return 'Ad startTime must be in the future when creating an ad.';
        if (Date.parse(b.endTime) <= Date.parse(b.startTime)) return 'Ad endTime must be later than startTime.';
        for (const pa of b.placementAssignments || []) {
          const e = exists('placements', pa.placementId, 'Placement');
          if (e) return e;
        }
        for (const ca of get(b, 'creativeRotation.creativeAssignments') || []) {
          const e = exists('creatives', ca.creativeId, 'Creative');
          if (e) return e;
        }
        return null;
      }
      default:
        return null;
    }
  }

  /** Read-only fields the real API fills in. */
  function serverFields(res, rec) {
    if (res === 'placements' && !rec.keyName) rec.keyName = String(rec.id);
    if (res === 'sites' && !rec.keyName) rec.keyName = `site${rec.id}`;
    if (res === 'creatives') rec.renderingId = rec.renderingId || rec.id;
    if (res === 'ads') {
      for (const ca of get(rec, 'creativeRotation.creativeAssignments') || []) {
        const c = ca.clickThroughUrl;
        if (c) c.computedClickThroughUrl = c.customClickThroughUrl || (c.landingPageId && (db.tables.advertiserLandingPages[c.landingPageId] || {}).url) || undefined;
      }
    }
  }

  /** childPlacementIds (read-only) is kept by the server. */
  function refreshChildren() {
    const groups = db.tables.placementGroups;
    Object.values(groups).forEach(g => (g.childPlacementIds = []));
    Object.values(db.tables.placements).forEach(p => {
      const g = p.placementGroupId && groups[p.placementGroupId];
      if (g) g.childPlacementIds.push(p.id);
    });
    Object.values(groups).forEach(g => {
      if (g.placementGroupType === 'PLACEMENT_PACKAGE') g.primaryPlacementId = g.childPlacementIds[0];
    });
  }

  // ------------------------------------------------------------------------------------------------ the API
  function handleApi(method, url, body) {
    const parts = url.pathname.slice(API_PREFIX.length).split('/').filter(Boolean);
    if (parts[0] !== 'userprofiles') return apiError(404, `Unknown URL ${url.pathname}`);
    if (parts[1] !== PROFILE_ID) return apiError(403, `User profile ${parts[1]} is not accessible.`, 'forbidden');
    const [, , resName, idOrSub, sub] = parts;

    if (resName === 'campaigns' && idOrSub && sub === 'campaignCreativeAssociations') {
      if (!db.tables.campaigns[idOrSub]) return apiError(404, `Campaign ${idOrSub} was not found.`);
      const assoc = (db.associations[idOrSub] ||= []);
      if (method === 'GET')
        return { status: 200, body: { kind: 'dfareporting#campaignCreativeAssociationsListResponse', campaignCreativeAssociations: assoc.map(creativeId => ({ kind: 'dfareporting#campaignCreativeAssociation', creativeId })) } };
      if (method !== 'POST') return apiError(405, 'Method not allowed.');
      const creativeId = String((body || {}).creativeId || '');
      if (!db.tables.creatives[creativeId]) return apiError(400, `Creative ${creativeId} was not found.`);
      if (!assoc.includes(creativeId)) assoc.push(creativeId);
      return { status: 200, body: { kind: 'dfareporting#campaignCreativeAssociation', creativeId }, changed: true };
    }

    if (!RESOURCES.includes(resName)) return apiError(404, `Unknown resource ${resName}`);
    const res = resName;
    const table = db.tables[res];

    if (method === 'GET') {
      if (idOrSub) return table[idOrSub] ? { status: 200, body: table[idOrSub] } : apiError(404, `${KIND[res]} ${idOrSub} was not found.`);
      const q = url.searchParams;
      if (res === 'directorySites' && q.get('searchString')) {
        // the publisher directory is Google's; the mock answers any publisher name with an entry
        const name = q.get('searchString');
        if (!Object.values(table).some(d => d.name.toLowerCase() === name.toLowerCase())) {
          const id = newId();
          table[id] = { kind: KIND.directorySites, id, name, url: `https://www.${name.toLowerCase().replace(/[^a-z0-9]+/g, '')}.com`, active: true };
        }
      }
      let rows = Object.values(table);
      const search = q.get('searchString');
      if (search) rows = rows.filter(r => String(r.name || '').toLowerCase().includes(search.toLowerCase()));
      const ids = q.getAll('ids');
      if (ids.length) rows = rows.filter(r => ids.includes(r.id));
      for (const [param, field] of [['advertiserId', 'advertiserId'], ['advertiserIds', 'advertiserId'], ['campaignIds', 'campaignId'], ['placementGroupIds', 'placementGroupId']]) {
        const v = q.getAll(param);
        if (v.length) rows = rows.filter(r => v.includes(String(r[field])));
      }
      if (q.get('width') && q.get('height')) rows = rows.filter(r => String(r.width) === q.get('width') && String(r.height) === q.get('height'));
      return { status: 200, body: { kind: `dfareporting#${LIST_KEY[res]}ListResponse`, [LIST_KEY[res]]: rows } };
    }
    if (res === 'directorySites') return apiError(400, 'directorySites is read only.');

    if (method === 'POST') {
      const b = { ...(body || {}) };
      if (has(b.id)) return apiError(400, 'id must not be set on insert.');
      const problem = validateInsert(res, b);
      if (problem) return apiError(400, problem);
      const rec = { ...b, kind: KIND[res], id: newId(), accountId: ACCOUNT_ID, createInfo: info(), lastModifiedInfo: info() };
      if (res === 'creatives') rec.version = 1;
      serverFields(res, rec);
      table[rec.id] = rec;
      if (res === 'placements' || res === 'placementGroups') refreshChildren();
      return { status: 200, body: rec, changed: true };
    }

    if (method === 'PATCH' || method === 'PUT') {
      const id = method === 'PATCH' ? url.searchParams.get('id') : String((body || {}).id || '');
      if (!id || !table[id]) return apiError(404, `${KIND[res]} ${id} was not found.`);
      const before = table[id];
      const patch = { ...(body || {}) };
      for (const ro of ['id', 'kind', 'accountId', 'createInfo', 'keyName', 'childPlacementIds']) delete patch[ro];
      if ((res === 'placements' || res === 'placementGroups') && has(patch.siteId) && patch.siteId !== before.siteId) return apiError(400, 'siteId is read-only after insert.');
      const rec = method === 'PUT' ? { ...patch } : { ...before, ...patch };
      Object.assign(rec, { kind: KIND[res], id, accountId: before.accountId, createInfo: before.createInfo, lastModifiedInfo: info() });
      if (res === 'creatives') rec.version = (before.version || 1) + 1;
      serverFields(res, rec);
      table[id] = rec;
      if (res === 'placements' || res === 'placementGroups') refreshChildren();
      return { status: 200, body: rec, changed: true };
    }
    return apiError(405, 'Method not allowed.');
  }

  return handleApi;
}

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
};
export { CORS };

/**
 * Answer one request. `path` is relative to the mock (e.g. /dfareporting/v4/..., /_mock/state), `bodyText` the raw
 * body. Returns { status, body, changed } (body is JSON-able); `db` is changed in place.
 */
export function handleRequest(db, { method, path, search = '', authorization = '', bodyText = '' }) {
  if (method === 'OPTIONS') return { status: 204, body: null };
  // helpers for the mock's page (not part of the CM360 API)
  if (path === '/_mock/state' && method === 'GET') {
    const { log, ...state } = db;
    return { status: 200, body: { profileId: PROFILE_ID, accountId: ACCOUNT_ID, ...state } };
  }
  if (path === '/_mock/log' && method === 'GET') return { status: 200, body: { log: db.log } };
  if (path === '/_mock/reset' && method === 'POST') {
    for (const k of Object.keys(db)) delete db[k];
    Object.assign(db, emptyDb());
    return { status: 200, body: { ok: true }, changed: true };
  }
  if (!path.startsWith(API_PREFIX)) return { status: 404, body: apiError(404, 'Not found').body };

  // like the real API, every call needs an OAuth bearer token (the mock accepts any non-empty one)
  if (!/^Bearer\s+\S+/.test(authorization)) {
    const e = apiError(401, 'Request is missing required authentication credential.', 'required');
    return { status: e.status, body: e.body };
  }
  const t0 = Date.now();
  let body;
  let bad = false;
  try {
    body = bodyText ? JSON.parse(bodyText) : undefined;
  } catch {
    bad = true;
  }
  const url = new URL(`http://mock${path}${search}`);
  const out = bad ? apiError(400, 'Invalid JSON payload received.', 'parseError') : api(db)(method, url, body);
  db.log.unshift({ at: new Date().toISOString(), method, path: path.slice(API_PREFIX.length) + search, status: out.status, ms: Date.now() - t0, request: body, response: out.body });
  db.log = db.log.slice(0, LOG_MAX);
  return { status: out.status, body: out.body, changed: true };
}
