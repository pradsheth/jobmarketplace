import { ageText, daysAgo, rankJobs, safeUrl } from '../../shared/core.js';
import { displayName, loadAccount, renderAccountPage, saveProfile, signOut } from '../shared/account.js';
import { $, escape, showPage, toast, today } from '../shared/ui.js';
import { defaultSearchRadius, emptyJobProfile, levelFor, nextSection, reach, score as profileScore } from '../../shared/job-profile.js';
import { mountProfileBuilder } from './profile-builder.js';
import { cardActions, mountHiring, myApplications, savedFrom, setAccount, setListings, stageLabel } from './worker-hiring.js';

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
      url: item.url, contact: item.contact, lat: item.lat, lon: item.lon, datePosted: item.updatedAt.slice(0, 10), hiring: item.hiring, openings: item.openings
    }));
    setListings(posted);
    renderJobs();
  } catch { /* No server (static mode): no listings to show. */ }
}

function postedCard(job) {
  const url = safeUrl(job.url);
  return `<article class="job-card posted">
      <div class="job-top"><div class="company-logo">${escape(job.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer)} <span>•</span> Posted on NextHour</div><h3>${escape(job.title)}</h3></div><span class="source-tag posted">✳ &nbsp; Posted by employer, updated ${escape(ageText(daysAgo(job.datePosted, today())))}</span></div>
      <div class="job-meta"><span>⌖ &nbsp;${escape(job.location)}</span>${job.distanceMiles != null ? `<span>◎ &nbsp;${escape(formatMiles(job.distanceMiles))} away</span>` : ''}${stretchBadge(job)}${job.details ? `<span>◷ &nbsp;${escape(job.details)}</span>` : ''}</div>
      <div class="job-bottom"><span>Posted by a hiring account on NextHour</span><div>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Job link ↗</a>` : ''} ${cardActions(job)}</div></div>
    </article>`;
}

let shownJobs = [];
// 'all' shows every nearby job; 'saved' shows only the ones the worker marked Interested, wherever they are.
let jobFilter = 'all';
function renderJobs() {
  const location = $('#location').value.trim();
  // Typing a new location filters by its text until the next search looks it up.
  const origin = searchOrigin?.query === location ? searchOrigin : null;
  // Listings with coordinates are matched by distance; others by their location text.
  const query = location.toLocaleLowerCase();
  const here = posted.filter(job => !query || (origin && Number.isFinite(job.lat)) || job.location.toLocaleLowerCase().includes(query));
  const saved = savedFrom(posted);
  // A saved job stays in Saved even when it is outside the distance or area typed above.
  if (jobFilter === 'saved' && !saved.length) jobFilter = 'all';
  shownJobs = jobFilter === 'saved' ? rankJobs(saved, { origin }) : rankJobs(here, { origin, radiusMiles: selectedRadius() });
  $('#saved-chip').textContent = `♥ Saved (${saved.length})`;
  $('#filter-row').hidden = !saved.length;
  $('#filter-row').querySelectorAll('[data-filter]').forEach(chip => { const on = chip.dataset.filter === jobFilter; chip.classList.toggle('on', on); chip.setAttribute('aria-pressed', String(on)); });
  $('#jobs-heading').textContent = jobFilter === 'saved' ? 'Saved for later' : 'Available opportunities';
  $('#job-count').textContent = `${shownJobs.length} ${shownJobs.length === 1 ? 'job' : 'jobs'}`;
  $('#jobs-order').textContent = origin ? 'Nearest first' : 'Most recent first';
  $('#search-status').hidden = !(location && searchStatus);
  $('#search-status').textContent = location ? searchStatus : '';
  $('#jobs').innerHTML = shownJobs.length ? shownJobs.map(postedCard).join('')
    : `<div class="empty-state"><div class="empty-icon">⌕</div><h3>No jobs here yet</h3><p>${location ? 'Try another location or a larger distance.' : 'Employers post new jobs here every day. Enter your location to see the ones near you.'}</p></div>`;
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

const PAGES = { discover: 'Jobs', inbox: 'Applications', profile: 'My profile' };

// The top of the Jobs page: a greeting, what needs attention (interviews and new messages), and the profile nudge.
function renderDashboard() {
  const name = account ? displayName(account) : '';
  $('#home-greeting').innerHTML = name ? `Hi, <em>${escape(name.split(' ')[0])}.</em> Here’s what’s open.` : 'Find work that <em>works this week.</em>';
  const waiting = myApplications().filter(app => app.interview || app.unread);
  $('#next-up').innerHTML = waiting.length
    ? `<div class="dash-list next-up">${waiting.slice(0, 3).map(app => `<a class="dash-row" href="#inbox"><div class="job-title"><div class="company-name">${escape(app.employer)}</div><h3>${escape(app.title)}</h3></div><span class="status-tag">${app.unread ? `${app.unread} new ${app.unread === 1 ? 'message' : 'messages'}` : escape(stageLabel(app.stage))}</span></a>`).join('')}</div>`
    : '';
  $('#profile-strip').innerHTML = account ? profileCard() : '';
}

// The dashboard's profile strength card: score, level and the next step.
function profileCard() {
  const jobProfile = { ...emptyJobProfile(), ...(account.jobProfile || {}) };
  const points = profileScore(jobProfile, account.profile);
  const next = nextSection(jobProfile, account.profile);
  const { name } = levelFor(points);
  return `<div class="trust-card profile-score"><div class="mini-ring" style="--p:${points}"><span>${points}</span></div><div><strong>${escape(name)}</strong><p>${next ? `Next: ${escape(next.label)} (+${next.weight}). ${escape(next.tip)}` : 'Your profile is complete. Employers see you first.'}</p><a class="text-link" href="#profile">${next ? 'Continue profile →' : 'View profile →'}</a></div></div>`;
}

function renderAccount() {
  if (!account) return;
  const name = displayName(account) || account.username || account.email;
  $('#avatar').textContent = name.slice(0, 1).toUpperCase();
  $('#avatar').title = `${name} (job seeker)`;
  $('#top-sign-out').hidden = false;
  $('#profile').innerHTML = `<div class="page-heading"><div class="eyebrow"><span>✳</span> YOUR PROFILE</div><h1>My <em>profile.</em></h1><p>Fill it in once. Most hourly employers ask the same questions, so it answers them for you and lets employers find you faster.</p></div><div id="job-profile-builder"></div><div id="your-details" class="account-anchor">${renderAccountPage(account, { heading: false })}</div>`;
  mountProfileBuilder($('#job-profile-builder'), account, jobProfile => { account = { ...account, jobProfile }; setAccount(account); renderDashboard(); renderJobs(); });
}

function render() {
  renderAccount();
  renderDashboard();
  renderJobs();
}

function navigate() {
  showPage(PAGES);
}

document.addEventListener('click', event => {
  if (event.target.closest('#sign-out, #top-sign-out')) signOut();
});
document.addEventListener('submit', async event => {
  if (event.target.id !== 'profile-form') return;
  event.preventDefault();
  const form = event.target;
  if (!form.reportValidity()) return;
  try {
    account = { ...account, ...(await saveProfile(form)) };
    setAccount(account);
    renderAccount();
    renderDashboard();
    toast('Profile saved.');
  } catch (error) { toast(error.message); }
});

// Start the distance search from the worker's profile: their everyday distance, or the most they will travel.
const profileRadius = account?.jobProfile ? defaultSearchRadius(account.jobProfile, [...$('#radius').options].map(option => Number(option.value) || Infinity)) : undefined;
if (profileRadius !== undefined) $('#radius').value = Number.isFinite(profileRadius) ? String(profileRadius) : '';

$('#filter-row').addEventListener('click', event => {
  const chip = event.target.closest('[data-filter]');
  if (!chip) return;
  jobFilter = chip.dataset.filter;
  renderJobs();
});
$('#location').addEventListener('input', renderJobs);
$('#radius').addEventListener('change', () => { if ($('#location').value.trim()) search(); else renderJobs(); });
$('#search-button').addEventListener('click', search);
$('#location').addEventListener('keydown', event => { if (event.key === 'Enter') search(); });
window.addEventListener('hashchange', navigate);
// Start from the worker's own area so the list is already there, with no search to run first.
if (account?.profile?.location) $('#location').value = account.profile.location;
render();
navigate();
loadPosted();
if ($('#location').value.trim()) searchJobs();
if (account) mountHiring(account, () => { renderJobs(); renderDashboard(); });
