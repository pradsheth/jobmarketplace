// Workers' interest and applications, the employer's ranked pipeline, messages, interviews and hiring decisions.
//
// Workers:
//   POST /api/listings/:id/interest     Say you are interested in a live listing (employers can then invite you).
//   DELETE /api/listings/:id/interest   Take a listing off your Saved list (only while you are just interested).
//   POST /api/listings/:id/apply        Apply with your saved profile and answers to the listing's own questions.
//   GET  /api/applications              Your applications and their status.
//   POST /api/applications/:id/book     Pick one of the employer's open interview times.
// Both sides of a conversation:
//   GET  /api/applications/:id          The conversation (marks it read).
//   POST /api/applications/:id/messages Send a message.
// Employers (for their own listings only):
//   GET  /api/listings/:id/pipeline     Interested and applied workers, ranked, with the funnel counts.
//   GET  /api/listings/:id/matches      Job seekers who fit the listing, ranked, even if they have not applied.
//   POST /api/listings/:id/invite       { candidateId, message } Invite a matching worker to apply.
//   PUT  /api/applications/:id          { action: invite | schedule | hire | decline, message, slot }
//   POST /api/listings/:id/notify-waiting  Thank everyone still waiting, once the listing is closed.
//   GET  /api/pipeline/summary          Counts for every listing, unread messages and upcoming interviews.
//   GET  /api/conversations             Every conversation, newest first.
//
// Employers never see a worker's email, phone or address, only first name and last initial plus the
// profile answers that matter for hiring. Messages stay in the app.
import { HttpError } from '../auth/index.js';
import { distanceMiles } from '../../shared/core.js';
import { meetsMinAge, tooYoungMessage } from '../../shared/age-rules.js';
import { MAX_MESSAGE_LENGTH, canInvite, firstNameAndInitial, funnel, publicProfile, rank } from '../../shared/hiring.js';
import { emptyJobProfile, readyToApply, score } from '../../shared/job-profile.js';
import { createMatcher } from '../matching/index.js';
import { ApplicationStore } from './store.js';

const ACTIVE = ['interested', 'invited', 'applied', 'interview'];
const MAX_MESSAGES = 200;
const UUID = '([0-9a-f-]{36})';

const DEFAULT_MESSAGES = {
  invite: (title, employer) => `Hi, your profile looks like a great fit for ${title} at ${employer}. Tap apply when you are ready, it takes one step.`,
  hire: (title, employer) => `Great news. ${employer} would love to have you for the ${title} role. Reply here to confirm your first shift.`,
  decline: (title, employer) => `Thank you for your interest in ${title} at ${employer}. We have decided to go another way this time. We will keep your profile in mind for future openings.`,
  schedule: slot => `You are booked for an interview on ${slot.replace('T', ' at ')}.`
};

