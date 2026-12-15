import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAuth } from '../../auth/index.js';
import { createListings } from '../../listings/index.js';
import { createStory, siteText } from '../index.js';
import { writeWithAi } from '../ai.js';

async function startServer(t, options = {}) {
  const dataDir = await mkdtemp(join(tmpdir(), 'nexthour-story-'));
  const auth = createAuth({ dataDir, env: { APP_URL: 'http://localhost:0', SESSION_SECRET: 'x'.repeat(40) } });
  const listings = createListings({ dataDir, auth });
  const story = createStory({ auth, ...options });
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (await auth.handle(req, res, url)) return;
    if (await story.handle(req, res, url)) return;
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
      const type = response.headers.get('content-type') || '';
      return { status: response.status, type, body: type.includes('json') ? await response.json() : Buffer.from(await response.arrayBuffer()) };
    };
  };
  const signUp = async (role, name) => {
    const call = client();
    const profile = role === 'employer' ? { businessName: name, contactName: 'Dana Lee', location: 'San Jose, CA', phone: '555-0100' } : { fullName: name, location: 'San Jose, CA' };
    const made = await call('POST', '/api/auth/signup', { username: name.toLowerCase().replace(/\W/g, ''), email: `${name.toLowerCase().replace(/\W/g, '')}@example.test`, password: 'password123', role, profile });
    assert.equal(made.status, 201);
    return call;
  };
  return { signUp };
}

const JPEG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

test('an employer saves a story and job seekers read it, without contact details', async t => {
  const { signUp } = await startServer(t);
  const employer = await signUp('employer', 'Main Street Bagels');
  const worker = await signUp('worker', 'Maya Grad');
  assert.equal((await employer('GET', '/api/story')).body.story.tagline, '');
  const saved = await employer('PUT', '/api/story', { story: { tagline: 'Family-run bagel shop', ownerNote: 'Come say hi.', perks: ['Free staff meals'], reply: 'two-days', photos: [JPEG] } });
  assert.equal(saved.status, 200);
  const posted = await employer('POST', '/api/listings', { title: 'Counter', location: 'San Jose, CA', contact: 'Call', openings: 1 });
  assert.equal(posted.status, 201);
  const board = (await worker('GET', '/api/listings')).body.listings;
  const key = board[0].employerKey;
  const stories = await worker('GET', `/api/employers/stories?ids=${key}`);
  assert.equal(stories.body.stories[key].tagline, 'Family-run bagel shop');
  assert.equal(stories.body.stories[key].photoCount, 1);
  assert.equal('photos' in stories.body.stories[key], false, 'photos are served as images, not inside the JSON');
  const page = (await worker('GET', `/api/employers/${key}/story`)).body;
  assert.equal(page.employer.businessName, 'Main Street Bagels');
  assert.deepEqual(Object.keys(page.employer).sort(), ['businessName', 'id', 'industry', 'location', 'website']);
  const image = await worker('GET', `/api/employers/${key}/photos/0`);
  assert.equal(image.type, 'image/jpeg');
  assert.equal(image.body[0], 0xff);
  assert.equal((await worker('GET', `/api/employers/${key}/photos/1`)).status, 404);
  assert.equal((await worker('GET', '/api/employers/nope/story')).status, 404);
});

test('only employers write stories, and only signed-in people read them', async t => {
  const { signUp } = await startServer(t);
  const worker = await signUp('worker', 'Maya Grad');
  assert.equal((await worker('PUT', '/api/story', { story: {} })).status, 403);
  assert.equal((await worker('POST', '/api/story/draft', { notes: 'hi' })).status, 403);
});

test('a bad story is refused', async t => {
  const { signUp } = await startServer(t);
  const employer = await signUp('employer', 'Main Street Bagels');
  assert.equal((await employer('PUT', '/api/story', { story: { photos: ['data:text/html;base64,AAAA'] } })).status, 400);
});

test('the draft endpoint writes from notes, reads a website, and explains when it cannot', async t => {
  const pages = { 'https://bagels.example.test/': '<html><head><meta name="description" content="Fresh bagels baked since 1992."></head><body><h1>Main Street Bagels, baked fresh daily</h1></body></html>' };
  const { signUp } = await startServer(t, { getPage: async url => { if (!pages[url]) throw new Error('The page answered with status 404.'); return { html: pages[url] }; } });
  const employer = await signUp('employer', 'Main Street Bagels');
  const fromNotes = (await employer('POST', '/api/story/draft', { notes: 'My parents opened it in 1987. We train you.' })).body;
  assert.equal(fromNotes.ai, false);
  assert.match(fromNotes.story.tagline, /since 1987/);
  assert.deepEqual(fromNotes.story.perks, ['We train you']);
  const fromSite = (await employer('POST', '/api/story/draft', { website: 'https://bagels.example.test/' })).body;
  assert.match(fromSite.story.about, /Fresh bagels baked since 1992/);
  const missing = await employer('POST', '/api/story/draft', { notes: 'We bake bagels.', website: 'https://nope.example.test/' });
  assert.equal(missing.status, 200);
  assert.match(missing.body.siteNote, /could not read your website/);
  const nothing = await employer('POST', '/api/story/draft', {});
  assert.equal(nothing.status, 400);
});

test('the AI writer is used when a key is set, and its answer is cleaned; failures fall back to the plain draft', async t => {
  const reply = { content: [{ type: 'text', text: 'Here you go: {"tagline":"Bagels since 1987","about":"We bake.","perks":["Free coffee"],"vibes":["Family-run","Nonsense"],"ownerNote":"Hi!"}' }] };
  const calls = [];
  const fetchImpl = async (url, init) => { calls.push([url, JSON.parse(init.body), init.headers]); return { ok: true, json: async () => reply }; };
  const written = await writeWithAi({ notes: 'x', business: { businessName: 'B' } }, { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl });
  assert.deepEqual(written.vibes, ['Family-run']);
  assert.equal(calls[0][2]['x-api-key'], 'k');
  assert.match(calls[0][1].system, /ONLY facts/);
  assert.equal(await writeWithAi({ notes: 'x', business: {} }, { env: {}, fetchImpl }), null, 'no key, no AI call');
  const { signUp } = await startServer(t, { env: { ANTHROPIC_API_KEY: 'k' }, fetchImpl: async () => ({ ok: false, status: 500 }) });
  const employer = await signUp('employer', 'Main Street Bagels');
  const draft = (await employer('POST', '/api/story/draft', { notes: 'We train you.' })).body;
  assert.equal(draft.ai, false);
  assert.deepEqual(draft.story.perks, ['We train you']);
});

test('siteText keeps the words a business uses about itself', () => {
  const text = siteText('<script>x()</script><meta property="og:description" content="Bagels &amp; coffee"><h1>Welcome to our little shop</h1><nav>Menu Jobs Contact us today please</nav><p>Short</p><p>We have baked in this neighborhood for years.</p>');
  assert.match(text, /Bagels & coffee/);
  assert.match(text, /Welcome to our little shop/);
  assert.match(text, /baked in this neighborhood/);
  assert.doesNotMatch(text, /Menu Jobs/);
});
