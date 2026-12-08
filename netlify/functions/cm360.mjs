// CM360 mock on Netlify: the same mock as cm360-mock/server.js (local) and cm360-mock/worker.js (Cloudflare), deployed
// with Tagging360 in the same Netlify build. Netlify builds this function on every deploy.
//
//   UI    https://<site>/cm360/        (dist/cm360/index.html, a static file)
//   API   https://<site>/cm360/dfareporting/v4/userprofiles/{profileId}/{resource}   (this function)
//
// The mock account is one JSON blob in Netlify Blobs, shared by every user and kept across deploys. Writes are
// conditional on the blob's ETag: if two requests change the account at once (the sync sends a few in parallel),
// the later one re-reads and runs again, so no id or record is lost.

import { getStore } from '@netlify/blobs';
import { CORS, normalizeDb, handleRequest } from '../../cm360-mock/core.js';

const BASE = '/cm360';
const KEY = 'account';
const MAX_TRIES = 8;

const reply = (status, body) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

/** One request against `store` (Netlify Blobs, or a stand-in in tests). */
export async function handle(request, store) {
  const url = new URL(request.url);
  const path = url.pathname.slice(BASE.length) || '/';
  const call = {
    method: request.method,
    path,
    search: url.search,
    authorization: request.headers.get('authorization') || '',
    bodyText: ['GET', 'HEAD', 'OPTIONS'].includes(request.method) ? '' : await request.text(),
  };
  if (call.method === 'OPTIONS') return reply(204, null);

  for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
    const found = await store.getWithMetadata(KEY, { type: 'json', consistency: 'strong' });
    const db = normalizeDb(found?.data);
    const out = handleRequest(db, call);
    if (!out.changed) return reply(out.status, out.body);
    const saved = await store.setJSON(KEY, db, found ? { onlyIfMatch: found.etag } : { onlyIfNew: true });
    if (saved.modified) return reply(out.status, out.body);
    // someone else changed the account in between: try again on the fresh copy
    await new Promise(r => setTimeout(r, 30 + Math.random() * 120 * (attempt + 1)));
  }
  return reply(503, { error: { code: 503, message: 'The CM360 mock is busy. Try again.', status: 'UNAVAILABLE' } });
}

export default request => handle(request, getStore({ name: 'cm360-mock', consistency: 'strong' }));

export const config = {
  path: ['/cm360/dfareporting/*', '/cm360/_mock/*'],
};
