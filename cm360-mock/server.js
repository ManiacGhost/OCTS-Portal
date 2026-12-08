// CM360 mock, local run: a standalone stand-in for Google Campaign Manager 360 until real access is available.
//
// It is its own application (no dependency on Tagging360, no npm packages): an HTTP server that answers the
// Campaign Manager 360 REST API (dfareporting v4) on the same paths, with the same required fields, read-only fields,
// int64 ids and Google-style errors, and serves its own web page to look at what it holds. The API rules live in
// core.js, shared with worker.js (the deployed copy on Cloudflare).
//
//   API   http://localhost:4360/dfareporting/v4/userprofiles/{profileId}/{resource}
//   UI    http://localhost:4360/
//
// Run:  npm run dev (with Tagging360) or node cm360-mock/server.js   (CM360_PORT=4360 by default; data in cm360-mock/data/db.json)

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { API_PREFIX, PROFILE_ID, CORS, normalizeDb, handleRequest } from './core.js';

const DIR = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.CM360_PORT || 4360); // its own variable: PORT belongs to Tagging360
const DATA_FILE = path.join(DIR, 'data', 'db.json');

// ------------------------------------------------------------------------------------------------ storage (a JSON file)
let db = (() => {
  try {
    return normalizeDb(JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')));
  } catch {
    return normalizeDb(null);
  }
})();
let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE, JSON.stringify(db, null, 1));
  }, 150);
}

// ------------------------------------------------------------------------------------------------ http
function send(res, status, body, type = 'application/json; charset=utf-8') {
  res.writeHead(status, { ...CORS, 'Content-Type': type });
  res.end(body === null ? '' : typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body));
}
const readBody = req =>
  new Promise(resolve => {
    let s = '';
    req.on('data', c => (s += c));
    req.on('end', () => resolve(s));
  });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  // the mock's own web page
  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    return send(res, 200, fs.readFileSync(path.join(DIR, 'public', 'index.html')), 'text/html; charset=utf-8');
  }
  const out = handleRequest(db, {
    method: req.method,
    path: url.pathname,
    search: url.search,
    authorization: req.headers.authorization || '',
    bodyText: await readBody(req),
  });
  if (out.changed) save();
  send(res, out.status, out.body);
});

server.on('error', e => {
  if (e.code === 'EADDRINUSE') {
    console.log(`Port ${PORT} is already in use (is the CM360 mock already running?). Not starting a second one.`);
    process.exit(0);
  }
  throw e;
});

server.listen(PORT, () => {
  console.log(`CM360 mock running`);
  console.log(`  UI   http://localhost:${PORT}/`);
  console.log(`  API  http://localhost:${PORT}${API_PREFIX}/userprofiles/${PROFILE_ID}/…`);
});
