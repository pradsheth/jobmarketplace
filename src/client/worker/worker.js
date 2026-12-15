import { ageText, daysAgo, rankJobs, safeUrl } from '../../shared/core.js';
import { displayName, loadAccount, signOut } from '../shared/account.js';
import { $, escape, showPage, toast, today } from '../shared/ui.js';
import { defaultSearchRadius, reach } from '../../shared/job-profile.js';
import { profileCompleteness } from '../../shared/profile-summary.js';
import { mountProfilePage } from './profile-page.js';
import { appliedApplications } from '../../shared/hiring.js';
import { cardActions, mountHiring, myApplications, savedFrom, setAccount, setListings, stageLabel } from './worker-hiring.js';
import { activityFeed } from '../../shared/activity.js';
import { bindSwipe, quickHtml, quickQueue, resetSkipped, skip, skippedIds } from './quick-match.js';
import { matchFor, topMatches } from '../../shared/job-match.js';
import { jobDetail, jobRow, topMatchesRow } from './job-views.js';
import { storyCard, storyPage } from '../shared/story-view.js';
import { hasStory } from '../../shared/story.js';
import { bindOnboarding, checklistHtml, maybeShowWelcome } from './worker-onboarding.js';

// The worker app: dashboard, job search, applications and profile. Every job comes from a listing an
// employer posted on NextHour, and applications live on the server (see worker-hiring.js).
// Employers have their own app (employer.js); the server never serves this page to them.
let account = await loadAccount('worker');

// The looked-up location of the last distance search: { query, lat, lon, displayName }.
let searchOrigin = null;
let searchStatus = '';
const selectedRadius = () => Number($('#radius').value) || null;
// A job past the worker's everyday distance but within the most they said they will travel.
const stretchBadge = job => reach(job.distanceMiles, account?.jobProfile) === 'stretch' ? `<span class="stretch-tag">✈️ Stretch: past your usual ${escape(account.jobProfile.near)} mi</span>` : '';
const formatMiles = miles => `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;

// Listings employers posted on NextHour (from the server).
let posted = [];
async function loadPosted() {
  try {
    const response = await fetch('/api/listings');
    if (!response.ok) return;
    posted = (await response.json()).listings.map(item => ({
      source: 'employer_posted', id: item.id, title: item.title, employer: item.employer, location: item.location, details: item.details,
      employerKey: item.employerKey, url: item.url, contact: item.contact, lat: item.lat, lon: item.lon, datePosted: item.updatedAt.slice(0, 10), hiring: item.hiring, openings: item.openings
    }));
    setListings(posted);
    renderJobs();
    loadStories();
  } catch { /* No server (static mode): no listings to show. */ }
}

// Employer stories (headline, note from the owner, perks), keyed by employer id, for the employers on the board.
let stories = {};
async function loadStories() {
  const ids = [...new Set(posted.map(job => job.employerKey).filter(Boolean))].filter(id => !(id in stories));
  if (!ids.length) return;
  try {
    const response = await fetch(`/api/employers/stories?ids=${ids.join(',')}`);
    if (!response.ok) return;
    Object.assign(stories, (await response.json()).stories);
    renderJobs();
  } catch { /* The jobs work without stories. */ }
}
const photoSrc = id => index => `/api/employers/${id}/photos/${index}`;
const storyOf = job => stories[job.employerKey];
const storyCtx = job => ({ photoSrc: photoSrc(job.employerKey), pageHref: `#employer/${job.employerKey}` });

let shownJobs = [];
// The Jobs view, taken from the URL (#discover, #discover/saved, #discover/applied) so the left menu, the chips and
// the back button agree. 'saved' is the existing Interested state; 'applied' is every application past Saved.
let jobFilter = 'all';
const VIEWS = { all: '#discover', saved: '#discover/saved', applied: '#discover/applied' };
const viewFromHash = () => { const [page, view] = location.hash.slice(1).split('/'); return page === 'discover' && view in VIEWS ? view : 'all'; };

