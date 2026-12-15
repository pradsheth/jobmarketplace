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

// A real JPEG, drawn by the browser itself.
const makeJpeg = async page => Buffer.from(await page.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 48; const x = c.getContext('2d'); x.fillStyle = '#c96'; x.fillRect(0, 0, 64, 48); return c.toDataURL('image/jpeg').split(',')[1]; }), 'base64');
// Waits until scrolling has stopped (pages may scroll smoothly).
const settle = page => page.evaluate(() => new Promise(resolve => { let last = -1, same = 0; const tick = () => { same = window.scrollY === last ? same + 1 : 0; last = window.scrollY; same >= 4 ? resolve() : requestAnimationFrame(tick); }; tick(); }));
const scrollY = page => page.evaluate(() => Math.round(window.scrollY));
const active = page => page.evaluate(() => document.activeElement?.dataset?.key || document.activeElement?.dataset?.value || document.activeElement?.id || document.activeElement?.tagName);


async function openEditor(t, viewport, { skip: skipStart = true } = {}) {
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
  if (skipStart) { await page.click('#skip'); await page.waitForSelector('.sty-card'); }
  return { page, errors, base };
}
const card = (page, id) => page.locator(`[data-card="${id}"]`);
const status = page => page.locator('[data-slot=status]').innerText();
const open = async (page, id) => { await card(page, id).locator('[data-edit]').click(); await page.waitForSelector(`[data-card="${id}"].editing`); };
const saveCard = async (page, id) => { await card(page, id).locator('[data-save]').click(); await page.waitForSelector(`[data-card="${id}"]:not(.editing) .sty-badge.ok`); };
const noActions = async (page, message) => assert.equal(await page.locator('[data-save]:visible, [data-cancel]:visible').count(), 0, message);
// A group of options must stay where the finger is when one is tapped (a chip may wrap, so the group's top is measured).
const tapKeepsPlace = async (page, selector, expectOn) => {
  const button = page.locator(selector).first();
  await button.evaluate(node => node.scrollIntoView({ block: 'center' }));
  await settle(page);
  const group = button.locator('xpath=ancestor::*[@data-slot][1]');
  const before = (await group.boundingBox()).y;
  await button.click();
  await settle(page);
  assert.ok(Math.abs((await group.boundingBox()).y - before) <= 1, `${selector}: tapping does not move the page`);
  assert.equal(await page.locator(selector).first().getAttribute('aria-pressed'), String(expectOn), `${selector}: pressed state`);
  assert.equal(await page.evaluate(() => document.activeElement?.dataset?.value ?? document.activeElement?.dataset?.reply), (await page.locator(selector).first().getAttribute('data-value')) ?? (await page.locator(selector).first().getAttribute('data-reply')), `${selector}: focus stays on the tapped option`);
};

