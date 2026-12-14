import test from 'node:test';
import assert from 'node:assert/strict';
import { findPositions, isBlockedAddress, parsePositions, refuseUrl } from '../careers-import.js';

test('private, loopback and internal addresses are blocked', () => {
  for (const address of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '::1', '::', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'not an ip'])
    assert.equal(isBlockedAddress(address), true, address);
  for (const address of ['8.8.8.8', '172.32.0.1', '93.184.216.34', '2606:4700:4700::1111']) assert.equal(isBlockedAddress(address), false, address);
});

test('only plain public https links are accepted', () => {
  assert.equal(refuseUrl('https://joes.example/careers'), null);
  for (const link of ['http://joes.example/careers', 'ftp://joes.example', 'https://user:pw@joes.example/', 'https://joes.example:8443/', 'https://localhost/', 'https://intranet/', 'https://127.0.0.1/', 'https://[::1]/', 'https://printer.local/', 'careers', ''])
    assert.ok(refuseUrl(link), link);
});

test('reads schema.org job postings, including nested graphs, with place and pay', () => {
  const html = `<html><script type="application/ld+json">${JSON.stringify({ '@graph': [{ '@type': 'JobPosting', title: 'Line cook', url: '/jobs/1', jobLocation: { address: { streetAddress: '1 Main St', addressLocality: 'Austin', addressRegion: 'TX' } }, baseSalary: { value: { minValue: 16, maxValue: 19, unitText: 'HOUR' } } }, { '@type': 'Organization' }] })}</script>
    <script type="application/ld+json">{ broken</script>
    <script type="application/ld+json">[{"@type":"JobPosting","title":"Dishwasher &amp; prep"},{"@type":"JobPosting","title":"line cook"}]</script></html>`;
  assert.deepEqual(parsePositions(html, 'https://joes.example/careers'), [
    { title: 'Line cook', location: '1 Main St, Austin, TX', pay: '$16-19/hour', url: 'https://joes.example/jobs/1' },
    { title: 'Dishwasher & prep', location: '', pay: '', url: 'https://joes.example/careers' }
  ]);
});

test('falls back to links that look like jobs and skips generic ones', () => {
  const html = '<a href="/careers">Careers</a><a href="/jobs/barista">Barista</a><a href="/jobs/cashier"><span>Cashier</span></a><a href="/about">About us</a><a href="javascript:x()">Open jobs</a><a href="/jobs/apply">Apply now</a>';
  assert.deepEqual(parsePositions(html, 'https://joes.example/careers').map(item => item.title), ['Barista', 'Cashier']);
});

test('findPositions uses the fetched page and stops at the limit', async () => {
  const links = Array.from({ length: 40 }, (_, index) => `<a href="/jobs/${index}">Role number ${index}</a>`).join('');
  const found = await findPositions('https://joes.example/careers', { fetchPage: async url => ({ url, html: links }) });
  assert.equal(found.length, 25);
});
