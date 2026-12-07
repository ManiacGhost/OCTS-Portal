import { CM360_API_BASE, CM360_BEARER } from './config';
import { Cm360Request, Cm360Response, Cm360Transport } from './types';

/**
 * A thin Campaign Manager 360 API client. It builds the same REST requests the real dfareporting v4 API takes and
 * sends them over HTTP to CM360_API_BASE: today the standalone CM360 mock, later a forwarding server for the real
 * API. Tagging360 knows nothing about how the other side stores things: only the API.
 */

export class Cm360Error extends Error {
  constructor(public status: number, message: string, public body: unknown) {
    super(message);
  }
}

/** HTTP transport: one fetch per request, JSON in and out, bearer token on every call. */
export const httpTransport: Cm360Transport = {
  label: CM360_API_BASE,
  async send(req: Cm360Request): Promise<Cm360Response> {
    let r: Response;
    try {
      r = await fetch(req.url, {
        method: req.method,
        headers: { Authorization: `Bearer ${CM360_BEARER}`, ...(req.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
      });
    } catch {
      throw new Cm360Error(0, `CM360 is not reachable at ${CM360_API_BASE}. Is the CM360 mock running (node cm360-mock/server.js)?`, null);
    }
    const text = await r.text();
    let body: any = null;
    try {
      body = text ? JSON.parse(text) : null;
    } catch {
      body = text;
    }
    return { status: r.status, body };
  },
};

export class Cm360Client {
  public calls = 0;
  constructor(private transport: Cm360Transport, private profileId: string) {}

  private url(path: string, query?: Record<string, string | string[] | undefined>) {
    const u = new URL(`${CM360_API_BASE}/userprofiles/${this.profileId}/${path}`);
    Object.entries(query || {}).forEach(([k, v]) => {
      if (v === undefined) return;
      (Array.isArray(v) ? v : [v]).forEach(x => u.searchParams.append(k, x));
    });
    return u.toString();
  }

  private async call<T = any>(req: Cm360Request): Promise<T> {
    this.calls++;
    const response = await this.transport.send(req);
    if (response.status >= 400) throw new Cm360Error(response.status, response.body?.error?.message || `HTTP ${response.status}`, response.body);
    return response.body as T;
  }

  list<T = any>(resource: string, listKey: string, query?: Record<string, string | string[] | undefined>): Promise<T[]> {
    return this.call<any>({ method: 'GET', url: this.url(resource, query) }).then(b => (b?.[listKey] || []) as T[]);
  }
  insert<T = any>(resource: string, body: object): Promise<T> {
    return this.call<T>({ method: 'POST', url: this.url(resource), body });
  }
  /** PATCH ?id=: only the fields sent change */
  patch<T = any>(resource: string, id: string, body: object): Promise<T> {
    return this.call<T>({ method: 'PATCH', url: this.url(resource, { id }), body });
  }
  associateCreative(campaignId: string, creativeId: string) {
    return this.call({ method: 'POST', url: this.url(`campaigns/${campaignId}/campaignCreativeAssociations`), body: { kind: 'dfareporting#campaignCreativeAssociation', creativeId } });
  }
  campaignCreatives(campaignId: string): Promise<string[]> {
    return this.call<any>({ method: 'GET', url: this.url(`campaigns/${campaignId}/campaignCreativeAssociations`) }).then(b =>
      (b?.campaignCreativeAssociations || []).map((a: any) => String(a.creativeId))
    );
  }
}
