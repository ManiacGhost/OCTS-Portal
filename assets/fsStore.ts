import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { AssetStore } from './library';

/** The asset library's storage for `npm run dev`: a folder on disk (.data/assets, git-ignored). */
export function fsAssetStore(root = path.resolve('.data/assets')): AssetStore {
  // keys are fixed ('index') or 'files/<assetId>' with a validated ID; resolve them inside the root only
  const at = (key: string) => {
    const p = path.resolve(root, key);
    if (!p.startsWith(root + path.sep)) throw new Error('Bad key');
    return p;
  };
  return {
    async getJSON(key) {
      try {
        return JSON.parse(await fs.readFile(at(key) + '.json', 'utf8'));
      } catch {
        return null;
      }
    },
    async setJSON(key, value) {
      await fs.mkdir(path.dirname(at(key)), { recursive: true });
      await fs.writeFile(at(key) + '.json', JSON.stringify(value, null, 2));
    },
    async getFile(key) {
      try {
        const [data, meta] = await Promise.all([fs.readFile(at(key)), fs.readFile(at(key) + '.type', 'utf8')]);
        return { data: new Uint8Array(data), contentType: meta };
      } catch {
        return null;
      }
    },
    async setFile(key, data, contentType) {
      await fs.mkdir(path.dirname(at(key)), { recursive: true });
      await fs.writeFile(at(key), data);
      await fs.writeFile(at(key) + '.type', contentType);
    },
  };
}
