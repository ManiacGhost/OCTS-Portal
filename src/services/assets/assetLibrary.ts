import { useEffect, useState } from 'react';
import { fetchEmailAssetIndex } from './emailAssets';

/**
 * The asset library as the portal sees it: uploaded files (images, PDFs; stored in Netlify Blobs, served through the
 * CDN from /api/assets/<id>/file) plus the built-in email assets (public/email-assets). A creative carries an asset ID;
 * the library turns that ID into something to look at.
 */

export interface LibraryAsset {
  assetId: string;
  name: string;
  kind: 'image' | 'pdf' | 'email';
  /** uploaded files only */
  fileUrl?: string;
  /** email assets: their hero image, for thumbnails */
  thumbUrl?: string;
  contentType?: string;
  fileName?: string;
  size?: number;
  brand?: string;
  uploadedBy?: string;
  uploadedAt?: string;
}

export const MAX_UPLOAD_BYTES = 4 * 1024 * 1024;
export const ACCEPT = 'image/png,image/jpeg,image/gif,image/webp,application/pdf';

let state: { assets: LibraryAsset[]; loading: boolean; error: string } = { assets: [], loading: true, error: '' };
let loaded: Promise<void> | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach(f => f());

async function load() {
  state = { ...state, loading: true };
  emit();
  const [uploaded, email] = await Promise.all([
    fetch('/api/assets')
      .then(async r => {
        if (!r.ok || !(r.headers.get('content-type') || '').includes('json')) throw new Error('The asset library is not reachable.');
        return ((await r.json()).assets || []) as LibraryAsset[];
      })
      .then(list => ({ list, error: '' }))
      .catch((e: Error) => ({ list: [] as LibraryAsset[], error: e.message })),
    fetchEmailAssetIndex(),
  ]);
  const emails: LibraryAsset[] = email.map(e => ({ assetId: e.assetId, name: e.name, kind: 'email', thumbUrl: e.heroImage }));
  state = { assets: [...uploaded.list, ...emails.filter(e => !uploaded.list.some(u => u.assetId === e.assetId))], loading: false, error: uploaded.error };
  emit();
}

export function reloadAssets() {
  loaded = load();
  return loaded;
}

/** Every asset in the library, kept in step everywhere it is shown. */
export function useAssetLibrary() {
  const [, tick] = useState(0);
  useEffect(() => {
    const f = () => tick(n => n + 1);
    subs.add(f);
    if (!loaded) reloadAssets();
    return () => {
      subs.delete(f);
    };
  }, []);
  return state;
}

/** One asset by ID: undefined while the library loads, null when it has no such asset. */
export function useLibraryAsset(assetId: string | undefined): LibraryAsset | null | undefined {
  const lib = useAssetLibrary();
  if (!assetId) return null;
  const hit = lib.assets.find(a => a.assetId === assetId);
  return hit || (lib.loading ? undefined : null);
}

const toBase64 = (file: File) =>
  new Promise<string>((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(new Error('Could not read the file.'));
    r.readAsDataURL(file);
  });

export async function uploadAsset(file: File, meta: { name: string; assetId?: string; brand?: string; uploadedBy: string }): Promise<LibraryAsset> {
  if (file.size > MAX_UPLOAD_BYTES) throw new Error('The file is larger than 4 MB.');
  const res = await fetch('/api/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...meta, fileName: file.name, contentType: file.type, dataBase64: await toBase64(file) }),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || `Upload failed (${res.status}).`);
  await reloadAssets();
  return body.asset as LibraryAsset;
}

export const formatBytes = (n?: number) =>
  n === undefined ? '' : n < 1024 ? `${n} B` : n < 1024 * 1024 ? `${Math.round(n / 1024)} KB` : `${(n / 1024 / 1024).toFixed(1)} MB`;

export const KIND_LABEL: Record<LibraryAsset['kind'], string> = { image: 'Image', pdf: 'PDF', email: 'Email' };
