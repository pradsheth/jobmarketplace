// Drives the real Our story editor in a real browser: types into every field, taps every option, and checks that
// focus, the typed text and the scroll position are kept (the editor once jumped to the top on every click).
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
import { PERKS, VIBES } from '../../../shared/story.js';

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

async function openEditor(t, viewport) {
  const base = await startApp(t);
  const browser = await playwright.chromium.launch({ executablePath: chromePath, args: ['--no-sandbox'] });
  t.after(() => browser.close());
  const context = await browser.newContext({ viewport });
  const signup = await context.request.post(`${base}/api/auth/signup`, { data: { username: 'ui-diner', email: 'ui-diner@example.test', password: 'password123', role: 'employer', profile: { businessName: 'UI Diner', contactName: 'Dana Lee', location: 'San Jose, CA' } } });
  assert.equal(signup.status(), 201);
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(`${base}/employer#story`);
  await page.waitForSelector('#skip');
  await page.click('#skip');
  await page.waitForSelector('.sty-layout');
  return { page, errors, base };
}

// A real JPEG, drawn by the browser itself.
const makeJpeg = async page => Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#c96'; x.fillRect(0, 0, 64, 48); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
// Waits until scrolling has stopped (pages may scroll smoothly).
const settle = page => page.evaluate(() => new Promise(resolve => { let last = -1, same = 0; const tick = () => { same = window.scrollY === last ? same + 1 : 0; last = window.scrollY; same >= 4 ? resolve() : requestAnimationFrame(tick); }; tick(); }));
const scrollY = page => page.evaluate(() => Math.round(window.scrollY));
const active = page => page.evaluate(() => document.activeElement?.dataset?.key || document.activeElement?.dataset?.value || document.activeElement?.id || document.activeElement?.tagName);

