// Nearby restaurant search with a fallback, shared by the server (server.js) and the browser (app.js).
// Results come from the nearby-restaurants MCP server. If it fails, times out, or finds nothing,
// the search still returns results: the last good results for the same search (if cached), or a
// built-in list of well-known restaurant franchises that is NOT specific to the location.

export const FALLBACK_FRANCHISES = [
  { name: "McDonald's", type: 'fast_food', cuisine: 'burger', website: 'https://www.mcdonalds.com' },
  { name: 'Starbucks', type: 'cafe', cuisine: 'coffee', website: 'https://www.starbucks.com' },
  { name: 'Chick-fil-A', type: 'fast_food', cuisine: 'chicken', website: 'https://www.chick-fil-a.com' },
  { name: 'Taco Bell', type: 'fast_food', cuisine: 'mexican', website: 'https://www.tacobell.com' },
  { name: 'Wendy\'s', type: 'fast_food', cuisine: 'burger', website: 'https://www.wendys.com' },
  { name: 'Burger King', type: 'fast_food', cuisine: 'burger', website: 'https://www.bk.com' },
  { name: 'Subway', type: 'fast_food', cuisine: 'sandwich', website: 'https://www.subway.com' },
  { name: 'Dunkin\'', type: 'cafe', cuisine: 'coffee, donut', website: 'https://www.dunkindonuts.com' },
  { name: 'Chipotle', type: 'fast_food', cuisine: 'mexican', website: 'https://www.chipotle.com' },
  { name: 'Domino\'s', type: 'fast_food', cuisine: 'pizza', website: 'https://www.dominos.com' },
  { name: 'Pizza Hut', type: 'restaurant', cuisine: 'pizza', website: 'https://www.pizzahut.com' },
  { name: 'Panera Bread', type: 'fast_food', cuisine: 'sandwich', website: 'https://www.panerabread.com' },
  { name: 'Sonic Drive-In', type: 'fast_food', cuisine: 'burger', website: 'https://www.sonicdrivein.com' },
  { name: 'KFC', type: 'fast_food', cuisine: 'chicken', website: 'https://www.kfc.com' },
  { name: 'Popeyes', type: 'fast_food', cuisine: 'chicken', website: 'https://www.popeyes.com' },
  { name: 'Jack in the Box', type: 'fast_food', cuisine: 'burger', website: 'https://www.jackinthebox.com' },
  { name: 'Arby\'s', type: 'fast_food', cuisine: 'sandwich', website: 'https://www.arbys.com' },
  { name: 'Panda Express', type: 'fast_food', cuisine: 'chinese', website: 'https://www.pandaexpress.com' },
  { name: 'Whataburger', type: 'fast_food', cuisine: 'burger', website: 'https://whataburger.com' },
  { name: 'Applebee\'s', type: 'restaurant', cuisine: 'american', website: 'https://www.applebees.com' },
  { name: 'Olive Garden', type: 'restaurant', cuisine: 'italian', website: 'https://www.olivegarden.com' },
  { name: 'Chili\'s', type: 'restaurant', cuisine: 'american', website: 'https://www.chilis.com' },
  { name: 'IHOP', type: 'restaurant', cuisine: 'breakfast', website: 'https://www.ihop.com' },
  { name: 'Denny\'s', type: 'restaurant', cuisine: 'american', website: 'https://www.dennys.com' },
  { name: 'Dairy Queen', type: 'fast_food', cuisine: 'burger, ice cream', website: 'https://www.dairyqueen.com' }
];

export const FALLBACK_NOTE = 'Live map search is unavailable right now, so these are well-known restaurant franchises, not places confirmed near this location. Check the employer’s site for a nearby store.';
export const CACHE_NOTE = 'Live map search is unavailable right now, so these are saved results from an earlier search for this location and may be out of date.';

const normalize = value => String(value ?? '').trim().toLocaleLowerCase();
export const MAX_RADIUS_MILES = 6; // the MCP server searches at most 10 km
export const DEFAULT_RADIUS_MILES = 3;
const clampRadius = miles => Number.isFinite(miles) && miles > 0 ? Math.min(miles, MAX_RADIUS_MILES) : DEFAULT_RADIUS_MILES;
export const cacheKey = ({ location, brand, radiusMiles }) => `${normalize(location)}|${normalize(brand)}|${clampRadius(radiusMiles)}`;

