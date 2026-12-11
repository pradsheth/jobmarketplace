const EARTH_RADIUS_MILES = 3958.8;
export const RADIUS_OPTIONS = [1, 3, 5, 10, 25, 50];
export const MAX_SAVED_AGE_DAYS = 30;

/** Today's date as YYYY-MM-DD in local time. */
export function localToday(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** A YYYY-MM-DD date moved by a number of days. */
export function addDays(day, days) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** Whole days from a YYYY-MM-DD date to today, or null for a missing or invalid date. */
export function daysAgo(day, today = localToday()) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(day || '')) return null;
  return Math.max(0, Math.round((Date.parse(`${today}T12:00:00Z`) - Date.parse(`${day.slice(0, 10)}T12:00:00Z`)) / 86400000));
}

/** "today", "yesterday" or "N days ago". */
export function ageText(days) {
  return days == null ? 'date unknown' : days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
}

const normalizeName = value => String(value ?? '').toLocaleLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const sameJobKey = job => `${normalizeName(job.employer)}|${normalizeName(job.title)}`;
const STREET_WORDS = new Set(['street', 'avenue', 'road', 'drive', 'boulevard', 'lane', 'suite', 'highway', 'north', 'south', 'east', 'west']);
const placeWords = location => new Set(normalizeName(location).split(' ').filter(word => /^\d{5}$/.test(word) || word.length >= 4 && /^\p{L}+$/u.test(word) && !STREET_WORDS.has(word)));
const samePlace = (a, b) => {
  if (!a || !b) return true;
  const words = placeWords(b);
  return [...placeWords(a)].some(word => words.has(word));
};

/**
 * Live and employer-posted listings (within the radius when their coordinates are known) plus saved jobs, without
 * duplicates. A saved job with the same employer and title as a live posting, in the same place
 * or where either doesn't say, is dropped in favor of the live posting. Nearest first when distances
 * are known, then newest. An employer-posted listing that matches a live posting from the employer's
 * website is dropped in favor of the live one.
 */
export function mergeJobs(saved, live, { origin = null, radiusMiles = null } = {}) {
  const liveJobs = live.map(job => ({ ...job, distanceMiles: origin && Number.isFinite(job.lat) && Number.isFinite(job.lon) ? distanceMiles(origin, job) : null }))
    .filter(job => job.distanceMiles == null || !radiusMiles || job.distanceMiles <= radiusMiles);
  const seenLive = new Set();
  const uniqueLive = liveJobs.filter(job => {
    const key = job.url || `${sameJobKey(job)}|${normalizeName(job.location)}`;
    if (seenLive.has(key)) return false;
    seenLive.add(key);
    return true;
  });
  // A listing an employer posted here and the same opening read live from their website: keep the live one.
  const fromSites = uniqueLive.filter(job => job.source === 'employer_site');
  const deduped = uniqueLive.filter(job => job.source !== 'employer_posted' ||
    !fromSites.some(live => sameJobKey(live) === sameJobKey(job) && samePlace(live.location, job.location)));
  const duplicate = savedJob => deduped.some(job => sameJobKey(job) === sameJobKey(savedJob) && samePlace(job.location, savedJob.location));
  const date = job => job.datePosted || job.checked || '';
  return [...deduped, ...saved.filter(job => !duplicate(job))]
    .sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity) || date(b).localeCompare(date(a)));
}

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
 * Open saved jobs matching a search, as copies with distanceMiles set when it is known.
 * Jobs last checked more than MAX_SAVED_AGE_DAYS ago are left out.
 * With an origin ({ lat, lon }) and a radius, jobs with known coordinates must be within the radius
 * (nearest first); jobs whose location could not be looked up fall back to matching the location text.
 * Without an origin (no search yet, or the location lookup failed), jobs match the location text.
 */
export function filterJobs(jobs, { location = '', origin = null, radiusMiles = null, today = localToday() } = {}) {
  const query = location.trim().toLocaleLowerCase();
  const textMatch = job => job.location.toLocaleLowerCase().includes(query);
  const oldest = addDays(today, -MAX_SAVED_AGE_DAYS);
  const open = jobs.filter(job => !job.complete && job.checked >= oldest);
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
