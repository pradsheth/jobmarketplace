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
// Each group on the dashboard shows at most this many rows. The full lists live on their own pages.
const SHOWN = 3;

const need = (icon, text, action) => `<a class="need" href="${action[0]}"><span>${icon}</span><span>${text}</span><small>${action[1]}</small></a>`;
function attnGroup(title, total, rows, seeAll) {
  if (!total) return '';
  return `<div class="attn-group"><div class="attn-head"><b>${title}</b><span class="count">${total}</span>${seeAll ? `<a href="${seeAll}">See all</a>` : ''}</div><div class="needs">${rows.join('')}</div></div>`;
}

function renderDashboard() {
  const name = account ? displayName(account) : '';
  const live = myListings.filter(item => item.status === 'live');
  const open = myListings.filter(item => ['live', 'paused'].includes(item.status));
  const drafts = myListings.filter(item => item.status === 'draft');
  const closed = myListings.filter(item => item.status === 'closed');
  const waitingLists = live.filter(item => countsOf(item).waiting);
  const waiting = waitingLists.reduce((total, item) => total + countsOf(item).waiting, 0);
  const expiring = live.filter(item => ['expiring', 'hidden'].includes(stateOf(item)));
  const best = summary.bestMatches || [];
  const matchTotal = live.reduce((total, item) => total + countsOf(item).matches, 0);
  const interviews = summary.interviews || [];
  const groups = [
    attnGroup('Applicants waiting for a reply', waiting, waitingLists.slice(0, SHOWN).map(item => { const n = countsOf(item).waiting; return need('⏳', `<b>${n} applicant${n === 1 ? '' : 's'}</b> on ${escape(item.title)}`, [`#listing/${escape(item.id)}`, 'Reply']); }), waitingLists.length > SHOWN ? '#listings/open' : ''),
    attnGroup('Unread messages', summary.unread, [need('💬', `<b>${summary.unread} unread message${summary.unread === 1 ? '' : 's'}</b> from candidates`, ['#messages', 'Read'])]),
    attnGroup('Interviews coming up', interviews.length, interviews.slice(0, SHOWN).map(interview => need('🗓️', `<b>${escape(interview.name)}</b> for ${escape(interview.title)}, ${escape(slotText(interview.slot))}`, [`#listing/${escape(interview.listingId)}/${escape(interview.applicationId)}`, 'Open']))),
    attnGroup('Strong matches to review', matchTotal, best.slice(0, SHOWN).map(item => need(`<span class="match-pct">${item.score}%</span>`, `<b>${escape(item.name)}</b> fits ${escape(item.title)}${item.miles != null ? `, ${item.miles} mi away` : ''}`, [`#matches/${escape(item.listingId)}`, 'Review']))),
    attnGroup('Listings to confirm', expiring.length, expiring.slice(0, SHOWN).map(item => `<div class="need"><span>◷</span><span><b>${escape(item.title)}</b> ${stateOf(item) === 'hidden' ? 'is hidden from workers' : 'will be hidden soon'}.</span><button class="small-primary" data-action="post-confirm" data-id="${escape(item.id)}">Still open</button></div>`))
  ].filter(Boolean);
  const link = (href, count, label) => `<a href="${href}"><b>${count}</b> ${label}</a>`;

  $('#dashboard').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR HIRING DASHBOARD</div><h1>${name ? `${escape(name)} <em>hiring.</em>` : 'Your <em>hiring.</em>'}</h1><p>What needs you today.</p></div>
    ${!loaded ? '<div class="card"><p>Loading…</p></div>'
      : groups.length ? `<div class="card"><h3>Needs your attention</h3>${groups.join('')}</div>`
      : `<div class="card caught-up"><div class="empty-icon">✓</div><h3>You are all caught up</h3><p>${open.length ? 'No applicants, messages or matches are waiting on you.' : 'Use Post a listing in the menu to add your first opening. Workers near you will see it on NextHour.'}</p></div>`}
    ${loaded ? `<div class="mini-summary">${link('#listings/open', live.length, `open position${live.length === 1 ? '' : 's'}`)}${drafts.length ? link('#listings/drafts', drafts.length, `draft${drafts.length === 1 ? '' : 's'}`) : ''}${link('#listings/closed', closed.length, 'filled &amp; closed')}</div>` : ''}`;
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

// The Job listings nav group has one page per view: #listings/open, #listings/drafts, #listings/closed.
const VIEWS = {
  open: ['Open positions', 'YOUR OPEN ROLES', item => ['live', 'paused'].includes(item.status)],
  drafts: ['Drafts', 'READY TO REVIEW', item => item.status === 'draft'],
  closed: ['Filled & closed', 'KEPT FOR YOUR RECORDS', item => item.status === 'closed']
};
let listingsView = 'open';

function renderListings() {
  const [title, eyebrow, test] = VIEWS[listingsView];
  const shown = myListings.filter(test);
  const open = myListings.filter(item => item.status === 'live').length;
  const drafts = myListings.filter(item => item.status === 'draft').length;
  $('#nav-count').textContent = open;
  $('#nav-drafts').textContent = drafts;
  $('#nav-drafts-link').hidden = !drafts && listingsView !== 'drafts';
  document.querySelectorAll('.nav-sublink').forEach(element => element.classList.toggle('active', location.hash.startsWith('#listings') && element.dataset.view === listingsView));
  const blurb = { open: `Workers search these on NextHour. Live listings stay visible for ${MAX_SAVED_AGE_DAYS} days after you last confirmed them.`, drafts: 'Prefilled from your careers page. Review each one and post it.', closed: 'Filled and closed listings leave the worker job board and stay here.' }[listingsView];
  const empty = { open: 'No open positions yet', drafts: 'No drafts', closed: 'Nothing filled or closed yet' }[listingsView];
  $('#listings').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>${eyebrow}</div><h1>${title.replace(/(\S+)$/, '<em>$1.</em>')}</h1><p>${blurb}</p></div>` +
    (listingsView === 'open' && loaded && !hideBanner() ? '<div class="banner accent"><span>🌐</span><div><b>Already list jobs on your careers page?</b><small>Bring those open positions in as drafts. No retyping.</small></div><a class="small-primary" href="#new" data-action="careers">Bring them in</a><button class="x" data-action="hide-banner" aria-label="Dismiss">×</button></div>' : '') +
    (shown.length ? `<div class="jobs">${shown.map(listingCard).join('')}</div>`
      : `<div class="empty-state"><div class="empty-icon">▤</div><h3>${loaded ? empty : 'Loading your listings…'}</h3>${listingsView === 'open' && loaded ? '<p>Use Post a listing in the menu to add an opening.</p>' : ''}</div>`);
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
  if (name === 'listings') listingsView = first in VIEWS ? first : 'open';
  if (name === 'new') {
    showPage(PAGES, 'new', 'listings');
    const draft = first ? byId(first) : null;
    mountCreate($('#new'), createContext(draft && draft.status === 'draft' ? draft : null));
  } else if (name === 'edit') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/open'; return; }
    showPage(PAGES, 'new', 'listings');
    mountCreate($('#new'), createContext(item));
  } else if (name === 'matches') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/open'; return; }
    showPage(PAGES, 'matches', 'listings');
    if (routedKey !== `matches/${first}`) await mountMatches($('#matches'), { listing: () => byId(first), refreshSummary });
    routedKey = `matches/${first}`;
    return;
  } else if (name === 'listing') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/open'; return; }
    showPage(PAGES, 'listing', 'listings');
    if (routedKey !== `listing/${first}`) await mountPipeline($('#listing'), { listing: () => byId(first), matchCount: () => countsOf(byId(first)).matches, account, reload: loadAll, refreshSummary, edit: listing => { location.hash = `#edit/${listing.id}`; } });
    if (second) await openCandidate(second);
    routedKey = `listing/${first}`;
    return;
  } else {
    showPage(PAGES, name in PAGES && !['new', 'listing', 'matches'].includes(name) ? name : 'dashboard');
    if (name === 'listings') renderListings();
    else document.querySelectorAll('.nav-sublink').forEach(element => element.classList.remove('active'));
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
      if (info.draft) { toast('Draft saved.'); location.hash = '#listings/drafts'; return; }
      toast(info.edited ? 'Listing updated.' : `Live in ${Math.floor(info.seconds / 60)}:${String(info.seconds % 60).padStart(2, '0')}. Workers near you can see it now.`);
      location.hash = `#listing/${saved.id}`;
    },
    onImported: async count => { await loadAll(); toast(`${count} position${count === 1 ? '' : 's'} imported as drafts. Review each and post.`); location.hash = '#listings/drafts'; }
  };
}

/* ---------- events ---------- */
document.addEventListener('click', async event => {
  if (event.target.closest('#sign-out, #top-sign-out')) { signOut(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'hide-banner') { try { localStorage.setItem(HIDE_BANNER_KEY, '1'); } catch { /* Shown again next visit. */ } renderListings(); return; }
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
