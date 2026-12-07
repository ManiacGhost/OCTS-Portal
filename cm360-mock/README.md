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

## Using it from Tagging360

Tagging360's UTM Generator has **Sync to CM360**: it sends the tactic's campaign, tactics (placement groups),
placements, ads and creatives through the API. Its Help page links to this UI. Tagging360 reads the address from
`VITE_CM360_API_BASE` / `VITE_CM360_UI_URL` (defaults: this server on port 4360).

When real CM360 access arrives, point Tagging360 at a small server that holds the Google OAuth token and forwards
the same requests to `https://dfareporting.googleapis.com/dfareporting/v4` (a browser must not hold the token).
