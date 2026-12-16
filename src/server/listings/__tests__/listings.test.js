import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../../auth/index.js';
import { createListings, statusOf, validateListing } from '../index.js';

async function startServer(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'nexthour-listings-'));
  let clock = Date.parse('2026-12-10T12:00:00Z');
  const auth = createAuth({ dataDir, env: { APP_URL: 'http://localhost:0', SESSION_SECRET: 'x'.repeat(40) } });
  const geocode = async location => location.includes('Nowhere') ? null : { lat: 30.27, lon: -97.74 };
  const listings = createListings({ dataDir, auth, geocode, now: () => new Date(clock) });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (await auth.handle(req, res, url)) return;
    if (await listings.handle(req, res, url)) return;
    res.writeHead(404); res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.close(); await rm(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    return async (method, path, body) => {
      const response = await fetch(base + path, {
        method,
        headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
        body: body !== undefined ? JSON.stringify(body) : undefined
      });
      for (const line of response.headers.getSetCookie()) {
        const [pair] = line.split(';');
        const [name, value] = pair.split('=');
        jar[name] = value;
      }
      return { status: response.status, body: await response.json().catch(() => null) };
    };
  };
  const signUp = async (role, name) => {
    const call = client();
    const profile = role === 'employer' ? { businessName: name, contactName: 'Pat', location: 'Austin, TX' } : { fullName: name, location: 'Austin, TX' };
    const res = await call('POST', '/api/auth/signup', { role, username: name.toLowerCase().replace(/\W/g, ''), email: `${name.replace(/\W/g, '')}@example.com`, password: 'correct horse battery', profile });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return call;
  };
  return { dataDir, signUp, anonymous: client(), tick: days => { clock += days * 24 * 60 * 60 * 1000; } };
}

const listing = { title: 'Line cook', location: '100 Congress Ave, Austin, TX', details: 'Part-time, $16/hour', url: 'https://joes.example/jobs/1', contact: 'Call 512-555-0100' };

test('employers post listings that every signed-in worker sees, with coordinates', async t => {
  const app = await startServer(t);
  const joes = await app.signUp('employer', "Joe's Tacos");
  const worker = await app.signUp('worker', 'Sam Worker');
  const posted = await joes('POST', '/api/listings', listing);
  assert.equal(posted.status, 201);
  assert.equal(posted.body.listing.employer, "Joe's Tacos");
  assert.equal(posted.body.listing.lat, 30.27);
  const seen = await worker('GET', '/api/listings');
  assert.equal(seen.status, 200);
  assert.deepEqual(seen.body.listings.map(item => [item.title, item.employer, item.contact]), [['Line cook', "Joe's Tacos", 'Call 512-555-0100']]);
  assert.equal(seen.body.listings[0].employerId, undefined);
  assert.match(seen.body.listings[0].employerKey, /^[\w-]{22}$/);
  const stored = JSON.parse(await readFile(join(app.dataDir, 'listings.json'), 'utf8'));
  assert.equal(stored.listings.length, 1);
});

test('only workers can read the job board, and only employers can post', async t => {
  const app = await startServer(t);
  const worker = await app.signUp('worker', 'Sam Worker');
  const joes = await app.signUp('employer', "Joe's Tacos");
  assert.equal((await app.anonymous('GET', '/api/listings')).status, 401);
  assert.equal((await joes('GET', '/api/listings')).status, 403);
  assert.equal((await joes('GET', '/api/listings/mine')).status, 200);
  assert.equal((await worker('POST', '/api/listings', listing)).status, 403);
  assert.equal((await worker('GET', '/api/listings/mine')).status, 403);
});

test('listings not updated for 30 days are hidden from workers until the employer confirms them', async t => {
  const app = await startServer(t);
  const joes = await app.signUp('employer', "Joe's Tacos");
  const worker = await app.signUp('worker', 'Sam Worker');
  const { body } = await joes('POST', '/api/listings', listing);
  app.tick(30);
  assert.equal((await worker('GET', '/api/listings')).body.listings.length, 1);
  app.tick(1);
  assert.equal((await worker('GET', '/api/listings')).body.listings.length, 0);
  assert.equal((await joes('GET', '/api/listings/mine')).body.listings.length, 1);
  assert.equal((await joes('PUT', `/api/listings/${body.listing.id}`, {})).status, 200);
  assert.equal((await worker('GET', '/api/listings')).body.listings.length, 1);
});

test('employers can edit, close, reopen and delete only their own listings', async t => {
  const app = await startServer(t);
  const joes = await app.signUp('employer', "Joe's Tacos");
  const other = await app.signUp('employer', 'Bean Cafe');
  const worker = await app.signUp('worker', 'Sam Worker');
  const id = (await joes('POST', '/api/listings', listing)).body.listing.id;
  assert.equal((await other('PUT', `/api/listings/${id}`, { closed: true })).status, 404);
  assert.equal((await other('DELETE', `/api/listings/${id}`, {})).status, 404);
  const edited = await joes('PUT', `/api/listings/${id}`, { title: 'Prep cook', location: 'Nowhere' });
  assert.equal(edited.body.listing.title, 'Prep cook');
  assert.equal(edited.body.listing.lat, null);
  await joes('PUT', `/api/listings/${id}`, { closed: true });
  assert.equal((await worker('GET', '/api/listings')).body.listings.length, 0);
  await joes('PUT', `/api/listings/${id}`, { closed: false });
  assert.equal((await worker('GET', '/api/listings')).body.listings.length, 1);
  assert.equal((await joes('DELETE', `/api/listings/${id}`, {})).status, 200);
  assert.equal((await joes('GET', '/api/listings/mine')).body.listings.length, 0);
});

test('validates listings', () => {
  assert.match(validateListing({ ...listing, title: ' ' }).error, /title/);
  assert.match(validateListing({ ...listing, contact: '' }).error, /contact/);
  assert.match(validateListing({ ...listing, url: 'javascript:alert(1)' }).error, /http/);
  assert.match(validateListing({ ...listing, title: 'x'.repeat(101) }).error, /too long/);
  assert.deepEqual(validateListing({ ...listing, url: '' }).fields.url, '');
  assert.deepEqual(Object.keys(validateListing({ title: 'Cook' }, { partial: true }).fields), ['title']);
});

test('a listing saved as paused counts as closed, since employers only have a Closed state', () => {
  assert.equal(statusOf({ status: 'paused' }), 'closed');
  assert.equal(statusOf({ status: 'live' }), 'live');
  assert.equal(statusOf({ closed: true }), 'closed');
});

test('a listing cannot pay under the minimum wage where it is, on posting or editing', async t => {
  const app = await startServer(t);
  const joes = await app.signUp('employer', "Joe's Tacos");
  const sanJose = { ...listing, location: '1 Market St, San Jose, CA 95113' };
  const low = await joes('POST', '/api/listings', { ...sanJose, details: '$16-19/hour' });
  assert.equal(low.status, 400);
  assert.match(low.body.error, /minimum wage in San Jose/);
  const ok = await joes('POST', '/api/listings', { ...sanJose, details: '$20/hour' });
  assert.equal(ok.status, 201);
  const edit = await joes('PUT', `/api/listings/${ok.body.listing.id}`, { details: '$15/hour' });
  assert.equal(edit.status, 400);
  const move = await joes('PUT', `/api/listings/${ok.body.listing.id}`, { location: 'Austin, TX' });
  assert.equal(move.status, 200, 'a lower-wage place accepts the same pay');
});
