import { ageText, daysAgo, MAX_SAVED_AGE_DAYS } from '../../shared/core.js';
import { displayName, loadAccount, renderAccountPage, saveProfile, signOut } from '../shared/account.js';
import { $, escape, showPage, toast, today } from '../shared/ui.js';
import { api, attempt, slotText } from './employer-kit.js';
import { mountCreate, unmountCreate } from './employer-create.js';
import { mountPipeline, openCandidate } from './employer-pipeline.js';
import { mountMatches } from './employer-matches.js';

// The employer app: hiring dashboard, the business's listings, the ranked pipeline for each, messages and the profile.
// Workers have their own app (worker.js); the server never serves this page to them.
let account = await loadAccount('employer');
const PAGES = { dashboard: 'Dashboard', listings: 'Job listings', messages: 'Messages', profile: 'Business profile', new: 'Post a listing', listing: 'Hiring pipeline', matches: 'Matching candidates' };
// Live listings within this many days of being hidden are flagged on the dashboard.
const EXPIRING_DAYS = 7;
const HIDE_BANNER_KEY = 'nexthour-hide-careers-banner';

let myListings = [];
let summary = { listings: {}, unread: 0, interviews: [], bestMatches: [] };
let conversations = [];
let loaded = false;

const age = item => daysAgo(item.updatedAt.slice(0, 10), today());
// 'live' listings that were not confirmed for 30 days are hidden from workers until confirmed again.
const stateOf = item => item.status !== 'live' ? item.status : age(item) > MAX_SAVED_AGE_DAYS ? 'hidden' : age(item) > MAX_SAVED_AGE_DAYS - EXPIRING_DAYS ? 'expiring' : 'live';
const STATE = { live: ['Live', 'posted'], expiring: ['Confirm soon', 'web'], hidden: ['Hidden: confirm it', 'web'], paused: ['Paused', 'web'], closed: ['Closed', 'saved'], draft: ['Draft', 'live'] };
const EMPTY = { matches: 0, interested: 0, applied: 0, ready: 0, interviews: 0, hired: 0, waiting: 0, doesNotFit: 0 };
const countsOf = item => summary.listings[item.id] || EMPTY;
const byId = id => myListings.find(item => item.id === id);

async function loadAll() {
  try {
    const [mine, sum, chats] = await Promise.all([api('GET', '/api/listings/mine'), api('GET', '/api/pipeline/summary'), api('GET', '/api/conversations')]);
    myListings = mine.listings;
    summary = sum;
    conversations = chats.conversations;
  } catch (error) { toast(error.message); }
  loaded = true;
  render();
}
async function refreshSummary() {
  try {
    [summary, conversations] = [await api('GET', '/api/pipeline/summary'), (await api('GET', '/api/conversations')).conversations];
    render();
  } catch { /* The next load shows it. */ }
}

/* ---------- dashboard ---------- */
const hideBanner = () => { try { return localStorage.getItem(HIDE_BANNER_KEY) === '1'; } catch { return false; } };

