// Employer-posted job listings, stored on the server so every signed-in worker sees them.
//
//   GET    /api/listings          Open listings updated in the last 30 days (workers only).
//   GET    /api/listings/mine     The signed-in employer's own listings, including closed and older ones.
//   POST   /api/listings          Post a listing (employers only).
//   PUT    /api/listings/:id      Edit, confirm still open (refreshes its date), set its status (live,
//                                 closed or draft), openings, hiring settings and interview times (owner only).
//   DELETE /api/listings/:id      Delete (owner only).
//   POST   /api/listings/import-preview  { url } The open positions found on the employer's careers page (employers only).
//
// A listing's age is its last update: employers confirm a listing is still open to keep it
// visible, and listings not updated for 30 days are no longer shown to workers. Only live listings
// are shown: closed and draft ones stay on the employer's dashboard and off the job board.
import { suggestMinAge } from '../../shared/age-rules.js';
import { HttpError } from '../auth/index.js';
import { payBelowFloor } from '../../shared/minimum-wage.js';
import { MAX_OPENINGS, MAX_SLOTS, STATUSES, defaultHiring, validateHiring } from '../../shared/hiring.js';
import { findPositions as readCareersPage, refuseUrl } from '../careers-import.js';
import { ListingStore } from './store.js';
import { employerKey } from '../story/key.js';

export const MAX_AGE_DAYS = 30;
const FIELDS = [['title', 100, true], ['location', 160, true], ['details', 100, false], ['url', 300, false], ['contact', 160, true]];

/** A listing's status: draft, live or closed. Listings saved before statuses existed are live, or closed when they were closed.
 *  Listings saved as 'paused' (a state employers can no longer choose) count as closed. */
export const statusOf = listing => {
  const status = listing.status || (listing.closed ? 'closed' : 'live');
  return status === 'paused' ? 'closed' : status;
};
const SLOT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;

