// CM360 mock: a standalone stand-in for Google Campaign Manager 360 until real access is available.
//
// It is its own application (no dependency on Tagging360, no npm packages): an HTTP server that answers the
// Campaign Manager 360 REST API (dfareporting v4) on the same paths, with the same required fields, read-only fields,
// int64 ids and Google-style errors, and serves its own web page to look at what it holds.
//
//   API   http://localhost:4360/dfareporting/v4/userprofiles/{profileId}/{resource}
//   UI    http://localhost:4360/
//
// Run:  npm run dev (with Tagging360) or node cm360-mock/server.js   (CM360_PORT=4360 by default; data in cm360-mock/data/db.json)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.CM360_PORT || 4360); // its own variable: PORT belongs to Tagging360
const DATA_FILE = path.join(DIR, 'data', 'db.json');
const API_PREFIX = '/dfareporting/v4';
const PROFILE_ID = process.env.CM360_PROFILE_ID || '5551201';
const ACCOUNT_ID = '817771';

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

// ------------------------------------------------------------------------------------------------ storage
const empty = () => ({ nextId: 31000001, tables: Object.fromEntries(RESOURCES.map(r => [r, {}])), associations: {}, log: [] });
function load() {
  try {
    const s = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    const base = empty();
    return { ...base, ...s, tables: { ...base.tables, ...(s.tables || {}) } };
  } catch {
    return empty();
  }
}
let db = load();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 1));
  }, 150);
}

// ------------------------------------------------------------------------------------------------ helpers
const has = v => v !== undefined && v !== null && v !== '';
const info = () => ({ time: String(Date.now()) });
const today = () => new Date().toISOString().slice(0, 10);
const newId = () => String(db.nextId++);
const get = (o, p) => p.split('.').reduce((x, k) => (x == null ? x : x[k]), o);
function apiError(code, message, reason = 'invalid') {
  const status = { 400: 'INVALID_ARGUMENT', 401: 'UNAUTHENTICATED', 403: 'PERMISSION_DENIED', 404: 'NOT_FOUND' }[code] || 'UNKNOWN';
  return { status: code, body: { error: { code, message, status, errors: [{ message, domain: 'global', reason: code === 404 ? 'notFound' : reason }] } } };
}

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

// ------------------------------------------------------------------------------------------------ http
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, OPTIONS',
  'Access-Control-Allow-Headers': 'Authorization, Content-Type',
  'Access-Control-Max-Age': '600',
};
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...CORS, 'Content-Type': type });
  res.end(typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
function readBody(req) {
  return new Promise(resolve => {
    let s = '';
    req.on('data', c => (s += c));
    req.on('end', () => {
      try {
        resolve(s ? JSON.parse(s) : undefined);
      } catch {
        resolve(Symbol.for('bad-json'));
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  if (req.method === 'OPTIONS') return send(res, 204, '');

  // the mock's own web page
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'index.html')), 'text/html; charset=utf-8');
  }
  // helpers for the mock's page (not part of the CM360 API)
  if (url.pathname === '/_mock/state' && req.method === 'GET') {
    const { log, ...state } = db;
    return send(res, 200, { profileId: PROFILE_ID, accountId: ACCOUNT_ID, ...state });
  }
  if (url.pathname === '/_mock/log' && req.method === 'GET') return send(res, 200, { log: db.log });
  if (url.pathname === '/_mock/reset' && req.method === 'POST') {
    db = empty();
    save();
    return send(res, 200, { ok: true });
  }

  if (!url.pathname.startsWith(API_PREFIX)) return send(res, 404, apiError(404, 'Not found').body);

  // like the real API, every call needs an OAuth bearer token (the mock accepts any non-empty one)
  if (!/^Bearer\s+\S+/.test(req.headers.authorization || '')) {
    const e = apiError(401, 'Request is missing required authentication credential.', 'required');
    return send(res, e.status, e.body);
  }
  const t0 = Date.now();
  const body = await readBody(req);
  const out = body === Symbol.for('bad-json') ? apiError(400, 'Invalid JSON payload received.', 'parseError') : handleApi(req.method, url, body);
  db.log.unshift({ at: new Date().toISOString(), method: req.method, path: url.pathname.slice(API_PREFIX.length) + url.search, status: out.status, ms: Date.now() - t0, request: body, response: out.body });
  db.log = db.log.slice(0, 500);
  save();
  send(res, out.status, out.body);
});

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use (is the CM360 mock already running?). Not starting a second one.`);
    process.exit(0);
  }
  throw e;
});

server.listen(PORT, () => {
  console.log(`CM360 mock running`);
  console.log(`  UI   http://localhost:${PORT}/`);
  console.log(`  API  http://localhost:${PORT}${API_PREFIX}/userprofiles/${PROFILE_ID}/…`);
});
