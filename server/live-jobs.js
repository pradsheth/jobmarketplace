// Live job search: openings that nearby restaurants and cafes posted on their own websites in the
// last few days. Used by server.js for /api/jobs/live, which streams the events below to the page.
//
// 1. Find nearby restaurants and cafes with the nearby-restaurants MCP server (search_nearby_restaurants).
// 2. Ask the same MCP server for each business's recent postings (find_job_postings), a few at a
//    time, nearest first, at most MAX_BUSINESSES businesses, within the time limit. The limit starts
//    once the businesses are known, so a slow map lookup still leaves time to read their sites.
// 3. If the MCP server doesn't work (not configured, fails, or can't read any business), search the
//    web instead with the Brave Search API, limited to pages from the last few days.
//
// searchLiveJobs is an async generator of events:
//   { type: 'businesses', source, businesses: [...], restaurants: <searchRestaurants result> }
//   { type: 'jobs', source: 'employer_site' | 'web_search', business, jobs: [...] }
//   { type: 'done', source, checked, total, jobs, timedOut, note }
import { searchRestaurants } from '../restaurants.js';

export const MAX_BUSINESSES = 15;
export const TIME_LIMIT_MS = 20000;
export const CACHE_MS = 60 * 60 * 1000;
export const MAX_AGE_DAYS = 3;
export const CONCURRENCY = 4;
export const BRAVE_URL = 'https://api.search.brave.com/res/v1/web/search';

const DAY_MS = 24 * 60 * 60 * 1000;
const hostOf = url => { try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch { return null; } };
const isoDay = date => date.toISOString().slice(0, 10);

/** Bounded in-memory cache with an expiry per entry. */
export class TtlCache {
  constructor({ max = 500, ttlMs = CACHE_MS, now = Date.now } = {}) { Object.assign(this, { max, ttlMs, now, map: new Map() }); }
  get(key) {
    const entry = this.map.get(key);
    if (!entry) return undefined;
    if (entry.expires <= this.now()) { this.map.delete(key); return undefined; }
    return entry.value;
  }
  set(key, value) {
    this.map.delete(key);
    this.map.set(key, { value, expires: this.now() + this.ttlMs });
    if (this.map.size > this.max) this.map.delete(this.map.keys().next().value);
  }
}

/** Nearby businesses with a website, nearest first, one per website (a chain's shared site is read once). */
export function pickBusinesses(restaurants, max = MAX_BUSINESSES) {
  const seen = new Set();
  const picked = [];
  for (const place of restaurants) {
    const host = hostOf(place.website);
    if (!host || seen.has(host)) continue;
    seen.add(host);
    picked.push({ name: place.brand || place.name, website: place.website, address: place.address, distanceMiles: place.distanceMiles });
    if (picked.length >= max) break;
  }
  return picked;
}

const placeText = loc => [loc.street, loc.city, loc.region, loc.postcode].filter(Boolean).join(', ');

function toJob(posting, business) {
  const loc = posting.locations?.find(item => item.latitude != null) || posting.locations?.[0] || null;
  return {
    source: 'employer_site',
    title: posting.title,
    employer: posting.employer || business.name,
    location: (loc && placeText(loc)) || business.address || '',
    lat: loc?.latitude ?? null,
    lon: loc?.longitude ?? null,
    datePosted: posting.date_posted,
    employmentType: posting.employment_type || null,
    pay: posting.pay || null,
    url: posting.url,
    businessWebsite: business.website
  };
}

/** Run promise-returning tasks with limited concurrency, yielding each result as it finishes. */
async function* pool(items, limit, task) {
  const running = new Map();
  let next = 0;
  const launch = () => {
    const index = next++;
    running.set(index, task(items[index]).then(value => ({ index, value }), error => ({ index, error })));
  };
  while (next < items.length && running.size < limit) launch();
  while (running.size) {
    const done = await Promise.race(running.values());
    running.delete(done.index);
    if (next < items.length) launch();
    yield { item: items[done.index], ...done };
  }
}

/**
 * Web search fallback with the Brave Search API: pages from the last maxAgeDays days about
 * restaurant and cafe jobs near the location. Returns jobs labeled as web search results.
 */
export async function braveJobSearch({ location }, { apiKey, fetch = globalThis.fetch, now = Date.now, timeoutMs = 8000, maxAgeDays = MAX_AGE_DAYS } = {}) {
  const today = new Date(now());
  const from = new Date(today.getTime() - maxAgeDays * DAY_MS);
  const params = new URLSearchParams({
    q: `restaurant OR cafe hiring jobs near ${location}`,
    count: '20',
    freshness: `${isoDay(from)}to${isoDay(today)}`,
    country: 'us',
    safesearch: 'strict'
  });
  const response = await fetch(`${BRAVE_URL}?${params}`, {
    headers: { Accept: 'application/json', 'X-Subscription-Token': apiKey },
    signal: AbortSignal.timeout(timeoutMs)
  });
  if (!response.ok) throw new Error(`Brave Search returned HTTP ${response.status}`);
  const data = await response.json();
  const oldest = isoDay(from);
  return (data?.web?.results || []).filter(item => item?.url && item?.title).map(item => {
    const posted = typeof item.page_age === 'string' ? item.page_age.slice(0, 10) : null;
    return {
      source: 'web_search',
      title: item.title.replace(/<[^>]+>/g, ''),
      employer: item.profile?.name || item.meta_url?.hostname || hostOf(item.url) || '',
      location: '',
      lat: null,
      lon: null,
      datePosted: posted,
      employmentType: null,
      pay: null,
      summary: (item.description || '').replace(/<[^>]+>/g, '').slice(0, 240),
      url: item.url
    };
  }).filter(job => !job.datePosted || job.datePosted >= oldest);
}

