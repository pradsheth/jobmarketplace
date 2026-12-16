// Drives the real listing view: three stages (New, Interviewing, Hired) and one clear next step per job seeker.
// Needs Playwright and Chrome. Without them the tests are skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPipeline, skip, VIEWPORTS } from './pipeline-helpers.js';

for (const [name, viewport] of VIEWPORTS) {
  test(`Listing view on ${name}: no applicants shows one calm empty state`, { skip }, async t => {
    const { page, errors } = await openPipeline(t, viewport);
    const tabs = await page.locator('.stage-tab').allInnerTexts();
    assert.deepEqual(tabs.map(text => text.replace(/\s+/g, ' ')), ['New 0', 'Interviewing 0', 'Hired 0/1']);
    assert.match(await page.locator('#listing .empty-state').innerText(), /No new job seekers yet/);
    assert.equal(await page.locator('.cand').count(), 0);
    assert.deepEqual(errors, []);
  });

  test(`Listing view on ${name}: one interested job seeker gets one next step, Invite to apply`, { skip }, async t => {
    const { page, errors } = await openPipeline(t, viewport, { seekers: ['Ana Reyes'] });
    await page.waitForSelector('.cand');
    assert.equal(await page.locator('.stage-tab.on').innerText().then(text => text.split('\n')[0]), 'New');
    assert.equal(await page.locator('.cand .small-primary').count(), 1);
    assert.equal(await page.locator('.cand .small-primary').innerText(), 'Invite to apply');
    await page.click('.cand .small-primary');
    await page.waitForSelector('.cand .tag:has-text("Invite sent")');
    assert.equal(await page.locator('.cand .small-primary').innerText(), 'Set up interview');
    assert.match(await page.locator('.stage-foot').innerText(), /1 job seeker is waiting to hear back/);
    await page.click('[data-id=interviewing]');
    assert.match(await page.locator('#listing .empty-state').innerText(), /No interviews yet/);
    assert.deepEqual(errors, []);
  });
}
