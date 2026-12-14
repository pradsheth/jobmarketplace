import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../index.js';
import { hashPassword, verifyPassword } from '../passwords.js';
import { checkIdToken } from '../google.js';

const clientId = 'test-client.apps.googleusercontent.com';
const idToken = claims => `x.${Buffer.from(JSON.stringify({ iss: 'https://accounts.google.com', aud: clientId, exp: Date.now() / 1000 + 300, email_verified: true, ...claims })).toString('base64url')}.sig`;

async function startServer(t, { google = false, googleClaims = {} } = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'shiftly-auth-'));
  let lastNonce;
  const fetchImpl = async (url, { body }) => {
    assert.equal(url, 'https://oauth2.googleapis.com/token');
    assert.ok(new URLSearchParams(body).get('code_verifier'));
    return { ok: true, json: async () => ({ id_token: idToken({ nonce: lastNonce, ...googleClaims }) }) };
  };
  const env = { APP_URL: 'http://localhost:0', ...(google ? { GOOGLE_CLIENT_ID: clientId, GOOGLE_CLIENT_SECRET: 'secret' } : {}), SESSION_SECRET: 'x'.repeat(40) };
  const auth = createAuth({ dataDir, env, fetchImpl });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (!(await auth.handle(req, res, url))) { res.writeHead(404); res.end(); }
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.close(); await rm(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const jar = {};
  const call = async (method, path, body, { headers = {}, cookies = jar } = {}) => {
    const response = await fetch(base + path, {
      method, redirect: 'manual',
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), Cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined
    });
    for (const line of response.headers.getSetCookie()) {
      const [pair] = line.split(';');
      const [name, value] = pair.split('=');
      if (/Max-Age=0/.test(line)) delete cookies[name]; else cookies[name] = value;
    }
    const text = await response.text();
    let data; try { data = JSON.parse(text); } catch { data = text; }
    return { status: response.status, data, location: response.headers.get('location'), setCookie: response.headers.getSetCookie() };
  };
  return { call, jar, dataDir, setNonce: n => { lastNonce = n; } };
}

const worker = { role: 'worker', username: 'Sam_Shifts', email: 'Sam@Example.com', password: 'correct horse battery', profile: { fullName: 'Sam Lee', location: 'Austin, TX', availability: 'Weekends' } };
const employer = { role: 'employer', username: 'cafe-owner', email: 'owner@cafe.test', password: 'a long cafe password', profile: { businessName: 'Corner Cafe', contactName: 'Ana', location: 'Austin, TX', website: 'https://cafe.test' } };

test('hashes passwords with a salt and verifies them', async () => {
  const a = await hashPassword('hunter2hunter2');
  const b = await hashPassword('hunter2hunter2');
  assert.notEqual(a, b);
  assert.match(a, /^scrypt\$/);
  assert.equal(await verifyPassword('hunter2hunter2', a), true);
  assert.equal(await verifyPassword('wrong', a), false);
});

test('worker signs up, lands on the job board, signs out and back in by username or email', async t => {
  const { call, jar, dataDir } = await startServer(t);
  const signup = await call('POST', '/api/auth/signup', worker);
  assert.equal(signup.status, 201);
  assert.equal(signup.data.landing, '/worker#dashboard');
  assert.equal(signup.data.user.username, 'sam_shifts');
  assert.equal(signup.data.user.email, 'sam@example.com');
  assert.equal(signup.data.user.passwordHash, undefined);
  assert.match(signup.setCookie[0], /HttpOnly; SameSite=Lax/);
  assert.equal((await call('GET', '/api/auth/me')).data.user.profile.fullName, 'Sam Lee');

  const saved = await readFile(join(dataDir, 'auth.json'), 'utf8');
  assert.ok(!saved.includes(worker.password), 'password is not stored');
  assert.ok(!saved.includes(jar.shiftly_session), 'session token is not stored');

  assert.equal((await call('POST', '/api/auth/logout', {})).status, 200);
  assert.equal((await call('GET', '/api/auth/me')).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { login: 'SAM_SHIFTS', password: worker.password })).status, 200);
  assert.equal((await call('POST', '/api/auth/login', { login: 'sam@example.com', password: worker.password })).data.landing, '/worker#dashboard');
});

