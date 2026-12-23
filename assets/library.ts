/**
 * The asset library: creative files (images, PDFs) uploaded once and referenced by their asset ID. The files live in
 * Netlify Blobs when deployed (a local folder in `npm run dev`) and are served from /api/assets/<id>/file with
 * long-lived cache headers, so Netlify's CDN keeps them at the edge after the first request.
 *
 * Used by server.ts (npm run dev) and netlify/functions/assets.mts (deployed).
 *
 *   GET  /api/assets                 every uploaded asset (metadata only)
 *   POST /api/assets                 upload one: { name, assetId?, brand?, fileName, contentType, dataBase64, uploadedBy }
 *   GET  /api/assets/<id>/file       the file itself (cached at the CDN)
 */

/** Where the library keeps its data: Netlify Blobs, or a folder on disk locally. */
export interface AssetStore {
  getJSON<T>(key: string): Promise<T | null>;
  setJSON(key: string, value: unknown): Promise<void>;
  getFile(key: string): Promise<{ data: ArrayBuffer | Uint8Array; contentType: string } | null>;
  setFile(key: string, data: Uint8Array, contentType: string): Promise<void>;
}

export interface AssetRecord {
  assetId: string;
  name: string;
  kind: 'image' | 'pdf';
  contentType: string;
  fileName: string;
  size: number;
  brand?: string;
  uploadedBy: string;
  uploadedAt: string;
  /** changes with every upload of the file, so the file URL changes and the CDN copy is never stale */
  version: string;
  /** where the browser loads the file from */
  fileUrl: string;
}

export interface AssetCall {
  method: string;
  /** path after /api/assets, e.g. '' or '/US-YES-00012/file' */
  path: string;
  bodyText?: string;
}
export type AssetResult =
  | { status: number; json: unknown }
  | { status: number; file: ArrayBuffer | Uint8Array; contentType: string; headers: Record<string, string> };

/** Files the library accepts. SVG is left out on purpose: served from our own domain it could run script. */
const TYPES: Record<string, AssetRecord['kind']> = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/gif': 'image',
  'image/webp': 'image',
  'application/pdf': 'pdf',
};
/** 4 MB: a base64 upload of that size still fits in one serverless request (6 MB). */
export const MAX_BYTES = 4 * 1024 * 1024;
const INDEX = 'index';
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{2,40}$/;

const bad = (status: number, error: string): AssetResult => ({ status, json: { error } });

/** Check the first bytes, so a file is what its type says (a renamed .exe is not a PNG). */
function sniff(b: Uint8Array): string | null {
  const s = (o: number, ...v: number[]) => v.every((x, i) => b[o + i] === x);
  if (s(0, 0x89, 0x50, 0x4e, 0x47)) return 'image/png';
  if (s(0, 0xff, 0xd8, 0xff)) return 'image/jpeg';
  if (s(0, 0x47, 0x49, 0x46, 0x38)) return 'image/gif';
  if (s(0, 0x52, 0x49, 0x46, 0x46) && s(8, 0x57, 0x45, 0x42, 0x50)) return 'image/webp';
  if (s(0, 0x25, 0x50, 0x44, 0x46)) return 'application/pdf';
  return null;
}

const clean = (v: unknown, max = 120) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f]/g, '').trim().slice(0, max) : '');

/** The next free ID for a brand, e.g. US-YES-00003. */
function nextId(list: AssetRecord[], brand: string): string {
  const code = (brand.replace(/[^A-Za-z]/g, '').slice(0, 3) || 'AST').toUpperCase();
  const prefix = `US-${code}-`;
  const n = list.filter(a => a.assetId.startsWith(prefix)).map(a => parseInt(a.assetId.slice(prefix.length), 10) || 0);
  return prefix + String(Math.max(0, ...n) + 1).padStart(5, '0');
}

export async function handleAssets(call: AssetCall, store: AssetStore): Promise<AssetResult> {
  const parts = call.path.split('/').filter(Boolean);
  const list = (await store.getJSON<AssetRecord[]>(INDEX)) || [];

  // GET /api/assets
  if (call.method === 'GET' && parts.length === 0) return { status: 200, json: { assets: list } };

  // GET /api/assets/<id>/file
  if (call.method === 'GET' && parts.length === 2 && parts[1] === 'file') {
    const id = decodeURIComponent(parts[0]);
    const rec = list.find(a => a.assetId === id);
    const file = rec && (await store.getFile(`files/${id}`));
    if (!rec || !file) return bad(404, 'No such asset.');
    return {
      status: 200,
      file: file.data,
      contentType: rec.contentType,
      headers: {
        // the URL carries ?v=<version>, so a cached copy never goes stale: keep it for a year, at the edge too
        'Cache-Control': 'public, max-age=31536000, immutable',
        'Netlify-CDN-Cache-Control': 'public, durable, s-maxage=31536000, immutable',
        'X-Content-Type-Options': 'nosniff',
        'Content-Disposition': `inline; filename="${rec.fileName.replace(/[^\w.-]/g, '_')}"`,
        // opened on its own, an image page can do nothing (PDFs need the browser's viewer, so they are left out)
        ...(rec.kind === 'image' ? { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" } : {}),
      },
    };
  }

  // POST /api/assets
  if (call.method === 'POST' && parts.length === 0) {
    let body: any;
    try {
      body = JSON.parse(call.bodyText || '{}');
    } catch {
      return bad(400, 'The upload is not valid JSON.');
    }
    const name = clean(body.name);
    const brand = clean(body.brand, 40);
    const uploadedBy = clean(body.uploadedBy, 80) || 'Unknown';
    const fileName = clean(body.fileName, 120) || 'file';
    if (!name) return bad(400, 'Give the asset a name.');
    if (typeof body.dataBase64 !== 'string' || !body.dataBase64) return bad(400, 'Choose a file to upload.');

    const bytes = Uint8Array.from(Buffer.from(body.dataBase64, 'base64'));
    if (!bytes.length) return bad(400, 'The file is empty.');
    if (bytes.length > MAX_BYTES) return bad(413, 'The file is larger than 4 MB.');
    const contentType = sniff(bytes);
    if (!contentType || !TYPES[contentType]) return bad(415, 'Use a PNG, JPG, GIF, WebP or PDF file.');

    let assetId = clean(body.assetId, 41);
    if (assetId) {
      if (!ID_RE.test(assetId)) return bad(400, 'An asset ID uses letters, digits, dots, dashes or underscores (3 to 41 characters).');
      if (list.some(a => a.assetId.toLowerCase() === assetId.toLowerCase())) return bad(409, `Asset ID ${assetId} is already in the library.`);
    } else assetId = nextId(list, brand);

    const version = Date.now().toString(36);
    const rec: AssetRecord = {
      assetId,
      name,
      kind: TYPES[contentType],
      contentType,
      fileName,
      size: bytes.length,
      brand: brand || undefined,
      uploadedBy,
      uploadedAt: new Date().toISOString(),
      version,
      fileUrl: `/api/assets/${encodeURIComponent(assetId)}/file?v=${version}`,
    };
    await store.setFile(`files/${assetId}`, bytes, contentType);
    await store.setJSON(INDEX, [rec, ...list]);
    return { status: 201, json: { asset: rec } };
  }

  return bad(404, 'Not found.');
}
