// Drives the real Business profile page in a real browser: details are read-only until Edit is pressed, Save changes
// stays off until something changed, Cancel (and Escape) put the saved details back, and saving shows them read-only again.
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


async function openProfile(t, viewport) {
  const base = await startApp(t);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport });
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'bp-diner', email: 'bp-diner@example.test', password: 'password123', role: 'employer', profile: { businessName: 'BP Diner', contactName: 'Dana Lee', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/employer#profile`);
  await page.waitForSelector('.acct-facts');
  return { page, errors };
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`Business profile on ${name}: read-only first, edit, cancel, save`, { skip }, async t => {
    const { page, errors } = await openProfile(t, viewport);
    // Read-only: values shown, no inputs, no Save changes or Cancel, one Edit button.
    assert.match(await page.textContent('.acct-facts'), /BP Diner/);
    assert.equal(await page.locator('#profile-form').count(), 0);
    assert.equal(await page.getByRole('button', { name: 'Save changes' }).count(), 0);
    assert.equal(await page.locator('[data-profile-edit]').count(), 1);

    // Edit opens the fields, with Save changes off until something changes.
    await page.click('[data-profile-edit]');
    await page.waitForSelector('#profile-form');
    assert.equal(await page.locator('[data-profile-edit]').count(), 0);
    assert.equal(await page.locator('#profile-save').isDisabled(), true);
    await page.fill('input[name=businessName]', 'BP Diner & Grill');
    assert.equal(await page.locator('#profile-save').isDisabled(), false);
    await page.fill('input[name=businessName]', 'BP Diner');
    assert.equal(await page.locator('#profile-save').isDisabled(), true, 'typing the original value back turns Save changes off again');

    // Cancel with unsaved changes asks first; keeping the changes leaves the form open.
    await page.fill('input[name=businessName]', 'Thrown away');
    page.once('dialog', dialog => dialog.dismiss());
    await page.click('[data-profile-cancel]');
    assert.equal(await page.locator('#profile-form').count(), 1);
    page.once('dialog', dialog => dialog.accept());
    await page.click('[data-profile-cancel]');
    await page.waitForSelector('.acct-facts');
    assert.match(await page.textContent('.acct-facts'), /BP Diner/);
    assert.doesNotMatch(await page.textContent('.acct-facts'), /Thrown away/);

    // Cancel with no changes closes at once; so does Escape.
    await page.click('[data-profile-edit]');
    await page.click('[data-profile-cancel]');
    await page.waitForSelector('.acct-facts');
    await page.click('[data-profile-edit]');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.acct-facts');

    // Save: back to read-only with the new value, and it is still there after a reload.
    await page.click('[data-profile-edit]');
    await page.fill('input[name=businessName]', 'BP Diner & Grill');
    await page.click('#profile-save');
    await page.waitForSelector('.acct-facts');
    assert.match(await page.textContent('.acct-facts'), /BP Diner & Grill/);
    await page.reload();
    await page.waitForSelector('.acct-facts');
    assert.match(await page.textContent('.acct-facts'), /BP Diner & Grill/);

    // A required field left empty cannot be saved and the form stays open.
    await page.click('[data-profile-edit]');
    await page.fill('input[name=businessName]', '');
    await page.click('#profile-save');
    assert.equal(await page.locator('#profile-form').count(), 1);
    assert.deepEqual(errors, []);
  });
}
