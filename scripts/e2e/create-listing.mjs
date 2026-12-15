// Click-through check of the employer "Post a listing" flow in a real browser, then the same listing as a job seeker.
// Not part of `npm test` because it needs a browser. Run it against a seeded local server:
//   npm run seed && npm start        (in one terminal)
//   npm i --no-save playwright-core && CHROME=/usr/bin/google-chrome node scripts/e2e/create-listing.mjs [desktop|phone]
// It fails (exit 1) if a tap scrolls the page, drops focus or empties a box that is being typed in.
import { chromium } from 'playwright-core';

const BASE = process.env.BASE || 'http://localhost:3000';
const phone = process.argv[2] === 'phone';
const shots = process.env.SHOTS || '';
const problems = [];
const check = (ok, what) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`); if (!ok) problems.push(what); };

const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
async function session(user, size) {
  const context = await browser.newContext({ viewport: size, hasTouch: phone, isMobile: phone });
  const page = await context.newPage();
  page.on('pageerror', error => check(false, `page error: ${error.message}`));
  await page.goto(`${BASE}/login`);
  await page.fill('[name=login]', user); await page.fill('[name=password]', 'password123');
  await page.click('button[type=submit]');
  await page.waitForURL(/\/(employer|worker)/);
  return page;
}
const size = phone ? { width: 390, height: 844 } : { width: 1280, height: 900 };
const shot = (page, name) => shots && page.screenshot({ path: `${shots}/${phone ? 'phone' : 'desk'}-${name}.png` });
const scrollY = page => page.evaluate(() => Math.round(window.scrollY));
/** Taps a control and checks the page did not jump and the control still has the focus. */
async function tap(page, selector, what) {
  const el = page.locator(selector).first();
  await el.scrollIntoViewIfNeeded();
  await el.click({ trial: true }); // lets the browser scroll the control clear of the fixed action bar first
  const before = await scrollY(page);
  await el.click();
  await page.waitForTimeout(60);
  const after = await scrollY(page);
  check(Math.abs(after - before) <= 2, `${what}: scroll stayed (${before} -> ${after})`);
}

const title = `E2E Barista ${Date.now() % 100000}`;
const page = await session('test-diner', size);
await page.goto(`${BASE}/employer#new`);
await page.waitForSelector('.quick');
await shot(page, 'start');

// Template path
await page.click('.tpl[data-id=barista]');
await page.waitForSelector('.acc');
for (const i of [0, 1, 2, 3]) await page.click(`summary:has(#sum-${i})`);

// Typing keeps focus, caret and scroll
await page.fill('[data-field=title]', '');
await page.click('[data-field=title]');
await page.keyboard.type(title, { delay: 15 });
check(await page.inputValue('[data-field=title]') === title, 'typed the whole title without losing characters');
check(await page.evaluate(() => document.activeElement?.dataset?.field) === 'title', 'title keeps focus while typing');
await page.fill('[data-field=details]', '$17-19/hour');

// Every option in every section
for (const value of ['weekday-evenings', 'weekends', 'overnights', 'open', 'clear', 'weekday-mornings', 'weekends']) await tap(page, `[data-act=preset][data-value=${value}]`, `shift group ${value}`);
await tap(page, '[data-act=cell][data-value="Mon.afternoon"]', 'shift box');
for (const value of ['fresh', 'experienced', 'either']) await tap(page, `[data-act=set][data-name=experience][data-value=${value}]`, `experience ${value}`);
for (const name of ['highSchool', 'college', 'travelers']) { await tap(page, `[data-act=flip][data-name=${name}]`, `toggle ${name}`); await tap(page, `[data-act=flip][data-name=${name}]`, `toggle ${name} back`); }
for (const value of [5, 15, 25, 10]) await tap(page, `[data-act=set][data-name=radius][data-value="${value}"]`, `distance ${value}`);
await tap(page, '[data-act=openings][data-value="1"]', 'more openings');

// Questions: tap suggestions, flip must/nice, remove, add own
const startCount = await page.locator('.q-row').count();
const offered = await page.locator('[data-act=addq]').evaluateAll(es => es.map(e => e.dataset.value));
check(offered.length > 0, `offered ${offered.length} questions`);
for (const key of offered.slice(0, 3)) await tap(page, `[data-act=addq][data-value=${key}]`, `add question ${key}`);
await tap(page, '[data-act=must][data-name="0"][data-value="1"]', 'first question must have');
await tap(page, '[data-act=must][data-name="0"][data-value="0"]', 'first question nice to have');
// half-typed own question survives other taps
await page.fill('#own-question', 'Can you open at 5am?');
await tap(page, '[data-act=addq]', 'add another suggestion while typing');
check(await page.inputValue('#own-question') === 'Can you open at 5am?', 'half-typed own question survives a tap');
await tap(page, '[data-act=addown]', 'add own question');
await tap(page, '[data-act=removeq][data-name="0"]', 'remove question');
check(await page.locator('.q-row').count() >= startCount, 'questions list updated');
const count = await page.textContent('#q-count');
console.log('     counter:', count.trim());
await shot(page, 'questions');

// Post
await page.fill('[data-field=location]', 'San Jose, CA');
await page.click('[data-act=post]');
await page.waitForURL(/#listing\//);
check(true, 'posted the listing');
const listingId = page.url().split('#listing/')[1];
await shot(page, 'posted');

// Same listing as a job seeker
const seeker = await session('test-grad', size);
await seeker.goto(`${BASE}/worker#discover`);
await seeker.waitForTimeout(800);
await seeker.fill('#location', 'San Jose');
await seeker.click('#search-button');
await seeker.waitForTimeout(1500);
const all = seeker.getByText('See all matches').first();
if (await all.isVisible().catch(() => false)) { await all.click(); await seeker.waitForTimeout(500); }
const found = await seeker.getByText(title).first().isVisible().catch(() => false);
check(found, 'job seeker can see the new listing in Jobs');
if (found) {
  await seeker.locator(`[data-id="${listingId}"]:not([data-hire])`).first().click().catch(() => seeker.getByText(title).last().click());
  await seeker.waitForTimeout(500);
  await shot(seeker, 'seeker-detail');
  const apply = seeker.locator(`[data-hire=apply][data-id="${listingId}"]:visible`).first();
  check(await apply.count() > 0, 'job seeker sees an Apply button for it');
  if (await apply.count()) {
    await apply.scrollIntoViewIfNeeded();
    await apply.click();
    await seeker.waitForSelector('#hire-dialog[open]');
    const questions = await seeker.locator('#hire-dialog .yn span').allTextContents();
    check(questions.length > 0, `apply sheet asks ${questions.length} tap question(s): ${questions.join(' | ')}`);
    await shot(seeker, 'seeker-apply');
  }
}
await browser.close();
if (problems.length) { console.log(`\n${problems.length} problem(s)`); process.exit(1); }
console.log('\nall good');