test('employer signs up with business fields and lands on the business dashboard', async t => {
  const { call } = await startServer(t);
  const signup = await call('POST', '/api/auth/signup', employer);
  assert.equal(signup.status, 201);
  assert.equal(signup.data.landing, '/employer#dashboard');
  assert.equal(signup.data.user.profile.businessName, 'Corner Cafe');
  const update = await call('PUT', '/api/auth/profile', { profile: { ...employer.profile, businessName: 'Corner Cafe & Bakery', role: 'worker' } });
  assert.equal(update.status, 200);
  assert.equal(update.data.user.profile.businessName, 'Corner Cafe & Bakery');
  assert.equal(update.data.user.role, 'employer');
  assert.equal(update.data.user.profile.role, undefined);
});

test('rejects bad sign-ups, duplicates and wrong passwords', async t => {
  const { call } = await startServer(t);
  assert.equal((await call('POST', '/api/auth/signup', { ...employer, role: 'admin' })).status, 400);
  assert.match((await call('POST', '/api/auth/signup', { ...employer, profile: { ...employer.profile, businessName: ' ' } })).data.error, /Business name is required/);
  assert.match((await call('POST', '/api/auth/signup', { ...worker, password: 'short' })).data.error, /at least 10/);
  assert.match((await call('POST', '/api/auth/signup', { ...employer, profile: { ...employer.profile, website: 'javascript:alert(1)' } })).data.error, /http or https/);
  assert.equal((await call('POST', '/api/auth/signup', worker, { cookies: {} })).status, 201);
  assert.match((await call('POST', '/api/auth/signup', { ...worker, email: 'other@example.com' }, { cookies: {} })).data.error, /username is taken/);
  assert.match((await call('POST', '/api/auth/signup', { ...worker, username: 'someone' }, { cookies: {} })).data.error, /email already exists/);
  const wrong = await call('POST', '/api/auth/login', { login: 'sam_shifts', password: 'nope nope nope' }, { cookies: {} });
  assert.equal(wrong.status, 401);
  assert.equal((await call('POST', '/api/auth/login', { login: 'nobody', password: 'nope nope nope' }, { cookies: {} })).data.error, wrong.data.error);
});

test('locks out an address after 10 failed sign-ins', async t => {
  const { call } = await startServer(t);
  for (let i = 0; i < 10; i++) assert.equal((await call('POST', '/api/auth/login', { login: 'x', password: 'y' })).status, 401);
  assert.equal((await call('POST', '/api/auth/login', { login: 'x', password: 'y' })).status, 429);
});

