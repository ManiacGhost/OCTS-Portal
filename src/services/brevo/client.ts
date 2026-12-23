import { useSyncExternalStore } from 'react';

/**
 * Brevo (email sending) from the browser. Every call goes to /api/brevo/..., a small server-side proxy that holds the
 * API key (brevo/proxy.ts: server.ts locally, netlify/functions/brevo.mts deployed). The key never reaches the browser.
 */

export interface BrevoAccount { company: string; plan: string; credits: number | null }
export interface BrevoSender { id: number; name: string; email: string; active: boolean }
export interface BrevoStats {
  sent: number; delivered: number; opens: number; clicks: number;
  softBounces: number; hardBounces: number; unsubscribes: number; complaints: number;
}
export interface BrevoCampaignReport { id: number; status: string; scheduledAt: string | null; sentDate: string | null; stats: BrevoStats }

/** Email tactics (channel EMAIL, 3P EMAIL, ...) are the ones sent with Brevo. */
export const isEmailTactic = (channel: string | undefined) => /email/i.test(channel || '');

export class BrevoError extends Error {}

async function call<T>(method: 'GET' | 'POST', path: string, body?: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(`/api/brevo${path}`, {
      method,
      headers: body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new BrevoError('The Tagging360 server could not be reached.');
  }
  const data = await r.json().catch(() => null);
  if (!r.ok) throw new BrevoError(data?.error || `HTTP ${r.status}`);
  return data as T;
}

export const brevoApi = {
  account: () => call<BrevoAccount>('GET', '/account'),
  senders: () => call<{ senders: BrevoSender[] }>('GET', '/senders').then(r => r.senders),
  /** the server copies the audience into a Brevo list, then creates the campaign to it */
  createCampaign: (c: { name: string; subject: string; previewText?: string; senderId: number; audience: { id: string; name: string; emails: string[] }; htmlContent: string; scheduledAt?: string }) =>
    call<{ id: number; brevoListId: number; contacts: number }>('POST', '/campaigns', c),
  sendTest: (id: number, emailTo: string[]) => call<{ ok: true }>('POST', `/campaigns/${id}/test`, { emailTo }),
  sendNow: (id: number) => call<{ ok: true }>('POST', `/campaigns/${id}/send`),
  report: (id: number) => call<BrevoCampaignReport>('GET', `/campaigns/${id}`),
};

// ------------------------------------------------------------------------------- what was sent, per tactic
/** One tactic's email in Brevo, kept in the browser so the panel and its numbers survive a reload. */
export interface BrevoEmailRecord {
  brevoCampaignId: number;
  audienceId: string;
  /** the audience's name, and the Brevo list it was copied to */
  listName: string;
  listId: number;
  audienceSize: number;
  subject: string;
  /** the tactic's creative the email was built from, and its asset ID (Veeva), printed in the email's footer */
  creativeId: string;
  assetId: string;
  createdAt: string;
  /** Brevo's status: draft, queued, in_process, sent, ... */
  status: string;
  scheduledAt?: string | null;
  sentAt?: string | null;
  /** when Send now was pressed */
  sendRequestedAt?: string;
  stats?: BrevoStats;
  statsAt?: string;
}

const KEY = 'tagging360.brevoEmails.v1';
const SETTINGS_KEY = 'tagging360.brevoSettings.v1';

const read = <T,>(key: string, fallback: T): T => {
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(key) || 'null') };
  } catch {
    return fallback;
  }
};

let records: Record<string, BrevoEmailRecord> = read(KEY, {});
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(l => l());

export const useBrevoEmails = () =>
  useSyncExternalStore(
    l => (listeners.add(l), () => listeners.delete(l)),
    () => records
  );

export function saveBrevoEmail(tacticId: string, rec: BrevoEmailRecord | null) {
  records = { ...records };
  if (rec) records[tacticId] = rec;
  else delete records[tacticId];
  localStorage.setItem(KEY, JSON.stringify(records));
  emit();
}

/** Remembered between emails: sender, footer address, test address. */
export interface BrevoSettings { senderId: string; address: string; testEmail: string }
export const loadBrevoSettings = (): BrevoSettings => read(SETTINGS_KEY, { senderId: '', address: '', testEmail: '' });
export const saveBrevoSettings = (s: BrevoSettings) => localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));

// ------------------------------------------------------------------------------- the email itself
const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const paragraphs = (s: string) =>
  s
    .split(/\n{2,}/)
    .map(p => p.trim())
    .filter(Boolean)
    .map(p => `<p style="margin:0 0 14px;font-size:15px;line-height:1.55;color:#1f2937">${esc(p).replace(/\n/g, '<br>')}</p>`)
    .join('');

export interface EmailContent {
  heading: string;
  message: string;
  buttonLabel: string;
  buttonUrl: string;
  safetyText: string;
  address: string;
  assetId: string;
  /** optional mailer parts */
  preheader?: string;
  senderName?: string;
  heroImageUrl?: string;
  heroAlt?: string;
  eyebrow?: string;
  highlights?: { title: string; text: string }[];
  signoff?: string;
}

/**
 * An email-client-safe HTML mailer (tables and inline styles only, 600px wide): hidden preview text, the sender's
 * name, a hero image, the message, the button (linked to the tactic's tracking URL), highlights, a sign-off, the
 * safety text if any, and a footer with the postal address, Brevo's unsubscribe link and the asset ID.
 */
