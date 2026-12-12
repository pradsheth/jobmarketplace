import test from 'node:test';
import assert from 'node:assert/strict';
import { searchLiveJobs, pickBusinesses, braveJobSearch, TtlCache, MAX_BUSINESSES } from './live-jobs.js';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const place = (name, website, distance, extra = {}) => ({ name, website, distance_miles: distance, address: `${distance} Main St, Austin, TX`, ...extra });
const nearby = restaurants => ({ source: 'openstreetmap', origin: { latitude: 30.2672, longitude: -97.7431, display_name: 'Austin' }, restaurants });
const posting = (title, extra = {}) => ({ title, date_posted: '2026-12-09', employer: null, pay: '$15 per hour', employment_type: 'PART_TIME', url: `https://x.example/${title}`, locations: [{ city: 'Austin', region: 'TX', postcode: '78701', latitude: 30.27, longitude: -97.74 }], ...extra });

async function collect(gen) {
  const events = [];
  for await (const event of gen) events.push(event);
  return events;
}

function fakeMcp({ places, postings = {}, fail = new Set() }) {
  const calls = [];
  const callTool = async (name, args) => {
    calls.push([name, args]);
    if (name === 'search_nearby_restaurants') {
      if (places instanceof Error) throw places;
      return nearby(places);
    }
    if (fail.has(args.website)) throw new Error('site down');
    return { postings: postings[args.website] || [], out_of_time: false };
  };
  return { calls, callTool };
}

test('pickBusinesses keeps one business per website, nearest first, up to the limit', () => {
  const places = [
    { name: "McDonald's", brand: "McDonald's", website: 'https://www.mcdonalds.com/us', distanceMiles: 0.1 },
    { name: 'No site', website: null, distanceMiles: 0.2 },
    { name: "McDonald's #2", brand: "McDonald's", website: 'https://mcdonalds.com', distanceMiles: 0.3 },
    { name: 'Joe', website: 'https://joes.example', distanceMiles: 0.4 }
  ];
  assert.deepEqual(pickBusinesses(places).map(b => b.name), ["McDonald's", 'Joe']);
  const many = Array.from({ length: 30 }, (_, i) => ({ name: `B${i}`, website: `https://b${i}.example` }));
  assert.equal(pickBusinesses(many).length, MAX_BUSINESSES);
});

test('reads recent postings from each nearby business through the MCP server', async () => {
  const mcp = fakeMcp({
    places: [place("Joe's Tacos", 'https://joes.example', 0.2), place('Bean Cafe', 'https://bean.example', 0.5, { amenity: 'cafe' }), place('No Site', null, 0.6)],
    postings: { 'https://joes.example': [posting('Line cook')] }
  });
  const events = await collect(searchLiveJobs({ location: 'Austin, TX', radiusMiles: 10 }, { callTool: mcp.callTool, now: () => NOW }));
  assert.equal(events[0].type, 'businesses');
  assert.deepEqual(events[0].businesses.map(b => b.name), ["Joe's Tacos", 'Bean Cafe']);
  const search = mcp.calls.find(([name]) => name === 'search_nearby_restaurants')[1];
  assert.equal(search.include_cafes, true);
  assert.equal(search.radius_miles, 6);
  const lookups = mcp.calls.filter(([name]) => name === 'find_job_postings').map(([, args]) => args);
  assert.equal(lookups.length, 2);
  assert.deepEqual({ ...lookups[0], time_budget_seconds: 0 }, { website: 'https://joes.example', business_name: "Joe's Tacos", latitude: 30.2672, longitude: -97.7431, radius_miles: 10, max_age_days: 3, time_budget_seconds: 0 });
  const jobs = events.filter(e => e.type === 'jobs');
  assert.equal(jobs.length, 1);
  assert.deepEqual(jobs[0].jobs[0], {
    source: 'employer_site', title: 'Line cook', employer: "Joe's Tacos", location: 'Austin, TX, 78701', lat: 30.27, lon: -97.74,
    datePosted: '2026-12-09', employmentType: 'PART_TIME', pay: '$15 per hour', url: 'https://x.example/Line cook', businessWebsite: 'https://joes.example'
  });
  assert.deepEqual(events.at(-1), { type: 'done', source: 'employer_site', checked: 2, total: 2, jobs: 1, timedOut: false, note: null });
});

test('reuses a business\'s postings from the cache', async () => {
  const mcp = fakeMcp({ places: [place('Joe', 'https://joes.example', 0.2)], postings: { 'https://joes.example': [posting('Cook')] } });
  const cache = new TtlCache();
  await collect(searchLiveJobs({ location: 'Austin', radiusMiles: 5 }, { callTool: mcp.callTool, cache }));
  await collect(searchLiveJobs({ location: 'Austin', radiusMiles: 5 }, { callTool: mcp.callTool, cache }));
  assert.equal(mcp.calls.filter(([name]) => name === 'find_job_postings').length, 1);
});

test('TtlCache entries expire', () => {
  let now = 0;
  const cache = new TtlCache({ ttlMs: 1000, now: () => now });
  cache.set('a', 1);
  now = 999;
  assert.equal(cache.get('a'), 1);
  now = 1000;
  assert.equal(cache.get('a'), undefined);
});

const braveFetch = (calls, results) => async (url, options) => {
  calls.push({ url, options });
  return { ok: true, status: 200, json: async () => ({ web: { results } }) };
};
const braveResults = [
  { title: 'Now hiring <strong>baristas</strong>', url: 'https://bean.example/jobs', description: 'Apply <b>today</b>', page_age: '2026-12-09T10:00:00', profile: { name: 'Bean Cafe' } },
  { title: 'Old post', url: 'https://old.example', page_age: '2026-11-01T00:00:00' },
  { title: 'No date', url: 'https://nodate.example' }
];