/**
 * @param {{location: string, radiusMiles?: number|null}} query
 * @param {{callTool?: Function, braveApiKey?: string, fetch?: Function, cache?: TtlCache, restaurantCache?: Map,
 *          timeoutMs?: number, restaurantTimeoutMs?: number, now?: Function, log?: Function}} options
 */
export async function* searchLiveJobs(query, options = {}) {
  const { callTool, braveApiKey, fetch, cache, restaurantCache, now = Date.now, log = () => {} } = options;
  const location = String(query?.location ?? '').trim();
  const radiusMiles = Number(query?.radiusMiles) > 0 ? Number(query.radiusMiles) : 50;
  const timeLimit = options.timeoutMs ?? TIME_LIMIT_MS;
  let started = now();
  const remaining = () => timeLimit - (now() - started);
  if (!location) { yield { type: 'done', source: 'none', checked: 0, total: 0, jobs: 0, timedOut: false, note: 'Enter a location.' }; return; }

  const restaurants = await searchRestaurants({ location, radiusMiles }, {
    callTool, cache: restaurantCache, log, timeoutMs: options.restaurantTimeoutMs ?? 8000
  });
  // The last good map results for this search (source 'cache') are real nearby businesses, so
  // their sites are still read when the map service is slow. Only the franchise list is skipped.
  const mapWorked = !restaurants.fallback || restaurants.source === 'cache';
  const businesses = mapWorked ? pickBusinesses(restaurants.restaurants) : [];
  yield { type: 'businesses', source: mapWorked ? 'mcp' : 'fallback', businesses, restaurants };
  started = now();

  let checked = 0;
  let worked = 0;
  let found = 0;
  let timedOut = false;
  if (callTool && businesses.length) {
    const origin = restaurants.originPoint;
    const task = async business => {
      const key = `${hostOf(business.website)}|${origin ? `${origin.lat.toFixed(2)},${origin.lon.toFixed(2)}` : location.toLowerCase()}|${radiusMiles}`;
      const cached = cache?.get(key);
      if (cached) return cached;
      const budget = Math.max(1, Math.min(15, Math.floor((remaining() - 1500) / 1000)));
      if (remaining() < 2500) throw Object.assign(new Error('out of time'), { outOfTime: true });
      const result = await callTool('find_job_postings', {
        website: business.website,
        business_name: business.name,
        ...(origin ? { latitude: origin.lat, longitude: origin.lon } : {}),
        radius_miles: radiusMiles,
        max_age_days: MAX_AGE_DAYS,
        time_budget_seconds: budget
      }, (budget + 4) * 1000);
      if (!result || result.error || !Array.isArray(result.postings)) throw new Error(result?.error || 'unexpected response');
      cache?.set(key, result);
      return result;
    };
    for await (const { item: business, value, error } of pool(businesses, CONCURRENCY, task)) {
      if (error) {
        if (error.outOfTime) timedOut = true;
        else log(`live jobs: ${business.website}: ${error.message}`);
        continue;
      }
      checked++;
      worked++;
      const jobs = value.postings.map(posting => toJob(posting, business));
      found += jobs.length;
      if (value.out_of_time) timedOut = true;
      if (jobs.length) yield { type: 'jobs', source: 'employer_site', business, jobs };
    }
  }

  const mcpWorked = worked > 0;
  if (!mcpWorked || found === 0) {
    const reason = !callTool ? 'the map service is not set up' : !mapWorked ? 'the map service is unavailable'
      : !businesses.length ? 'no nearby businesses list a website' : !mcpWorked ? 'employer websites could not be read' : 'no recent postings were found on employer websites';
    if (!braveApiKey) {
      yield { type: 'done', source: mcpWorked ? 'employer_site' : 'none', checked, total: businesses.length, jobs: found, timedOut,
        note: mcpWorked ? 'Web search, which looks further when employer websites list nothing, is not set up.' : `Live search is unavailable because ${reason}, and web search is not set up.` };
      return;
    }
    try {
      const jobs = await braveJobSearch({ location }, { apiKey: braveApiKey, fetch, now, timeoutMs: Math.max(1000, Math.min(8000, remaining())) });
      if (jobs.length) yield { type: 'jobs', source: 'web_search', business: null, jobs };
      yield { type: 'done', source: 'web_search', checked, total: businesses.length, jobs: found + jobs.length, timedOut,
        note: `Showing web search results because ${reason}. Check each page for the details.` };
    } catch (error) {
      log(`live jobs: web search failed: ${error.message}`);
      yield { type: 'done', source: mcpWorked ? 'employer_site' : 'none', checked, total: businesses.length, jobs: found, timedOut,
        note: mcpWorked ? null : `Live search is unavailable right now because ${reason}, and web search failed.` };
    }
    return;
  }
  yield { type: 'done', source: 'employer_site', checked, total: businesses.length, jobs: found, timedOut, note: null };
}
