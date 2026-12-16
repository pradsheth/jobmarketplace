// Drives the real interview-times sheet: pick days, pick times, add, remove. Needs Playwright and Chrome, else skipped.
import test from 'node:test';
import assert from 'node:assert/strict';
import { openPipeline, skip, VIEWPORTS } from './pipeline-helpers.js';

for (const [name, viewport] of VIEWPORTS) {
  test(`Interview times on ${name}: pick days, then times, then add`, { skip }, async t => {
    const { page, errors } = await openPipeline(t, viewport);
    assert.match(await page.locator('.slots-card').innerText(), /No upcoming times/);
    await page.click('.slots-card [data-act=slotsOpen]');
    await page.waitForSelector('#sheet[open]');
    assert.match(await page.locator('.slot-add').innerText(), /Pick at least one day/);
    await page.click('.slot-add [data-act=addSlots]', { force: true });
    assert.match(await page.locator('#toast').innerText(), /Pick at least one day first/, 'tapping Add with nothing picked explains itself');
    await page.locator('[data-act=pickDay]').nth(2).click();
    assert.match(await page.locator('.slot-add').innerText(), /Now pick the times/);
    await page.locator('[data-act=pickDay]').nth(3).click();
    for (const hour of [9, 14]) await page.click(`[data-act=pickTime][data-value="${hour}"]`);
    assert.match(await page.locator('.slot-add').innerText(), /Add 4 times\s+2 days × 2 times/);
    await page.click('.slot-add [data-act=addSlots]');
    await page.waitForSelector('.slot-day');
    assert.equal(await page.locator('.slot-day').count(), 2);
    assert.equal(await page.locator('.slot-day .chip').count(), 4);
    assert.match(await page.locator('.slot-add').innerText(), /Pick at least one day/, 'the pickers reset after adding');
    await page.locator('.slot-day [data-act=removeSlot]').first().click();
    await page.waitForFunction(() => document.querySelectorAll('.slot-day .chip').length === 3);
    await page.click('.sheet-actions [data-act=closeSheet]');
    assert.match(await page.locator('.slots-card').innerText(), /3 open/);
    assert.equal(await page.locator('.slots-card [data-act=slotsOpen][aria-label="Edit interview times"]').count(), 1, 'saved times show read-only with a pencil to edit');
    assert.deepEqual(errors, []);
  });
}