function positionCard(item) {
  const counts = countsOf(item);
  const state = stateOf(item);
  const [label, tone] = STATE[state];
  const percent = Math.min(100, Math.round(counts.hired / item.openings * 100));
  const visibility = { live: '✅ Visible to workers', expiring: '✅ Visible to workers, confirm soon', hidden: '⚠️ Hidden: not confirmed for 30 days', paused: '⏸ Hidden while paused', closed: '🔒 Off the job board. Kept here for your records.' }[state];
  if (state === 'draft') return `<a class="job-card pos-card" href="#new/${escape(item.id)}"><div class="job-top"><div class="job-title"><div class="company-name">From your careers page</div><h3>${escape(item.title)}</h3></div><span class="source-tag ${tone}">Draft</span></div><p class="vis">Prefilled. Review and post in about a minute.</p><div class="job-bottom"><span></span><span class="small-primary">Review and post →</span></div></a>`;
  return `<a class="job-card pos-card${['closed', 'hidden', 'paused'].includes(state) ? ' inactive' : ''}" href="#listing/${escape(item.id)}"><div class="job-top"><div class="job-title"><div class="company-name">${escape(item.details || item.location)}</div><h3>${escape(item.title)}</h3></div><span class="source-tag ${tone}">${state === 'closed' && counts.hired >= item.openings ? 'Filled' : label}</span></div>
    <p class="vis">${visibility}</p>
    <div class="pos-progress"><small><b>${counts.hired} of ${item.openings}</b> hired</small><div class="progress"><i style="width:${percent}%"></i></div></div>
    ${state === 'closed' ? '' : `<div class="mini-stats"><div><b>${counts.interested}</b><small>interested</small></div><div><b>${counts.applied}</b><small>applied</small></div><div><b>${counts.ready}</b><small>ready now</small></div></div>${counts.matches && item.status === 'live' ? `<span class="tag orange">${counts.matches} matching candidate${counts.matches === 1 ? '' : 's'} to invite</span>` : ''}${counts.waiting && item.status === 'live' ? `<span class="tag orange">${counts.waiting} waiting for an answer</span>` : '<span class="tag">All caught up</span>'}`}</a>`;
}

function renderMatches() {
  const best = summary.bestMatches || [];
  if (!best.length) return '';
  return `<div class="card"><h3>Matching candidates</h3><p class="hint">Job seekers whose profiles fit your listings and who have not applied yet.</p><div class="needs">${best.map(item => `<a class="need" href="#matches/${escape(item.listingId)}"><span class="match-pct">${item.score}%</span><span><b>${escape(item.name)}</b> fits ${escape(item.title)}${item.miles != null ? `, ${item.miles} mi away` : ''}</span><small>Invite</small></a>`).join('')}</div></div>`;
}