function withTimeout(promise, ms) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms); })
  ]).finally(() => clearTimeout(timer));
}

const toPlace = place => ({
  name: place.name,
  brand: place.brand ?? null,
  type: place.type ?? null,
  cuisine: place.cuisine ?? null,
  address: place.address ?? null,
  distanceMiles: typeof place.distance_miles === 'number' ? place.distance_miles : null,
  website: place.website ?? null,
  phone: place.phone ?? null,
  mapUrl: place.osm_url ?? place.google_maps_url ?? place.maps_url ?? null
});

export function fallbackResult({ location = '', brand = '' } = {}, reason = 'unavailable') {
  const query = normalize(brand);
  const matches = FALLBACK_FRANCHISES.filter(item => !query || normalize(item.name).includes(query));
  return {
    source: 'fallback',
    fallback: true,
    locationSpecific: false,
    reason,
    note: FALLBACK_NOTE,
    location,
    // If a brand filter matches nothing in the list, show the full list rather than an empty page.
    restaurants: (matches.length ? matches : FALLBACK_FRANCHISES).map(item => ({ ...toPlace(item), brand: item.name }))
  };
}

/**
 * Search nearby restaurants. Never throws; always returns at least one restaurant.
 * @param {{location: string, brand?: string, radiusMiles?: number, limit?: number}} query
 *   radiusMiles defaults to 3 and is capped at 6 (the MCP server's 10 km limit).
 * @param {{callTool?: Function, timeoutMs?: number, cache?: Map, log?: Function}} options
 *   callTool(name, args) calls the MCP server; leave it out to use the fallback only.
 */
export async function searchRestaurants(query, { callTool, timeoutMs = 8000, cache, log = () => {} } = {}) {
  const location = String(query?.location ?? '').trim();
  const brand = String(query?.brand ?? '').trim();
  const radiusMiles = clampRadius(Number(query?.radiusMiles));
  if (!location) return fallbackResult({ location, brand }, 'no_location');
  const fail = reason => {
    log(`nearby restaurants: using fallback (${reason})`);
    const cached = cache?.get(cacheKey({ location, brand, radiusMiles }));
    if (cached) return { ...cached, source: 'cache', fallback: true, reason, note: CACHE_NOTE };
    return fallbackResult({ location, brand }, reason);
  };
  if (!callTool) return fail('mcp_not_configured');
  let data;
  try {
    data = await withTimeout(Promise.resolve().then(() => callTool('search_nearby_restaurants', {
      location,
      ...(brand ? { brand } : {}),
      radius_miles: radiusMiles,
      limit: query.limit ?? 25,
      include_cafes: true
    })), timeoutMs);
  } catch (error) {
    return fail(/timed out/i.test(error?.message) ? 'timeout' : `error: ${error?.message ?? error}`);
  }
  if (!data || typeof data !== 'object') return fail('error: empty response');
  if (data.error) return fail(`error: ${data.error}`);
  if (!Array.isArray(data.restaurants)) return fail('error: unexpected response');
  const restaurants = data.restaurants.filter(place => place?.name).map(toPlace);
  if (!restaurants.length) return fail('no_results');
  const result = {
    source: data.source ?? 'openstreetmap',
    fallback: false,
    locationSpecific: true,
    location,
    radiusMiles,
    origin: data.origin?.display_name ?? null,
    originPoint: Number.isFinite(data.origin?.latitude) && Number.isFinite(data.origin?.longitude) ? { lat: data.origin.latitude, lon: data.origin.longitude } : null,
    attribution: data.attribution ?? null,
    restaurants
  };
  // Google Places terms do not allow storing results, so only OpenStreetMap results are cached.
  if (cache && result.source === 'openstreetmap') {
    cache.set(cacheKey({ location, brand, radiusMiles }), { ...result, cachedAt: new Date().toISOString() });
  }
  return result;
}
