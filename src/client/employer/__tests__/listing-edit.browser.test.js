// Drives the real listing edit page in a real browser: Save changes stays off until something changed, and Cancel asks
// before throwing typed changes away.
// Needs Playwright and Chrome. Without them the tests are skipped, so `npm test` still runs anywhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = fileURLToPath(new URL('../../../..', import.meta.url));
const chromePath = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].find(existsSync);
let playwright = null;
try { playwright = createRequire(import.meta.url)(process.env.PLAYWRIGHT_PATH || 'playwright'); } catch { try { playwright = createRequire('/opt/node22/lib/node_modules/')('playwright'); } catch { /* skipped below */ } }
const skip = !playwright || !chromePath ? 'needs Playwright and Chrome (set PLAYWRIGHT_PATH and CHROME_PATH)' : false;

async function startApp(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'nexthour-ui-'));
  const port = 20000 + Math.floor(Math.random() * 20000);
  const server = spawn(process.execPath, ['src/server/main.js'], { cwd: root, env: { ...process.env, PORT: String(port), DATA_DIR: dataDir, GEOCODER_URL: 'off', ANTHROPIC_API_KEY: '' }, stdio: 'ignore' });
  t.after(async () => { server.kill(); await rm(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; i < 50; i++) { try { await fetch(base); break; } catch { await new Promise(resolve => setTimeout(resolve, 100)); } }
  return base;
}


async function openListing(t, viewport) {
  const base = await startApp(t);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport });
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'le-diner', email: 'le-diner@example.test', password: 'password123', role: 'employer', profile: { businessName: 'LE Diner', contactName: 'Dana Lee', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const posted = await context.request.post(`${base}/api/listings`, { data: { title: 'Line cook', location: 'San Jose, CA', details: '$20/hour', contact: 'Message me on NextHour', openings: 1 } });
  assert.equal(posted.status(), 201);
  const { listing } = await posted.json();
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/employer#edit/${listing.id}`);
  await page.waitForSelector('[data-act=post]');
  return { page, errors };
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`Listing edit on ${name}: Save changes needs a change, Cancel asks`, { skip }, async t => {
    const { page, errors } = await openListing(t, viewport);
    const editUrl = page.url();
    assert.equal(await page.locator('#timer').count(), 0, 'no "since you started" timer when editing');
    assert.equal(await page.locator('[data-act=post]').isDisabled(), true);
    await page.locator('details.acc').first().locator('summary').click();
    await page.fill('[data-field=title]', 'Head cook');
    assert.equal(await page.locator('[data-act=post]').isDisabled(), false);
    await page.fill('[data-field=title]', 'Line cook');
    assert.equal(await page.locator('[data-act=post]').isDisabled(), true, 'typing the old value back turns Save changes off again');

    await page.fill('[data-field=title]', 'Thrown away');
    page.once('dialog', dialog => dialog.dismiss());
    await page.click('[data-act=cancel]');
    assert.equal(await page.inputValue('[data-field=title]'), 'Thrown away', 'keeping the changes leaves the page as it was');
    page.once('dialog', dialog => dialog.accept());
    await page.click('[data-act=cancel]');
    await page.waitForFunction(() => location.hash.startsWith('#listing/'));

    await page.goto('about:blank');
    await page.goto(editUrl);
    await page.waitForSelector('[data-act=post]');
    await page.locator('details.acc').first().locator('summary').click();
    await page.fill('[data-field=title]', 'Head cook');
    await page.click('[data-act=post]');
    await page.waitForFunction(() => location.hash.startsWith('#listing/'));
    await page.waitForFunction(() => /Head cook/.test(document.querySelector('#listing')?.textContent || ''));
    assert.deepEqual(errors, []);
  });
}
