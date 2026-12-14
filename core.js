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

/**
 * Listings employers posted on NextHour, as copies with distanceMiles set when both the search origin and the
 * listing's coordinates are known. With a radius, listings with known coordinates must be within it. Nearest
 * first when distances are known, then most recently updated.
 */
export function rankJobs(listings, { origin = null, radiusMiles = null } = {}) {
  return listings
    .map(job => ({ ...job, distanceMiles: origin && Number.isFinite(job.lat) && Number.isFinite(job.lon) ? distanceMiles(origin, job) : null }))
    .filter(job => job.distanceMiles == null || !radiusMiles || job.distanceMiles <= radiusMiles)
    .sort((a, b) => (a.distanceMiles ?? Infinity) - (b.distanceMiles ?? Infinity) || (b.datePosted || '').localeCompare(a.datePosted || ''));
}

/** Great-circle distance in miles between two { lat, lon } points. */
export function distanceMiles(a, b) {
  const rad = degrees => degrees * Math.PI / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_MILES * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function safeUrl(value) {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}
