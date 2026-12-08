# CM360 mock

A standalone stand-in for Google **Campaign Manager 360** until Tagging360 has real CM360 access. It is a separate
application: Tagging360 does not import it, it does not import Tagging360, and the two only talk over HTTP.

- **API**: `http://localhost:4360/dfareporting/v4/userprofiles/5551201/{resource}`, the same paths, methods,
  required fields, read-only fields, int64 ids and Google-style errors as the real CM360 API (dfareporting v4):
  advertisers, directorySites, sites, sizes, advertiserLandingPages, campaigns,
  campaigns/{id}/campaignCreativeAssociations, creatives, placementGroups, placements, ads.
  Every call needs an `Authorization: Bearer …` header (any token is accepted).
- **UI**: `http://localhost:4360/`: advertisers, campaigns and the CM360 hierarchy
  (Campaign › Placement group › Placement › Ad › Creative), each object's fields and JSON, the full hierarchy payload,
  and a log of every API call. `#/campaign/{id}` opens a campaign directly.

## Run

`npm run dev` in the project root starts it together with Tagging360 (two separate processes, one command).
On its own:

```bash
node cm360-mock/server.js
```

No packages to install (Node 18+). Data is kept in `cm360-mock/data/db.json`; "Reset account" in the UI empties it.
Set `CM360_PORT` to use another port.

## Deployed (with Tagging360)

**Netlify** (the live site): `npm run build` copies this page to `dist/cm360/index.html`, and Netlify builds the
function `netlify/functions/cm360.mjs` in the same deploy (see netlify.toml). It answers `/cm360/dfareporting/*` and
`/cm360/_mock/*`; the account is one JSON blob in Netlify Blobs (store `cm360-mock`), written with ETag checks so
parallel calls never overwrite each other.

**Cloudflare** (alternative):

The mock is deployed in the same Cloudflare pipeline as Tagging360: `npm run build` also copies this page to
`dist/cm360/index.html`, and `wrangler deploy` (wrangler.jsonc) bundles `worker.js` as the site's Worker.

- UI: `https://<site>/cm360/` · API: `https://<site>/cm360/dfareporting/v4/userprofiles/5551201/{resource}`
- Data lives in a Durable Object (`Cm360MockStore`): one shared mock account, kept across deploys.
- Only `/cm360/*` runs the Worker; the rest of the site is Tagging360's static build.

The API rules are in `core.js`, shared by `server.js` (local) and `worker.js` (deployed), so both behave the same.
Run the whole deployment locally with `npm run build` then `npx wrangler dev`.

## Using it from Tagging360

Tagging360's UTM Generator has **Sync to CM360**: it sends the tactic's campaign, tactics (placement groups),
placements, ads and creatives through the API. Its Help page links to this UI. Tagging360 reads the address from
`VITE_CM360_API_BASE` / `VITE_CM360_UI_URL` (defaults: port 4360 in `npm run dev`, the same site's `/cm360` when deployed).

When real CM360 access arrives, point Tagging360 at a small server that holds the Google OAuth token and forwards
the same requests to `https://dfareporting.googleapis.com/dfareporting/v4` (a browser must not hold the token).
