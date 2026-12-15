// Finds job seekers whose profiles fit a listing, including people who have not applied or shown interest.
// Ranking is the same rank() the pipeline uses (see src/shared/hiring.js), so a match % means the same thing everywhere.
// Employers get first name and last initial, a distance in miles and the profile answers that matter for hiring.
// They never get a worker's email, phone or home address.
import { distanceMiles } from '../../shared/core.js';
import { byMatch, firstNameAndInitial, isMatch, publicProfile, rank } from '../../shared/hiring.js';
import { emptyJobProfile, readyToApply, score } from '../../shared/job-profile.js';

const HIDDEN_STAGES = ['hired', 'declined'];
const TOP_MATCHES = 5;

export function createMatcher({ auth, store, geocode = null, log = () => {}, today }) {
  const places = new Map();

  /** Where a worker is: the spot saved with any of their applications, else a lookup of their location (kept for next time). */
  async function whereIs(worker, applications) {
    const known = applications.find(item => item.workerId === worker.id && item.geo)?.geo;
    if (known) return known;
    const location = worker.profile?.location;
    if (!geocode || !location) return null;
    const key = `${worker.id}|${location}`;
    if (places.has(key)) return places.get(key);
    try {
      const place = await geocode(location);
      const geo = place ? { lat: place.lat, lon: place.lon } : null;
      if (geo) places.set(key, geo);
      return geo;
    } catch (error) {
      log(`matching: could not look up a worker location: ${error.message}`);
      return null;
    }
  }

  /** Everything the matcher needs once, so a dashboard can match many listings without reloading it. */
  async function load() {
    const workers = (await auth.store.listUsers(user => user.role === 'worker'))
      .filter(user => user.jobProfile && readyToApply(user.jobProfile, user.profile || {}));
    const applications = await store.list();
    const geos = new Map(await Promise.all(workers.map(async worker => [worker.id, await whereIs(worker, applications)])));
    return { workers, applications, geos };
  }

  /** The workers who meet every must-have for one listing, best first. `strong` is true above the match cut-off. Each has `stage` null when they have not interacted with it yet. */
  function forListing(listing, { workers, applications, geos }) {
    const matches = [];
    for (const worker of workers) {
      const existing = applications.find(item => item.listingId === listing.id && item.workerId === worker.id);
      if (existing && HIDDEN_STAGES.includes(existing.stage)) continue;
      const jobProfile = worker.jobProfile || emptyJobProfile();
      const geo = geos.get(worker.id);
      const miles = listing.geo && geo ? distanceMiles(listing.geo, geo) : null;
      const readiness = score(jobProfile, worker.profile || {});
      const ranking = rank({ jobProfile, hiring: listing.hiring, miles, answers: existing?.answers || {}, readiness, today: today() });
      if (!ranking.fit) continue;
      matches.push({
        candidateId: worker.id, applicationId: existing?.id || null, stage: existing?.stage || null, name: firstNameAndInitial(worker.profile?.fullName),
        strong: isMatch(ranking), score: ranking.score, reasons: ranking.reasons, ready: ranking.ready, travels: ranking.travels, miles: miles == null ? null : Math.round(miles * 10) / 10, readiness,
        openNow: Boolean(jobProfile.openUntil) && jobProfile.openUntil >= today(),
        profile: publicProfile(jobProfile)
      });
    }
    return matches.sort(byMatch);
  }

  /** Per listing: how many matches nobody has reached out to yet, plus the best ones across all of the employer's listings. */
  async function summarize(listingList) {
    const data = await load();
    const perListing = {};
    const best = [];
    for (const listing of listingList) {
      const found = forListing(listing, data).filter(item => item.strong);
      const open = found.filter(item => item.stage == null);
      perListing[listing.id] = { matches: open.length };
      for (const item of open.slice(0, TOP_MATCHES)) best.push({ listingId: listing.id, title: listing.title, candidateId: item.candidateId, name: item.name, score: item.score, miles: item.miles });
    }
    best.sort((a, b) => b.score - a.score);
    return { perListing, best: best.slice(0, TOP_MATCHES) };
  }

  return { load, forListing, summarize };
}
