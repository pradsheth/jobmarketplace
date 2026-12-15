import test from 'node:test';
import assert from 'node:assert/strict';
import { openStatus, openWeekEnd, withOpen } from '../open-week.js';
import { emptyJobProfile, validateJobProfile } from '../job-profile.js';
import { publicProfile } from '../hiring.js';

const today = '2026-12-15';

test('"I\'m free this week" runs for seven days including today and lapses by itself', () => {
  assert.equal(openWeekEnd(today), '2026-12-21');
  const on = withOpen(emptyJobProfile(), true, today);
  assert.equal(on.openUntil, '2026-12-21');
  assert.deepEqual(openStatus(on, today), { open: true, until: '2026-12-21', day: 'Monday', label: 'Open until Monday' });
  assert.equal(openStatus(on, '2026-12-21').open, true);
  assert.deepEqual(openStatus(on, '2026-12-22'), { open: false, until: '', day: '', label: 'Not shared' });
  assert.equal(withOpen(on, false, today).openUntil, '');
  assert.equal(openStatus(null, today).open, false);
});

test('the open-until date is validated, kept on save and shown to employers', () => {
  assert.equal(validateJobProfile({ openUntil: '2026-12-21' }).jobProfile.openUntil, '2026-12-21');
  assert.equal(validateJobProfile({}).jobProfile.openUntil, '');
  assert.ok(validateJobProfile({ openUntil: 'soon' }).error);
  assert.ok(validateJobProfile({ openUntil: 5 }).error);
  assert.equal(publicProfile({ ...emptyJobProfile(), openUntil: '2026-12-21' }).openUntil, '2026-12-21');
});
