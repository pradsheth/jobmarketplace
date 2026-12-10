const EARTH_RADIUS_MILES = 3958.8;
export const RADIUS_OPTIONS = [1, 3, 5, 10, 25, 50];

/** Great-circle distance in miles between two { lat, lon } points. */
export function distanceMiles(a, b) {
  const rad = degrees => degrees * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The saved coordinates for a job, if they were looked up for its current location text. */
export function jobCoords(job) {
  const geo = job.geo;
  return geo && !geo.failed && geo.query === job.location && Number.isFinite(geo.lat) && Number.isFinite(geo.lon) ? geo : null;
}

/**
 * Open jobs matching a search, as copies with distanceMiles set when it is known.
 * With an origin ({ lat, lon }) and a radius, jobs with known coordinates must be within the radius
 * (nearest first); jobs whose location could not be looked up fall back to matching the location text.
 * Without an origin (no search yet, or the location lookup failed), jobs match the location text.
 */
export function filterJobs(jobs, { location = '', origin = null, radiusMiles = null } = {}) {
  const query = location.trim().toLocaleLowerCase();
  const textMatch = job => job.location.toLocaleLowerCase().includes(query);
  const open = jobs.filter(job => !job.complete);
  if (!query || !origin) {
    return open.filter(textMatch).map(job => ({ ...job, distanceMiles: null }))
      .sort((a, b) => b.checked.localeCompare(a.checked));
  }
  return open.map(job => {
    const coords = jobCoords(job);
    return { ...job, distanceMiles: coords ? distanceMiles(origin, coords) : null };
  }).filter(job => job.distanceMiles == null ? textMatch(job) : !radiusMiles || job.distanceMiles <= radiusMiles)
    .sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity) || b.checked.localeCompare(a.checked));
}

export function leaderboard(applications, jobs) {
  const groups = new Map();
  for (const app of applications) {
    const job = jobs.find(item => item.id === app.jobId);
    if (!job || app.status !== 'Hired' || !Number.isInteger(app.rating) || app.rating < 1 || app.rating > 5) continue;
    const key = job.employer.trim().toLocaleLowerCase();
    const group = groups.get(key) || { employer: job.employer, total: 0, count: 0 };
    group.total += app.rating;
    group.count++;
    groups.set(key, group);
  }
  return [...groups.values()].map(group => ({ ...group, average: group.total / group.count }))
    .sort((a, b) => b.average - a.average || b.count - a.count || a.employer.localeCompare(b.employer));
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
