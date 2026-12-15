import test from 'node:test';
import assert from 'node:assert/strict';
import { matchFor, tierFor, topMatches } from '../job-match.js';
import { defaultHiring, SHIFT_PRESETS } from '../hiring.js';
import { emptyJobProfile } from '../job-profile.js';

const user = {
  profile: { fullName: 'Ana Lee', phone: '5551234567', location: 'San Jose, CA' },
  jobProfile: { ...emptyJobProfile(), near: 10, availability: SHIFT_PRESETS['weekday-evenings'], hoursPerWeek: '15-29', age: '18-plus', workAuth: 'yes', roles: ['food'], level: '1-3', education: 'other', startDate: '2026-12-15', payFloor: '17' }
};
const job = (change = {}) => ({ id: 'a', distanceMiles: 3, hiring: { ...defaultHiring(), shifts: SHIFT_PRESETS['weekday-evenings'] }, ...change });

test('no match until the profile is match-ready or when the job has no hiring settings', () => {
  assert.equal(matchFor(job(), { ...user, jobProfile: emptyJobProfile() }, '2026-12-15'), null);
  assert.equal(matchFor(job(), undefined, '2026-12-15'), null);
  assert.equal(matchFor({ id: 'x' }, user, '2026-12-15'), null);
});

test('a job that fits the shifts and distance is a great or good match', () => {
  const match = matchFor(job(), user, '2026-12-15');
  assert.ok(['great', 'good'].includes(match.tier), match.tier);
  assert.ok(match.score > 50);
  assert.deepEqual(match.failed, []);
});

test('a job past the job seeker distance is not a fit and says why', () => {
  const match = matchFor(job({ distanceMiles: 40 }), user, '2026-12-15');
  assert.equal(match.tier, 'nofit');
  assert.match(match.failed[0], /Too far/);
});

test('tierFor splits by fit and score, and topMatches keeps only great and good, best first', () => {
  assert.equal(tierFor({ fit: false, score: 90 }), 'nofit');
  assert.equal(tierFor({ fit: true, score: 80 }), 'great');
  assert.equal(tierFor({ fit: true, score: 60 }), 'good');
  assert.equal(tierFor({ fit: true, score: 40 }), 'possible');
  const entries = [{ id: 1, match: { tier: 'good', score: 60 } }, { id: 2, match: { tier: 'great', score: 90 } }, { id: 3, match: { tier: 'nofit', score: 95 } }, { id: 4, match: null }];
  assert.deepEqual(topMatches(entries).map(entry => entry.id), [2, 1]);
});
