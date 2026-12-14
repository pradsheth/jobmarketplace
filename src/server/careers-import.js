// Reads the open positions from an employer's own careers page, so they can be brought in as drafts
// instead of retyped. Employer accounts only. The page is fetched from the server, so the fetch is
// locked down: https on port 443 only, no embedded passwords, a few redirects that are each checked again,
// and addresses that point at private or internal networks are refused at connect time (so a DNS
// answer cannot swap in an internal address after the check). Nothing is stored from the page except
// the position titles, places and pay the employer then chooses to import.
import dns from 'node:dns';
import https from 'node:https';
import net from 'node:net';

export const MAX_PAGE_BYTES = 1_500_000;
export const MAX_POSITIONS = 25;
const MAX_REDIRECTS = 3;
const TIMEOUT_MS = 6000;

const v4Blocked = ([a, b]) => a === 0 || a === 10 || a === 127 || a >= 224 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
  (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19));

/** True for loopback, private, link-local, multicast and other addresses that must never be fetched. */
export function isBlockedAddress(address) {
  const kind = net.isIP(address);
  if (kind === 4) return v4Blocked(address.split('.').map(Number));
  if (kind !== 6) return true;
  const text = address.toLowerCase();
  const mapped = text.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return v4Blocked(mapped[1].split('.').map(Number));
  const hex = text.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) { const high = parseInt(hex[1], 16), low = parseInt(hex[2], 16); return v4Blocked([high >> 8, high & 255, low >> 8, low & 255]); }
  return text === '::' || text === '::1' || /^f[cd]/.test(text) || /^fe[89ab]/.test(text) || text.startsWith('ff');
}

/** Why a careers page link cannot be used, or null when it can. */
export function refuseUrl(value) {
  let url;
  try { url = new URL(value); } catch { return 'Enter the full link to your careers page, starting with https://.'; }
  if (url.protocol !== 'https:') return 'Use an https link.';
  if (url.username || url.password) return 'Remove the username and password from the link.';
  if (url.port && url.port !== '443') return 'Use a normal https link without a port.';
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host) && isBlockedAddress(host)) return 'That address is not allowed.';
  if (!net.isIP(host) && (!host.includes('.') || host.endsWith('.local') || host.endsWith('.internal'))) return 'Enter your public careers page link.';
  return null;
}

function safeLookup(hostname, options, callback) {
  dns.lookup(hostname, { all: true }, (error, addresses) => {
    if (error) return callback(error);
    if (!addresses.length || addresses.some(item => isBlockedAddress(item.address))) return callback(new Error('That address is not allowed.'));
    return options?.all ? callback(null, addresses) : callback(null, addresses[0].address, addresses[0].family);
  });
}

/** Fetches a page over https with the limits above. Resolves to { url, html }. */
export async function fetchPage(value, { redirects = MAX_REDIRECTS, request = https.request } = {}) {
  const refusal = refuseUrl(value);
  if (refusal) throw new Error(refusal);
  const url = new URL(value);
  return new Promise((resolve, reject) => {
    const req = request(url, { method: 'GET', lookup: safeLookup, timeout: TIMEOUT_MS, headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'NextHour careers import', 'Accept-Encoding': 'identity' } }, res => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location) {
        res.resume();
        if (redirects <= 0) return reject(new Error('The page redirected too many times.'));
        let next;
        try { next = new URL(res.headers.location, url).href; } catch { return reject(new Error('The page redirected somewhere invalid.')); }
        return fetchPage(next, { redirects: redirects - 1, request }).then(resolve, reject);
      }
      if (res.statusCode !== 200) { res.resume(); return reject(new Error(`The page answered with status ${res.statusCode}.`)); }
      if (!/html|xml/i.test(res.headers['content-type'] || '')) { res.resume(); return reject(new Error('That link is not a web page.')); }
      const chunks = [];
      let size = 0;
      res.on('data', chunk => {
        size += chunk.length;
        if (size > MAX_PAGE_BYTES) { req.destroy(new Error('The page is too large to read.')); return; }
        chunks.push(chunk);
      });
      res.on('end', () => resolve({ url: url.href, html: Buffer.concat(chunks).toString('utf8') }));
      res.on('error', reject);
    });
    req.on('timeout', () => req.destroy(new Error('The page took too long to answer.')));
    req.on('error', reject);
    req.end();
  });
}

const decode = text => text.replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();

function* jobPostings(node) {
  if (Array.isArray(node)) { for (const item of node) yield* jobPostings(item); return; }
  if (!node || typeof node !== 'object') return;
  const type = [].concat(node['@type'] || []);
  if (type.includes('JobPosting')) yield node;
  for (const key of ['@graph', 'itemListElement', 'item']) if (node[key]) yield* jobPostings(node[key]);
}

function placeOf(posting) {
  const where = [].concat(posting.jobLocation || [])[0];
  const address = where?.address;
  if (typeof address === 'string') return address;
  return [address?.streetAddress, address?.addressLocality, address?.addressRegion, address?.postalCode].filter(Boolean).join(', ');
}
function payOf(posting) {
  const salary = posting.baseSalary?.value ?? posting.baseSalary;
  if (!salary || typeof salary !== 'object') return '';
  const unit = { HOUR: 'hour', DAY: 'day', WEEK: 'week', MONTH: 'month', YEAR: 'year' }[String(salary.unitText || '').toUpperCase()] || '';
  const low = salary.minValue ?? salary.value, high = salary.maxValue;
  if (!Number.isFinite(Number(low))) return '';
  return `$${low}${high && high !== low ? `-${high}` : ''}${unit ? `/${unit}` : ''}`;
}

const GENERIC = /^(apply|apply now|jobs?|careers?|home|learn more|view all|view all jobs|see all jobs|open positions|join us|join our team|read more|search jobs|sign in|log in|menu)$/i;
const JOB_LINK = /(job|career|position|opening|apply|vacanc)/i;

/** The open positions found in a careers page: schema.org JobPosting data first, else links that look like jobs. */
export function parsePositions(html, pageUrl) {
  const found = [];
  const seen = new Set();
  const add = position => {
    const title = position.title.replace(/\s+/g, ' ').trim().slice(0, 100);
    const key = title.toLowerCase();
    if (!title || seen.has(key) || found.length >= MAX_POSITIONS) return;
    seen.add(key);
    found.push({ ...position, title });
  };
  for (const match of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data;
    try { data = JSON.parse(match[1]); } catch { continue; }
    for (const posting of jobPostings(data)) {
      if (typeof posting.title !== 'string') continue;
      let url = '';
      try { url = new URL(posting.url || pageUrl, pageUrl).href; } catch { /* leave it blank */ }
      add({ title: decode(posting.title), location: placeOf(posting).slice(0, 160), pay: payOf(posting).slice(0, 100), url: url.slice(0, 300) });
    }
  }
  if (!found.length) {
    for (const match of html.matchAll(/<a\b[^>]*href=["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
      const title = decode(match[2]);
      if (title.length < 3 || title.length > 60 || GENERIC.test(title) || !JOB_LINK.test(match[1])) continue;
      let url = '';
      try { url = new URL(match[1], pageUrl); } catch { continue; }
      if (!['http:', 'https:'].includes(url.protocol)) continue;
      add({ title, location: '', pay: '', url: url.href.slice(0, 300) });
    }
  }
  return found;
}

export async function findPositions(link, { fetchPage: get = fetchPage } = {}) {
  const page = await get(link);
  return parsePositions(page.html, page.url);
}