test('falls back to Brave web search when the MCP server fails', async () => {
  const calls = [];
  const mcp = fakeMcp({ places: new Error('MCP server exited') });
  const events = await collect(searchLiveJobs({ location: 'Austin, TX' }, { callTool: mcp.callTool, braveApiKey: 'key123', fetch: braveFetch(calls, braveResults), now: () => NOW }));
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get('freshness'), '2026-12-07to2026-12-10');
  assert.match(url.searchParams.get('q'), /Austin, TX/);
  assert.equal(calls[0].options.headers['X-Subscription-Token'], 'key123');
  const jobs = events.find(e => e.type === 'jobs');
  assert.equal(jobs.source, 'web_search');
  assert.deepEqual(jobs.jobs.map(j => [j.title, j.employer, j.datePosted, j.summary]), [
    ['Now hiring baristas', 'Bean Cafe', '2026-12-09', 'Apply today'],
    ['No date', 'nodate.example', null, '']
  ]);
  const done = events.at(-1);
  assert.equal(done.source, 'web_search');
  assert.match(done.note, /map service is unavailable/);
});

test('falls back to web search when no employer website could be read or none had recent postings', async () => {
  for (const [label, options, reason] of [
    ['all sites fail', { fail: new Set(['https://joes.example']) }, /could not be read/],
    ['no recent postings', {}, /no recent postings/]
  ]) {
    const calls = [];
    const mcp = fakeMcp({ places: [place('Joe', 'https://joes.example', 0.2)], ...options });
    const events = await collect(searchLiveJobs({ location: 'Austin' }, { callTool: mcp.callTool, braveApiKey: 'k', fetch: braveFetch(calls, braveResults), now: () => NOW }));
    assert.equal(calls.length, 1, label);
    assert.match(events.at(-1).note, reason, label);
  }
});

test('says live search is unavailable when the MCP server fails and web search is not set up', async () => {
  const events = await collect(searchLiveJobs({ location: 'Austin' }, {}));
  assert.equal(events[0].type, 'businesses');
  assert.deepEqual(events[0].businesses, []);
  assert.equal(events[0].restaurants.fallback, true);
  assert.deepEqual(events.at(-1), { type: 'done', source: 'none', checked: 0, total: 0, jobs: 0, timedOut: false, note: 'Live search is unavailable because the map service is not set up, and web search is not set up.' });
});

test('stops starting new lookups when the time limit is reached', async () => {
  let now = NOW;
  const places = Array.from({ length: 10 }, (_, i) => place(`B${i}`, `https://b${i}.example`, i));
  const callTool = async (name, args) => {
    if (name === 'search_nearby_restaurants') return nearby(places);
    now += 6000; // each lookup takes 6 seconds
    return { postings: [posting(`Job at ${args.business_name}`)] };
  };
  const events = await collect(searchLiveJobs({ location: 'Austin' }, { callTool, now: () => now, timeoutMs: 20000 }));
  const done = events.at(-1);
  assert.equal(done.timedOut, true);
  assert.ok(done.checked < 10 && done.checked >= 1, String(done.checked));
});

test('braveJobSearch reports HTTP errors', async () => {
  await assert.rejects(braveJobSearch({ location: 'x' }, { apiKey: 'k', fetch: async () => ({ ok: false, status: 401 }) }), /HTTP 401/);
});

test('a slow map lookup still leaves the full time limit for reading employer sites', async () => {
  let now = NOW;
  const places = Array.from({ length: 4 }, (_, i) => place(`B${i}`, `https://b${i}.example`, i));
  const callTool = async (name, args) => {
    if (name === 'search_nearby_restaurants') { now += 18000; return nearby(places); } // the map takes 18 of the 20 seconds
    now += 1000;
    return { postings: [posting(`Job at ${args.business_name}`)] };
  };
  const events = await collect(searchLiveJobs({ location: 'Austin' }, { callTool, now: () => now, timeoutMs: 20000, restaurantTimeoutMs: 20000 }));
  assert.deepEqual(events.at(-1), { type: 'done', source: 'employer_site', checked: 4, total: 4, jobs: 4, timedOut: false, note: null });
});

test('reads employer sites from the last good map results when the map service fails', async () => {
  const restaurantCache = new Map();
  const postings = { 'https://joes.example': [posting('Cook')] };
  const first = fakeMcp({ places: [place('Joe', 'https://joes.example', 0.2)], postings });
  await collect(searchLiveJobs({ location: 'Austin', radiusMiles: 5 }, { callTool: first.callTool, restaurantCache }));
  const second = fakeMcp({ places: new Error('Overpass timed out'), postings });
  const events = await collect(searchLiveJobs({ location: 'Austin', radiusMiles: 5 }, { callTool: second.callTool, restaurantCache }));
  assert.equal(events[0].source, 'mcp');
  assert.deepEqual(events[0].businesses.map(b => b.name), ['Joe']);
  assert.equal(events.find(e => e.type === 'jobs').jobs[0].title, 'Cook');
});

test('says web search is not set up when employer sites list no recent openings', async () => {
  const mcp = fakeMcp({ places: [place('Joe', 'https://joes.example', 0.2)] });
  const done = (await collect(searchLiveJobs({ location: 'Austin' }, { callTool: mcp.callTool }))).at(-1);
  assert.equal(done.jobs, 0);
  assert.match(done.note, /Web search.*not set up/);
});
