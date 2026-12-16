import test from 'node:test';
import assert from 'node:assert/strict';
import { apiAccess, routePage } from '../pages.js';

const worker = { role: 'worker' };
const employer = { role: 'employer' };

test('the public For employers page is open to signed-out visitors and sends signed-in people to their dashboard', () => {
  assert.deepEqual(routePage('/employers', null), { file: 'client/landing/employers.html' });
  assert.ok(routePage('/employers', { role: 'employer' }).redirect);
});

test('each role opens only its own app page', () => {
  assert.deepEqual(routePage('/worker', worker), { file: 'client/worker/worker.html' });
  assert.deepEqual(routePage('/employer', employer), { file: 'client/employer/employer.html' });
  assert.deepEqual(routePage('/employer', worker), { redirect: '/worker#dashboard' });
  assert.deepEqual(routePage('/worker', employer), { redirect: '/employer#dashboard' });
  assert.deepEqual(routePage('/employer/', worker), { redirect: '/worker#dashboard' });
});

test('signed-out people go to sign-in, signed-in people skip it', () => {
  assert.deepEqual(routePage('/worker', null), { redirect: '/login' });
  assert.deepEqual(routePage('/employer', null), { redirect: '/login' });
  assert.deepEqual(routePage('/', null), { file: 'client/landing/landing.html' });
  assert.deepEqual(routePage('/index.html', null), { file: 'client/landing/landing.html' });
  assert.deepEqual(routePage('/login', null), { file: 'client/auth/login.html' });
  assert.deepEqual(routePage('/', employer), { redirect: '/employer#dashboard' });
  assert.deepEqual(routePage('/index.html', worker), { redirect: '/worker#dashboard' });
  assert.deepEqual(routePage('/signup', worker), { redirect: '/worker#dashboard' });
  assert.equal(routePage('/styles.css', worker), null);
});

test('the distance search endpoint answers workers only', () => {
  for (const path of ['/api/geocode']) {
    assert.equal(apiAccess(path, null).status, 401);
    assert.equal(apiAccess(path, employer).status, 403);
    assert.equal(apiAccess(path, worker), null);
  }
  assert.equal(apiAccess('/api/listings/mine', employer), null);
});
