import { ageText, daysAgo, MAX_SAVED_AGE_DAYS } from '../../shared/core.js';
import { mountAppHeader, setHeaderUser } from '../shared/app-header.js';
import { displayName, loadAccount, readProfile, renderAccountPage, saveProfile, signOut } from '../shared/account.js';
import { $, escape, showPage, toast, today } from '../shared/ui.js';
import { api, attempt, slotText } from './employer-kit.js';
import { mountCreate, unmountCreate } from './employer-create.js';
import { mountPipeline, openCandidate } from './employer-pipeline.js';
import { mountMatches } from './employer-matches.js';
import { mountStory, unmountStory } from './employer-story.js';
import { hasStory } from '../../shared/story.js';

// The employer app: hiring dashboard, the business's listings, the ranked pipeline for each, messages and the profile.
// Workers have their own app (worker.js); the server never serves this page to them.
mountAppHeader($('#app-header'), 'employer');
let account = await loadAccount('employer');
const PAGES = { dashboard: 'Dashboard', listings: 'Job listings', messages: 'Messages', story: 'Our story', profile: 'Business profile', new: 'Post a listing', listing: 'Applicants', matches: 'Matching candidates' };
// Live listings within this many days of being hidden are flagged on the dashboard.
const EXPIRING_DAYS = 7;
const HIDE_BANNER_KEY = 'nexthour-hide-careers-banner';

let myListings = [];
let summary = { listings: {}, unread: 0, interviews: [], bestMatches: [] };
let conversations = [];
let loaded = false;
// Whether the business has written its story yet (null until known); the dashboard nudges until it has.
let hasWrittenStory = null;

const age = item => daysAgo(item.updatedAt.slice(0, 10), today());
// 'live' listings that were not confirmed for 30 days are hidden from workers until confirmed again.
const stateOf = item => item.status !== 'live' ? item.status : age(item) > MAX_SAVED_AGE_DAYS ? 'hidden' : age(item) > MAX_SAVED_AGE_DAYS - EXPIRING_DAYS ? 'expiring' : 'live';
const STATE = { live: ['Live', 'posted'], expiring: ['Confirm soon', 'web'], hidden: ['Hidden: confirm it', 'web'], closed: ['Closed', 'saved'], draft: ['Draft', 'live'] };
const EMPTY = { matches: 0, interested: 0, applied: 0, ready: 0, interviews: 0, hired: 0, waiting: 0, doesNotFit: 0 };
const countsOf = item => summary.listings[item.id] || EMPTY;
const byId = id => myListings.find(item => item.id === id);

