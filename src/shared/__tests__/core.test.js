import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, ageText, daysAgo, distanceMiles, rankJobs, safeUrl } from '../core.js';

const austin = { lat: 30.2672, lon: -97.7431 };

test('distanceMiles measures great-circle distance', () => {
  assert.equal(distanceMiles(austin, austin), 0);
  const toSanAntonio = distanceMiles(austin, { lat: 29.4241, lon: -98.4936 });
  assert.ok(toSanAntonio > 73 && toSanAntonio < 76, String(toSanAntonio));
});

test('rankJobs puts the nearest first, applies the radius, and keeps listings without coordinates', () => {
  const listings = [
    { id: 'round-rock', lat: 30.5083, lon: -97.6789, datePosted: '2026-03-01' },
    { id: 'near', lat: 30.27, lon: -97.74, datePosted: '2026-01-01' },
    { id: 'san-antonio', lat: 29.4241, lon: -98.4936, datePosted: '2026-02-01' },
    { id: 'unknown', datePosted: '2026-04-01' }
  ];
  const ids = options => rankJobs(listings, options).map(job => job.id);
  assert.deepEqual(ids({ origin: austin, radiusMiles: 25 }), ['near', 'round-rock', 'unknown']);
  assert.deepEqual(ids({ origin: austin, radiusMiles: null }), ['near', 'round-rock', 'san-antonio', 'unknown']);
  assert.ok(rankJobs(listings, { origin: austin })[0].distanceMiles < 1);
  // Without a search origin there are no distances, so newest first.
  assert.deepEqual(ids({}), ['unknown', 'round-rock', 'san-antonio', 'near']);
});

test('date helpers', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysAgo('2026-12-08T09:00:00Z', '2026-12-10'), 2);
  assert.equal(daysAgo('', '2026-12-10'), null);
  assert.deepEqual([0, 1, 4, null].map(ageText), ['today', 'yesterday', '4 days ago', 'date unknown']);
});

test('accepts only absolute HTTP(S) employer links', () => {
  assert.equal(safeUrl('https://example.com/jobs'), 'https://example.com/jobs');
  assert.equal(safeUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('/jobs'), null);
});
