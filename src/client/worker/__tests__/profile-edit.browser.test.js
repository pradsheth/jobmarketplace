// Drives the real job seeker profile in a real browser: a card is read-only until Edit is pressed, and Cancel with
// typed changes asks before discarding them.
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
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'pp-grad', email: 'pp-grad@example.test', password: 'password123', role: 'worker', profile: { fullName: 'Maya Chen', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/worker#profile`);
  await page.waitForSelector('.pp-edit-top');
  await page.evaluate(() => document.querySelector('#welcome-dialog')?.close()); // the first-sign-in welcome
  return { page, errors };
}

for (const [name, viewport] of [['desktop', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  test(`Job seeker profile on ${name}: Cancel asks only when something changed`, { skip }, async t => {
    const { page, errors } = await openProfile(t, viewport);
    assert.equal(await page.locator('form[data-form=about]').count(), 0, 'read-only until Edit is pressed');
    await page.click('.pp-edit-top');
    await page.waitForSelector('form[data-form=about]');
    assert.equal(await page.getByRole('button', { name: 'Save changes' }).count(), 1);

    let asked = 0;
    page.on('dialog', dialog => { asked++; dialog.dismiss(); });
    await page.click('[data-cancel]');
    await page.waitForSelector('.pp-edit-top');
    assert.equal(asked, 0, 'nothing changed, so no question');

    await page.click('.pp-edit-top');
    await page.fill('form[data-form=about] input[name=fullName]', 'Someone Else');
    await page.click('[data-cancel]');
    assert.equal(asked, 1);
    assert.equal(await page.locator('form[data-form=about]').count(), 1, 'keeping the changes leaves the form open');
    page.removeAllListeners('dialog');
    page.once('dialog', dialog => dialog.accept());
    await page.click('[data-cancel]');
    await page.waitForSelector('.pp-edit-top');
    assert.match(await page.textContent('#profile'), /Maya Chen/);
    assert.doesNotMatch(await page.textContent('#profile'), /Someone Else/);
    assert.deepEqual(errors, []);
  });
}