async function loadAll() {
  try {
    const [mine, sum, chats] = await Promise.all([api('GET', '/api/listings/mine'), api('GET', '/api/pipeline/summary'), api('GET', '/api/conversations')]);
    myListings = mine.listings;
    summary = sum;
    conversations = chats.conversations;
    hasWrittenStory = hasStory((await api('GET', '/api/story')).story);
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

// The dashboard answers one question: what do I do next? Four action cards, each with a count, one plain sentence and one button.
// A brand-new employer sees a short getting-started checklist instead, with progress.
function actionCard({ icon, title, count, hint, preview, href, cta, done }) {
  return `<article class="act-card${count ? ' has' : ''}"><div class="act-top"><span class="act-icon" aria-hidden="true">${icon}</span><b class="act-count">${count}</b></div><h3>${title}</h3>
    ${count ? `<p>${hint}</p>${preview ? `<small class="act-preview">${preview}</small>` : ''}<a class="small-primary" href="${href}">${cta}</a>` : `<p class="act-done">✓ ${done}</p>`}</article>`;
}

function renderChecklist(steps) {
  const done = steps.filter(step => step.done).length;
  const next = steps.findIndex(step => !step.done);
  return `<div class="card checklist"><div class="check-head"><div><h3>Get started</h3><p>Four steps to your first hire.</p></div><b>${done} of ${steps.length}</b></div><div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="${steps.length}" aria-valuenow="${done}" aria-label="Getting started progress"><i style="width:${done / steps.length * 100}%"></i></div>
    <ol class="check-steps">${steps.map((step, index) => `<li class="${step.done ? 'done' : index === next ? 'current' : ''}"><span class="check-mark" aria-hidden="true">${step.done ? '✓' : index + 1}</span><span class="check-text"><b>${step.title}</b><small>${step.hint}</small></span>${index === next && step.href ? `<a class="${step.primary ? 'small-primary' : 'text-button'}" href="${step.href}">${step.cta}</a>` : ''}</li>`).join('')}</ol></div>`;
}

function renderDashboard() {
  const name = account ? displayName(account) : '';
  const live = myListings.filter(item => lifecycleOf(item) === 'live');
  const drafts = myListings.filter(item => item.status === 'draft');
  const closed = myListings.filter(item => lifecycleOf(item) === 'closed');
  const hiredListings = myListings.filter(item => lifecycleOf(item) === 'hired');
  const waitingLists = live.filter(item => countsOf(item).waiting);
  const waiting = waitingLists.reduce((total, item) => total + countsOf(item).waiting, 0);
  const expiring = live.filter(item => stateOf(item) === 'expiring');
  const best = summary.bestMatches || [];
  const matchLists = live.filter(item => countsOf(item).matches);
  const matchTotal = matchLists.reduce((total, item) => total + countsOf(item).matches, 0);
  const interviews = summary.interviews || [];
  const unread = summary.unread || 0;
  const titles = items => { const names = items.slice(0, 2).map(item => escape(item.title)); return names.join(', ') + (items.length > 2 ? ` +${items.length - 2} more` : ''); };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
  const cards = [
    { icon: '⏳', title: 'Applicants waiting', count: waiting, hint: `${plural(waiting, 'person is', 'people are')} waiting to hear back. Reply, invite or decline.`, preview: titles(waitingLists), href: waitingLists.length === 1 ? `#listing/${escape(waitingLists[0].id)}` : '#listings/live', cta: 'Review applicants', done: 'Nobody is waiting on you' },
    { icon: '💬', title: 'Unread messages', count: unread, hint: `${plural(unread, 'candidate has', 'candidates have')} written to you.`, preview: '', href: '#messages', cta: 'Read messages', done: 'No new messages' },
    { icon: '🗓️', title: 'Interviews coming up', count: interviews.length, hint: 'Check who you are meeting and decide after.', preview: interviews.slice(0, 2).map(i => `${escape(i.name)}, ${escape(slotText(i.slot))}`).join(' · '), href: `#listing/${escape(interviews[0]?.listingId || '')}/${escape(interviews[0]?.applicationId || '')}`, cta: 'See interview', done: 'No interviews booked' },
    { icon: '⭐', title: 'Strong matches', count: matchTotal, hint: `${plural(matchTotal, 'job seeker fits', 'job seekers fit')} your listings and ${matchTotal === 1 ? 'has' : 'have'} not applied. You choose who to invite.`, preview: best.slice(0, 2).map(item => `${escape(item.name)} ${item.score}%`).join(' · '), href: matchLists.length === 1 ? `#matches/${escape(matchLists[0].id)}` : best[0] ? `#matches/${escape(best[0].listingId)}` : '#listings/live', cta: 'Review matches', done: 'No new matches' }
  ];
  const anyAction = cards.some(card => card.count);
  const hired = Object.values(summary.listings || {}).reduce((total, c) => total + (c.hired || 0), 0);
  const anyCandidates = Object.values(summary.listings || {}).some(c => (c.applied || 0) + (c.interested || 0) + (c.hired || 0) > 0);
  const steps = [
    { title: 'Post your first listing', hint: 'It takes about a minute. Type it, or just say it out loud.', done: myListings.some(item => item.status !== 'draft'), href: '#new', cta: 'Post a listing', primary: true },
    { title: 'Review applicants and matches', hint: 'Job seekers near you apply, and NextHour suggests people who fit.', done: anyCandidates, href: '#listings/live', cta: 'Open listings' },
    { title: 'Reply or invite', hint: 'Message an applicant or invite a match. Nothing is sent until you press send.', done: conversations.length > 0, href: '#messages', cta: 'Open messages' },
    { title: 'Book an interview and hire', hint: 'Offer times, meet, then mark your hire.', done: interviews.length > 0 || hired > 0 }
  ];
  const onboarding = loaded && steps.some(step => !step.done);
  const link = (href, count, label) => `<a href="${href}"><b>${count}</b> ${label}</a>`;
  const checklist = onboarding ? renderChecklist(steps) : '';
  const board = anyAction || !onboarding ? `<div class="act-grid">${cards.map(actionCard).join('')}</div>` : '';
  const storyNudge = loaded && hasWrittenStory === false && steps[0].done ? '<div class="banner accent story-nudge"><span>✎</span><div><b>Tell job seekers your story</b><small>Say a few lines or answer four questions and we write the first draft. Job seekers read it before they apply.</small></div><a class="small-primary" href="#story">Write it in 2 minutes</a></div>' : '';
  const confirm = expiring.length ? `<div class="banner"><span>◷</span><div><b>${plural(expiring.length, 'listing needs', 'listings need')} confirming</b><small>${titles(expiring)}. Job seekers stop seeing a listing that has not been confirmed for ${MAX_SAVED_AGE_DAYS} days.</small></div><a class="small-primary" href="#listings/live">Confirm</a></div>` : '';

  $('#dashboard').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR HIRING DASHBOARD</div><h1>${name ? `${escape(name)} <em>hiring.</em>` : 'Your <em>hiring.</em>'}</h1><p>${onboarding && !anyAction ? 'Welcome. Here is how to make your first hire.' : anyAction ? 'Your next steps, most urgent first.' : 'You are all caught up.'}</p></div>
    ${!loaded ? '<div class="card"><p>Loading…</p></div>' : `${confirm}${storyNudge}${anyAction ? board + checklist : checklist + board}
    ${myListings.length ? `<div class="mini-summary">${link('#listings/live', live.length, 'live listing' + (live.length === 1 ? '' : 's'))}${drafts.length ? link('#listings/drafts', drafts.length, `draft${drafts.length === 1 ? '' : 's'} to review`) : ''}${closed.length ? link('#listings/closed', closed.length, 'closed') : ''}${hiredListings.length ? link('#listings/hired', hiredListings.length, 'filled') : ''}</div>` : ''}`}`;
}

/* ---------- listings ---------- */
// Every listing is in one of four lifecycle states, and each has its own Job listings view and nav item.
//   draft:  saved but not posted.
//   live:   job seekers can see it.
//   closed: off the job board with openings left: you closed it, or it expired after 30 days without being confirmed.
//           An expired listing is a closed one the employer did not close, so it sits here, not under Hired.
//   hired:  every opening was filled. Hiring the last opening closes the listing automatically.
// Reopening a closed or hired listing always goes through the edit page, so the employer reviews it first.
const lifecycleOf = item => {
  if (item.status === 'draft') return 'draft';
  if (item.status === 'closed') return countsOf(item).hired >= item.openings ? 'hired' : 'closed';
  return stateOf(item) === 'hidden' ? 'closed' : 'live';
};
const VIEWS = {
  live: ['Live', 'JOB SEEKERS CAN SEE THESE', 'Job seekers search these on NextHour. A live listing stays visible for ' + MAX_SAVED_AGE_DAYS + ' days after you last confirmed it.', 'No live listings yet', 'Post your first listing and job seekers near you see it right away. It takes about a minute.'],
  drafts: ['Draft', 'READY TO REVIEW', 'Saved but not posted. Review each one and post it.', 'No drafts waiting', 'Positions you bring in from your careers page land here for a quick review before anyone sees them.'],
  closed: ['Closed', 'OFF THE JOB BOARD', 'Closed by you, or expired after ' + MAX_SAVED_AGE_DAYS + ' days without being confirmed. Click a title to edit, or reopen one when you are hiring again.', 'No closed listings', 'A listing you close, or one that expires, moves here. You can reopen it any time.'],
  hired: ['Hired', 'EVERY OPENING FILLED', 'You hired for every opening. Reopen one to hire again.', 'No filled listings yet', 'When you have hired for every opening on a listing, it moves here.']
};
const VIEW_OF = { live: 'live', drafts: 'draft', closed: 'closed', hired: 'hired' };
const VIEW_ALIAS = { open: 'live', ended: 'hired' };
const PAGE_SIZE = 12;
let listingsView = 'live';
let listingsShown = PAGE_SIZE;

function listingLabel(item) {
  const life = lifecycleOf(item);
  if (life === 'draft') return ['Draft', 'live'];
  if (life === 'live') return stateOf(item) === 'expiring' ? ['Confirm soon', 'web'] : ['Live', 'posted'];
  if (life === 'closed') return [item.status === 'closed' ? 'Closed' : 'Expired', 'web'];
  return ['Hired', 'saved'];
}

// One compact row per listing: what it is, where it stands, what needs a look, and one clear next action.
function listingRow(item) {
  const life = lifecycleOf(item);
  const [label, tone] = listingLabel(item);
  const id = escape(item.id);
  const counts = countsOf(item);
  const percent = Math.min(100, Math.round(counts.hired / item.openings * 100));
  const open = life === 'live';
  const activity = life === 'draft' ? '<span class="lst-dim">Not posted yet</span>'
    : [counts.waiting && open ? `<b class="lst-alert">${counts.waiting}</b> waiting` : '', `<b>${counts.applied}</b> applied`, counts.matches && open ? `<b>${counts.matches}</b> to invite` : ''].filter(Boolean).join('<i>·</i>');
  const primary = life === 'draft' ? `<a class="small-primary" href="#new/${id}">Review and post</a>`
    : life === 'live' ? `<a class="small-primary" href="#listing/${id}">View applicants</a>`
    : `<a class="small-primary" href="#edit/${id}/reopen">Reopen</a>`;
  const titleHref = life === 'draft' ? `#new/${id}` : life === 'live' ? `#listing/${id}` : `#edit/${id}`;
  const more = [
    life !== 'draft' ? `<a href="#listing/${id}">Pipeline</a>` : '',
    open ? `<a href="#matches/${id}">Matches${counts.matches ? ` (${counts.matches})` : ''}</a>` : '',
    life !== 'draft' ? `<a href="#edit/${id}">Edit</a>` : '',
    open ? `<button data-action="post-confirm" data-id="${id}">Still open</button>` : '',
    `<button class="danger" data-action="post-delete" data-id="${id}">Delete</button>`
  ].filter(Boolean).join('');
  return `<div class="lst-row" role="listitem"><div class="lst-main"><a class="lst-title" href="${titleHref}">${escape(item.title)}</a><small>${escape([item.details, item.location].filter(Boolean).join(' · '))}</small></div>
    <div class="lst-status"><span class="source-tag ${tone}">${label}</span><small>Updated ${escape(ageText(age(item)))}</small></div>
    <div class="lst-hired">${life === 'draft' ? `<small>${item.openings} opening${item.openings === 1 ? '' : 's'}</small>` : `<small><b>${counts.hired} of ${item.openings}</b> hired</small><div class="progress"><i style="width:${percent}%"></i></div>`}</div>
    <div class="lst-activity">${activity}</div>
    <div class="lst-actions">${primary}<details class="lst-more"><summary aria-label="More actions for ${escape(item.title)}">⋯</summary><div class="lst-menu">${more}</div></details></div></div>`;
}

function renderListings() {
  const [title, eyebrow, blurb, empty, emptyHint] = VIEWS[listingsView];
  const byView = Object.fromEntries(Object.keys(VIEWS).map(view => [view, myListings.filter(item => lifecycleOf(item) === VIEW_OF[view])]));
  const shown = byView[listingsView];
  for (const view of Object.keys(VIEWS)) { const badge = $(`#nav-${view}`); if (badge) badge.textContent = byView[view].length; }
  document.querySelectorAll('.nav-sublink').forEach(element => element.classList.toggle('active', location.hash.startsWith('#listings') && element.dataset.view === listingsView));
  const rows = shown.slice(0, listingsShown);
  $('#listings').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>${eyebrow}</div><h1>${title} <em>listings.</em></h1><p>${blurb}</p></div>` +
    (listingsView === 'live' && loaded && !hideBanner() ? '<div class="banner accent"><span>🌐</span><div><b>Already list jobs on your careers page?</b><small>Bring those open positions in as drafts. No retyping.</small></div><a class="small-primary" href="#new" data-action="careers">Bring them in</a><button class="x" data-action="hide-banner" aria-label="Dismiss">×</button></div>' : '') +
    (shown.length ? `<div class="lst-table card" role="list"><div class="lst-head" aria-hidden="true"><span>Listing</span><span>Status</span><span>Hired</span><span>Activity</span><span></span></div>${rows.map(listingRow).join('')}</div>${shown.length > rows.length ? `<p class="lst-more-row"><button class="outline" data-action="show-more">Show ${Math.min(PAGE_SIZE, shown.length - rows.length)} more (${shown.length - rows.length} left)</button></p>` : ''}`
      : `<div class="empty-state"><div class="empty-icon">▤</div><h3>${loaded ? empty : 'Loading your listings…'}</h3>${loaded ? `<p>${emptyHint}</p><p><a class="small-primary" href="#new">Post a listing</a></p>` : ''}</div>`);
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
  setHeaderUser('employer', { name, email: account.email });
  $('#profile').innerHTML = renderAccountPage(account, { editing: profileEditing });
  if (profileEditing) { const form = $('#profile-form'); profileBaseline = JSON.stringify(readProfile(form)); form.querySelector('input, textarea')?.focus(); }
}

// Business details are read-only until Edit is pressed; Save changes turns on only once something changed.
let profileEditing = false;
let profileBaseline = '';
const profileDirty = () => profileEditing && JSON.stringify(readProfile($('#profile-form'))) !== profileBaseline;
function stopProfileEdit() { profileEditing = false; renderAccount(); }

function render() {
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
  if (name !== 'story') unmountStory();
  if (name === 'listings') { const view = VIEW_ALIAS[first] || first; const next = view in VIEWS ? view : 'live'; if (next !== listingsView) listingsShown = PAGE_SIZE; listingsView = next; }
  if (name === 'new') {
    showPage(PAGES, 'new', 'listings');
    const draft = first ? byId(first) : null;
    mountCreate($('#new'), createContext(draft && draft.status === 'draft' ? draft : null));
  } else if (name === 'edit') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/live'; return; }
    showPage(PAGES, 'new', 'listings');
    $('#breadcrumb').textContent = second === 'reopen' ? 'Reopen listing' : 'Edit listing';
    mountCreate($('#new'), createContext(item, second === 'reopen'));
  } else if (name === 'matches') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/live'; return; }
    showPage(PAGES, 'matches', 'listings');
    if (routedKey !== `matches/${first}`) await mountMatches($('#matches'), { listing: () => byId(first), refreshSummary });
    routedKey = `matches/${first}`;
    return;
  } else if (name === 'listing') {
    const item = byId(first);
    if (!item) { location.hash = '#listings/live'; return; }
    showPage(PAGES, 'listing', 'listings');
    if (routedKey !== `listing/${first}`) await mountPipeline($('#listing'), { listing: () => byId(first), matchCount: () => countsOf(byId(first)).matches, isLive: () => lifecycleOf(byId(first)) === 'live', account, reload: loadAll, refreshSummary, edit: listing => { location.hash = `#edit/${listing.id}`; } });
    if (second) await openCandidate(second);
    routedKey = `listing/${first}`;
    return;
  } else if (name === 'story') {
    showPage(PAGES, 'story');
    if (routedKey !== 'story') { routedKey = 'story'; await mountStory($('#story'), { account, onChange: story => { hasWrittenStory = hasStory(story); renderDashboard(); } }); }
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

// reopen: the employer came from a Reopen button. The listing is reviewed in the edit page and only goes live when they press Reopen there.
function createContext(source, reopen = false) {
  const life = source ? lifecycleOf(source) : '';
  const offBoard = ['closed', 'hired'].includes(life);
  // A listing whose openings were all filled needs one more opening before it can hire again.
  const listing = source && reopen && life === 'hired' ? { ...source, openings: Math.max(source.openings, countsOf(source).hired + 1) } : source;
  return {
    account, listing, listings: myListings, reopen, offBoard, filled: life === 'hired',
    onCancel: () => { location.hash = source && source.status !== 'draft' ? (offBoard ? `#listings/${life}` : `#listing/${source.id}`) : '#dashboard'; },
    onSaved: async (saved, info) => {
      await loadAll();
      if (info.draft) { toast('Draft saved.'); location.hash = '#listings/drafts'; return; }
      if (info.reopened) { toast('Listing reopened. Job seekers can see it again.'); location.hash = '#listings/live'; return; }
      if (info.edited && offBoard) { toast('Changes saved. The listing is still closed.'); location.hash = `#listings/${life}`; return; }
      toast(info.edited ? 'Listing updated.' : `Live in ${Math.floor(info.seconds / 60)}:${String(info.seconds % 60).padStart(2, '0')}. Job seekers near you can see it now.`);
      location.hash = `#listing/${saved.id}`;
    },
    onImported: async count => { await loadAll(); toast(`${count} position${count === 1 ? '' : 's'} imported as drafts. Review each and post.`); location.hash = '#listings/drafts'; }
  };
}

/* ---------- events ---------- */
document.addEventListener('click', async event => {
  if (event.target.closest('#sign-out, #top-sign-out')) { signOut(); return; }
  if (event.target.closest('[data-profile-edit]')) { profileEditing = true; renderAccount(); return; }
  if (event.target.closest('[data-profile-cancel]')) { if (profileDirty() && !confirm('Discard your changes?')) return; stopProfileEdit(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'hide-banner') { try { localStorage.setItem(HIDE_BANNER_KEY, '1'); } catch { /* Shown again next visit. */ } renderListings(); return; }
  if (action === 'show-more') { listingsShown += PAGE_SIZE; renderListings(); return; }
  if (action === 'careers') { setTimeout(() => document.querySelector('#import')?.scrollIntoView({ behavior: 'smooth' }), 80); return; }
  if (action === 'post-delete' && !confirm('Delete this listing? Job seekers will no longer see it, and its candidates and messages are removed from your dashboard.')) return;
  if (!['post-confirm', 'post-delete'].includes(action)) return;
  const done = await attempt(() => action === 'post-delete' ? api('DELETE', `/api/listings/${id}`) : api('PUT', `/api/listings/${id}`, {}));
  if (!done) return;
  await loadAll();
  toast(action === 'post-delete' ? 'Listing deleted.' : 'Thanks. The listing shows for another 30 days.');
});

document.addEventListener('input', event => {
  if (event.target.closest('#profile-form')) $('#profile-save').disabled = !profileDirty();
});
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && profileEditing && $('#profile-form')?.contains(document.activeElement)) { if (profileDirty() && !confirm('Discard your changes?')) return; stopProfileEdit(); }
});

document.addEventListener('submit', async event => {
  if (event.target.id !== 'profile-form') return;
  event.preventDefault();
  const form = event.target;
  if (!form.reportValidity()) return;
  try {
    const saveButton = $('#profile-save'); saveButton.disabled = true; saveButton.textContent = 'Saving…';
    account = { ...account, ...(await saveProfile(form)) };
    profileEditing = false;
    renderAccount();
    renderDashboard();
    toast('Profile saved.');
  } catch (error) { toast(error.message); const saveButton = $('#profile-save'); if (saveButton) { saveButton.disabled = false; saveButton.textContent = 'Save changes'; } }
});

window.addEventListener('hashchange', route);
renderAccount();
render();
route();
await loadAll();
route();
