import test from 'node:test';
import assert from 'node:assert/strict';
import { addDays, ageText, daysAgo, distanceMiles, filterJobs, jobCoords, leaderboard, mergeJobs, safeUrl } from './core.js';

const jobs = [
  { id: '1', employer: 'Cafe', location: 'Austin, TX 78701', checked: '2026-01-01' },
  { id: '2', employer: 'Shop', location: 'Austin, TX 78702', checked: '2026-02-01' },
  { id: '3', employer: 'Cafe', location: 'Dallas, TX', checked: '2026-03-01', complete: true }
];
const austin = { lat: 30.2672, lon: -97.7431 };

test('without a looked-up location, filters by location text, excludes completed jobs and sorts by check date', () => {
  assert.deepEqual(filterJobs(jobs, { location: ' AUSTIN ', today: '2026-01-20' }).map(job => job.id), ['2', '1']);
  assert.deepEqual(filterJobs(jobs, { location: '78701', today: '2026-01-20' }).map(job => job.id), ['1']);
  assert.deepEqual(filterJobs(jobs, { today: '2026-01-20' }).map(job => job.id), ['2', '1']);
  assert.deepEqual(filterJobs(jobs, { location: 'Dallas', today: '2026-01-20' }), []);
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
  const search = radiusMiles => filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles, today: '2026-01-20' }).map(job => job.id);
  assert.deepEqual(search(5), ['near']);
  assert.deepEqual(search(25), ['near', 'round-rock']);
  assert.deepEqual(search(null), ['near', 'round-rock', 'san-antonio']);
  assert.ok(filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles: 5, today: '2026-01-20' })[0].distanceMiles < 1);
});

test('jobs without usable coordinates fall back to matching the location text', () => {
  const listings = [
    { id: 'failed', employer: 'Cafe', location: 'Austin, TX', checked: '2026-01-01', geo: { query: 'Austin, TX', failed: true } },
    { id: 'stale', employer: 'Shop', location: 'Austin, TX 78702', checked: '2026-02-01', geo: { query: 'Dallas, TX', lat: 32.7767, lon: -96.797 } },
    { id: 'none', employer: 'Diner', location: 'Houston, TX', checked: '2026-03-01' }
  ];
  assert.equal(jobCoords(listings[1]), null);
  assert.deepEqual(filterJobs(listings, { location: 'Austin', origin: austin, radiusMiles: 5, today: '2026-01-20' }).map(job => job.id), ['stale', 'failed']);
});

test('leaves out saved jobs last checked more than 30 days ago', () => {
  const listings = [
    { id: 'fresh', employer: 'Cafe', location: 'Austin, TX', checked: '2026-12-01' },
    { id: 'edge', employer: 'Cafe', location: 'Austin, TX', checked: '2026-11-10' },
    { id: 'stale', employer: 'Cafe', location: 'Austin, TX', checked: '2026-11-09' }
  ];
  assert.deepEqual(filterJobs(listings, { today: '2026-12-10' }).map(job => job.id), ['fresh', 'edge']);
});

test('date helpers', () => {
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(daysAgo('2026-12-08T09:00:00Z', '2026-12-10'), 2);
  assert.equal(daysAgo('', '2026-12-10'), null);
  assert.deepEqual([0, 1, 4, null].map(ageText), ['today', 'yesterday', '4 days ago', 'date unknown']);
});

test('mergeJobs prefers live postings, drops saved duplicates, and keeps live jobs within the radius', () => {
  const saved = [
    { id: 's1', employer: "Joe's Tacos", title: 'Line Cook', location: 'Austin, TX 78701', checked: '2026-12-01' },
    { id: 's2', employer: "Joe's Tacos", title: 'Line cook', location: 'Dallas, TX', checked: '2026-12-02' },
    { id: 's3', employer: 'Bean Cafe', title: 'Barista', location: 'Austin, TX', checked: '2026-12-03', distanceMiles: 1 }
  ];
  const live = [
    { source: 'employer_site', employer: 'Joes Tacos', title: 'line cook', location: '100 Congress Ave, Austin, TX, 78701', lat: 30.27, lon: -97.74, datePosted: '2026-12-09', url: 'https://joes.example/1' },
    { source: 'employer_site', employer: 'Joes Tacos', title: 'line cook', location: '100 Congress Ave, Austin, TX, 78701', lat: 30.27, lon: -97.74, datePosted: '2026-12-09', url: 'https://joes.example/1' },
    { source: 'employer_site', employer: 'Far Diner', title: 'Server', location: 'San Antonio, TX', lat: 29.42, lon: -98.49, datePosted: '2026-12-09', url: 'https://far.example/1' },
    { source: 'web_search', employer: 'news.example', title: 'Cafes hiring', location: '', datePosted: '2026-12-08', url: 'https://news.example/a' }
  ];
  const merged = mergeJobs(saved, live, { origin: austin, radiusMiles: 10 });
  assert.deepEqual(merged.map(job => job.id || job.url), ['https://joes.example/1', 's3', 'https://news.example/a', 's2']);
  assert.equal(mergeJobs(saved, live, { origin: austin, radiusMiles: null }).filter(job => job.url === 'https://far.example/1').length, 1);
});

test('mergeJobs keeps the live posting when an employer also posted it here', () => {
  const live = [
    { source: 'employer_site', employer: "Joe's Tacos", title: 'Line cook', location: '100 Congress Ave, Austin, TX, 78701', lat: 30.27, lon: -97.74, datePosted: '2026-12-09', url: 'https://joes.example/1' },
    { source: 'employer_posted', id: 'p1', employer: "Joe's Tacos", title: 'Line Cook', location: 'Austin, TX', lat: 30.2672, lon: -97.7431, datePosted: '2026-12-10' },
    { source: 'employer_posted', id: 'p2', employer: "Joe's Tacos", title: 'Cashier', location: 'Austin, TX', lat: 30.2672, lon: -97.7431, datePosted: '2026-12-10' }
  ];
  const saved = [{ id: 'posted:p2', employer: "Joe's Tacos", title: 'Cashier', location: 'Austin, TX', checked: '2026-12-10' }];
  assert.deepEqual(mergeJobs(saved, live, { origin: austin, radiusMiles: 5 }).map(job => job.id || job.url), ['p2', 'https://joes.example/1']);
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