function renderDashboard() {
  const name = account ? displayName(account) : '';
  const open = myListings.filter(item => ['live', 'paused'].includes(item.status));
  const drafts = myListings.filter(item => item.status === 'draft');
  const closed = myListings.filter(item => item.status === 'closed');
  const sum = key => open.reduce((total, item) => total + countsOf(item)[key], 0);
  const slots = open.reduce((total, item) => total + item.openings, 0);
  const needs = [];
  for (const item of open.filter(entry => entry.status === 'live')) {
    const waiting = countsOf(item).waiting;
    if (waiting) needs.push(`<a class="need" href="#listing/${escape(item.id)}"><span>⏳</span><span><b>${waiting} applicant${waiting === 1 ? '' : 's'} waiting</b> for an answer on ${escape(item.title)}</span><small>Open</small></a>`);
    if (['expiring', 'hidden'].includes(stateOf(item))) needs.push(`<div class="need"><span>◷</span><span><b>${escape(item.title)}</b> ${stateOf(item) === 'hidden' ? 'is hidden from workers' : 'will be hidden soon'}. Confirm it is still open.</span><button class="small-primary" data-action="post-confirm" data-id="${escape(item.id)}">Still open</button></div>`);
  }
  if (summary.unread) needs.push(`<a class="need" href="#messages"><span>💬</span><span><b>${summary.unread} unread message${summary.unread === 1 ? '' : 's'}</b> from candidates</span><small>Reply</small></a>`);
  for (const interview of summary.interviews.slice(0, 3)) needs.push(`<a class="need" href="#listing/${escape(interview.listingId)}/${escape(interview.applicationId)}"><span>🗓️</span><span><b>${escape(interview.name)}</b> interviews ${escape(slotText(interview.slot))} for ${escape(interview.title)}</span><small>View</small></a>`);

  $('#dashboard').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR HIRING DASHBOARD</div><h1>${name ? `${escape(name)} <em>hiring.</em>` : 'Your <em>hiring.</em>'}</h1><p>Every open position at a glance. Filled listings leave the worker job board and stay here.</p></div>
    <a class="new-card" href="#new"><span class="plus">＋</span><span><b>Post a listing</b><small>From a template, your own description or your careers page. About a minute.</small></span></a>
    ${hideBanner() || !loaded ? '' : `<div class="banner accent"><span>🌐</span><div><b>Already list jobs on your careers page?</b><small>Bring those open positions in as drafts. No retyping.</small></div><a class="small-primary" href="#new" data-action="careers">Bring them in</a><button class="x" data-action="hide-banner" aria-label="Dismiss">×</button></div>`}
    <div class="sum-grid"><a href="#listings/live"><b>${open.filter(item => item.status === 'live').length}</b><small>open positions${open.some(item => item.status === 'paused') ? ` (${open.filter(item => item.status === 'paused').length} paused)` : ''}</small></a><a href="#listings/applied"><b>${sum('applied')}</b><small>applied</small></a><a href="#listings/matches"><b>${sum('matches')}</b><small>matching candidates</small></a><a href="#listings/ready"><b>${sum('ready')}</b><small>ready to start now</small></a><a href="#listings/filled"><b>${sum('hired')}/${slots}</b><small>positions filled</small></a></div>
    ${needs.length ? `<div class="card"><h3>Needs you</h3><div class="needs">${needs.join('')}</div></div>` : ''}
    ${renderMatches()}
    <div class="section-label">Open positions</div>
    ${open.length ? `<div class="pos-grid">${open.map(positionCard).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">＋</div><h3>${loaded ? 'No open positions yet' : 'Loading…'}</h3><p>Post your first listing. Workers search NextHour for hourly jobs near them.</p><a class="outline button-link" href="#new">＋ &nbsp; Post a listing</a></div>`}
    ${drafts.length ? `<div class="section-label">Drafts to review</div><div class="pos-grid">${drafts.map(positionCard).join('')}</div>` : ''}
    ${closed.length ? `<div class="section-label">Filled and closed</div><div class="pos-grid">${closed.map(positionCard).join('')}</div>` : ''}`;
}

/* ---------- listings ---------- */
function listingCard(item) {
  const state = stateOf(item);
  const [label, tone] = STATE[state];
  const days = age(item);
  const id = escape(item.id);
  const counts = countsOf(item);
  return `<article class="job-card my-listing${['closed', 'hidden', 'paused'].includes(state) ? ' inactive' : ''}"><div class="job-top"><div class="job-title"><div class="company-name">${escape(item.location)}</div><h3><a href="${item.status === 'draft' ? `#new/${id}` : `#listing/${id}`}">${escape(item.title)}</a></h3></div><span class="source-tag ${tone}">${label}</span></div>
    <div class="job-meta">${item.details ? `<span>◷ &nbsp;${escape(item.details)}</span>` : ''}<span>${item.openings} opening${item.openings === 1 ? '' : 's'}</span>${item.status === 'draft' ? '' : `<a class="text-button" href="#listing/${id}">${counts.applied} applied · ${counts.interested} interested</a>`}<span>Updated ${escape(ageText(days))}</span>${item.lat == null ? '<span>Location not found on the map, so it only matches searches that mention it</span>' : ''}</div>
    ${state === 'hidden' ? `<p class="reminder">Not confirmed for over ${MAX_SAVED_AGE_DAYS} days, so workers no longer see it. Confirm it is still open to show it again.</p>` : ''}
    ${state === 'expiring' ? `<p class="reminder">Workers stop seeing this in ${MAX_SAVED_AGE_DAYS - days} ${MAX_SAVED_AGE_DAYS - days === 1 ? 'day' : 'days'} unless you confirm it is still open.</p>` : ''}
    <div class="job-bottom"><span>Posted ${escape(ageText(daysAgo(item.postedAt.slice(0, 10), today())))}</span><div>
      ${item.status === 'draft' ? `<a class="text-button" href="#new/${id}">Review and post</a>` : `<a class="text-button" href="#listing/${id}">Pipeline</a>${item.status === 'live' ? `<a class="text-button" href="#matches/${id}">Matches${counts.matches ? ` (${counts.matches})` : ''}</a>` : ''}`}${['live'].includes(item.status) ? `<button class="text-button" data-action="post-confirm" data-id="${id}">Still open</button>` : ''}${item.status === 'draft' ? '' : `<a class="text-button" href="#edit/${id}">Edit</a>`}<button class="text-button danger" data-action="post-delete" data-id="${id}">Delete</button></div></div></article>`;
}

// The dashboard counts link here with a filter, like #listings/applied.
const LISTING_FILTERS = {
  live: ['Open positions', item => item.status === 'live'],
  applied: ['Listings with applicants', item => countsOf(item).applied > 0],
  matches: ['Listings with matching candidates', item => item.status === 'live' && countsOf(item).matches > 0],
  ready: ['Listings with someone ready to start', item => countsOf(item).ready > 0],
  filled: ['Listings with hires', item => countsOf(item).hired > 0]
};
let listingsFilter = '';

function renderListings() {
  const shown = listingsFilter in LISTING_FILTERS ? myListings.filter(LISTING_FILTERS[listingsFilter][1]) : myListings;
  const open = myListings.filter(item => item.status === 'live').length;
  $('#nav-count').textContent = open;
  $('#listings').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR OPEN ROLES</div><h1>Job <em>listings.</em></h1><p>Workers search these on NextHour. Live listings stay visible for ${MAX_SAVED_AGE_DAYS} days after you last confirmed them.</p></div>
    <div class="content-heading compact"><div><div class="eyebrow muted">ALL LISTINGS</div><h2>Your listings <span class="count-pill">${open} live</span></h2></div><a class="outline button-link" href="#new">＋ &nbsp; Post a listing</a></div>` +
    (listingsFilter in LISTING_FILTERS ? `<p class="filter-note">Showing: <b>${LISTING_FILTERS[listingsFilter][0]}</b> (${shown.length}) <a class="text-button" href="#listings">Show all</a></p>` : '') +
    (shown.length ? `<div class="jobs">${shown.map(listingCard).join('')}</div>`
      : myListings.length ? '<div class="empty-state"><h3>No listings here</h3><p>Nothing matches this filter right now.</p></div>'
      : `<div class="empty-state"><div class="empty-icon">＋</div><h3>${loaded ? 'No listings yet' : 'Loading your listings…'}</h3><p>Post an open role so nearby workers can find it.</p><a class="outline button-link" href="#new">＋ &nbsp; Post a listing</a></div>`);
}