export function createApplications({ dataDir, auth, listings, geocode = null, log = () => {}, now = () => new Date() }) {
  const store = new ApplicationStore(dataDir, { now });
  const today = () => now().toISOString().slice(0, 10);
  const matcher = createMatcher({ auth, store, geocode, log, today });
  const stamp = () => now().toISOString();

  async function locate(location) {
    if (!geocode || !location) return null;
    try {
      const place = await geocode(location);
      return place ? { lat: place.lat, lon: place.lon } : null;
    } catch (error) {
      log(`applications: could not look up "${location}": ${error.message}`);
      return null;
    }
  }

  async function signedIn(req) {
    const user = await auth.currentUser(req);
    if (!user) throw new HttpError(401, 'Sign in first.');
    return user;
  }
  async function asRole(req, role) {
    const user = await signedIn(req);
    if (user.role !== role) throw new HttpError(403, role === 'worker' ? 'This is for job seeker accounts.' : 'This is for hiring accounts.');
    return user;
  }
  const listingById = async id => (await listings.store.list(item => item.id === id))[0] || null;
  async function ownListing(id, user) {
    const listing = await listingById(id);
    if (!listing || listing.employerId !== user.id) throw new HttpError(404, 'Listing not found.');
    return listing;
  }
  const isVisible = listing => {
    const oldest = new Date(now().getTime() - 30 * 24 * 60 * 60 * 1000).toISOString();
    return listings.statusOf(listing) === 'live' && listing.updatedAt >= oldest;
  };

  /** The application, plus the listing, when this user is its worker or its employer. */
  async function participant(req, id) {
    const user = await signedIn(req);
    const application = await store.find(id);
    const mine = application && (user.role === 'worker' ? application.workerId === user.id : application.employerId === user.id);
    if (!mine) throw new HttpError(404, 'Conversation not found.');
    return { user, application, listing: await listingById(application.listingId), role: user.role };
  }

  const unreadFor = (application, role) => application.messages.slice(application.seen[role]).filter(message => message.from !== role).length;
  const lastMessage = application => application.messages.at(-1) || null;
  const taken = (listing, applications) => new Set(applications.filter(a => a.listingId === listing.id && a.interview && ['interview'].includes(a.stage)).map(a => a.interview.slot));
  const openSlots = (listing, applications, now = stamp().slice(0, 16)) => (listing.slots || []).filter(slot => slot > now && !taken(listing, applications).has(slot));

  /** One worker as the employer sees them: ranked against this listing, without contact details. */
  async function candidate(application, listing) {
    const worker = await auth.store.findById(application.workerId);
    const jobProfile = worker?.jobProfile || emptyJobProfile();
    const miles = listing.geo && application.geo ? distanceMiles(listing.geo, application.geo) : null;
    const readiness = score(jobProfile, worker?.profile || {});
    const ranking = rank({ jobProfile, hiring: listing.hiring, miles, answers: application.answers || {}, readiness, today: today() });
    return {
      id: application.id, stage: application.stage, name: firstNameAndInitial(worker?.profile?.fullName), appliedAt: application.createdAt,
      score: ranking.score, parts: ranking.parts, reasons: ranking.reasons, failed: ranking.failed, fit: ranking.fit, ready: ranking.ready, travels: ranking.travels,
      miles: miles == null ? null : Math.round(miles * 10) / 10, readiness,
      profile: publicProfile(jobProfile),
      answers: application.answers || {}, interview: application.interview, unread: unreadFor(application, 'employer'), lastMessage: lastMessage(application)
    };
  }

  function messageText(body, fallback) {
    const text = typeof body?.message === 'string' ? body.message.trim() : '';
    if (text.length > MAX_MESSAGE_LENGTH) throw new HttpError(400, `Keep messages under ${MAX_MESSAGE_LENGTH} characters.`);
    return text || fallback;
  }
  const addMessage = (application, from, text, extra = {}) => {
    if (application.messages.length >= MAX_MESSAGES) throw new HttpError(400, 'This conversation is full.');
    application.messages.push({ from, text, at: stamp(), ...extra });
    application.seen[from] = application.messages.length;
  };

  const workerView = (application, listing, applications) => ({
    id: application.id, listingId: application.listingId, title: listing?.title || 'Removed listing', employer: listing?.employer || '', location: listing?.location || '',
    listingStatus: listing ? listings.statusOf(listing) : 'closed', stage: application.stage, interview: application.interview, unread: unreadFor(application, 'worker'),
    messages: application.messages, openSlots: listing && ['invited', 'applied', 'interview'].includes(application.stage) ? openSlots(listing, applications) : [], createdAt: application.createdAt, updatedAt: application.updatedAt
  });

  async function interest(req, res, id, apply) {
    const user = await asRole(req, 'worker');
    const listing = await listingById(id);
    if (!listing || !isVisible(listing)) throw new HttpError(404, 'This listing is not open anymore.');
    if (!meetsMinAge(user.jobProfile?.age, listing.hiring?.minAge)) throw new HttpError(403, tooYoungMessage(listing.hiring.minAge));
    let answers;
    if (apply) {
      if (!readyToApply(user.jobProfile || emptyJobProfile(), user.profile)) throw new HttpError(400, 'Finish the required parts of your profile to apply in one tap.');
      const body = await auth.readJson(req);
      answers = {};
      for (const question of listing.hiring.questions.filter(item => item.kind === 'custom')) {
        if (typeof body?.answers?.[question.key] !== 'boolean') throw new HttpError(400, `Answer: ${question.text}`);
        answers[question.key] = body.answers[question.key];
      }
    }
    const existing = (await store.list(item => item.listingId === id && item.workerId === user.id))[0];
    if (existing && !ACTIVE.includes(existing.stage)) throw new HttpError(409, existing.stage === 'hired' ? 'You were hired for this role.' : 'The employer already answered your application.');
    let application = existing;
    if (!application) application = await store.create({ listingId: id, employerId: listing.employerId, workerId: user.id, stage: 'interested', answers: {}, geo: await locate(user.profile?.location) });
    if (apply && ['interested', 'invited'].includes(application.stage)) {
      application = await store.update(application.id, item => { item.stage = 'applied'; item.answers = answers; });
    }
    auth.json(res, apply && !existing ? 201 : 200, { application: workerView(application, listing, await store.list()) });
  }

  async function uninterest(req, res, id) {
    const user = await asRole(req, 'worker');
    const existing = (await store.list(item => item.listingId === id && item.workerId === user.id))[0];
    if (!existing) { auth.json(res, 200, { removed: false }); return; }
    if (existing.stage !== 'interested') throw new HttpError(409, 'You already applied or were invited. Open it in Applications.');
    await store.remove(existing.id);
    auth.json(res, 200, { removed: true });
  }

  async function pipeline(req, res, id) {
    const user = await asRole(req, 'employer');
    const listing = await ownListing(id, user);
    const applications = await store.list(item => item.listingId === id);
    const candidates = (await Promise.all(applications.map(item => candidate(item, listing)))).sort((a, b) => b.score - a.score || a.appliedAt.localeCompare(b.appliedAt));
    auth.json(res, 200, { candidates, counts: funnel(candidates.map(item => ({ stage: item.stage, fit: item.fit, ready: item.ready }))), openSlots: openSlots(listing, await store.list()), bookedSlots: [...taken(listing, applications)] });
  }

  /** Job seekers whose profiles fit this listing, ranked, whether or not they have said anything yet. */
  async function matches(req, res, id) {
    const user = await asRole(req, 'employer');
    const listing = await ownListing(id, user);
    const everyone = matcher.forListing(listing, await matcher.load());
    const found = everyone.filter(item => item.strong);
    auth.json(res, 200, { matches: found, lower: everyone.filter(item => !item.strong), defaultInvite: DEFAULT_MESSAGES.invite(listing.title, listing.employer), counts: { total: found.length, new: found.filter(item => item.stage == null).length, reached: found.filter(item => item.stage != null).length }, canInvite: listings.statusOf(listing) === 'live' });
  }

  /** One-tap invite for a matching worker: opens the conversation with the employer's invite message, so the worker can apply. */
  async function inviteMatch(req, res, id) {
    const user = await asRole(req, 'employer');
    const listing = await ownListing(id, user);
    if (listings.statusOf(listing) !== 'live') throw new HttpError(409, 'Only live listings can invite job seekers.');
    const body = await auth.readJson(req);
    const match = matcher.forListing(listing, await matcher.load()).find(item => item.candidateId === body?.candidateId);
    if (!match) throw new HttpError(404, 'That job seeker is not a match for this listing.');
    if (!canInvite(match)) throw new HttpError(409, 'This job seeker was already invited or has applied.');
    const text = messageText(body, DEFAULT_MESSAGES.invite(listing.title, listing.employer));
    let application = match.applicationId ? await store.find(match.applicationId) : null;
    if (!application) {
      const worker = await auth.store.findById(match.candidateId);
      application = await store.create({ listingId: id, employerId: user.id, workerId: match.candidateId, stage: 'interested', answers: {}, geo: await locate(worker?.profile?.location) });
    }
    const updated = await store.update(application.id, item => { item.stage = 'invited'; addMessage(item, 'employer', text); });
    auth.json(res, 200, { match: { ...match, applicationId: updated.id, stage: updated.stage } });
  }

  async function decide(req, res, id) {
    const user = await asRole(req, 'employer');
    const body = await auth.readJson(req);
    const application = await store.find(id);
    if (!application || application.employerId !== user.id) throw new HttpError(404, 'Application not found.');
    const listing = await listingById(application.listingId);
    if (!listing) throw new HttpError(404, 'Listing not found.');
    const label = listing.title;
    const { action } = body || {};
    const closedNow = { value: false };
    const result = await store.update(id, (item, all) => {
      const stage = item.stage;
      if (action === 'invite') {
        if (stage !== 'interested') throw new HttpError(409, 'Only interested job seekers can be invited.');
        item.stage = 'invited';
        addMessage(item, 'employer', messageText(body, DEFAULT_MESSAGES.invite(label, listing.employer)));
      } else if (action === 'schedule') {
        if (!['invited', 'applied', 'interview'].includes(stage)) throw new HttpError(409, 'Invite or accept an application before scheduling.');
        const slot = body.slot;
        if (!(listing.slots || []).includes(slot)) throw new HttpError(400, 'Pick one of your open interview times.');
        if (taken(listing, all).has(slot) && item.interview?.slot !== slot) throw new HttpError(409, 'That time is already booked.');
        item.stage = 'interview';
        item.interview = { slot, by: 'employer' };
        addMessage(item, 'employer', messageText(body, DEFAULT_MESSAGES.schedule(slot)));
      } else if (action === 'hire' || action === 'decline') {
        if (!['invited', 'applied', 'interview', 'interested'].includes(stage)) throw new HttpError(409, 'This candidate already has an answer.');
        if (action === 'hire' && stage === 'interested') throw new HttpError(409, 'Invite them and wait for an application first.');
        item.stage = action === 'hire' ? 'hired' : 'declined';
        item.interview = action === 'decline' ? null : item.interview;
        addMessage(item, 'employer', messageText(body, DEFAULT_MESSAGES[action](label, listing.employer)), { decision: item.stage });
        if (action === 'hire') closedNow.value = all.filter(a => a.listingId === listing.id && a.stage === 'hired').length >= (listing.openings ?? 1);
      } else throw new HttpError(400, 'Choose invite, schedule, hire or decline.');
    });
    // Filling the last opening closes the listing, which takes it off the job board and keeps it on the dashboard.
    if (closedNow.value && listings.statusOf(listing) !== 'closed') await listings.store.update(listing.id, user.id, { status: 'closed', closed: true });
    auth.json(res, 200, { application: await candidate(result, listing), listingClosed: closedNow.value });
  }

  async function message(req, res, id) {
    const { application, role, listing } = await participant(req, id);
    const body = await auth.readJson(req);
    const text = typeof body?.message === 'string' ? body.message.trim() : '';
    if (!text) throw new HttpError(400, 'Write a message first.');
    if (text.length > MAX_MESSAGE_LENGTH) throw new HttpError(400, `Keep messages under ${MAX_MESSAGE_LENGTH} characters.`);
    if (role === 'worker' && !application.messages.some(item => item.from === 'employer')) throw new HttpError(403, 'You can reply once the employer writes to you.');
    if (role === 'employer' && listing && listings.statusOf(listing) === 'draft') throw new HttpError(409, 'Post the listing first.');
    const updated = await store.update(id, item => addMessage(item, role, text));
    auth.json(res, 200, { messages: updated.messages });
  }

  async function book(req, res, id) {
    const { application, listing } = await participant(req, id);
    const user = await asRole(req, 'worker');
    if (application.workerId !== user.id) throw new HttpError(404, 'Conversation not found.');
    const body = await auth.readJson(req);
    const slot = body?.slot;
    const updated = await store.update(id, (item, all) => {
      if (!['invited', 'applied', 'interview'].includes(item.stage)) throw new HttpError(409, 'No interview to book yet.');
      if (!openSlots(listing, all).includes(slot) && item.interview?.slot !== slot) throw new HttpError(409, 'That time is no longer open. Pick another.');
      item.stage = 'interview';
      item.interview = { slot, by: 'worker' };
      addMessage(item, 'worker', `I picked ${slot.replace('T', ' at ')}.`);
    });
    auth.json(res, 200, { application: workerView(updated, listing, await store.list()) });
  }

  const routes = {
    'GET /api/applications': async (req, res) => {
      const user = await asRole(req, 'worker');
      const mine = await store.list(item => item.workerId === user.id);
      const all = await store.list();
      const items = await Promise.all(mine.map(async item => workerView(item, await listingById(item.listingId), all)));
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      auth.json(res, 200, { applications: items.map(({ messages, ...rest }) => ({ ...rest, lastMessage: messages.at(-1) || null })) });
    },

    'GET /api/pipeline/summary': async (req, res) => {
      const user = await asRole(req, 'employer');
      const mine = await listings.store.list(item => item.employerId === user.id);
      const applications = await store.list(item => item.employerId === user.id);
      const summary = {};
      const upcoming = [];
      for (const listing of mine) {
        const entries = await Promise.all(applications.filter(item => item.listingId === listing.id).map(item => candidate(item, listing)));
        summary[listing.id] = funnel(entries.map(item => ({ stage: item.stage, fit: item.fit, ready: item.ready })));
        for (const entry of entries.filter(item => item.stage === 'interview' && item.interview && item.interview.slot >= stamp().slice(0, 16))) upcoming.push({ applicationId: entry.id, listingId: listing.id, title: listing.title, name: entry.name, slot: entry.interview.slot });
      }
      upcoming.sort((a, b) => a.slot.localeCompare(b.slot));
      const found = await matcher.summarize(mine.filter(item => isVisible(item)));
      for (const [listingId, extra] of Object.entries(found.perListing)) summary[listingId] = { ...summary[listingId], ...extra };
      auth.json(res, 200, { listings: summary, bestMatches: found.best, unread: applications.reduce((total, item) => total + unreadFor(item, 'employer'), 0), interviews: upcoming });
    },

    'GET /api/conversations': async (req, res) => {
      const user = await asRole(req, 'employer');
      const applications = await store.list(item => item.employerId === user.id && item.messages.length);
      const items = await Promise.all(applications.map(async item => {
        const listing = await listingById(item.listingId);
        const worker = await auth.store.findById(item.workerId);
        return { id: item.id, listingId: item.listingId, title: listing?.title || '', name: firstNameAndInitial(worker?.profile?.fullName), stage: item.stage, unread: unreadFor(item, 'employer'), lastMessage: lastMessage(item), updatedAt: item.updatedAt };
      }));
      items.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      auth.json(res, 200, { conversations: items });
    }
  };

  async function handle(req, res, url) {
    const path = url.pathname;
    const route = routes[`${req.method} ${path}`];
    let run = route && (() => route(req, res));
    let match;
    if (!run && (match = path.match(new RegExp(`^/api/listings/${UUID}/(interest|apply|pipeline|notify-waiting|matches|invite)$`)))) {
      const [, id, kind] = match;
      if (kind === 'pipeline' && req.method === 'GET') run = () => pipeline(req, res, id);
      else if (kind === 'interest' && req.method === 'POST') run = () => interest(req, res, id, false);
      else if (kind === 'interest' && req.method === 'DELETE') run = () => uninterest(req, res, id);
      else if (kind === 'apply' && req.method === 'POST') run = () => interest(req, res, id, true);
      else if (kind === 'notify-waiting' && req.method === 'POST') run = () => notifyWaiting(req, res, id);
      else if (kind === 'matches' && req.method === 'GET') run = () => matches(req, res, id);
      else if (kind === 'invite' && req.method === 'POST') run = () => inviteMatch(req, res, id);
    } else if (!run && (match = path.match(new RegExp(`^/api/applications/${UUID}(?:/(messages|book))?$`)))) {
      const [, id, kind] = match;
      if (!kind && req.method === 'GET') run = () => detail(req, res, id);
      else if (!kind && req.method === 'PUT') run = () => decide(req, res, id);
      else if (kind === 'messages' && req.method === 'POST') run = () => message(req, res, id);
      else if (kind === 'book' && req.method === 'POST') run = () => book(req, res, id);
    }
    if (!run) return false;
    try { await run(); }
    catch (error) {
      if (error instanceof HttpError) auth.json(res, error.status, { error: error.message });
      else { log(`Applications error: ${error.stack || error.message}`); auth.json(res, 500, { error: 'Something went wrong. Try again.' }); }
    }
    return true;
  }

  async function detail(req, res, id) {
    const { application, listing, role } = await participant(req, id);
    const updated = await store.update(id, item => { item.seen[role] = item.messages.length; });
    const all = await store.list();
    auth.json(res, 200, role === 'worker'
      ? { application: workerView(updated, listing, all) }
      : { application: { ...(await candidate(updated, listing)), messages: updated.messages, openSlots: openSlots(listing, all) } });
  }

  async function notifyWaiting(req, res, id) {
    const user = await asRole(req, 'employer');
    const listing = await ownListing(id, user);
    if (listings.statusOf(listing) !== 'closed') throw new HttpError(409, 'Close the listing first.');
    const body = await auth.readJson(req);
    const text = messageText(body, DEFAULT_MESSAGES.decline(listing.title, listing.employer));
    const count = await store.updateMany(item => item.listingId === id && ['invited', 'applied', 'interview'].includes(item.stage), item => {
      item.stage = 'declined';
      item.interview = null;
      addMessage(item, 'employer', text, { decision: 'declined' });
    });
    auth.json(res, 200, { notified: count });
  }

  return { handle, store };
}
