/**
 * Brevo proxy: the only place that holds the Brevo API key (BREVO_API_KEY, from .env locally or the Netlify site's
 * environment variables). The browser calls /api/brevo/...; this forwards a short, fixed list of calls to
 * https://api.brevo.com/v3 and returns only the fields Tagging360 needs. Nothing else in Brevo can be reached.
 *
 * Used by server.ts (npm run dev) and netlify/functions/brevo.mts (deployed).
 *
 *   GET  /account                     who the key belongs to (company, plan)
 *   GET  /senders                     verified senders
 *   POST /campaigns                   copy the audience (name + emails, sent by the portal) into a Brevo list, then
 *                                     create the email campaign to it
 *                                     (draft, or scheduled with scheduledAt)
 *   POST /campaigns/{id}/test         send a test to given addresses
 *   POST /campaigns/{id}/send         send now
 *   GET  /campaigns/{id}              status and statistics
 */

interface Audience {
  id: string;
  name: string;
  emails: string[];
}

const BREVO = 'https://api.brevo.com/v3';

export interface ProxyCall {
  method: string;
  /** path after /api/brevo, e.g. /lists */
  path: string;
  /** query string, e.g. ?brandId=brand-yescarta */
  search?: string;
  bodyText?: string;
  apiKey: string | undefined;
}
export interface ProxyResult {
  status: number;
  body: unknown;
}

const err = (status: number, message: string): ProxyResult => ({ status, body: { error: message } });

