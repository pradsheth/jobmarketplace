// Turns a city, address, or ZIP code into coordinates for the distance search, using OpenStreetMap
// Nominatim. Used by server.js for /api/geocode. Follows the Nominatim usage policy:
// at most one request per second, an identifying User-Agent, and results cached.
// https://operations.osmfoundation.org/policies/nominatim/

export const NOMINATIM_URL = 'https://nominatim.openstreetmap.org/search';
export const USER_AGENT = 'NextHour-job-board/1.0 (+https://github.com/pradsheth/jobmarketplace)';

const normalize = value => String(value ?? '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');

/**
 * Make a geocoder. geocode(location) resolves to { lat, lon, displayName } or null when nothing
 * matches, and rejects when the lookup service fails or times out.
 * @param {{fetch?: Function, url?: string, timeoutMs?: number, minIntervalMs?: number, cacheSize?: number}} options
 */
export function createGeocoder({ fetch = globalThis.fetch, url = NOMINATIM_URL, timeoutMs = 8000, minIntervalMs = 1000, cacheSize = 500 } = {}) {
  const cache = new Map();
  let queue = Promise.resolve();
  let last = 0;
  const remember = (key, value) => {
    cache.delete(key);
    cache.set(key, value);
    if (cache.size > cacheSize) cache.delete(cache.keys().next().value);
    return value;
  };
  const lookup = async location => {
    const wait = last + minIntervalMs - Date.now();
    if (wait > 0) await new Promise(resolve => setTimeout(resolve, wait));
    const params = new URLSearchParams({ q: location, format: 'jsonv2', limit: '1' });
    try {
      const response = await fetch(`${url}?${params}`, {
        headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
        signal: AbortSignal.timeout(timeoutMs)
      });
      if (!response.ok) throw new Error(`geocoder returned HTTP ${response.status}`);
      const [top] = await response.json();
      const lat = Number(top?.lat);
      const lon = Number(top?.lon);
      return Number.isFinite(lat) && Number.isFinite(lon) ? { lat, lon, displayName: top.display_name || location } : null;
    } finally {
      last = Date.now();
    }
  };
  return function geocode(location) {
    const key = normalize(location);
    if (!key) return Promise.resolve(null);
    if (cache.has(key)) return Promise.resolve(cache.get(key));
    // One request at a time, so concurrent searches still respect the rate limit.
    const result = queue.then(() => cache.has(key) ? cache.get(key) : lookup(location.trim()).then(value => remember(key, value)));
    queue = result.catch(() => {});
    return result;
  };
}
