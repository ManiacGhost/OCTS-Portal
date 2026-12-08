// Part of `npm run build`: puts the CM360 mock's page into the Tagging360 build (dist/cm360/index.html), so one
// deployment serves both. The mock's API is the Worker in cm360-mock/worker.js, bundled by Wrangler on deploy.
import fs from 'node:fs';

fs.mkdirSync('dist/cm360', { recursive: true });
fs.copyFileSync('cm360-mock/public/index.html', 'dist/cm360/index.html');
console.log('CM360 mock page -> dist/cm360/index.html');
