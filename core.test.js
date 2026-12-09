import test from 'node:test';
import assert from 'node:assert/strict';
import { filterJobs, leaderboard, safeUrl } from './core.js';

const jobs = [
  { id: '1', employer: 'Cafe', location: 'Austin, TX 78701', checked: '2026-01-01' },
  { id: '2', employer: 'Shop', location: 'Austin, TX 78702', checked: '2026-02-01' },
  { id: '3', employer: 'Cafe', location: 'Dallas, TX', checked: '2026-03-01', complete: true }
];

test('filters by location and franchise, excludes completed jobs and sorts by check date', () => {
  assert.deepEqual(filterJobs(jobs, ' AUSTIN ', '').map(job => job.id), ['2', '1']);
  assert.deepEqual(filterJobs(jobs, '78701', 'Cafe').map(job => job.id), ['1']);
  assert.deepEqual(filterJobs(jobs, '', 'Cafe').map(job => job.id), ['1']);
  assert.deepEqual(filterJobs(jobs, 'Dallas', ''), []);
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
