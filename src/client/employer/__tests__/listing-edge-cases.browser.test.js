// Edge cases on the real listing view: nothing to act on shows no action, one is singular, closed listings are read-only,
// slots can be booked out or in the past, and long names stay inside the page. Needs Playwright and Chrome, else skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPipeline, skip, VIEWPORTS } from './pipeline-helpers.js';

const futureSlot = days => { const d = new Date(); d.setDate(d.getDate() + days); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}T10:00`; };
const overflows = page => page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);

for (const [name, viewport] of VIEWPORTS) {
  test(`Closing with no applicants on ${name} never mentions "0 waiting"`, { skip }, async t => {
    const { page, errors } = await openPipeline(t, viewport);
    await page.click('.pipe-actions [data-act=close]');
    const sheet = page.locator('#sheet');
    await sheet.waitFor();
    const text = await sheet.innerText();
    assert.doesNotMatch(text, /\b0\b/);
    assert.doesNotMatch(text, /thank-you/i);
    assert.match(text, /No one is waiting on you/);
    assert.equal(await page.locator('#sheet .tog').count(), 0);
    assert.equal(await page.locator('#sheet textarea').count(), 0);
    await page.click('#sheet [data-act=confirmClose]');
    await page.waitForSelector('.banner:has-text("Closed")');
    assert.match(await page.locator('#toast').innerText(), /^Listing closed\.$/);
    assert.deepEqual(errors, []);
  });

  test(`Closing with one waiting job seeker on ${name} is singular`, { skip }, async t => {
    const { page, errors } = await openPipeline(t, viewport, { seekers: ['Ana Reyes'] });
    await page.click('.cand .small-primary'); // Invite to apply
    await page.waitForSelector('.cand .tag:has-text("Invite sent")');
    await page.click('.pipe-actions [data-act=close]');
    const text = await page.locator('#sheet').innerText();
    assert.match(text, /Send a thank-you to 1 waiting job seeker\b(?!s)/);
    assert.match(text, /Ana/);
    await page.click('#sheet [data-act=confirmClose]');
    await page.waitForSelector('.banner:has-text("Closed")');
    assert.match(await page.locator('#toast').innerText(), /Closed\. 1 job seeker told\./);
    // A closed listing is read-only: you can still message, but not invite, schedule or hire.
    assert.equal(await page.locator('.cand .small-primary').count(), 0);
    assert.equal(await page.locator('[data-act=slotsOpen]').count(), 0);
    assert.deepEqual(errors, []);
  });

  test(`Interview times on ${name}: all booked, and only past times`, { skip }, async t => {
    const { page, base, context, listing, errors } = await openPipeline(t, viewport, { seekers: ['Ana Reyes'] });
    const pipe = async () => (await (await context.request.get(`${base}/api/listings/${listing.id}/pipeline`)).json());
    const id = (await pipe()).candidates[0].id;
    await context.request.put(`${base}/api/applications/${id}`, { data: { action: 'invite' } });
    const slot = futureSlot(3);
    await context.request.put(`${base}/api/listings/${listing.id}`, { data: { slots: ['2020-01-01T10:00'] } });
    await page.reload();
    await page.waitForSelector('.slots-card');
    assert.match(await page.locator('.slots-card').innerText(), /No upcoming times/, 'a time in the past is not shown');
    await context.request.put(`${base}/api/listings/${listing.id}`, { data: { slots: [slot] } });
    assert.equal((await context.request.put(`${base}/api/applications/${id}`, { data: { action: 'schedule', slot } })).status(), 200);
    await page.reload();
    await page.waitForSelector('.slots-card');
    assert.match(await page.locator('.slots-card').innerText(), /All 1 time is booked/);
    await page.click('[data-id=interviewing]');
    assert.match(await page.locator('.cand .tag.violet').innerText(), /^Interview: /);
    await page.click('.cand .small-primary'); // Hire
    await page.waitForSelector('#decision-text');
    assert.deepEqual(errors, []);
  });

  test(`Very long names and titles stay inside the page on ${name}`, { skip }, async t => {
    const long = `${'Extraordinarily'.repeat(6)} Smith`; // one 84-letter first name with no spaces to wrap on
    const { page, errors } = await openPipeline(t, viewport, { seekers: [long], title: 'Hospitality'.repeat(8) });
    await page.waitForSelector('.cand');
    assert.equal(await overflows(page), false, 'no sideways scroll');
    await page.click('.cand');
    await page.waitForSelector('#sheet[open]');
    assert.equal(await overflows(page), false);
    assert.deepEqual(errors, []);
  });
}
