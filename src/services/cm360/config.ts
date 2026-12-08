/**
 * Where Tagging360 finds CM360. Today: the CM360 mock (cm360-mock/).
 *   npm run dev:  the local mock on port 4360
 *   deployed:     the same site under /cm360 (the mock is deployed with Tagging360; see wrangler.jsonc)
 * With real access: a small server that holds the Google OAuth token and forwards the same requests to
 * https://dfareporting.googleapis.com/dfareporting/v4. Override in .env (VITE_CM360_API_BASE, VITE_CM360_UI_URL).
 */
const env = import.meta.env;
const MOCK_ROOT = env.DEV ? 'http://localhost:4360' : `${typeof window !== 'undefined' ? window.location.origin : ''}/cm360`;

export const CM360_API_BASE = (env.VITE_CM360_API_BASE || `${MOCK_ROOT}/dfareporting/v4`).replace(/\/+$/, '');
export const CM360_UI_URL = (env.VITE_CM360_UI_URL || MOCK_ROOT).replace(/\/+$/, '');
export const CM360_PROFILE_ID = env.VITE_CM360_PROFILE_ID || '5551201';
/** The mock accepts any bearer token; the real API's token stays on the forwarding server, never in the browser. */
export const CM360_BEARER = 'tagging360-mock';

/** A campaign in the CM360 UI (the mock opens it with #/campaign/{id}). */
export const cm360CampaignUrl = (cm360CampaignId: string) => `${CM360_UI_URL}/#/campaign/${cm360CampaignId}`;
