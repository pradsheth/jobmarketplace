// The worker's side of hiring on NextHour: say you are interested, apply with your saved profile and a few
// one-tap answers, then follow the status and talk with the employer. Everything here is stored on the server
// (see server/applications), unlike the saved-jobs board on this device.
import { $, escape, toast } from '../shared/ui.js';
import { canApply } from '../../shared/job-profile.js';
import { meetsMinAge, tooYoungMessage } from '../../shared/age-rules.js';
import { appliedApplications, savedJobs } from '../../shared/hiring.js';

let account = null;
let onChange = () => {};
let applications = [];
let listings = [];
/** The listings currently shown, so the apply sheet can read a listing's questions. */
export const setListings = list => { listings = list; };
const byListing = id => applications.find(item => item.listingId === id) || null;

const STAGE = {
  interested: ['Saved for later', 'saved'], invited: ['Invited: apply now', 'live'], applied: ['Applied', 'posted'], interview: ['Interview set', 'posted'],
  hired: ['Hired', 'posted'], declined: ['Not selected', 'saved']
};

async function call(method, path, body) {
  const response = await fetch(path, { method, headers: body !== undefined ? { 'Content-Type': 'application/json' } : {}, body: body !== undefined ? JSON.stringify(body) : undefined });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

/** The worker's applications as last loaded from the server. */
export const myApplications = () => applications;
/** The board's listings the worker has saved for later (still open, since closed ones leave the board). */
export const savedFrom = jobs => savedJobs(jobs, applications);
export const stageLabel = stage => STAGE[stage]?.[0] || stage;

/** Keeps this module's copy of the signed-in worker current after the profile or account details are saved. */
export const setAccount = user => { account = user; };

export function mountHiring(user, changed) {
  account = user;
  onChange = changed || onChange;
  if (!$('#inbox').dataset.bound) {
    $('#inbox').dataset.bound = '1';
    document.addEventListener('click', handleClick);
    // Check for new messages and decisions whenever the worker opens the Applications page.
    window.addEventListener('hashchange', () => { if (location.hash === '#inbox') load(); });
  }
  return load();
}

export async function load() {
  try { applications = (await call('GET', '/api/applications')).applications; } catch { applications = []; }
  renderInbox();
  onChange();
}

/** The buttons on a job card for a listing employers posted on NextHour. */
export function cardActions(listing) {
  const app = byListing(listing.id);
  const id = escape(listing.id);
  if (!app && !meetsMinAge(account?.jobProfile?.age, listing.hiring?.minAge)) return `<span class="status-tag">Ages ${listing.hiring.minAge}+ only</span>`;
  if (!app) return `<button class="outline" data-hire="interest" data-id="${id}">♡ Save</button> <button class="small-primary" data-hire="apply" data-id="${id}">Apply →</button>`;
  if (['interested', 'invited'].includes(app.stage)) return `${app.stage === 'interested' ? `<button class="outline saved-toggle" data-hire="unsave" data-id="${id}" aria-pressed="true" title="Remove from Saved">♥ Saved</button>` : '<span class="status-tag">Invited</span>'} <button class="small-primary" data-hire="apply" data-id="${id}">Apply →</button>`;
  return `<span class="status-tag">${escape(STAGE[app.stage][0])}</span> <button class="small-primary" data-hire="open" data-app="${escape(app.id)}">View${app.unread ? ` (${app.unread} new)` : ''} →</button>`;
}

function renderInbox() {
  const unread = applications.reduce((total, item) => total + item.unread, 0);
  const badge = $('#nav-inbox');
  if (badge) { badge.hidden = !unread; badge.textContent = unread; }
  // Applications are the jobs you have applied to; saved and invited jobs stay in Saved until you apply.
  const sent = appliedApplications(applications);
  $('#inbox').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>EVERY JOB YOU APPLIED TO</div><h1>Your <em>applications.</em></h1><p>See where each application stands, read messages from employers and book interviews, all in this one place. Nobody shares a phone number.</p></div>` +
    (sent.length ? `<div class="jobs">${sent.map(app => `<article class="job-card ${app.listingStatus === 'live' ? '' : 'inactive'}"><div class="job-top"><div class="job-title"><div class="company-name">${escape(app.employer)}</div><h3>${escape(app.title)}</h3></div><span class="source-tag ${STAGE[app.stage][1]}">${escape(STAGE[app.stage][0])}</span></div>
      ${app.interview ? `<div class="job-meta"><span>🗓️ Interview ${escape(slotText(app.interview.slot))}</span></div>` : ''}
      ${app.lastMessage ? `<div class="verification"><strong>${app.lastMessage.from === 'employer' ? 'From the employer' : 'You wrote'}</strong><span>${escape(app.lastMessage.text.slice(0, 160))}</span></div>` : ''}
      <div class="job-bottom"><span>${app.listingStatus === 'live' ? 'Listing is open' : 'Listing is no longer open'}</span><div><button class="small-primary" data-hire="open" data-app="${escape(app.id)}">${app.unread ? `Read ${app.unread === 1 ? 'new message' : app.unread + ' new messages'}` : 'View application'} →</button></div></div></article>`).join('')}</div>`
      : '<div class="empty-state"><div class="empty-icon">✉</div><h3>No applications yet</h3><p>Apply to a job and it shows up here with its status. You hear back here too.</p><a class="outline button-link" href="#discover">Find jobs →</a> <a class="outline button-link" href="#saved">See saved jobs</a></div>');
}

function slotText(slot) {
  const [day, time] = slot.split('T');
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min).toLocaleString(undefined, { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

function dialog(html) {
  $('#hire-dialog').innerHTML = html;
  if (!$('#hire-dialog').open) $('#hire-dialog').showModal();
}

export function applySheet(listing) {
  if (!canApply(account)) {
    dialog(`<div class="dialog-heading"><div><div class="eyebrow muted">ONE QUICK THING</div><h2>Finish your profile first</h2></div><button type="button" class="close" data-hire="close" aria-label="Close">×</button></div><p class="form-intro">Applying takes one tap once your profile has the basics: name, phone, distance, availability, eligibility, roles and experience. You fill it in once and every employer reads the same answers.</p><div class="dialog-actions"><a class="primary button-link" href="#profile" data-hire="close">Finish my profile →</a></div>`);
    return;
  }
  if (!meetsMinAge(account?.jobProfile?.age, listing.hiring?.minAge)) {
    dialog(`<div class="dialog-heading"><div><div class="eyebrow muted">NOT QUITE YET</div><h2>${escape(listing.title)} is for ${listing.hiring.minAge}+</h2></div><button type="button" class="close" data-hire="close" aria-label="Close">×</button></div><p class="form-intro">${escape(tooYoungMessage(listing.hiring.minAge))}</p><div class="dialog-actions"><button type="button" class="primary" data-hire="close">Back to jobs</button></div>`);
    return;
  }
  const questions = (listing.hiring?.questions || []).filter(question => question.kind === 'custom');
  dialog(`<div class="dialog-heading"><div><div class="eyebrow muted">APPLY IN ONE STEP</div><h2>${escape(listing.title)}</h2></div><button type="button" class="close" data-hire="close" aria-label="Close">×</button></div>
    <p class="form-intro">${escape(listing.employer)} sees your saved profile (first name and last initial only, no phone or address) and your answers.${questions.length ? '' : ' They have no extra questions.'}</p>
    ${questions.length ? `<div class="apply-card"><h4>Quick questions</h4>${questions.map(question => `<div class="yn"><span>${escape(question.text)}</span><div class="seg small" data-q="${escape(question.key)}"><button type="button" data-hire="answer" data-value="yes">Yes</button><button type="button" data-hire="answer" data-value="no">No</button></div></div>`).join('')}</div>` : ''}
    <div class="dialog-actions"><button type="button" class="outline" data-hire="close">Cancel</button><button class="primary" data-hire="submit" data-id="${escape(listing.id)}" ${questions.length ? 'disabled' : ''}>Apply →</button></div>`);
}

async function openThread(id) {
  let app;
  try { app = (await call('GET', `/api/applications/${id}`)).application; } catch (error) { toast(error.message); return; }
  const canWrite = app.messages.some(message => message.from === 'employer');
  dialog(`<div class="dialog-heading"><div><div class="eyebrow muted">${escape(app.employer)}</div><h2>${escape(app.title)}</h2></div><button type="button" class="close" data-hire="close" aria-label="Close">×</button></div>
    <p class="form-intro"><span class="source-tag ${STAGE[app.stage][1]}" style="margin-left:0">${escape(STAGE[app.stage][0])}</span>${app.interview ? ` &nbsp; Interview ${escape(slotText(app.interview.slot))}` : ''}</p>
    <div class="thread">${app.messages.map(message => `<div class="msg ${message.from === 'worker' ? 'me' : ''}">${escape(message.text)}</div>`).join('') || '<p class="reminder">No messages yet. When the employer writes, it shows up here.</p>'}</div>
    ${app.stage === 'applied' && !app.interview && !app.openSlots.length ? '<div class="apply-card"><h4>What happens next</h4><p class="form-intro">The employer reads your application. If they want to meet you, they send interview times here and you tap the one that suits you. You will see a new-message badge on Applications.</p></div>' : ''}
    ${app.openSlots.length ? `<div class="apply-card"><h4>${app.interview ? 'Change your interview time' : 'Pick an interview time'}</h4><div class="chip-row">${app.openSlots.map(slot => `<button type="button" class="chip${app.interview?.slot === slot ? ' on' : ''}" data-hire="book" data-app="${escape(app.id)}" data-slot="${escape(slot)}">${escape(slotText(slot))}</button>`).join('')}</div></div>` : ''}
    ${['interested', 'invited'].includes(app.stage) && app.listingStatus === 'live' ? `<div class="dialog-actions"><button class="primary" data-hire="apply" data-id="${escape(app.listingId)}">Apply →</button></div>` : ''}
    ${canWrite ? `<textarea id="hire-reply" rows="2" maxlength="1000" placeholder="Write a reply" style="width:100%;margin-top:12px"></textarea><div class="dialog-actions"><button class="primary" data-hire="send" data-app="${escape(app.id)}">Send</button></div>` : ''}`);
  load();
}

let answers = {};
async function handleClick(event) {
  const button = event.target.closest('[data-hire]');
  if (!button) return;
  const { hire, id, app, slot, value } = button.dataset;
  try {
    if (hire === 'close') { if (button.tagName !== 'A') event.preventDefault(); $('#hire-dialog').close(); return; }
    if (hire === 'open') { await openThread(app); return; }
    if (hire === 'interest') { await call('POST', `/api/listings/${id}/interest`); toast('Saved for later. The employer can invite you.'); await load(); return; }
    if (hire === 'unsave') { await call('DELETE', `/api/listings/${id}/interest`); toast('Removed from Saved.'); await load(); return; }
    if (hire === 'apply') { answers = {}; applySheet(listings.find(item => item.id === id) || { id, title: 'this job', employer: 'The employer', hiring: { questions: [] } }); return; }
    if (hire === 'answer') {
      const group = button.closest('[data-q]');
      answers[group.dataset.q] = value === 'yes';
      group.querySelectorAll('button').forEach(b => b.classList.toggle('on', b === button));
      const needed = $('#hire-dialog').querySelectorAll('[data-q]').length;
      $('#hire-dialog').querySelector('[data-hire="submit"]').disabled = Object.keys(answers).length < needed;
      return;
    }
    if (hire === 'submit') { await call('POST', `/api/listings/${id}/apply`, { answers }); $('#hire-dialog').close(); toast('Applied. If they want to meet you, they send interview times to your Applications page.'); await load(); return; }
    if (hire === 'book') { await call('POST', `/api/applications/${app}/book`, { slot }); toast('Interview booked.'); await openThread(app); return; }
    if (hire === 'send') { const text = $('#hire-reply').value.trim(); if (!text) { toast('Write a message first.'); return; } await call('POST', `/api/applications/${app}/messages`, { message: text }); await openThread(app); }
  } catch (error) { toast(error.message); }
}
