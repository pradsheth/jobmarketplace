// NextHour dev server: serves the app, /api/geocode for the distance search, and /api/restaurants,
// which calls the nearby-restaurants MCP server and falls back to a built-in list if it fails.
// No dependencies. Run with `npm start` (Node.js 18 or newer).
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { McpStdioClient } from './server/mcp-client.js';
import { searchRestaurants } from './restaurants.js';
import { createAuth } from './server/auth/index.js';
import { API_ROLES, apiAccess, routePage } from './server/pages.js';
import { createGeocoder, NOMINATIM_URL } from './geocode.js';
import { searchLiveJobs, TtlCache } from './server/live-jobs.js';
import { createListings } from './server/listings/index.js';
import { createApplications } from './server/applications/index.js';

const root = fileURLToPath(new URL('.', import.meta.url));
// Read settings from .env when present (Node 20.12+); real environment variables win.
if (existsSync(join(root, '.env')) && typeof process.loadEnvFile === 'function') process.loadEnvFile(join(root, '.env'));
const port = Number(process.env.PORT || 3000);
const host = process.env.HOST || '127.0.0.1';
const timeoutMs = Number(process.env.NEARBY_RESTAURANTS_TIMEOUT_MS || 8000);
const defaultCommand = 'uvx --from git+https://github.com/pradsheth/mcp-servers#subdirectory=nearby-restaurants nearby-restaurants-mcp';
const command = (process.env.NEARBY_RESTAURANTS_MCP_COMMAND ?? defaultCommand).trim();
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml' };
// Static files anyone may fetch. The HTML pages are only served through routePage(), which checks the role.
const served = new Set(['worker.js', 'worker-hiring.js', 'employer.js', 'employer-kit.js', 'employer-create.js', 'employer-pipeline.js', 'ui.js', 'core.js', 'restaurants.js', 'account.js', 'auth-page.js', 'job-profile.js', 'hiring.js', 'profile-builder.js', 'styles.css', 'hiring.css', 'profile.css', 'auth.css', 'logo.svg']);
const geocoderUrl = (process.env.GEOCODER_URL ?? NOMINATIM_URL).trim();
const geocode = geocoderUrl && geocoderUrl !== 'off' ? createGeocoder({ url: geocoderUrl, timeoutMs: Number(process.env.GEOCODER_TIMEOUT_MS || 8000) }) : null;

// Keep the last good results for up to 200 searches in memory only (never Google Places results).
class BoundedCache extends Map {
  constructor(max) { super(); this.max = max; }
  set(key, value) {
    this.delete(key);
    super.set(key, value);
    if (this.size > this.max) this.delete(this.keys().next().value);
    return this;
  }
}
const cache = new BoundedCache(200);
// Each business's live postings are reused for an hour.
const liveJobsCache = new TtlCache({ max: 1000 });
const braveApiKey = (process.env.BRAVE_SEARCH_API_KEY || '').trim();

const log = message => console.log(message);
let client = null;
if (command && command !== 'off') {
  const [bin, ...args] = command.split(/\s+/);
  client = new McpStdioClient({ command: bin, args, log });
  // Start early so the first search does not wait for uvx to download the server.
  client.start().then(() => log('nearby-restaurants MCP server ready'), error => log(`nearby-restaurants MCP server not available yet: ${error.message}`));
}
const auth = createAuth({ dataDir: process.env.DATA_DIR || join(root, 'data'), log });
const listings = createListings({ dataDir: process.env.DATA_DIR || join(root, 'data'), auth, geocode, log });
const applications = createApplications({ dataDir: process.env.DATA_DIR || join(root, 'data'), auth, listings, geocode, log });
if (!auth.google) log('Google sign-in is off: set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to turn it on (see README).');
const callTool = client ? (name, args) => client.callTool(name, args, timeoutMs) : undefined;

function send(res, status, body, type = 'application/json') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin' });
  res.end(type === 'application/json' ? JSON.stringify(body) : body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  // Job-search endpoints answer workers only.
  const denied = url.pathname in API_ROLES && apiAccess(url.pathname, await auth.currentUser(req));
  if (denied) { send(res, denied.status, { error: denied.error }); return; }
  if (url.pathname === '/api/restaurants' && req.method === 'GET') {
    const location = (url.searchParams.get('location') || '').slice(0, 200);
    const brand = (url.searchParams.get('brand') || '').slice(0, 100);
    const radiusMiles = Number(url.searchParams.get('radius')) || undefined;
    send(res, 200, await searchRestaurants({ location, brand, radiusMiles }, { callTool, timeoutMs, cache, log }));
    return;
  }
  if (url.pathname === '/api/jobs/live' && req.method === 'GET') {
    // Streams newline-delimited JSON events so the page can show results as they arrive.
    const location = (url.searchParams.get('location') || '').trim().slice(0, 200);
    const radiusMiles = Number(url.searchParams.get('radius')) || null;
    res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    let closed = false;
    res.on('close', () => { closed = true; });
    try {
      for await (const event of searchLiveJobs({ location, radiusMiles }, { callTool, braveApiKey, cache: liveJobsCache, restaurantCache: cache, restaurantTimeoutMs: timeoutMs, log })) {
        if (closed) break;
        res.write(JSON.stringify(event) + '\n');
      }
    } catch (error) {
      log(`live jobs: ${error.message}`);
      if (!closed) res.write(JSON.stringify({ type: 'done', source: 'none', checked: 0, total: 0, jobs: 0, timedOut: false, note: 'Live search failed.' }) + '\n');
    }
    res.end();
    return;
  }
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
  if (await listings.handle(req, res, url)) return;
  if (req.method !== 'GET' && req.method !== 'HEAD') { send(res, 405, { error: 'Method not allowed' }); return; }
  const page = routePage(url.pathname, await auth.currentUser(req));
  if (page?.redirect) { res.writeHead(302, { Location: page.redirect, 'Cache-Control': 'no-store' }); res.end(); return; }
  const name = page?.file || url.pathname.slice(1);
  if (!page && !served.has(name)) { send(res, 404, 'Not found', 'text/plain'); return; }
  try { send(res, 200, await readFile(join(root, name)), types[extname(name)] || 'application/octet-stream'); }
  catch { send(res, 404, 'Not found', 'text/plain'); }
});

server.listen(port, host, () => log(`NextHour running at http://${host === '127.0.0.1' ? 'localhost' : host}:${port}`));
const stop = () => { client?.close(); server.close(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
