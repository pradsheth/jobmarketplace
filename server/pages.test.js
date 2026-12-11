import test from 'node:test';
import assert from 'node:assert/strict';
import { apiAccess, routePage } from './pages.js';

const worker = { role: 'worker' };
const employer = { role: 'employer' };

test('each role opens only its own app page', () => {
  assert.deepEqual(routePage('/worker', worker), { file: 'worker.html' });
  assert.deepEqual(routePage('/employer', employer), { file: 'employer.html' });
  assert.deepEqual(routePage('/employer', worker), { redirect: '/worker#dashboard' });
  assert.deepEqual(routePage('/worker', employer), { redirect: '/employer#dashboard' });
  assert.deepEqual(routePage('/employer/', worker), { redirect: '/worker#dashboard' });
});

test('signed-out people go to sign-in, signed-in people skip it', () => {
  assert.deepEqual(routePage('/worker', null), { redirect: '/login' });
  assert.deepEqual(routePage('/employer', null), { redirect: '/login' });
  assert.deepEqual(routePage('/', null), { redirect: '/login' });
  assert.deepEqual(routePage('/login', null), { file: 'login.html' });
  assert.deepEqual(routePage('/', employer), { redirect: '/employer#dashboard' });
  assert.deepEqual(routePage('/index.html', worker), { redirect: '/worker#dashboard' });
  assert.deepEqual(routePage('/signup', worker), { redirect: '/worker#dashboard' });
  assert.equal(routePage('/styles.css', worker), null);
});

test('job-search endpoints answer workers only', () => {
  for (const path of ['/api/jobs/live', '/api/restaurants', '/api/geocode']) {
    assert.equal(apiAccess(path, null).status, 401);
    assert.equal(apiAccess(path, employer).status, 403);
    assert.equal(apiAccess(path, worker), null);
  }
  assert.equal(apiAccess('/api/listings/mine', employer), null);
});
