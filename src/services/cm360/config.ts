/**
 * Where Tagging360 finds CM360. Today: the standalone CM360 mock (cm360-mock/, port 4360). With real access: a small
 * server that holds the Google OAuth token and forwards the same requests to
 * https://dfareporting.googleapis.com/dfareporting/v4. Set in .env (VITE_CM360_*); defaults are the local mock.
 */
const env = import.meta.env;

export const CM360_API_BASE = (env.VITE_CM360_API_BASE || 'http://localhost:4360/dfareporting/v4').replace(/\/+$/, '');
export const CM360_UI_URL = (env.VITE_CM360_UI_URL || 'http://localhost:4360').replace(/\/+$/, '');
export const CM360_PROFILE_ID = env.VITE_CM360_PROFILE_ID || '5551201';
/** The mock accepts any bearer token; the real API's token stays on the forwarding server, never in the browser. */
export const CM360_BEARER = 'tagging360-mock';

/** A campaign in the CM360 UI (the mock opens it with #/campaign/{id}). */
export const cm360CampaignUrl = (cm360CampaignId: string) => `${CM360_UI_URL}/#/campaign/${cm360CampaignId}`;