function renderMessages() {
  const unread = summary.unread;
  const badge = $('#nav-unread');
  badge.hidden = !unread;
  badge.textContent = unread;
  $('#messages').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>TALK TO CANDIDATES</div><h1><em>Messages.</em></h1><p>Messages stay in NextHour, so nobody shares a phone number. Start a conversation from a candidate in your pipeline.</p></div>` +
    (conversations.length ? `<div class="card convo-list">${conversations.map(c => `<a class="convo" href="#listing/${escape(c.listingId)}/${escape(c.id)}"><span class="avatar">${escape(c.name[0])}</span><span class="convo-text"><b>${escape(c.name)}</b>${c.unread ? ' <span class="tag orange">New</span>' : ''}<small>${escape(c.title)} · ${c.lastMessage ? `${c.lastMessage.from === 'employer' ? 'You: ' : ''}${escape(c.lastMessage.text)}` : ''}</small></span><small>${escape(c.stage)}</small></a>`).join('')}</div>`
      : `<div class="empty-state"><div class="empty-icon">✉</div><h3>${loaded ? 'No conversations yet' : 'Loading…'}</h3><p>Invite an interested candidate or message an applicant to start one.</p></div>`);
}

function renderAccount() {
  if (!account) return;
  const name = displayName(account) || account.username || account.email;
  $('#avatar').textContent = name.slice(0, 1).toUpperCase();
  $('#avatar').title = `${name} (employer)`;
  $('#profile').innerHTML = renderAccountPage(account);
}

function render() {
  $('#nav-count').textContent = myListings.filter(item => item.status === 'live').length;
  renderDashboard();
  renderListings();
  renderMessages();
}

/* ---------- routing ---------- */
let routedKey = '';
async function route() {
  const [name, first, second] = location.hash.slice(1).split('/');
  const needsData = ['listing', 'matches', 'edit'].includes(name) || (name === 'new' && first);
  if (needsData && !loaded) { showPage(PAGES, 'dashboard'); return; }
  unmountCreate();
  listingsFilter = name === 'listings' ? first || '' : '';
  if (name === 'new') {
    showPage(PAGES, 'new', 'listings');
    const draft = first ? byId(first) : null;
    mountCreate($('#new'), createContext(draft && draft.status === 'draft' ? draft : null));
  } else if (name === 'edit') {
    const item = byId(first);
    if (!item) { location.hash = '#listings'; return; }
    showPage(PAGES, 'new', 'listings');
    mountCreate($('#new'), createContext(item));
  } else if (name === 'matches') {
    const item = byId(first);
    if (!item) { location.hash = '#listings'; return; }
    showPage(PAGES, 'matches', 'listings');
    if (routedKey !== `matches/${first}`) await mountMatches($('#matches'), { listing: () => byId(first), refreshSummary });
    routedKey = `matches/${first}`;
    return;
  } else if (name === 'listing') {
    const item = byId(first);
    if (!item) { location.hash = '#listings'; return; }
    showPage(PAGES, 'listing', 'listings');
    if (routedKey !== `listing/${first}`) await mountPipeline($('#listing'), { listing: () => byId(first), matchCount: () => countsOf(byId(first)).matches, account, reload: loadAll, refreshSummary, edit: listing => { location.hash = `#edit/${listing.id}`; } });
    if (second) await openCandidate(second);
    routedKey = `listing/${first}`;
    return;
  } else {
    showPage(PAGES, name in PAGES && !['new', 'listing', 'matches'].includes(name) ? name : 'dashboard');
    if (name === 'listings') renderListings();
    if (loaded) refreshSummary();
  }
  routedKey = '';
  window.scrollTo(0, 0);
}