test('blocks cross-site and non-JSON writes', async t => {
  const { call } = await startServer(t);
  assert.equal((await call('POST', '/api/auth/signup', worker, { headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await call('POST', '/api/auth/login', worker, { headers: { 'Content-Type': 'text/plain' } })).status, 415);
});

test('Google sign-in is off without credentials', async t => {
  const { call } = await startServer(t);
  assert.equal((await call('GET', '/api/auth/config')).data.google, false);
  assert.equal((await call('GET', '/auth/google/start')).location, '/login?error=google_off');
});

async function googleRound(call, setNonce, role) {
  const start = await call('GET', `/auth/google/start${role ? `?role=${role}` : ''}`);
  const url = new URL(start.location);
  assert.equal(url.origin + url.pathname, 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(url.searchParams.get('code_challenge_method'), 'S256');
  assert.equal(url.searchParams.get('client_id'), clientId);
  setNonce(url.searchParams.get('nonce'));
  return call('GET', `/auth/google/callback?state=${url.searchParams.get('state')}&code=abc`);
}

test('new Google user picks a role and profile, then signs straight in next time', async t => {
  const { call, jar, setNonce } = await startServer(t, { google: true, googleClaims: { sub: 'g-123', email: 'Pat@Gmail.com', name: 'Pat Doe' } });
  const first = await googleRound(call, setNonce, 'worker');
  assert.equal(first.location, '/signup?google=1');
  assert.deepEqual((await call('GET', '/api/auth/pending')).data, { email: 'pat@gmail.com', name: 'Pat Doe', role: 'worker' });
  const done = await call('POST', '/api/auth/google/complete', { role: 'worker', profile: { fullName: 'Pat Doe', location: '78701' } });
  assert.equal(done.status, 201);
  assert.equal(done.data.user.google, true);
  assert.equal(done.data.user.password, false);
  assert.equal((await call('GET', '/api/auth/pending')).status, 404);

  delete jar.shiftly_session;
  const again = await googleRound(call, setNonce);
  assert.equal(again.location, '/worker#dashboard');
  assert.ok(jar.shiftly_session);
  assert.match((await call('POST', '/api/auth/login', { login: 'pat@gmail.com', password: 'whatever123' }, { cookies: {} })).data.error, /uses Google sign-in/);
});

test('Google sign-in does not take over an existing password account with the same email', async t => {
  const { call, setNonce } = await startServer(t, { google: true, googleClaims: { sub: 'g-9', email: 'owner@cafe.test' } });
  await call('POST', '/api/auth/signup', employer, { cookies: {} });
  assert.equal((await googleRound(call, setNonce)).location, '/login?error=email_exists');
});

test('Google callback rejects a forged state', async t => {
  const { call } = await startServer(t, { google: true });
  await call('GET', '/auth/google/start');
  assert.equal((await call('GET', '/auth/google/callback?state=forged&code=abc')).location, '/login?error=google_state');
  assert.equal((await call('GET', '/auth/google/callback?state=x&code=abc', undefined, { cookies: {} })).location, '/login?error=google_state');
});

test('checks Google ID token claims', () => {
  const ok = { clientId, nonce: 'n' };
  assert.equal(checkIdToken(idToken({ sub: '1', email: 'A@B.co', nonce: 'n' }), ok).email, 'a@b.co');
  assert.throws(() => checkIdToken(idToken({ sub: '1', email: 'a@b.co', nonce: 'n', aud: 'other' }), ok), /another app/);
  assert.throws(() => checkIdToken(idToken({ sub: '1', email: 'a@b.co', nonce: 'n', email_verified: false }), ok), /not verified/);
  assert.throws(() => checkIdToken(idToken({ sub: '1', email: 'a@b.co', nonce: 'other' }), ok), /nonce/);
  assert.throws(() => checkIdToken(idToken({ sub: '1', email: 'a@b.co', nonce: 'n', exp: 1 }), ok), /expired/);
});

test('workers save a structured job profile; it is validated and workers-only', async t => {
  const { call } = await startServer(t);
  await call('POST', '/api/auth/signup', worker);
  assert.equal((await call('GET', '/api/auth/me')).data.user.jobProfile, null);
  const profile = { availability: ['Mon.evening', 'Tue.evening', 'Sat.morning'], hoursPerWeek: '15-29', near: 10, farOn: true, maxMiles: 45, farIf: ['higher-pay'], age: '18-plus', workAuth: 'yes', roles: ['food'], level: 'first-job' };
  const saved = await call('PUT', '/api/auth/job-profile', { jobProfile: { ...profile, role: 'employer' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.user.jobProfile.maxMiles, 45);
  assert.equal(saved.data.user.jobProfile.role, undefined);
  assert.equal((await call('GET', '/api/auth/me')).data.user.jobProfile.level, 'first-job', 'persists across requests');
  const bad = await call('PUT', '/api/auth/job-profile', { jobProfile: { ...profile, near: 99 } });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /Everyday distance/);
  assert.equal((await call('GET', '/api/auth/me')).data.user.jobProfile.near, 10, 'a rejected save changes nothing');
  await call('POST', '/api/auth/logout', {});
  assert.equal((await call('PUT', '/api/auth/job-profile', { jobProfile: profile })).status, 401);
});

test('hiring accounts cannot save a job profile and have no jobProfile field', async t => {
  const { call } = await startServer(t);
  const signup = await call('POST', '/api/auth/signup', employer);
  assert.equal('jobProfile' in signup.data.user, false);
  assert.equal((await call('PUT', '/api/auth/job-profile', { jobProfile: {} })).status, 403);
});