const safeUrl = value => {
  try {
    const url = new URL(value);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
};

export function validateListing(input = {}, { partial = false } = {}) {
  const fields = {};
  for (const [key, max, required] of FIELDS) {
    if (partial && !(key in input)) continue;
    const value = typeof input[key] === 'string' ? input[key].trim() : '';
    if (required && !value) return { error: `Add the ${key === 'contact' ? 'way to contact you' : key}.` };
    if (value.length > max) return { error: `The ${key} is too long (${max} characters at most).` };
    fields[key] = value;
  }
  if (fields.url) {
    const url = safeUrl(fields.url);
    if (!url) return { error: 'Use an http or https link for the job.' };
    fields.url = url;
  }
  if ('openings' in input || !partial) {
    const openings = input.openings ?? 1;
    if (!Number.isInteger(openings) || openings < 1 || openings > MAX_OPENINGS) return { error: `Openings must be a whole number from 1 to ${MAX_OPENINGS}.` };
    fields.openings = openings;
  }
  if ('hiring' in input || !partial) {
    const { hiring, error } = validateHiring(input.hiring ?? defaultHiring());
    if (error) return { error };
    // A listing that does not say a minimum age gets the usual one for its role, so it can never silently be open to everyone.
    if (input.hiring?.minAge === undefined && fields.title) hiring.minAge = suggestMinAge(fields.title);
    fields.hiring = hiring;
  }
  if ('slots' in input) {
    if (!Array.isArray(input.slots) || input.slots.length > MAX_SLOTS || input.slots.some(slot => typeof slot !== 'string' || !SLOT.test(slot) || Number.isNaN(Date.parse(slot)))) return { error: 'Choose valid interview times.' };
    fields.slots = [...new Set(input.slots)].sort();
  }
  if ('status' in input) {
    if (!STATUSES.includes(input.status)) return { error: 'Choose a valid status.' };
    fields.status = input.status;
  }
  return { fields };
}

const publicListing = listing => ({
  id: listing.id,
  title: listing.title,
  employer: listing.employer,
  employerKey: employerKey(listing.employerId),
  location: listing.location,
  details: listing.details,
  url: listing.url,
  contact: listing.contact,
  lat: listing.geo?.lat ?? null,
  lon: listing.geo?.lon ?? null,
  postedAt: listing.postedAt,
  updatedAt: listing.updatedAt,
  closed: statusOf(listing) === 'closed',
  status: statusOf(listing),
  openings: listing.openings ?? 1,
  hiring: listing.hiring ?? defaultHiring(),
  slots: listing.slots ?? []
});

export function createListings({ dataDir, auth, geocode = null, log = () => {}, now = () => new Date(), findPositions = readCareersPage }) {
  const store = new ListingStore(dataDir, { now });

  async function locate(location) {
    if (!geocode) return null;
    try {
      const place = await geocode(location);
      return place ? { lat: place.lat, lon: place.lon } : null;
    } catch (error) {
      log(`listings: could not look up "${location}": ${error.message}`);
      return null;
    }
  }

  async function signedIn(req) {
    const user = await auth.currentUser(req);
    if (!user) throw new HttpError(401, 'Sign in to see job listings.');
    return user;
  }

  async function worker(req) {
    const user = await signedIn(req);
    if (user.role !== 'worker') throw new HttpError(403, 'The job board is for job seeker accounts. Manage your own listings from your dashboard.');
    return user;
  }

  async function employer(req) {
    const user = await signedIn(req);
    if (user.role !== 'employer') throw new HttpError(403, 'Only hiring accounts can post listings.');
    return user;
  }

  const routes = {
    'GET /api/listings': async (req, res) => {
      await worker(req);
      const oldest = new Date(now().getTime() - MAX_AGE_DAYS * 24 * 60 * 60 * 1000).toISOString();
      const listings = await store.list(item => statusOf(item) === 'live' && item.updatedAt >= oldest);
      listings.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      // Workers never see interview times (those are offered in a conversation) and get only what they need to apply.
      auth.json(res, 200, { listings: listings.slice(0, 500).map(item => ({ ...publicListing(item), slots: [] })), maxAgeDays: MAX_AGE_DAYS });
    },

    'GET /api/listings/mine': async (req, res) => {
      const user = await employer(req);
      const listings = await store.list(item => item.employerId === user.id);
      listings.sort((a, b) => b.postedAt.localeCompare(a.postedAt));
      auth.json(res, 200, { listings: listings.map(publicListing), maxAgeDays: MAX_AGE_DAYS });
    },

    'POST /api/listings/import-preview': async (req, res) => {
      await employer(req);
      const body = await auth.readJson(req);
      const link = typeof body?.url === 'string' ? body.url.trim() : '';
      const refusal = refuseUrl(/^[a-z]+:\/\//i.test(link) ? link : `https://${link}`);
      if (refusal) throw new HttpError(400, refusal);
      try {
        const positions = await findPositions(/^[a-z]+:\/\//i.test(link) ? link : `https://${link}`);
        auth.json(res, 200, { positions });
      } catch (error) {
        log(`listings: careers import failed: ${error.message}`);
        throw new HttpError(502, `We could not read that page. ${error.message}`);
      }
    },

    'POST /api/listings': async (req, res) => {
      const user = await employer(req);
      const { fields, error } = validateListing(await auth.readJson(req));
      if (error) throw new HttpError(400, error);
      const payError = payBelowFloor(fields.details, fields.location);
      if (payError) throw new HttpError(400, payError);
      const geo = await locate(fields.location);
      const status = fields.status === 'draft' ? 'draft' : 'live';
      const listing = await store.create(user.id, { ...fields, status, closed: false, employer: user.profile.businessName, geo });
      auth.json(res, 201, { listing: publicListing(listing) });
    }
  };

  async function changeOne(req, res, id) {
    const user = await employer(req);
    if (req.method === 'DELETE') {
      await auth.readJson(req);
      if (!(await store.remove(id, user.id))) throw new HttpError(404, 'Listing not found.');
      auth.json(res, 200, { ok: true });
      return;
    }
    const body = await auth.readJson(req);
    const { fields, error } = validateListing(body, { partial: true });
    if (error) throw new HttpError(400, error);
    if ('details' in fields || 'location' in fields) {
      const [current] = await store.list(item => item.id === id && item.employerId === user.id);
      const payError = payBelowFloor(fields.details ?? current?.details, fields.location ?? current?.location);
      if (payError) throw new HttpError(400, payError);
    }
    const change = { ...fields, employer: user.profile.businessName };
    if (typeof body.closed === 'boolean' && !('status' in body)) change.status = body.closed ? 'closed' : 'live';
    if (change.status) change.closed = change.status === 'closed';
    if ('location' in fields) change.geo = await locate(fields.location);
    const listing = await store.update(id, user.id, change);
    if (!listing) throw new HttpError(404, 'Listing not found.');
    auth.json(res, 200, { listing: publicListing(listing) });
  }

  async function handle(req, res, url) {
    const one = url.pathname.match(/^\/api\/listings\/([0-9a-f-]{36})$/);
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route && !(one && ['PUT', 'DELETE'].includes(req.method))) return false;
    try {
      if (route) await route(req, res, url);
      else await changeOne(req, res, one[1]);
    } catch (error) {
      if (error instanceof HttpError) auth.json(res, error.status, { error: error.message });
      else { log(`Listings error: ${error.stack || error.message}`); auth.json(res, 500, { error: 'Something went wrong. Try again.' }); }
    }
    return true;
  }

  return { handle, store, statusOf };
}