export function buildEmailHtml(e: EmailContent) {
  const navy = '#1e3a6e';
  const preheader = e.preheader?.trim()
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;line-height:1px;color:#f1f5f9">${esc(e.preheader.trim())}&#8204;&nbsp;&#8204;&nbsp;&#8204;&nbsp;</div>`
    : '';
  const header = e.senderName?.trim()
    ? `<tr><td style="padding:20px 32px;border-bottom:1px solid #e2e8f0"><span style="font-size:17px;font-weight:bold;letter-spacing:-0.2px;color:${navy}">${esc(e.senderName.trim())}</span></td></tr>`
    : '';
  const hero = e.heroImageUrl
    ? `<tr><td style="padding:0"><img src="${esc(e.heroImageUrl)}" width="600" alt="${esc(e.heroAlt || '')}" style="display:block;width:100%;max-width:600px;height:auto;border:0"></td></tr>`
    : '';
  const eyebrow = e.eyebrow?.trim()
    ? `<p style="margin:0 0 10px;font-size:12px;font-weight:bold;letter-spacing:0.4px;text-transform:uppercase;color:#2563eb">${esc(e.eyebrow.trim())}</p>`
    : '';
  const button = e.buttonUrl
    ? `<tr><td style="padding:4px 32px 28px"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td style="background:${navy};border-radius:6px"><a href="${esc(e.buttonUrl)}" style="display:inline-block;color:#ffffff;text-decoration:none;font-weight:bold;font-size:15px;padding:13px 24px">${esc(e.buttonLabel || 'Learn more')}</a></td></tr></table></td></tr>`
    : '';
  const hl = (e.highlights || []).filter(h => h.title?.trim()).slice(0, 3);
  const highlights = hl.length
    ? `<tr><td style="padding:0 20px 24px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:separate;border-spacing:12px 0"><tr>${hl
        .map(
          // the background sits on the cell, so every box in the row is as tall as the tallest
          h =>
            `<td valign="top" width="${Math.floor(100 / hl.length)}%" bgcolor="#f1f5f9" style="background:#f1f5f9;border-radius:8px;padding:14px"><p style="margin:0 0 4px;font-size:16px;font-weight:bold;color:${navy}">${esc(h.title)}</p><p style="margin:0;font-size:13px;line-height:1.45;color:#475569">${esc(h.text || '')}</p></td>`
        )
        .join('')}</tr></table></td></tr>`
    : '';
  const signoff = e.signoff?.trim()
    ? `<tr><td style="padding:0 32px 28px"><p style="margin:0;font-size:15px;line-height:1.55;color:#1f2937">${esc(e.signoff.trim()).replace(/\n/g, '<br>')}</p></td></tr>`
    : '';
  const safety = e.safetyText.trim()
    ? `<tr><td style="padding:16px 32px;border-top:1px solid #e2e8f0"><p style="margin:0 0 6px;font-size:12px;font-weight:bold;color:#1f2937">Important Safety Information</p>${e.safetyText
        .trim()
        .split(/\n+/)
        .map(l => `<p style="margin:0 0 6px;font-size:12px;line-height:1.5;color:#475569">${esc(l)}</p>`)
        .join('')}</td></tr>`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif">
${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 0"><tr><td align="center">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:8px;overflow:hidden">
${header}${hero}
<tr><td style="padding:28px 32px 8px">${eyebrow}<h1 style="margin:0 0 16px;font-size:24px;line-height:1.3;color:${navy}">${esc(e.heading)}</h1>${paragraphs(e.message)}</td></tr>
${button}${highlights}${signoff}${safety}
<tr><td style="padding:18px 32px 26px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.6;color:#64748b">
${e.address.trim() ? `<p style="margin:0 0 8px">${esc(e.address.trim()).replace(/\n/g, '<br>')}</p>` : ''}<p style="margin:0">You are receiving this email because you agreed to receive information from us.
<a href="{{ unsubscribe }}" style="color:#64748b;text-decoration:underline">Unsubscribe</a></p>${e.assetId ? `<p style="margin:8px 0 0;color:#94a3b8">${esc(e.assetId)}</p>` : ''}
</td></tr></table></td></tr></table></body></html>`;
}

/** A URL only this computer (or a private network) can reach: an inbox cannot load it, and Brevo may hold the email. */
export const isLocalUrl = (u: string) => /^https?:\/\/(localhost|127\.|0\.0\.0\.0|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[::1\])/i.test(u);

/** An image path in an asset as a full URL: email clients fetch images from the internet, so the path needs the site. */
export const absoluteUrl = (src: string | undefined, origin = typeof window !== 'undefined' ? window.location.origin : '') =>
  !src ? undefined : /^https?:\/\//i.test(src) ? src : `${origin}${src.startsWith('/') ? '' : '/'}${src}`;

/** The email for an asset from the library, with the parts the sender adds (button link, postal address). */
export function emailHtmlForAsset(
  a: { assetId: string; heading: string; message: string; previewText?: string; buttonText?: string; safetyText?: string; senderName?: string; heroImage?: string; heroAlt?: string; eyebrow?: string; highlights?: { title: string; text: string }[]; signoff?: string; postalAddress?: string },
  opts: { buttonUrl: string; address?: string; forSending?: boolean }
) {
  const hero = absoluteUrl(a.heroImage);
  return buildEmailHtml({
    heading: a.heading,
    message: a.message,
    buttonLabel: a.buttonText || 'Learn more',
    buttonUrl: opts.buttonUrl,
    safetyText: a.safetyText || '',
    address: opts.address ?? a.postalAddress ?? '',
    assetId: a.assetId,
    preheader: a.previewText,
    senderName: a.senderName,
    // the preview always shows the image; the email sent to Brevo leaves out an image on a local address
    heroImageUrl: hero && opts.forSending && isLocalUrl(hero) ? undefined : hero,
    heroAlt: a.heroAlt,
    eyebrow: a.eyebrow,
    highlights: a.highlights,
    signoff: a.signoff,
  });
}
