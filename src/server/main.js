// NextHour dev server: serves the app, the account and listing APIs, and /api/geocode for the distance search.
// No dependencies. Run with `npm start` (Node.js 18 or newer).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { createAuth } from './auth/index.js';
import { API_ROLES, apiAccess, routePage } from './pages.js';
import { createGeocoder, NOMINATIM_URL } from './geocode.js';
import { createListings } from './listings/index.js';
import { createApplications } from './applications/index.js';
import { createStory } from './story/index.js';

const root = fileURLToPath(new URL('../..', import.meta.url));
const srcDir = join(root, 'src');
// Read settings from .env when present (Node 20.12+); real environment variables win.
if (existsSync(join(root, '.env')) && typeof process.loadEnvFile === 'function') process.loadEnvFile(join(root, '.env'));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp' };
// Static files anyone may fetch: scripts, styles and images under client/ and shared/. The HTML pages are only served through routePage(), which checks the role.
const staticDirs = ['client/', 'shared/'];
const staticTypes = new Set(['.js', '.css', '.svg', '.webp']);
const geocoderUrl = (process.env.GEOCODER_URL ?? NOMINATIM_URL).trim();
const geocode = geocoderUrl && geocoderUrl !== 'off' ? createGeocoder({ url: geocoderUrl, timeoutMs: Number(process.env.GEOCODER_TIMEOUT_MS || 8000) }) : null;

const log = message => console.log(message);
const auth = createAuth({ dataDir: process.env.DATA_DIR || join(root, 'data'), log });
const listings = createListings({ dataDir: process.env.DATA_DIR || join(root, 'data'), auth, geocode, log });
const applications = createApplications({ dataDir: process.env.DATA_DIR || join(root, 'data'), auth, listings, geocode, log });
const story = createStory({ auth, log });
if (!process.env.ANTHROPIC_API_KEY) log('Story writer: no ANTHROPIC_API_KEY, so employers get the plain-rules draft. Set it to have Claude write the story (see README).');
if (!auth.google) log('Google sign-in is off: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to turn it on (see README).');

function send(res, status, body, type = 'application/json') {
  // Photos never change under the same name, so browsers may keep them for a week.
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': type === 'image/webp' ? 'public, max-age=604800' : 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  // The distance search answers workers only.
  const denied = url.pathname in API_ROLES && apiAccess(url.pathname, await auth.currentUser(req));
  if (denied) { send(res, denied.status, { error: denied.error }); return; }
  if (url.pathname === '/api/geocode' && req.method === 'GET') {
    const location = (url.searchParams.get('location') || '').trim().slice(0, 200);
    if (!location) { send(res, 400, { error: 'Enter a location.' }); return; }
    if (!geocode) { send(res, 503, { error: 'Location lookup is turned off.' }); return; }
    try {
      const place = await geocode(location);
      send(res, 200, place ? { location, found: true, ...place } : { location, found: false });
    } catch (error) {
      log(`geocode: ${error.message}`);
      send(res, 503, { error: 'Location lookup is unavailable right now.' });
    }
    return;
  }
  if (await auth.handle(req, res, url)) return;
  if (await applications.handle(req, res, url)) return;
  if (await story.handle(req, res, url)) return;
  if (await listings.handle(req, res, url)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'Method not allowed' }); return; }
  const page = routePage(url.pathname, await auth.currentUser(req));
  if (page?.redirect) { res.writeHead(302, { Location: page.redirect, 'Cache-Control': 'no-store' }); res.end(); return; }
  const name = page?.file || url.pathname.slice(1);
  if (!page && !(staticDirs.some(dir => name.startsWith(dir)) && staticTypes.has(extname(name)) && !name.includes('..') && !name.includes('__tests__'))) { send(res, 404, 'Not found', 'text/plain'); return; }
  try { send(res, 200, await readFile(join(srcDir, name)), types[extname(name)] || 'application/octet-stream'); }
  catch { send(res, 404, 'Not found', 'text/plain'); }
});

server.listen(port, host, () => log(`NextHour running at http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`));
const stop = () => { server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
