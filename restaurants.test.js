import test from 'node:test';
import assert from 'node:assert/strict';
import { searchRestaurants, fallbackResult, FALLBACK_FRANCHISES, cacheKey } from './restaurants.js';

const osm = {
  source: 'openstreetmap',
  origin: { display_name: 'Austin, Travis County, Texas' },
  attribution: '© OpenStreetMap contributors',
  restaurants: [
    { name: 'Torchy\'s Tacos', brand: 'Torchy\'s Tacos', type: 'fast_food', cuisine: 'mexican', address: '1311 S 1st St', distance_miles: 0.4, website: 'https://torchystacos.com', osm_url: 'https://www.openstreetmap.org/node/1' }
  ]
};

test('returns live MCP results and passes the search to the tool', async () => {
  const calls = [];
  const result = await searchRestaurants({ location: '78701', brand: 'Torchy' }, { callTool: async (name, args) => { calls.push([name, args]); return osm; } });
  assert.equal(result.fallback, false);
  assert.equal(result.locationSpecific, true);
  assert.equal(result.source, 'openstreetmap');
  assert.equal(result.restaurants[0].name, 'Torchy\'s Tacos');
  assert.equal(result.restaurants[0].distanceMiles, 0.4);
  assert.equal(calls[0][0], 'search_nearby_restaurants');
  assert.deepEqual(calls[0][1], { location: '78701', brand: 'Torchy', radius_miles: 3, limit: 25, include_cafes: true });
});

test('passes the chosen radius to the MCP server, capped at its 10 km limit, and caches per radius', async () => {
  const calls = [];
  const cache = new Map();
  const callTool = async (name, args) => { calls.push(args); return osm; };
  await searchRestaurants({ location: 'Austin, TX', radiusMiles: 1 }, { callTool, cache });
  await searchRestaurants({ location: 'Austin, TX', radiusMiles: 25 }, { callTool, cache });
  assert.deepEqual(calls.map(args => args.radius_miles), [1, 6]);
  assert.ok(cache.has(cacheKey({ location: 'Austin, TX', brand: '', radiusMiles: 1 })));
  assert.ok(cache.has(cacheKey({ location: 'Austin, TX', brand: '', radiusMiles: 6 })));
  assert.ok(!cache.has(cacheKey({ location: 'Austin, TX', brand: '' })));
});

for (const [label, callTool, reason] of [
  ['the MCP call throws', async () => { throw new Error('MCP server exited (code 1)'); }, /^error: MCP server exited/],
  ['the tool reports an error', async () => ({ error: 'overpass-api.de: no answer within 15 seconds' }), /^error: overpass/],
  ['the tool finds nothing', async () => ({ ...osm, restaurants: [] }), /^no_results$/],
  ['the response is malformed', async () => ({ hello: 'world' }), /^error: unexpected response$/],
  ['the response is empty', async () => null, /^error: empty response$/],
  ['the MCP call throws synchronously', () => { throw new Error('boom'); }, /^error: boom$/],
  ['MCP is not configured', undefined, /^mcp_not_configured$/]
]) {
  test(`falls back to the franchise list when ${label}`, async () => {
    const result = await searchRestaurants({ location: 'Austin, TX' }, { callTool });
    assert.equal(result.fallback, true);
    assert.equal(result.locationSpecific, false);
    assert.equal(result.source, 'fallback');
    assert.match(result.reason, reason);
    assert.ok(result.note.includes('not places confirmed near this location'));
    assert.equal(result.restaurants.length, FALLBACK_FRANCHISES.length);
  });
}

test('falls back quickly when the MCP server does not answer in time', async () => {
  const started = Date.now();
  const result = await searchRestaurants({ location: 'Austin, TX' }, { callTool: () => new Promise(() => {}), timeoutMs: 50 });
  assert.ok(Date.now() - started < 1000);
  assert.equal(result.fallback, true);
  assert.equal(result.reason, 'timeout');
  assert.ok(result.restaurants.length > 0);
});

test('uses the last good results for the same search before the franchise list', async () => {
  const cache = new Map();
  await searchRestaurants({ location: 'Austin, TX' }, { callTool: async () => osm, cache });
  assert.ok(cache.has(cacheKey({ location: ' austin, tx ', brand: '' })));
  const result = await searchRestaurants({ location: ' AUSTIN, TX ' }, { callTool: async () => { throw new Error('down'); }, cache });
  assert.equal(result.source, 'cache');
  assert.equal(result.fallback, true);
  assert.equal(result.locationSpecific, true);
  assert.equal(result.restaurants[0].name, 'Torchy\'s Tacos');
  assert.match(result.note, /saved results/);
  const other = await searchRestaurants({ location: 'Dallas, TX' }, { callTool: async () => { throw new Error('down'); }, cache });
  assert.equal(other.source, 'fallback');
});

test('never caches Google Places results', async () => {
  const cache = new Map();
  const result = await searchRestaurants({ location: 'Austin, TX' }, { callTool: async () => ({ ...osm, source: 'google_places' }), cache });
  assert.equal(result.source, 'google_places');
  assert.equal(cache.size, 0);
});

test('fallback filters by brand, and shows the full list when no brand matches', () => {
  assert.deepEqual(fallbackResult({ location: 'x', brand: 'pizza hut' }).restaurants.map(item => item.name), ['Pizza Hut']);
  assert.equal(fallbackResult({ location: 'x', brand: 'Nonexistent Diner' }).restaurants.length, FALLBACK_FRANCHISES.length);
});

test('a search without a location returns the franchise list instead of calling MCP', async () => {
  let called = false;
  const result = await searchRestaurants({ location: '  ' }, { callTool: async () => { called = true; return osm; } });
  assert.equal(called, false);
  assert.equal(result.reason, 'no_location');
  assert.ok(result.restaurants.length > 0);
});
