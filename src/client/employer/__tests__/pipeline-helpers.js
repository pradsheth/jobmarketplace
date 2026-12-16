// Shared by the listing-view browser tests: starts the real app, signs up an employer, posts a listing and adds job seekers.
// Needs Playwright and Chrome. Without them `skip` explains why and the tests are skipped, so `npm test` still runs anywhere.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const chromePath = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
let playwright = null;
try { playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright'); } catch { try { playwright = createRequire('/opt/node22/lib/node_modules/')('playwright'); } catch { /* skipped below */ } }
export const skip = !playwright || !chromePath ? 'needs Playwright and Chrome (set PLAYWRIGHT_PATH and CHROME_PATH)' : false;
export const VIEWPORTS = [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]];

async function startApp(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'nexthour-ui-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['src/server/main.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, GEOCODER_URL: 'off', ANTHROPIC_API_KEY: '' }, stdio: 'ignore' });
  t.after(async () => { server.kill(); await rm(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); } }
  return base;
}

/** Opens one live listing as its employer. `seekers` are names of job seekers who tapped Interested. */
export async function openPipeline(t, viewport, { seekers = [], openings = 1, title = 'Line cook' } = {}) {
  const base = await startApp(t);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport });
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'le-diner', email: 'le-diner@example.test', password: 'password123', role: 'employer', profile: { businessName: 'LE Diner', contactName: 'Dana Lee', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const posted = await context.request.post(`${base}/api/listings`, { data: { title, location: 'San Jose, CA', details: '$20/hour', contact: 'Message me on NextHour', openings } });
  assert.equal(posted.status(), 201);
  const { listing } = await posted.json();
  const live = await context.request.put(`${base}/api/listings/${listing.id}`, { data: { status: 'live' } });
  assert.equal(live.status(), 200);
  for (const [i, fullName] of seekers.entries()) {
    const seeker = await playwright.request.newContext({ baseURL: base });
    const joined = await seeker.post('/api/auth/signup', { data: { username: `seeker-${i}`, email: `seeker-${i}@example.test`, password: 'password123', role: 'worker', profile: { fullName, location: 'San Jose, CA' } } });
    assert.equal(joined.status(), 201);
    assert.equal((await seeker.post(`/api/listings/${listing.id}/interest`)).status(), 200);
    await seeker.dispose();
  }
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/employer#listing/${listing.id}`);
  await page.waitForSelector('.pipe-head');
  return { page, errors, base, context, listing };
}
