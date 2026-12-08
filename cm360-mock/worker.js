// CM360 mock, deployed: the same mock as server.js, run on Cloudflare next to Tagging360 (one deployment, one build).
//
// wrangler.jsonc makes this the Worker in front of the site, but only paths under /cm360 reach it
// (run_worker_first); everything else is Tagging360's static build, served straight from the assets.
//
//   UI    https://<site>/cm360/              (dist/cm360/index.html, copied there by scripts/build-cm360.mjs)
//   API   https://<site>/cm360/dfareporting/v4/userprofiles/{profileId}/{resource}
//
// The account's data lives in one Durable Object (Cm360MockStore), so every visitor sees the same mock CM360 and it
// survives redeploys. The API rules are core.js, shared with the local server.

import { DurableObject } from 'cloudflare:workers';
import { CORS, normalizeDb, handleRequest } from './core.js';

const BASE = '/cm360';
const json = (status, body) =>
  new Response(body === null ? null : JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8' } });

/** Holds the mock account. Requests to it run one at a time, so ids and saves never clash. */
export class Cm360MockStore extends DurableObject {
  async load() {
    if (!this.db) {
      const [state, log] = await Promise.all([this.ctx.storage.get('state'), this.ctx.storage.get('log')]);
      this.db = normalizeDb(state ? { ...state, log: log || [] } : null);
    }
    return this.db;
  }

  async save() {
    const { log, ...state } = this.db;
    // keep the stored log well under the per-value size limit
    let kept = log;
    while (kept.length > 20 && JSON.stringify(kept).length > 1_500_000) kept = kept.slice(0, Math.floor(kept.length / 2));
    this.db.log = kept;
    await this.ctx.storage.put({ state, log: kept });
  }

  async fetch(request) {
    const url = new URL(request.url);
    const db = await this.load();
    const out = handleRequest(db, {
      method: request.method,
      path: url.pathname,
      search: url.search,
      authorization: request.headers.get('Authorization') || '',
      bodyText: ['GET', 'HEAD', 'OPTIONS'].includes(request.method) ? '' : await request.text(),
    });
    if (out.changed) await this.save();
    return json(out.status, out.body);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const p = url.pathname;
    if (p !== BASE && !p.startsWith(`${BASE}/`)) return env.ASSETS.fetch(request); // Tagging360

    // the mock's page (relative links inside it need the trailing slash)
    if (p === BASE) return Response.redirect(`${url.origin}${BASE}/${url.search}`, 301);
    if (p === `${BASE}/` || p === `${BASE}/index.html`) return env.ASSETS.fetch(new Request(`${url.origin}${BASE}/`, request));

    // API + the page's helpers: hand the request to the one store, with the /cm360 prefix taken off
    const inner = new URL(request.url);
    inner.pathname = p.slice(BASE.length);
    const store = env.CM360_STORE.get(env.CM360_STORE.idFromName('default'));
    return store.fetch(new Request(inner, request));
  },
};