for (const [name, viewport] of [['desktop', { width: 1360, height: 860 }], ['phone', { width: 390, height: 844 }]]) {
  test(`${name}: empty state asks one clear question per section and shows no Save or Cancel`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    assert.match(await status(page), /Nothing is live yet/);
    assert.equal(await page.locator('.sty-card').count(), 5);
    assert.equal(await page.locator('.sty-pencil').count(), 5);
    for (const id of ['headline', 'owner', 'work', 'reply', 'photos']) assert.match(await card(page, id).locator('.sty-pencil').innerText(), /Add/, `${id}: empty sections say Add`);
    assert.match(await page.locator('[data-card=reply]').innerText(), /How fast will you reply to applicants\?/);
    await noActions(page, 'Save changes and Cancel appear only while editing');
    assert.deepEqual(errors, []);
  });

  test(`${name}: every text field takes focus and typing without the page jumping`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    const sections = { headline: ['tagline', 'about'], owner: ['ownerName', 'ownerRole', 'ownerNote'], work: ['workLike'] };
    for (const [id, keys] of Object.entries(sections)) {
      await open(page, id);
      for (const key of keys) {
        const field = page.locator(`[data-key=${key}]`);
        await field.evaluate(node => node.scrollIntoView({ block: 'center' }));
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
      await saveCard(page, id);
    }
    assert.deepEqual(errors, []);
  });

  test(`${name}: every option can be tapped without the page moving, and focus stays on it`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    await open(page, 'headline');
    for (const vibe of VIBES.slice(0, 4)) await tapKeepsPlace(page, `[data-pick=vibes][data-value="${vibe}"]`, true);
    assert.equal(await page.locator('[data-pick=vibes][data-value="Student-friendly"]').isDisabled(), true, 'the limit of four feel tags is enforced');
    for (const vibe of VIBES.slice(0, 4)) await tapKeepsPlace(page, `[data-pick=vibes][data-value="${vibe}"]`, false);
    await closeByCancel(page, 'headline');
    await open(page, 'work');
    for (const perk of PERKS.slice(0, 8)) await tapKeepsPlace(page, `[data-pick=perks][data-value="${perk}"]`, true);
    assert.equal(await page.locator(`[data-pick=perks][data-value="${PERKS[8]}"]`).isDisabled(), true, 'the limit of eight perks is enforced');
    for (const perk of PERKS.slice(0, 8)) await tapKeepsPlace(page, `[data-pick=perks][data-value="${perk}"]`, false);
    const own = page.locator('#own-perk');
    await own.evaluate(node => node.scrollIntoView({ block: 'center' }));
    await own.click();
    await page.keyboard.type('Birthday off');
    await page.keyboard.press('Enter');
    assert.equal(await page.locator('[data-pick=perks][data-value="Birthday off"]').getAttribute('aria-pressed'), 'true');
    assert.equal(await active(page), 'own-perk');
    assert.equal(await own.inputValue(), '');
    await page.keyboard.type('Pizza Fridays');
    await page.click('#add-perk');
    assert.equal(await page.locator('[data-pick=perks][data-value="Pizza Fridays"]').count(), 1);
    await closeByCancel(page, 'work');
    await open(page, 'reply');
    for (const reply of ['one-day', 'two-days', 'week', '']) await tapKeepsPlace(page, `[data-reply="${reply}"]`, true);
    await page.locator('[data-reply="two-days"]').click();
    assert.match(await page.locator('.sty-promise-line').innerText(), /We reply to every applicant within 2 days\./);
    await page.locator('[data-reply=""]').click();
    assert.match(await page.locator('.sty-promise-line').innerText(), /No promise will be shown/);
    assert.deepEqual(errors, []);
  });

  test(`${name}: edit, cancel, save and reload, one section at a time`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    // Edit then Cancel on an empty section keeps it empty and hides the actions again.
    await open(page, 'owner');
    await page.fill('[data-key=ownerNote]', 'Never saved.');
    assert.equal(await page.locator('[data-save]:visible').count(), 1, 'Save changes shows while editing');
    await card(page, 'owner').locator('[data-cancel]').click();
    await noActions(page, 'actions go away after Cancel');
    assert.match(await card(page, 'owner').locator('.sty-pencil').innerText(), /Add/);
    assert.equal(await page.locator('#preview').innerText().then(text => text.includes('Never saved.')), false, 'a cancelled change is not in the preview');
    // Save: the card collapses to a read-only summary with a pencil and says so.
    await open(page, 'headline');
    await page.fill('[data-key=tagline]', 'Family-run diner');
    await page.fill('[data-key=about]', 'We are a diner on Lincoln Ave.');
    assert.match(await page.locator('#preview').innerText(), /Family-run diner/, 'the preview follows typing, unsaved');
    assert.match(await page.locator('#preview').innerText(), /not saved yet/i);
    await saveCard(page, 'headline');
    await noActions(page, 'actions go away after Save');
    assert.equal(await page.locator('[data-card=headline] input, [data-card=headline] textarea').count(), 0, 'a saved section is read-only');
    assert.match(await card(page, 'headline').innerText(), /Family-run diner/);
    assert.match(await card(page, 'headline').locator('.sty-pencil').innerText(), /Edit/);
    assert.equal(await active(page).then(() => page.evaluate(() => document.activeElement?.className)), 'sty-pencil', 'focus returns to the pencil');
    assert.match(await status(page), /Your story is live\. 1 of 5 sections added/);
    assert.match(await status(page), /Next: A note from you/);
    // Edit again, change, Cancel: the saved text is kept.
    await open(page, 'headline');
    await page.fill('[data-key=tagline]', 'Changed my mind');
    await card(page, 'headline').locator('[data-cancel]').click();
    assert.match(await card(page, 'headline').innerText(), /Family-run diner/);
    // Escape cancels too.
    await open(page, 'headline');
    await page.fill('[data-key=tagline]', 'Escaped');
    await page.keyboard.press('Escape');
    assert.match(await card(page, 'headline').innerText(), /Family-run diner/);
    await page.reload();
    await page.waitForSelector('.sty-card');
    assert.match(await card(page, 'headline').innerText(), /We are a diner on Lincoln Ave\./);
    assert.match(await status(page), /1 of 5/);
    assert.equal(await page.locator('.sty-card.editing').count(), 0);
    assert.deepEqual(errors, []);
  });

  test(`${name}: a complete story, partly done first, then all five sections, reload, preview`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport);
    await open(page, 'headline'); await page.fill('[data-key=tagline]', 'Family-run diner'); await page.locator('[data-pick=vibes][data-value="Family-run"]').click(); await saveCard(page, 'headline');
    await open(page, 'owner'); await page.fill('[data-key=ownerName]', 'Dana'); await page.fill('[data-key=ownerNote]', 'Come say hi.'); await saveCard(page, 'owner');
    assert.match(await status(page), /2 of 5/);
    await open(page, 'work'); await page.fill('[data-key=workLike]', 'Busy mornings.'); await page.locator('[data-pick=perks][data-value="Weekly pay"]').click(); await saveCard(page, 'work');
    await open(page, 'reply'); await page.locator('[data-reply="one-day"]').click(); await saveCard(page, 'reply');
    assert.match(await status(page), /4 of 5/);
    assert.match(await card(page, 'reply').innerText(), /We reply to every applicant within 1 day\./);
    await open(page, 'photos');
    await page.setInputFiles('#photo', { name: 'a.jpg', mimeType: 'image/jpeg', buffer: await makeJpeg(page) });
    await page.waitForSelector('[data-card=photos] .sty-photo');
    await saveCard(page, 'photos');
    assert.match(await status(page), /Your story is complete and live/);
    assert.equal(await page.locator('.sty-pencil').count(), 5);
    for (const pencil of await page.locator('.sty-pencil').all()) assert.match(await pencil.innerText(), /Edit/, 'every filled section offers Edit');
    await page.reload();
    await page.waitForSelector('.sty-card');
    assert.match(await status(page), /complete and live/);
    assert.match(await card(page, 'owner').innerText(), /Come say hi\./);
    assert.equal(await page.locator('[data-card=photos] .sty-photo').count(), 1);
    if (name === 'phone') {
      await page.click('.sty-view-link');
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'preview');
      assert.match(await page.locator('#preview').innerText(), /Our promise to you/);
      await page.click('#preview');
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'preview', 'tapping the preview does not flip back');
      await page.click('.sty-view [data-show=edit]');
      assert.equal(await page.locator('.sty-layout').getAttribute('data-view'), 'edit');
    }
    assert.deepEqual(errors, []);
  });

  test(`${name}: a written draft is not live until it is saved, and can be discarded`, { skip }, async t => {
    const { page, errors } = await openEditor(t, viewport, { skip: false });
    await page.click('#example');
    await page.click('#write');
    await page.waitForSelector('.sty-card');
    assert.match(await status(page), /Your draft is ready\. It is not live yet/);
    assert.match(await page.locator('[data-card=headline]').innerText(), /Suggested/);
    // Edit a section of the draft: it stays a draft.
    await open(page, 'owner');
    await page.fill('[data-key=ownerNote]', 'My own words.');
    await saveCard(page, 'owner');
    assert.match(await status(page), /not live yet/);
    const before = await page.evaluate(async () => (await fetch('/api/story')).json());
    assert.equal(before.story.ownerNote, '', 'nothing was saved to the server yet');
    // Discard goes back to the saved (empty) story.
    await page.click('[data-discard]');
    assert.match(await status(page), /Nothing is live yet/);
    await page.click('#rewrite'); await page.click('#example'); await page.click('#write'); await page.waitForSelector('[data-publish]');
    await page.click('[data-publish]');
    await page.waitForFunction(() => /Your story is live/.test(document.querySelector('[data-slot=status]').innerText));
    const after = await page.evaluate(async () => (await fetch('/api/story')).json());
    assert.ok(after.story.tagline, 'the draft is saved now');
    await page.reload();
    await page.waitForSelector('.sty-card');
    assert.match(await status(page), /Your story is live/);
    assert.deepEqual(errors, []);
  });
}

async function closeByCancel(page, id) { await card(page, id).locator('[data-cancel]').click(); }
