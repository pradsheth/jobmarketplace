import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeocoder, USER_AGENT } from '../geocode.js';

const fakeFetch = (results, calls = []) => async (url, options) => {
  calls.push({ url, options, at: Date.now() });
  const body = typeof results === 'function' ? results(url) : results;
  if (body instanceof Error) throw body;
  return { ok: true, status: 200, json: async () => body };
};

test('returns coordinates and identifies the app to Nominatim', async () => {
  const calls = [];
  const geocode = createGeocoder({ fetch: fakeFetch([{ lat: '30.2672', lon: '-97.7431', display_name: 'Austin, Texas' }], calls), minIntervalMs: 0 });
  assert.deepEqual(await geocode(' Austin, TX '), { lat: 30.2672, lon: -97.7431, displayName: 'Austin, Texas' });
  const url = new URL(calls[0].url);
  assert.equal(url.searchParams.get('q'), 'Austin, TX');
  assert.equal(url.searchParams.get('limit'), '1');
  assert.equal(calls[0].options.headers['User-Agent'], USER_AGENT);
});

test('caches results case- and space-insensitively, including places not found', async () => {
  const calls = [];
  const geocode = createGeocoder({ fetch: fakeFetch(url => url.includes('Nowhere') ? [] : [{ lat: '1', lon: '2' }], calls), minIntervalMs: 0 });
  await geocode('Austin, TX');
  await geocode('  austin,   tx ');
  assert.equal(await geocode('Nowhere'), null);
  assert.equal(await geocode('nowhere'), null);
  assert.equal(await geocode('   '), null);
  assert.equal(calls.length, 2);
});

test('spaces requests at least the minimum interval apart', async () => {
  const calls = [];
  const geocode = createGeocoder({ fetch: fakeFetch([{ lat: '1', lon: '2' }], calls), minIntervalMs: 150 });
  await Promise.all([geocode('a'), geocode('b'), geocode('c')]);
  assert.equal(calls.length, 3);
  for (let i = 1; i < calls.length; i++) assert.ok(calls[i].at - calls[i - 1].at >= 140, `gap ${calls[i].at - calls[i - 1].at}`);
});

test('rejects on a service failure without caching it', async () => {
  let fail = true;
  const geocode = createGeocoder({ fetch: fakeFetch(() => fail ? new Error('offline') : [{ lat: '1', lon: '2' }]), minIntervalMs: 0 });
  await assert.rejects(geocode('Austin'), /offline/);
  fail = false;
  assert.deepEqual(await geocode('Austin'), { lat: 1, lon: 2, displayName: 'Austin' });
});