const EMPTY = {
  saved: ['♡', 'Nothing saved yet', 'Tap Interested on a job to keep it here. Employers can then invite you to apply.'],
  applied: ['✓', 'No applications yet', 'Jobs you apply to show up here with their status, even after the listing closes.']
};
// Which job is open in the detail panel (desktop) or sheet (phones). Defaults to the first in the list on desktop.
let selectedId = null;
let picked = false; // false: the open job is just the first in the list, and follows the list as it re-sorts
const wide = window.matchMedia('(min-width: 1000px)');
const SORTS = { match: 'Best match', near: 'Nearest', new: 'Newest' };
let sortBy = 'match';
// Quick match (a card stack) or See all matches (the list); the choice is remembered in the browser.
const MODE_KEY = 'nexthour.jobsMode';
let mode = (() => { try { return localStorage.getItem(MODE_KEY) === 'list' ? 'list' : 'quick'; } catch { return 'quick'; } })();
const hasApplication = id => myApplications().some(app => app.listingId === id);
const rowCtx = { stageLabel, formatMiles, isSaved: id => savedFrom(posted).some(job => job.id === id) };
const detailCtx = { stageLabel, formatMiles, cardActions, stretchBadge, storyCard: job => storyOf(job) ? storyCard(storyOf(job), { businessName: job.employer }, storyCtx(job)) : '' };
const entryOf = (job, app = null) => ({ id: job ? job.id : `app:${app.id}`, job, app, match: job ? matchFor(job, account, today()) : null });
let entries = [];

