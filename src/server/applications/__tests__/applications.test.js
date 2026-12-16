import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../../auth/index.js';
import { createListings } from '../../listings/index.js';
import { createApplications } from '../index.js';
import { SHIFT_PRESETS, TEMPLATES, defaultHiring, hiringFromTemplate } from '../../../shared/hiring.js';

async function startServer(t) {
  const dataDir = await mkdtemp(join(tmpdir(), 'nexthour-applications-'));
  const clock = Date.parse('2026-12-14T12:00:00Z');
  const auth = createAuth({ dataDir, env: { APP_URL: 'http://localhost:0', SESSION_SECRET: 'x'.repeat(40) } });
  const geocode = async location => location.includes('Far') ? { lat: 31.5, lon: -97.74 } : { lat: 30.27, lon: -97.74 };
  const listings = createListings({ dataDir, auth, geocode, now: () => new Date(clock), findPositions: async () => [{ title: 'Line cook', location: '', pay: '', url: '' }] });
  const applications = createApplications({ dataDir, auth, listings, geocode, now: () => new Date(clock) });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (await auth.handle(req, res, url)) return;
    if (await applications.handle(req, res, url)) return;
    if (await listings.handle(req, res, url)) return;
    res.writeHead(404); res.end();
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(async () => { server.close(); await rm(dataDir, { recursive: true, force: true }); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const client = () => {
    const jar = {};
    return async (method, path, body) => {
      const response = await fetch(base + path, { method, headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body !== undefined ? JSON.stringify(body) : undefined });
      for (const line of response.headers.getSetCookie()) { const [pair] = line.split(';'); const [name, value] = pair.split('='); jar[name] = value; }
      return { status: response.status, body: await response.json().catch(() => null) };
    };
  };
  const employer = async name => {
    const call = client();
    const res = await call('POST', '/api/auth/signup', { role: 'employer', username: name.toLowerCase(), email: `${name}@example.com`, password: 'correct horse battery', profile: { businessName: name, contactName: 'Pat', location: 'Austin, TX' } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    return call;
  };
  const worker = async (name, { profile = {}, location = 'Austin, TX', ready = true } = {}) => {
    const call = client();
    const res = await call('POST', '/api/auth/signup', { role: 'worker', username: name.toLowerCase(), email: `${name}@example.com`, password: 'correct horse battery', profile: { fullName: `${name} Tran`, phone: '555-0100', location } });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    if (ready) {
      const saved = await call('PUT', '/api/auth/job-profile', { jobProfile: { availability: SHIFT_PRESETS['weekday-evenings'], hoursPerWeek: '15-29', near: 10, age: '18-plus', education: 'other', workAuth: 'yes', roles: ['food'], level: '1-3', startDate: '2026-12-15', certs: ['food-handler'], ...profile } });
      assert.equal(saved.status, 200, JSON.stringify(saved.body));
    }
    return call;
  };
  return { employer, worker, anonymous: client() };
}

const post = (call, overrides = {}) => call('POST', '/api/listings', { title: 'Evening crew', location: '100 Congress Ave, Austin, TX', contact: 'Ask for Pat', details: '$17/hour', openings: 1, hiring: defaultHiring(), ...overrides });

test('a worker shows interest, the employer sees them ranked without contact details, then invites and the worker applies', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const { body: { listing } } = await post(joes);

  const interest = await sam('POST', `/api/listings/${listing.id}/interest`);
  assert.equal(interest.status, 200);
  assert.equal(interest.body.application.stage, 'interested');
  assert.equal((await sam('POST', `/api/listings/${listing.id}/interest`)).body.application.id, interest.body.application.id);

  let pipe = (await joes('GET', `/api/listings/${listing.id}/pipeline`)).body;
  assert.equal(pipe.candidates.length, 1);
  assert.equal(pipe.candidates[0].name, 'Sam T.');
  assert.equal(pipe.counts.interested, 1);
  assert.equal(pipe.counts.ready, 1);
  assert.ok(pipe.candidates[0].score > 60);
  const raw = JSON.stringify(pipe);
  for (const secret of ['555-0100', 'Sam@example.com', 'Congress']) assert.ok(!raw.includes(secret), `leaked ${secret}`);

  // Applying needs the listing's own questions answered.
  const missing = await sam('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true } });
  assert.equal(missing.status, 400);
  const applied = await sam('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true, rush: false } });
  assert.equal(applied.body.application.stage, 'applied');
  pipe = (await joes('GET', `/api/listings/${listing.id}/pipeline`)).body;
  assert.deepEqual([pipe.counts.interested, pipe.counts.applied, pipe.counts.waiting], [0, 1, 1]);
});

test('workers without a finished profile cannot apply; other workers never see the pipeline', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const raw = await app.worker('Raw', { ready: false });
  const { body: { listing } } = await post(joes);
  assert.equal((await raw('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true, rush: true } })).status, 400);
  assert.equal((await raw('GET', `/api/listings/${listing.id}/pipeline`)).status, 403);
  assert.equal((await app.anonymous('POST', `/api/listings/${listing.id}/interest`)).status, 401);
  const rival = await app.employer('Rival');
  assert.equal((await rival('GET', `/api/listings/${listing.id}/pipeline`)).status, 404);
});

test('must-haves move a worker to "does not fit" and preferences re-rank', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const kai = await app.worker('Kai', { location: 'Far away, TX', profile: { level: 'first-job' } });
  const { body: { listing } } = await post(joes);
  for (const [who, answers] of [[sam, { lift: true, rush: true }], [kai, { lift: false, rush: true }]]) await who('POST', `/api/listings/${listing.id}/apply`, { answers });
  let pipe = (await joes('GET', `/api/listings/${listing.id}/pipeline`)).body;
  const kaiCard = pipe.candidates.find(item => item.name === 'Kai T.');
  assert.equal(kaiCard.fit, false);
  assert.ok(kaiCard.failed.includes('Can you lift 25 lb'));
  assert.equal(pipe.counts.doesNotFit, 1);
  assert.equal(pipe.counts.applied, 1);
  // Requiring experience pushes the fresher out even if the lifting must-have were dropped.
  const hiring = { ...defaultHiring(), experience: 'experienced', questions: [] };
  assert.equal((await joes('PUT', `/api/listings/${listing.id}`, { hiring })).status, 200);
  pipe = (await joes('GET', `/api/listings/${listing.id}/pipeline`)).body;
  assert.deepEqual(pipe.candidates.find(item => item.name === 'Kai T.').failed.filter(text => /Experience/.test(text)), ['Experience required']);
});

test('invite, schedule, book, message, hire: filling the last opening closes the listing and takes it off the job board', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const ana = await app.worker('Ana');
  const { body: { listing } } = await post(joes, { openings: 1 });
  await joes('PUT', `/api/listings/${listing.id}`, { slots: ['2026-12-16T17:30', '2026-12-17T14:00', '2020-01-01T10:00'] });
  const samApp = (await sam('POST', `/api/listings/${listing.id}/interest`)).body.application;
  const anaApp = (await ana('POST', `/api/listings/${listing.id}/interest`)).body.application;

  assert.equal((await sam('PUT', `/api/applications/${samApp.id}`, { action: 'invite' })).status, 403);
  assert.equal((await joes('PUT', `/api/applications/${samApp.id}`, { action: 'hire' })).status, 409);
  const invited = await joes('PUT', `/api/applications/${samApp.id}`, { action: 'invite' });
  assert.equal(invited.body.application.stage, 'invited');

  // The worker reads the invitation (default text, no phone numbers shared), sees the open times, and replies.
  const seen = (await sam('GET', `/api/applications/${samApp.id}`)).body.application;
  assert.match(seen.messages[0].text, /great fit/);
  assert.deepEqual(seen.openSlots, ['2026-12-16T17:30', '2026-12-17T14:00']);
  assert.equal((await ana('POST', `/api/applications/${anaApp.id}/messages`, { message: 'hello?' })).status, 403);
  assert.equal((await sam('POST', `/api/applications/${samApp.id}/messages`, { message: 'Yes, I am free Tuesday.' })).status, 200);

  const booked = await sam('POST', `/api/applications/${samApp.id}/book`, { slot: '2026-12-16T17:30' });
  assert.equal(booked.body.application.stage, 'interview');
  // The same time cannot be booked twice, and a time the employer never offered is refused.
  await joes('PUT', `/api/applications/${anaApp.id}`, { action: 'invite' });
  assert.equal((await ana('POST', `/api/applications/${anaApp.id}/book`, { slot: '2026-12-16T17:30' })).status, 409);
  assert.equal((await joes('PUT', `/api/applications/${anaApp.id}`, { action: 'schedule', slot: '2026-12-16T17:30' })).status, 409);
  assert.equal((await joes('PUT', `/api/applications/${anaApp.id}`, { action: 'schedule', slot: '2030-01-01T09:00' })).status, 400);
  assert.equal((await joes('PUT', `/api/applications/${anaApp.id}`, { action: 'schedule', slot: '2026-12-17T14:00' })).body.application.stage, 'interview');

  let summary = (await joes('GET', '/api/pipeline/summary')).body;
  assert.equal(summary.interviews.length, 2);
  assert.ok(summary.unread >= 1);
  assert.equal((await joes('GET', '/api/conversations')).body.conversations.length, 2);

  const board = async who => (await who('GET', '/api/listings')).body.listings.map(item => item.id);
  assert.deepEqual(await board(sam), [listing.id]);
  const hired = await joes('PUT', `/api/applications/${samApp.id}`, { action: 'hire', message: 'Welcome aboard, Sam!' });
  assert.equal(hired.body.listingClosed, true, JSON.stringify(hired));
  assert.deepEqual(await board(sam), []);
  const mine = (await joes('GET', '/api/listings/mine')).body.listings[0];
  assert.equal(mine.status, 'closed');

  // The employer can thank everyone still waiting; the hired worker keeps their offer.
  assert.equal((await ana('GET', '/api/applications')).body.applications[0].listingStatus, 'closed');
  const notified = await joes('POST', `/api/listings/${listing.id}/notify-waiting`, {});
  assert.equal(notified.body.notified, 1);
  const anaNow = (await ana('GET', `/api/applications/${anaApp.id}`)).body.application;
  assert.equal(anaNow.stage, 'declined');
  assert.match(anaNow.messages.at(-1).text, /Thank you/);
  assert.equal((await sam('GET', `/api/applications/${samApp.id}`)).body.application.stage, 'hired');
  assert.equal((await ana('POST', `/api/listings/${listing.id}/interest`)).status, 404);

  summary = (await joes('GET', '/api/pipeline/summary')).body;
  assert.equal(summary.listings[listing.id].hired, 1);
});

test('closing and reopening hide and show a listing on the job board; hiring the same listing twice is refused; paused is no longer a status', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const { body: { listing } } = await post(joes, { openings: 2 });
  const listed = async () => (await sam('GET', '/api/listings')).body.listings.length;
  assert.equal(await listed(), 1);
  await joes('PUT', `/api/listings/${listing.id}`, { status: 'closed' });
  assert.equal(await listed(), 0);
  assert.equal((await sam('POST', `/api/listings/${listing.id}/interest`)).status, 404);
  await joes('PUT', `/api/listings/${listing.id}`, { status: 'live' });
  assert.equal(await listed(), 1);
  assert.equal((await joes('PUT', `/api/listings/${listing.id}`, { status: 'paused' })).status, 400);
  const a = (await sam('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true, rush: true } })).body.application;
  assert.equal((await joes('PUT', `/api/applications/${a.id}`, { action: 'hire' })).body.listingClosed, false);
  assert.equal((await joes('PUT', `/api/applications/${a.id}`, { action: 'hire' })).status, 409);
  assert.equal((await joes('POST', `/api/listings/${listing.id}/notify-waiting`, {})).status, 409);
});

test('drafts stay off the board, and the careers page preview is for employers only', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const draft = await post(joes, { status: 'draft' });
  assert.equal(draft.body.listing.status, 'draft');
  assert.equal((await sam('GET', '/api/listings')).body.listings.length, 0);
  assert.equal((await joes('PUT', `/api/listings/${draft.body.listing.id}`, { status: 'live' })).body.listing.status, 'live');
  assert.equal((await sam('GET', '/api/listings')).body.listings.length, 1);
  const preview = await joes('POST', '/api/listings/import-preview', { url: 'joes.example/careers' });
  assert.deepEqual(preview.body.positions.map(item => item.title), ['Line cook']);
  assert.equal((await joes('POST', '/api/listings/import-preview', { url: 'http://localhost/careers' })).status, 400);
  assert.equal((await sam('POST', '/api/listings/import-preview', { url: 'joes.example/careers' })).status, 403);
});

test('a worker can unmark a saved job, which also removes it from the employer pipeline, but not once applied', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const ana = await app.worker('Ana');
  const { body: { listing } } = await post(joes);
  const path = `/api/listings/${listing.id}/interest`;

  assert.equal((await sam('POST', path)).status, 200);
  assert.equal((await sam('GET', '/api/applications')).body.applications.length, 1);
  assert.deepEqual((await sam('DELETE', path)).body, { removed: true });
  assert.equal((await sam('GET', '/api/applications')).body.applications.length, 0);
  assert.equal((await joes('GET', `/api/listings/${listing.id}/pipeline`)).body.candidates.length, 0);
  // Unmarking twice is harmless, and saving again starts fresh.
  assert.deepEqual((await sam('DELETE', path)).body, { removed: false });
  assert.equal((await sam('POST', path)).body.application.stage, 'interested');

  // Another worker's save is untouched, and an applied job cannot be unmarked.
  await ana('POST', path);
  await sam('DELETE', path);
  assert.equal((await ana('GET', '/api/applications')).body.applications.length, 1);
  await sam('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true, rush: false } });
  assert.equal((await sam('DELETE', path)).status, 409);
  assert.equal((await sam('GET', '/api/applications')).body.applications[0].stage, 'applied');
  assert.equal((await app.anonymous('DELETE', path)).status, 401);
  assert.equal((await joes('DELETE', path)).status, 403);
});

test('matching candidates include workers who never applied, respect must-haves and distance, and show no contact details', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const sam = await app.worker('Sam');
  const raw = await app.worker('Raw', { ready: false });
  const far = await app.worker('Faraway', { location: 'Far Town, TX' });
  const fresher = await app.worker('Fresh', { profile: { level: 'first-job' } });
  const { body: { listing } } = await post(joes);

  const found = (await joes('GET', `/api/listings/${listing.id}/matches`)).body;
  assert.deepEqual(found.matches.map(item => item.name).sort(), ['Fresh T.', 'Sam T.']);
  assert.ok(found.matches.every(item => item.stage === null && item.applicationId === null && item.score > 50 && item.reasons.length));
  assert.ok(found.defaultInvite.includes('Evening crew'));
  assert.deepEqual(found.counts, { total: 2, new: 2, reached: 0 });
  const text = JSON.stringify(found);
  for (const secret of ['555-0100', 'Sam@example.com', 'Congress', 'Austin']) assert.ok(!text.includes(secret), `leaked ${secret}`);

  // The employer only wants experienced workers: the first-job worker drops out.
  await joes('PUT', `/api/listings/${listing.id}`, { hiring: { ...listing.hiring, experience: 'experienced' } });
  assert.deepEqual((await joes('GET', `/api/listings/${listing.id}/matches`)).body.matches.map(item => item.name), ['Sam T.']);

  // A far worker who is open to travel shows up as a will-travel match.
  await far('PUT', '/api/auth/job-profile', { jobProfile: { availability: SHIFT_PRESETS['weekday-evenings'], hoursPerWeek: '15-29', near: 10, farOn: true, maxMiles: 100, age: '18-plus', education: 'other', workAuth: 'yes', roles: ['food'], level: '1-3', startDate: '2026-12-15', certs: ['food-handler'] } });
  const withTravel = (await joes('GET', `/api/listings/${listing.id}/matches`)).body.matches;
  assert.ok(withTravel.find(item => item.name === 'Faraway T.')?.travels);
  void raw;
});

test('inviting a match opens a conversation the worker can answer by applying; only real matches and own listings work', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const other = await app.employer('Others');
  const sam = await app.worker('Sam');
  const { body: { listing } } = await post(joes);
  const [match] = (await joes('GET', `/api/listings/${listing.id}/matches`)).body.matches;

  assert.equal((await sam('GET', `/api/listings/${listing.id}/matches`)).status, 403);
  assert.equal((await other('GET', `/api/listings/${listing.id}/matches`)).status, 404);
  assert.equal((await other('POST', `/api/listings/${listing.id}/invite`, { candidateId: match.candidateId })).status, 404);
  assert.equal((await joes('POST', `/api/listings/${listing.id}/invite`, { candidateId: 'not-a-worker' })).status, 404);

  assert.equal((await joes('POST', `/api/listings/${listing.id}/invite`, { candidateId: match.candidateId, message: 'x'.repeat(1001) })).status, 400);
  const invited = await joes('POST', `/api/listings/${listing.id}/invite`, { candidateId: match.candidateId, message: 'Hi Sam, come by Friday to talk next steps.' });
  assert.equal(invited.status, 200);
  assert.equal(invited.body.match.stage, 'invited');
  assert.equal((await joes('POST', `/api/listings/${listing.id}/invite`, { candidateId: match.candidateId })).status, 409);

  const mine = (await sam('GET', '/api/applications')).body.applications;
  assert.equal(mine[0].stage, 'invited');
  assert.equal(mine[0].lastMessage.text, 'Hi Sam, come by Friday to talk next steps.');
  assert.equal((await sam('POST', `/api/listings/${listing.id}/apply`, { answers: { lift: true, rush: true } })).body.application.stage, 'applied');

  const after = (await joes('GET', `/api/listings/${listing.id}/matches`)).body;
  assert.deepEqual(after.counts, { total: 1, new: 0, reached: 1 });
  assert.equal(after.matches[0].stage, 'applied');
  const summary = (await joes('GET', '/api/pipeline/summary')).body;
  assert.equal(summary.listings[listing.id].matches, 0);
});

test('workers at or below the 50% cut-off stay out of the main list but can still be invited', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const weak = await app.worker('Weak', { profile: { availability: ['Mon.morning', 'Tue.morning', 'Wed.morning'], startDate: '2027-03-01', certs: [] } });
  const nice = defaultHiring();
  const { body: { listing } } = await post(joes, { hiring: { ...nice, questions: nice.questions.map(question => ({ ...question, must: false })) } });
  const found = (await joes('GET', `/api/listings/${listing.id}/matches`)).body;
  const low = found.lower.find(item => item.name === 'Weak T.');
  assert.ok(low && low.score <= 50 && low.strong === false, JSON.stringify(found.lower));
  assert.ok(!found.matches.some(item => item.name === 'Weak T.'));
  assert.equal((await joes('POST', `/api/listings/${listing.id}/invite`, { candidateId: low.candidateId })).status, 200);
  assert.equal((await weak('GET', '/api/applications')).body.applications[0].stage, 'invited');
});

test('minimum age: an under-16 job seeker cannot save or apply to a barista job, is not matched to it, and a 16 year old can', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const kid = await app.worker('Kid', { profile: { age: 'under-16', education: 'high-school' } });
  const teen = await app.worker('Teen', { profile: { age: '16-17', education: 'high-school' } });
  const barista = hiringFromTemplate(TEMPLATES.find(template => template.id === 'barista'));
  assert.equal(barista.minAge, 16);
  const { body: { listing } } = await post(joes, { title: 'Barista', hiring: { ...barista, shifts: SHIFT_PRESETS['weekday-evenings'] } });
  assert.equal(listing.hiring.minAge, 16);

  const apply = await kid('POST', `/api/listings/${listing.id}/apply`, { answers: { rush: true } });
  assert.equal(apply.status, 403);
  assert.match(apply.body.error, /16 or older/);
  assert.equal((await kid('POST', `/api/listings/${listing.id}/interest`)).status, 403);
  assert.equal((await kid('GET', '/api/applications')).body.applications.length, 0);

  const found = (await joes('GET', `/api/listings/${listing.id}/matches`)).body;
  const names = [...found.matches, ...found.lower].map(item => item.name);
  assert.ok(names.includes('Teen T.'));
  assert.ok(!names.includes('Kid T.'));
  assert.equal((await teen('POST', `/api/listings/${listing.id}/interest`)).status, 200);
});

test('minimum age: listings without one get the usual age for their role, and 18+ turns away 16 and 17 year olds', async t => {
  const app = await startServer(t);
  const joes = await app.employer('Joes');
  const teen = await app.worker('Teen', { profile: { age: '16-17', education: 'high-school' } });
  const { hiring: { minAge, ...rest } } = { hiring: defaultHiring() };
  const { body: { listing } } = await post(joes, { title: 'Delivery driver', hiring: rest });
  assert.equal(listing.hiring.minAge, 18);
  assert.equal((await teen('POST', `/api/listings/${listing.id}/apply`, { answers: {} })).status, 403);
  const edited = await joes('PUT', `/api/listings/${listing.id}`, { hiring: { ...rest, minAge: 16 } });
  assert.equal(edited.body.listing.hiring.minAge, 16);
});
