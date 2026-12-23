import { useEffect, useState } from 'react';

/**
 * The email asset library: public/email-assets/<assetId>.json, listed in public/email-assets/index.json. A stand-in for
 * a content library such as Veeva: a creative carries the asset ID, and the email's content (subject, message, ...) is
 * looked up by that ID whenever it is needed.
 */

export interface EmailAsset {
  assetId: string;
  name: string;
  type: 'email';
  brand?: string;
  version?: string;
  status?: string;
  approvedOn?: string;
  subject: string;
  previewText?: string;
  heading: string;
  message: string;
  buttonText?: string;
  safetyText?: string;
  /** mailer extras (all optional) */
  senderName?: string;
  /** image path on this site (e.g. /email-assets/images/x.png) or a full https URL */
  heroImage?: string;
  heroAlt?: string;
  /** a short line above the heading, e.g. the event date */
  eyebrow?: string;
  /** two or three short blocks under the message */
  highlights?: { title: string; text: string }[];
  signoff?: string;
  /** the sender's postal address for the footer (fills the Brevo panel's address) */
  postalAddress?: string;
}
export interface EmailAssetEntry { assetId: string; name: string; heroImage?: string }

const BASE = '/email-assets';
const cache = new Map<string, Promise<EmailAsset | null>>();
let indexCache: Promise<EmailAssetEntry[]> | null = null;

/** Every asset in the library (id and name). */
export function fetchEmailAssetIndex(): Promise<EmailAssetEntry[]> {
  if (!indexCache)
    indexCache = fetch(`${BASE}/index.json`)
      .then(r => (r.ok ? r.json() : { assets: [] }))
      .then(d => (Array.isArray(d?.assets) ? d.assets : []))
      .catch(() => ((indexCache = null), []));
  return indexCache;
}

/** One asset by its ID; null when the library has no email asset with that ID. */
export function fetchEmailAsset(assetId: string): Promise<EmailAsset | null> {
  const id = assetId.trim();
  if (!/^[A-Za-z0-9._-]+$/.test(id)) return Promise.resolve(null);
  if (!cache.has(id))
    cache.set(
      id,
      fetch(`${BASE}/${encodeURIComponent(id)}.json`)
        .then(async r => {
          if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) return null;
          const a = await r.json();
          return a && a.assetId === id && a.subject ? (a as EmailAsset) : null;
        })
        .catch(() => (cache.delete(id), null))
    );
  return cache.get(id)!;
}

export function useEmailAssetIndex(): EmailAssetEntry[] {
  const [list, setList] = useState<EmailAssetEntry[]>([]);
  useEffect(() => {
    let live = true;
    fetchEmailAssetIndex().then(l => live && setList(l));
    return () => {
      live = false;
    };
  }, []);
  return list;
}

/** The asset for an asset ID: undefined while loading, null when the library has none. */
export function useEmailAsset(assetId: string | undefined): EmailAsset | null | undefined {
  const [asset, setAsset] = useState<EmailAsset | null | undefined>(undefined);
  useEffect(() => {
    if (!assetId) return setAsset(null);
    let live = true;
    setAsset(undefined);
    fetchEmailAsset(assetId).then(a => live && setAsset(a));
    return () => {
      live = false;
    };
  }, [assetId]);
  return asset;
}