function renderJobs() {
  const location = $('#location').value.trim();
  // Typing a new location filters by its text until the next search looks it up.
  const origin = searchOrigin?.query === location ? searchOrigin : null;
  // Listings with coordinates are matched by distance; others by their location text.
  const query = location.toLocaleLowerCase();
  const here = posted.filter(job => !query || (origin && Number.isFinite(job.lat)) || job.location.toLocaleLowerCase().includes(query));
  const saved = savedFrom(posted);
  const applied = appliedApplications(myApplications());
  // A saved job stays in Saved even when it is outside the distance or area typed above.
  if (jobFilter === 'applied') entries = applied.map(app => { const job = posted.find(item => item.id === app.listingId); return job ? entryOf(job) : entryOf(null, app); });
  else entries = (jobFilter === 'saved' ? rankJobs(saved, { origin }) : rankJobs(here, { origin, radiusMiles: selectedRadius() })).map(job => entryOf(job));
  const matching = entries.some(entry => entry.match);
  if (jobFilter === 'all' && sortBy === 'match' && matching) entries.sort((a, b) => (a.match.tier === 'nofit') - (b.match.tier === 'nofit') || b.match.score - a.match.score);
  else if (jobFilter === 'all' && sortBy === 'new') entries.sort((a, b) => (b.job.datePosted || '').localeCompare(a.job.datePosted || ''));
  shownJobs = entries.map(entry => entry.job || entry.app);
  $('#saved-chip').textContent = `♥ Saved (${saved.length})`;
  $('#applied-chip').textContent = `✓ Applied (${applied.length})`;
  $('#nav-saved').textContent = saved.length;
  $('#nav-applied').textContent = applied.length;
  $('#filter-row').querySelectorAll('[data-filter]').forEach(chip => { const on = chip.dataset.filter === jobFilter; chip.classList.toggle('on', on); chip.setAttribute('aria-pressed', String(on)); });
  document.querySelectorAll('.nav-sublink').forEach(link => link.classList.toggle('active', link.dataset.view === jobFilter));
  $('#area-fields').hidden = jobFilter !== 'all';
  $('#sort-field').hidden = jobFilter !== 'all' || !matching;
  $('#sort').value = sortBy;
  $('#jobs-heading').textContent = { all: 'Jobs near you', saved: 'Saved for later', applied: 'Your applications' }[jobFilter];
  $('#job-count').textContent = `${entries.length} ${entries.length === 1 ? 'job' : 'jobs'}`;
  $('#search-status').hidden = !(jobFilter === 'all' && location && searchStatus);
  $('#search-status').textContent = location ? searchStatus : '';
  // Quick match replaces the list for the best fits; people who prefer to browse switch to See all matches.
  const quick = jobFilter === 'all' && matching && mode === 'quick';
  $('#mode-toggle').hidden = !(jobFilter === 'all' && matching);
  $('#mode-toggle').querySelectorAll('[data-mode]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === (quick ? 'quick' : 'list'))));
  $('#quick-match').hidden = !quick;
  $('#jobs-split').hidden = quick;
  $('#sort-field').hidden = $('#sort-field').hidden || quick;
  $('#top-matches').innerHTML = jobFilter === 'all' && !quick ? topMatchesRow(topMatches(entries)) : '';
  if (quick) $('#quick-match').innerHTML = quickHtml(quickQueue(entries, account, hasApplication), { formatMiles, skipped: skippedIds(account).size > 0, taglineOf: job => storyOf(job)?.tagline });
  if (!picked || !entries.some(entry => entry.id === selectedId)) { picked = false; selectedId = wide.matches && entries.length ? entries[0].id : null; }
  const [icon, heading, text] = EMPTY[jobFilter] || ['⌕', 'No jobs here yet', location ? 'Try another location or a larger distance.' : 'Employers post new jobs here every day. Enter your location to see the ones near you.'];
  $('#jobs-split').classList.toggle('is-empty', !entries.length);
  $('#jobs').innerHTML = entries.length ? entries.map(entry => jobRow(entry, entry.id === selectedId, rowCtx)).join('')
    : `<div class="empty-state"><div class="empty-icon">${icon}</div><h3>${heading}</h3><p>${text}</p>${jobFilter === 'all' ? '' : '<a class="outline button-link" href="#discover">Find jobs →</a>'}</div>`;
  const strong = entries.filter(entry => entry.match && ['great', 'good'].includes(entry.match.tier)).length;
  $('#home-sub').textContent = jobFilter !== 'all' ? 'Your saved jobs and applications, all in one place.' : `${entries.length} open ${entries.length === 1 ? 'job' : 'jobs'}${origin || !location ? ' near you' : ''}${strong ? `, ${strong} that fit you well` : ''}. Pick one to see why it matches.`;
  renderDetail();
  renderDashboard(); // the activity feed counts new matches, so it follows the list
}

function renderDetail() {
  const entry = entries.find(item => item.id === selectedId);
  $('#job-detail').innerHTML = entry ? jobDetail(entry, detailCtx) : '<div class="jd-empty"><span aria-hidden="true">👈</span><p>Pick a job to see why it matches you and apply.</p></div>';
  if ($('#job-dialog').open) { if (entry) $('#job-dialog-body').innerHTML = jobDetail(entry, detailCtx); else $('#job-dialog').close(); }
}

// Picks a job: the detail panel on wide screens, a sheet on phones and tablets.
function selectJob(id) {
  selectedId = id;
  picked = true;
  document.querySelectorAll('.job-row').forEach(row => { const on = row.dataset.select === id; row.classList.toggle('selected', on); row.setAttribute('aria-pressed', String(on)); });
  renderDetail();
  if (!wide.matches) { $('#job-dialog-body').innerHTML = $('#job-detail').innerHTML; if (!$('#job-dialog').open) $('#job-dialog').showModal(); }
}

// Resolves to { lat, lon, displayName }, or null if the place was not found. Rejects if lookup is unavailable.
async function geocode(location) {
  const response = await fetch(`/api/geocode?location=${encodeURIComponent(location)}`);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const place = await response.json();
  if (place.found === false) return null;
  if (!Number.isFinite(place.lat) || !Number.isFinite(place.lon)) throw new Error('Unexpected response');
  return place;
}

let jobSearch = 0;
async function searchJobs() {
  const location = $('#location').value.trim();
  const search = ++jobSearch;
  const current = () => search === jobSearch;
  if (!location) { searchStatus = ''; renderJobs(); return; }
  if (searchOrigin?.query !== location) searchOrigin = null;
  searchStatus = 'Looking up distances…';
  renderJobs();
  try {
    const place = await geocode(location);
    if (!current()) return;
    if (!place) {
      searchOrigin = null;
      searchStatus = `Couldn’t find “${location}” on the map, so these are jobs whose location mentions it. Try a city and state or a ZIP code.`;
      renderJobs();
      return;
    }
    if (!current()) return;
    searchOrigin = { query: location, lat: place.lat, lon: place.lon, displayName: place.displayName };
    searchStatus = '';
  } catch {
    if (!current()) return;
    searchOrigin = null;
    searchStatus = 'Distance search is unavailable right now (it needs the NextHour server and a network connection), so these are jobs whose location mentions what you typed.';
  }
  renderJobs();
}

function search() {
  searchJobs();
  loadPosted();
}

const PAGES = { discover: 'Jobs', inbox: 'Applications', profile: 'My profile', employer: 'Employer' };

// The top of the Jobs page: a greeting, what needs attention (interviews and new messages), and the profile nudge.
function renderDashboard() {
  const name = account ? displayName(account) : '';
  $('#home-greeting').innerHTML = name ? `Hi, <em>${escape(name.split(' ')[0])}.</em>` : 'Find work that <em>works this week.</em>';
  const feed = activityFeed({ applications: myApplications(), matches: entries.filter(entry => entry.job), today: today() });
  $('#next-up').innerHTML = feed.length
    ? `<section class="feed" aria-label="Latest activity"><h2>Latest for you</h2>${feed.map(item => `<a class="${item.tone}" href="${item.href}"><span aria-hidden="true">${item.icon}</span>${escape(item.text)}</a>`).join('')}</section>`
    : '';
  // New job seekers see the getting-started card until their profile is match-ready or they hide it; then the usual profile card.
  $('#profile-strip').innerHTML = account ? checklistHtml(account, myApplications()) || profileCard() : '';
}

// The dashboard's profile strength card: score, level and the next step.
function profileCard() {
  const { percent: points, name, ready, next: suggestion } = profileCompleteness(account.jobProfile, account.profile);
  const next = ready ? null : suggestion;
  return `<div class="trust-card profile-score${next ? '' : ' complete'}"><div class="mini-ring" style="--p:${points}"><span>${points}</span></div><div><strong>${escape(name)}</strong><p>${next ? `Next: ${escape(next.label)} (+${next.weight}). ${escape(next.tip)}` : 'Your profile is complete. Employers see you first.'}</p><a class="text-link" href="#profile">${next ? 'Continue profile →' : 'View profile →'}</a></div></div>`;
}

function renderAvatar() {
  const name = displayName(account) || account.username || account.email;
  $('#avatar').textContent = name.slice(0, 1).toUpperCase();
  $('#avatar').title = `${name} (job seeker)`;
  $('#top-sign-out').hidden = false;
}

function renderAccount() {
  if (!account) return;
  renderAvatar();
  mountProfilePage($('#profile'), account, {
    onJobProfile: jobProfile => { account = { ...account, jobProfile }; setAccount(account); renderDashboard(); renderJobs(); },
    onAccount: user => { account = user; setAccount(account); renderAvatar(); renderDashboard(); renderJobs(); }
  });
}

function render() {
  renderAccount();
  renderDashboard();
  renderJobs();
}

// The employer's own page: photos, their story, and the jobs they have open. `#employer/<id>`.
const employerPages = {};
async function renderEmployerPage(id) {
  const root = $('#employer');
  root.innerHTML = '<a class="text-link st-back" href="#discover">← Back to jobs</a><p class="st-empty">Loading…</p>';
  try {
    employerPages[id] ||= await fetch(`/api/employers/${encodeURIComponent(id)}/story`).then(async response => { if (!response.ok) throw new Error((await response.json().catch(() => ({}))).error || 'Could not load this employer.'); return response.json(); });
    if (location.hash !== `#employer/${id}`) return;
    const { employer, story } = employerPages[id];
    const jobs = posted.filter(job => job.employerKey === id);
    root.innerHTML = `<a class="text-link st-back" href="#discover">← Back to jobs</a>${storyPage(story, employer, { photoSrc: photoSrc(id), jobs })}${hasStory(story) ? '' : '<p class="st-empty">This employer has not shared their story yet.</p>'}`;
  } catch (error) {
    root.innerHTML = `<a class="text-link st-back" href="#discover">← Back to jobs</a><div class="empty-state"><div class="empty-icon">⌕</div><h3>${escape(error.message)}</h3><a class="outline button-link" href="#discover">Find jobs →</a></div>`;
  }
  window.scrollTo(0, 0);
}

// From an employer's page, opens one of their jobs on the Jobs page.
function openJob(id) {
  location.hash = '#discover';
  jobFilter = 'all';
  renderJobs();
  if (entries.some(entry => entry.id === id)) { selectJob(id); document.querySelector('.job-row.selected')?.scrollIntoView({ block: 'center' }); }
  else toast('That job is outside your current search. Try a larger distance.');
}

function navigate() {
  const [page, employerId] = location.hash.slice(1).split('/');
  if (page === 'employer' && employerId) { showPage(PAGES, 'employer', 'discover'); renderEmployerPage(decodeURIComponent(employerId)); return; }
  const view = viewFromHash();
  if (view !== jobFilter) { jobFilter = view; renderJobs(); }
  showPage(PAGES, page);
}

document.addEventListener('click', event => {
  if (event.target.closest('#sign-out, #top-sign-out')) signOut();
});
// Start the distance search from the worker's profile: their everyday distance, or the most they will travel.
const profileRadius = account?.jobProfile ? defaultSearchRadius(account.jobProfile, [...$('#radius').options].map(option => Number(option.value) || Infinity)) : undefined;
if (profileRadius !== undefined) $('#radius').value = Number.isFinite(profileRadius) ? String(profileRadius) : '';

document.addEventListener('click', event => {
  const quick = event.target.closest('[data-quick]')?.dataset.quick;
  if (quick === 'skip') { skip(account, event.target.closest('[data-id]').dataset.id); renderJobs(); renderDashboard(); return; }
  if (quick === 'reset') { resetSkipped(account); renderJobs(); return; }
  const modeButton = event.target.closest('[data-mode]');
  if (modeButton) { mode = modeButton.dataset.mode; try { localStorage.setItem(MODE_KEY, mode); } catch { /* Not remembered. */ } renderJobs(); return; }
  const open = event.target.closest('[data-open-job]');
  if (open) { openJob(open.dataset.openJob); return; }
  const pick = event.target.closest('[data-select]');
  if (pick) { selectJob(pick.dataset.select); return; }
  // The sheet closes when an action in it hands off to another dialog or page.
  if ($('#job-dialog').open && (event.target.closest('[data-hire], #job-dialog a[href^="#"]') || event.target.closest('[data-sheet="close"]'))) $('#job-dialog').close();
});
$('#sort').addEventListener('change', () => { sortBy = $('#sort').value; renderJobs(); });
wide.addEventListener('change', () => { selectedId = null; picked = false; renderJobs(); });
$('#filter-row').addEventListener('click', event => {
  const chip = event.target.closest('[data-filter]');
  if (!chip) return;
  location.hash = VIEWS[chip.dataset.filter];
});
$('#location').addEventListener('input', renderJobs);
$('#radius').addEventListener('change', () => { if ($('#location').value.trim()) search(); else renderJobs(); });
$('#search-button').addEventListener('click', search);
$('#location').addEventListener('keydown', event => { if (event.key === 'Enter') search(); });
window.addEventListener('hashchange', navigate);
// Start from the worker's own area so the list is already there, with no search to run first.
if (account?.profile?.location) $('#location').value = account.profile.location;
jobFilter = viewFromHash();
render();
navigate();
bindOnboarding(account, renderDashboard);
bindSwipe($('#quick-match'), action => { const id = $('#quick-match .qm-card [data-id]')?.dataset.id; if (!id) return; if (action === 'skip') { skip(account, id); renderJobs(); renderDashboard(); } else $('#quick-match [data-hire="interest"]').click(); });
maybeShowWelcome(account);
loadPosted();
if ($('#location').value.trim()) searchJobs();
if (account) mountHiring(account, () => { renderJobs(); renderDashboard(); });
