// Post a listing redraws its page on every tap. This checks, in a real browser, that keyboard focus stays on the control that was
// pressed (a keyboard user would otherwise be sent back to the top of the page after every choice) and that the page does not scroll.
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


test('Post a listing keeps keyboard focus and scroll after each tap', { skip }, async t => {
  const base = await startApp(t);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1360, height: 860 } });
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'ui-cafe', email: 'ui-cafe@example.test', password: 'password123', role: 'employer', profile: { businessName: 'UI Cafe', contactName: 'Dana Lee', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const page = await context.newPage();
  await page.goto(`${base}/employer#new`);
  await page.locator('[data-act=template]').first().click();
  await page.waitForSelector('#new [data-field="title"]', { state: 'attached' });
  for (const summary of await page.locator('#new summary').all()) await summary.click();
  let tapped = 0;
  for (const act of ['preset', 'set', 'flip', 'openings']) {
    const button = page.locator(`#new [data-act="${act}"]`).first();
    if (!(await button.count())) continue;
    await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
    const before = await page.evaluate(() => Math.round(scrollY));
    const signature = await button.evaluate(node => JSON.stringify(node.dataset));
    await button.focus();
    await page.keyboard.press('Enter');
    const after = await page.evaluate(() => ({ y: Math.round(scrollY), focus: document.activeElement ? JSON.stringify(document.activeElement.dataset) : '' }));
    assert.equal(after.focus, signature, `${act}: focus stays on the pressed control`);
    assert.ok(Math.abs(after.y - before) <= 2, `${act}: the page does not scroll`);
    tapped++;
  }
  assert.ok(tapped >= 3, 'the test pressed several controls');
});