function createContext(listing) {
  return {
    account, listing, listings: myListings,
    onCancel: () => { location.hash = listing && listing.status !== 'draft' ? `#listing/${listing.id}` : '#dashboard'; },
    onSaved: async (saved, info) => {
      await loadAll();
      if (info.draft) { toast('Draft saved.'); location.hash = '#dashboard'; return; }
      toast(info.edited ? 'Listing updated.' : `Live in ${Math.floor(info.seconds / 60)}:${String(info.seconds % 60).padStart(2, '0')}. Workers near you can see it now.`);
      location.hash = `#listing/${saved.id}`;
    },
    onImported: async count => { await loadAll(); toast(`${count} position${count === 1 ? '' : 's'} imported as drafts. Review each and post.`); location.hash = '#dashboard'; }
  };
}

/* ---------- events ---------- */
document.addEventListener('click', async event => {
  if (event.target.closest('#sign-out, #top-sign-out')) { signOut(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'hide-banner') { try { localStorage.setItem(HIDE_BANNER_KEY, '1'); } catch { /* Shown again next visit. */ } renderDashboard(); return; }
  if (action === 'careers') { setTimeout(() => document.querySelector('#import')?.scrollIntoView({ behavior: 'smooth' }), 80); return; }
  if (action === 'post-delete' && !confirm('Delete this listing? Workers will no longer see it, and its candidates and messages are removed from your dashboard.')) return;
  if (!['post-confirm', 'post-delete'].includes(action)) return;
  const done = await attempt(() => action === 'post-delete' ? api('DELETE', `/api/listings/${id}`) : api('PUT', `/api/listings/${id}`, {}));
  if (!done) return;
  await loadAll();
  toast(action === 'post-delete' ? 'Listing deleted.' : 'Thanks. The listing shows for another 30 days.');
});

document.addEventListener('submit', async event => {
  if (event.target.id !== 'profile-form') return;
  event.preventDefault();
  const form = event.target;
  if (!form.reportValidity()) return;
  try {
    account = { ...account, ...(await saveProfile(form)) };
    renderAccount();
    renderDashboard();
    toast('Profile saved.');
  } catch (error) { toast(error.message); }
});

window.addEventListener('hashchange', route);
renderAccount();
render();
route();
await loadAll();
route();