for (const [name, viewport] of [['desktop', { width: 1360, height: 860 }], ['phone', { width: 390, height: 844 }]]) {
  test(`${name}: every text field takes focus and typing without the page jumping`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    const keys = await page.$$eval('[data-key]', nodes => nodes.map(node => node.dataset.key));
    assert.deepEqual(keys, ['tagline', 'about', 'ownerName', 'ownerRole', 'ownerNote', 'workLike']);
    for (const key of keys) {
      const field = page.locator(`[data-key=${key}]`);
      await field.scrollIntoViewIfNeeded();
      await page.evaluate(() => window.scrollBy(0, 120)); // so a jump to the top is visible
      await settle(page);
      const before = await scrollY(page);
      assert.ok(before > 0, 'the test needs the page scrolled down');
      await field.click();
      assert.equal(await active(page), key, `${key}: clicking it focuses it`);
      assert.equal(await scrollY(page), before, `${key}: clicking does not move the page`);
      await page.keyboard.type(`Typed into ${key}, with a comma.`);
      assert.equal(await active(page), key, `${key}: still focused after typing`);
      assert.equal(await field.inputValue(), `Typed into ${key}, with a comma.`);
      assert.ok(Math.abs((await scrollY(page)) - before) < 80, `${key}: typing does not throw the page to the top`);
    }
    assert.deepEqual(errors, []);
  });

  test(`${name}: every option can be tapped without the page moving, and focus stays on it`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    if (name === 'phone') await page.click('[data-show=edit]');
    const tap = async (selector, expectOn) => {
      const button = page.locator(selector).first();
      // Put the option mid-screen, clear of the floating phone menu, like a person would.
      await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
      await settle(page);
      // What matters is that the group of options stays where the finger is. A chip may wrap onto the next line, so the group's top is
      // measured, not the chip. (Chrome may nudge scrollY to keep things in place when a line above grows, which is right.)
      const group = page.locator(`[data-slot] ${selector}`).first().locator('xpath=ancestor::*[@data-slot][1]');
      const before = (await group.boundingBox()).y;
      assert.ok(await scrollY(page) > 0, 'the test needs the page scrolled down');
      await button.click();
      await settle(page);
      const after = (await group.boundingBox()).y;
      assert.ok(Math.abs(after - before) <= 1, `${selector}: tapping does not move the page (moved ${Math.round(after - before)}px)`);
      assert.equal(await page.locator(selector).first().getAttribute('aria-pressed'), String(expectOn), `${selector}: pressed state`);
      assert.equal(await page.evaluate(() => document.activeElement?.dataset?.value ?? document.activeElement?.dataset?.reply ?? ''), (await page.locator(selector).first().getAttribute('data-value')) ?? (await page.locator(selector).first().getAttribute('data-reply')), `${selector}: focus stays on the tapped option`);
    };
    for (const vibe of VIBES.slice(0, 4)) await tap(`[data-pick=vibes][data-value="${vibe}"]`, true);
    assert.equal(await page.locator('[data-pick=vibes][data-value="Student-friendly"]').isDisabled(), true, 'the limit of four feel tags is enforced');
    for (const vibe of VIBES.slice(0, 4)) await tap(`[data-pick=vibes][data-value="${vibe}"]`, false);
    for (const perk of PERKS.slice(0, 8)) await tap(`[data-pick=perks][data-value="${perk}"]`, true);
    assert.equal(await page.locator(`[data-pick=perks][data-value="${PERKS[8]}"]`).isDisabled(), true, 'the limit of eight perks is enforced');
    for (const perk of PERKS.slice(0, 8)) await tap(`[data-pick=perks][data-value="${perk}"]`, false);
    for (const reply of ['same-day', 'two-days', 'week', '']) await tap(`[data-reply="${reply}"]`, true);
    // Your own perk: type it, press Enter, it appears, and the cursor stays in the box for the next one.
    const own = page.locator('#own-perk');
    await own.scrollIntoViewIfNeeded();
    await own.click();
    await page.keyboard.type('Birthday off');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-pick=perks][data-value="Birthday off"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await active(page), 'own-perk');
    assert.equal(await own.inputValue(), '');
    await page.keyboard.type('Pizza Fridays');
    await page.click('#add-perk');
    assert.equal(await page.locator('[data-pick=perks][data-value="Pizza Fridays"]').count(), 1);
    assert.deepEqual(errors, []);
  });

  test(`${name}: photos, save, reload and the preview`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    await page.fill('[data-key=tagline]', 'Family-run diner');
    await page.fill('[data-key=about]', 'We are a diner.');
    await page.fill('[data-key=ownerNote]', 'Come say hi.');
    await page.click('[data-pick=perks][data-value="Weekly pay"]');
    await page.click('[data-reply="two-days"]');
    await page.setInputFiles('#photo', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(page) });
    await page.waitForSelector('.sty-photo');
    assert.equal(await page.locator('.sty-photo').count(), 1);
    assert.equal((await page.locator('.sty-layout').getAttribute('data-view')), 'edit', 'clicking inside the form never switches the phone view');
    await page.click('#save');
    await page.waitForFunction(() => document.querySelector('#save-state')?.textContent.startsWith('✓ Saved'));
    // Saved: the story shows read-only with an Edit button, and the fields are back only after Edit.
    await page.waitForSelector('#edit-story');
    assert.equal(await page.locator('[data-key=tagline]').count(), 0);
    await page.reload();
    await page.waitForSelector('#edit-story');
    assert.match(await page.locator('#preview').innerText(), /Family-run diner/);
    await page.click('#edit-story');
    await page.waitForSelector('.sty-layout');
    assert.equal(await page.locator('#save').isDisabled(), true, 'Save changes stays off until something changes');
    // Cancel with typed changes asks first; discarding puts the saved story back, read-only.
    await page.fill('[data-key=tagline]', 'Changed my mind');
    page.once('dialog', dialog => dialog.dismiss());
    await page.click('#cancel-edit');
    assert.equal(await page.inputValue('[data-key=tagline]'), 'Changed my mind');
    page.once('dialog', dialog => dialog.accept());
    await page.click('#cancel-edit');
    await page.waitForSelector('#edit-story');
    assert.doesNotMatch(await page.locator('#preview').innerText(), /Changed my mind/);
    await page.click('#edit-story');
    await page.waitForSelector('.sty-layout');
    assert.equal(await page.inputValue('[data-key=tagline]'), 'Family-run diner');
    assert.equal(await page.inputValue('[data-key=ownerNote]'), 'Come say hi.');
    assert.equal(await page.locator('.sty-photo').count(), 1);
    assert.equal(await page.locator('[data-reply="two-days"]').getAttribute('aria-pressed'), 'true');
    if (name === 'phone') {
      await page.click('[data-show=preview]');
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'preview');
      assert.match(await page.locator('#preview').innerText(), /Family-run diner/);
      await page.click('#preview'); // tapping the preview does not flip back
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'preview');
      await page.click('[data-show=edit]');
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'edit');
    }
    assert.deepEqual(errors, []);
  });
}
