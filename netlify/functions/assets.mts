// The asset library on Netlify: files and their list in Netlify Blobs (store "tagging360-assets"), served by this
// function with long-lived cache headers so the CDN keeps each file at the edge. Same logic as server.ts uses locally
// (assets/library.ts).
import { getStore } from '@netlify/blobs';
import { handleAssets, AssetStore } from '../../assets/library';

function blobStore(): AssetStore {
  const s = getStore({ name: 'tagging360-assets', consistency: 'strong' });
  return {
    getJSON: async key => (await s.get(key, { type: 'json' })) ?? null,
    setJSON: async (key, value) => {
      await s.setJSON(key, value);
    },
    getFile: async key => {
      const r = await s.getWithMetadata(key, { type: 'arrayBuffer' });
      return r ? { data: r.data, contentType: String(r.metadata?.contentType || 'application/octet-stream') } : null;
    },
    setFile: async (key, data, contentType) => {
      await s.set(key, data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer, { metadata: { contentType } });
    },
  };
}

export default async (request: Request) => {
  const url = new URL(request.url);
  const out = await handleAssets(
    { method: request.method, path: url.pathname.slice('/api/assets'.length), bodyText: request.method === 'GET' ? '' : await request.text() },
    blobStore()
  );
  if ('file' in out) return new Response(out.file, { status: out.status, headers: { 'Content-Type': out.contentType, ...out.headers } });
  return new Response(JSON.stringify(out.json), { status: out.status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
};

export const config = { path: ['/api/assets', '/api/assets/*'] };
