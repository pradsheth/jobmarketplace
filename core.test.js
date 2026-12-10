import test from 'node:test';
import assert from 'node:assert/strict';
import { distanceMiles, filterJobs, jobCoords, leaderboard, safeUrl } from './core.js';

const jobs = [
  { id: '1', employer: 'Cafe', location: 'Austin, TX 78701', checked: '2026-01-01' },
  { id: '2', employer: 'Shop', location: 'Austin, TX 78702', checked: '2026-02-01' },
  { id: '3', employer: 'Cafe', location: 'Dallas, TX', checked: '2026-03-01', complete: true }
];
const austin = { lat: 30.2672, lon: -97.7431 };

test('without a looked-up location, filters by location text, excludes completed jobs and sorts by check date', () => {
  assert.deepEqual(filterJobs(jobs, { location: ' AUSTIN ' }).map(job => job.id), ['2', '1']);
  assert.deepEqual(filterJobs(jobs, { location: '78701' }).map(job => job.id), ['1']);
  assert.deepEqual(filterJobs(jobs).map(job => job.id), ['2', '1']);
  assert.deepEqual(filterJobs(jobs, { location: 'Dallas' }), []);
});

test('distanceMiles measures great-circle distance', () => {
  assert.equal(distanceMiles(austin, austin), 0);
  const toSanAntonio = distanceMiles(austin, { lat: 29.4241, lon: -98.4936 });
  assert.ok(toSanAntonio > 73 && toSanAntonio < 76, String(toSanAntonio));
});

test('with a looked-up location, keeps jobs within the radius, nearest first', () => {
  const listings = [
    { id: 'near', employer: 'Cafe', location: 'Austin, TX 78701', checked: '2026-01-01', geo: { query: 'Austin, TX 78701', lat: 30.27, lon: -97.74 } },
    { id: 'round-rock', employer: 'Shop', location: 'Round Rock, TX', checked: '2026-03-01', geo: { query: 'Round Rock, TX', lat: 30.5083, lon: -97.6789 } },
    { id: 'san-antonio', employer: 'Diner', location: 'San Antonio, TX', checked: '2026-02-01', geo: { query: 'San Antonio, TX', lat: 29.4241, lon: -98.4936 } },
    { id: 'done', employer: 'Cafe', location: 'Austin, TX', checked: '2026-03-01', complete: true, geo: { query: 'Austin, TX', lat: 30.2672, lon: -97.7431 } }
  ];
  const search = radiusMiles => filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles }).map(job => job.id);
  assert.deepEqual(search(5), ['near']);
  assert.deepEqual(search(25), ['near', 'round-rock']);
  assert.deepEqual(search(null), ['near', 'round-rock', 'san-antonio']);
  assert.ok(filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles: 5 })[0].distanceMiles < 1);
});

test('jobs without usable coordinates fall back to matching the location text', () => {
  const listings = [
    { id: 'failed', employer: 'Cafe', location: 'Austin, TX', checked: '2026-01-01', geo: { query: 'Austin, TX', failed: true } },
    { id: 'stale', employer: 'Shop', location: 'Austin, TX 78702', checked: '2026-02-01', geo: { query: 'Dallas, TX', lat: 32.7767, lon: -96.797 } },
    { id: 'none', employer: 'Diner', location: 'Houston, TX', checked: '2026-03-01' }
  ];
  assert.equal(jobCoords(listings[1]), null);
  assert.deepEqual(filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles: 5 }).map(job => job.id), ['stale', 'failed']);
});

test('leaderboard uses hired ratings only and aggregates employers case-insensitively', () => {
  const listings = [...jobs, { id: '4', employer: 'CAFE' }];
  const applications = [
    { jobId: '1', status: 'Hired', rating: 5 },
    { jobId: '4', status: 'Hired', rating: 3 },
    { jobId: '2', status: 'Hired', rating: 5 },
    { jobId: '2', status: 'Applied', rating: 1 },
    { jobId: '3', status: 'Hired', rating: 8 },
    { jobId: 'missing', status: 'Hired', rating: 5 }
  ];
  assert.deepEqual(leaderboard(applications, listings).map(({ employer, average, count }) => ({ employer, average, count })), [
    { employer: 'Shop', average: 5, count: 1 },
    { employer: 'Cafe', average: 4, count: 2 }
  ]);
});

test('accepts only absolute HTTP(S) employer links', () => {
  assert.equal(safeUrl('https://example.com/jobs'), 'https://example.com/jobs');
  assert.equal(safeUrl('http://example.com'), 'http://example.com/');
  assert.equal(safeUrl('javascript:alert(1)'), null);
  assert.equal(safeUrl('/jobs'), null);
});