async function brevo(apiKey: string, method: string, path: string, body?: unknown): Promise<{ status: number; data: any }> {
  let r: Response;
  try {
    r = await fetch(BREVO + path, {
      method,
      headers: { 'api-key': apiKey, accept: 'application/json', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    return { status: 502, data: { message: 'Brevo could not be reached.' } };
  }
  const text = await r.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { message: text };
  }
  return { status: r.status, data };
}

/** Brevo's error, made readable (the IP-allow-list error is the common first one). */
const brevoError = (status: number, data: any): ProxyResult => {
  const msg: string = data?.message || `Brevo answered HTTP ${status}`;
  if (/unrecognised IP address/i.test(msg))
    return err(
      403,
      'Brevo blocked this server\'s IP address. In Brevo: Settings > Security > Authorised IPs, add this IP or turn the restriction off for API keys.'
    );
  if (status === 401) return err(401, 'Brevo rejected the API key. Check BREVO_API_KEY.');
  return err(status, msg);
};

/**
 * Make the Brevo list "Tagging360 | <audience>" (in the folder "Tagging360") hold exactly the audience's contacts.
 * Contacts who unsubscribed in Brevo stay unsubscribed: Brevo keeps them off every send.
 */
async function syncAudienceToBrevo(apiKey: string, audience: Audience): Promise<{ listId: number } | ProxyResult> {
  const folders = await brevo(apiKey, 'GET', '/contacts/folders?limit=50&offset=0');
  if (folders.status >= 400) return brevoError(folders.status, folders.data);
  let folderId = (folders.data?.folders || []).find((f: any) => f.name === 'Tagging360')?.id;
  if (!folderId) {
    const made = await brevo(apiKey, 'POST', '/contacts/folders', { name: 'Tagging360' });
    if (made.status >= 400) return brevoError(made.status, made.data);
    folderId = made.data?.id;
  }

  const listName = `Tagging360 | ${audience.name} (${audience.id})`;
  const lists = await brevo(apiKey, 'GET', `/contacts/folders/${folderId}/lists?limit=50&offset=0`);
  if (lists.status >= 400) return brevoError(lists.status, lists.data);
  let listId: number | undefined = (lists.data?.lists || []).find((l: any) => l.name === listName)?.id;
  if (!listId) {
    const made = await brevo(apiKey, 'POST', '/contacts/lists', { name: listName, folderId });
    if (made.status >= 400) return brevoError(made.status, made.data);
    listId = made.data?.id as number;
  }

  // add (or update) every contact of the audience
  for (const email of audience.emails) {
    const add = await brevo(apiKey, 'POST', '/contacts', { email, listIds: [listId], updateEnabled: true });
    if (add.status >= 400) return brevoError(add.status, add.data);
  }
  // take off the list anyone who is no longer in the audience
  const now = await brevo(apiKey, 'GET', `/contacts/lists/${listId}/contacts?limit=500&offset=0`);
  if (now.status >= 400) return brevoError(now.status, now.data);
  const keep = new Set(audience.emails.map(e => e.toLowerCase()));
  const extra = (now.data?.contacts || []).map((c: any) => String(c.email)).filter((e: string) => !keep.has(e.toLowerCase()));
  if (extra.length) {
    const rm = await brevo(apiKey, 'POST', `/contacts/lists/${listId}/contacts/remove`, { emails: extra });
    if (rm.status >= 400) return brevoError(rm.status, rm.data);
  }
  return { listId };
}

const isId = (s: string) => /^\d{1,12}$/.test(s);
const str = (v: unknown, max = 500) => (typeof v === 'string' ? v.slice(0, max) : '');
const isEmail = (v: unknown) => typeof v === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);

export async function brevoProxy({ method, path, search = '', bodyText, apiKey }: ProxyCall): Promise<ProxyResult> {
  if (!apiKey) return err(503, 'Brevo is not connected: BREVO_API_KEY is not set on the server.');
  const parts = path.replace(/^\/+|\/+$/g, '').split('/');
  let body: any = {};
  if (bodyText) {
    try {
      body = JSON.parse(bodyText);
    } catch {
      return err(400, 'The request body is not valid JSON.');
    }
  }
  const route = `${method} ${parts.map(p => (isId(p) ? ':id' : p)).join('/')}`;
  const id = parts[1];

  switch (route) {
    case 'GET account': {
      const r = await brevo(apiKey, 'GET', '/account');
      if (r.status >= 400) return brevoError(r.status, r.data);
      const plan = (r.data?.plan || []).find((p: any) => p.type !== 'sms') || r.data?.plan?.[0];
      return { status: 200, body: { company: r.data?.companyName || '', plan: plan?.type || '', credits: plan?.credits ?? null } };
    }
    case 'GET senders': {
      const r = await brevo(apiKey, 'GET', '/senders');
      if (r.status >= 400) return brevoError(r.status, r.data);
      return { status: 200, body: { senders: (r.data?.senders || []).map((s: any) => ({ id: s.id, name: s.name, email: s.email, active: !!s.active })) } };
    }
    case 'POST campaigns': {
      const a = body.audience || {};
      const emails: string[] = Array.isArray(a.emails) ? [...new Set<string>(a.emails.filter(isEmail).map((e: string) => e.trim().toLowerCase()))] : [];
      if (!str(body.name) || !str(body.subject) || !str(body.htmlContent, 200000) || !Number.isInteger(Number(body.senderId)))
        return err(400, 'name, subject, htmlContent and senderId are required.');
      if (!/^[A-Za-z0-9_-]{1,60}$/.test(str(a.id, 60)) || !str(a.name, 100) || !emails.length) return err(400, 'The audience needs an id, a name and at least one valid email address.');
      if (emails.length > 1000) return err(400, 'An audience can have at most 1,000 addresses here.');
      const audience: Audience = { id: a.id, name: str(a.name, 100), emails };
      if (!/\{\{\s*unsubscribe\s*\}\}/.test(body.htmlContent)) return err(400, 'The email must contain an unsubscribe link.');
      // an image or link on a local address cannot load in any inbox, and Brevo may hold such a campaign for review
      const local = /(?:src|href)\s*=\s*["']https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.exec(body.htmlContent);
      if (local) return err(400, `The email links to a local address (${local[1].replace(/\.$/, '')}...), which no inbox can reach. Use images and links on a public site.`);
      const payload: any = {
        name: str(body.name, 255),
        subject: str(body.subject, 255),
        previewText: str(body.previewText, 255) || undefined,
        sender: { id: Number(body.senderId) },
        htmlContent: body.htmlContent,
        recipients: { listIds: [] as number[] },
        // no "tag": Brevo's free plan refuses it ("not allowed to avail tag option"); the Tagging360 campaign ID is
        // already in the campaign name
      };
      if (body.scheduledAt) {
        const when = new Date(body.scheduledAt);
        if (isNaN(when.getTime()) || when.getTime() < Date.now()) return err(400, 'The schedule time must be in the future.');
        payload.scheduledAt = when.toISOString();
      }
      // the audience goes to Brevo first, as a list the campaign is sent to
      const synced = await syncAudienceToBrevo(apiKey, audience);
      if ('status' in synced) return synced;
      payload.recipients = { listIds: [synced.listId] };
      const r = await brevo(apiKey, 'POST', '/emailCampaigns', payload);
      if (r.status >= 400) return brevoError(r.status, r.data);
      return { status: 201, body: { id: r.data?.id, brevoListId: synced.listId, contacts: audience.emails.length } };
    }
    case 'POST campaigns/:id/test': {
      const to = Array.isArray(body.emailTo) ? body.emailTo.filter(isEmail).slice(0, 5) : [];
      if (!to.length) return err(400, 'Give at least one valid test address.');
      const r = await brevo(apiKey, 'POST', `/emailCampaigns/${id}/sendTest`, { emailTo: to });
      if (r.status >= 400) return brevoError(r.status, r.data);
      return { status: 200, body: { ok: true } };
    }
    case 'POST campaigns/:id/send': {
      const r = await brevo(apiKey, 'POST', `/emailCampaigns/${id}/sendNow`);
      if (r.status >= 400) return brevoError(r.status, r.data);
      return { status: 200, body: { ok: true } };
    }
    case 'GET campaigns/:id': {
      const r = await brevo(apiKey, 'GET', `/emailCampaigns/${id}?statistics=globalStats`);
      if (r.status >= 400) return brevoError(r.status, r.data);
      const g = r.data?.statistics?.globalStats || {};
      return {
        status: 200,
        body: {
          id: r.data?.id,
          status: r.data?.status || '',
          scheduledAt: r.data?.scheduledAt || null,
          sentDate: r.data?.sentDate || null,
          stats: {
            sent: g.sent ?? 0,
            delivered: g.delivered ?? 0,
            opens: g.uniqueViews ?? 0,
            clicks: g.uniqueClicks ?? 0,
            softBounces: g.softBounces ?? 0,
            hardBounces: g.hardBounces ?? 0,
            unsubscribes: g.unsubscriptions ?? 0,
            complaints: g.complaints ?? 0,
          },
        },
      };
    }
    default:
      return err(404, `Not available: ${method} /api/brevo/${parts.join('/')}`);
  }
}
