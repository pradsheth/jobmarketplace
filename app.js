import { ageText, daysAgo, filterJobs, jobCoords, leaderboard, mergeJobs, MAX_SAVED_AGE_DAYS, safeUrl } from './core.js';
import { fallbackResult } from './restaurants.js';
import { displayName, loadAccount, renderAccountPage, saveProfile, signOut } from './account.js';

let account = await loadAccount();
// Keep each account's saved board separate on a shared browser. The first account to
// sign in on this browser takes over data saved before sign-in existed.
// Data saved before the NextHour rebrand used the shiftly-v1 keys; move it once.
const baseKey = 'nexthour-v1';
const preRebrandKey = 'shiftly-v1';
const storageKey = account ? `${baseKey}:${account.id}` : baseKey;
function moveSaved(from, to) {
  if (localStorage.getItem(to) === null && localStorage.getItem(from) !== null) {
    localStorage.setItem(to, localStorage.getItem(from));
    localStorage.removeItem(from);
  }
}
try {
  moveSaved(preRebrandKey, baseKey);
  if (account) {
    moveSaved(`${preRebrandKey}:${account.id}`, storageKey);
    moveSaved(baseKey, storageKey);
  }
} catch { /* storage unavailable */ }
const $ = selector => document.querySelector(selector);
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const today = () => {
  const date = new Date();
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
};
let state = { jobs: [], applications: [], profile: {} };
try {
  const stored = JSON.parse(localStorage.getItem(storageKey));
  if (stored && Array.isArray(stored.jobs) && Array.isArray(stored.applications)) state = { ...state, ...stored };
} catch {
  // Keep the board usable if saved data is unavailable.
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    return true;
  } catch {
    toast('Could not save on this device. Your changes may be lost.');
    return false;
  }
}

let toastTimer;
function toast(message) {
  $('#toast').textContent = message;
  $('#toast').classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('#toast').classList.remove('visible'), 4000);
}

// The looked-up location of the last distance search: { query, lat, lon, displayName }.
let searchOrigin = null;
let searchStatus = '';
const selectedRadius = () => Number($('#radius').value) || null;
const formatMiles = miles => `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;

function savedCard(job) {
  const url = safeUrl(job.url);
  const app = state.applications.find(item => item.jobId === job.id);
  return `<article class="job-card">
      <div class="job-top"><div class="company-logo">${escape(job.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer)} <span>•</span> Saved by you</div><h3>${escape(job.title)}</h3></div><span class="source-tag saved">▤ &nbsp; Saved by you, checked ${escape(ageText(daysAgo(job.checked, today())))}</span></div>
      <div class="job-meta"><span>⌖ &nbsp;${escape(job.location)}</span>${job.distanceMiles != null ? `<span>◎ &nbsp;${escape(formatMiles(job.distanceMiles))} away</span>` : ''}${job.details ? `<span>◷ &nbsp;${escape(job.details)}</span>` : ''}</div>
      <div class="verification"><strong>Source last checked by you: ${escape(job.checked)}</strong><span>Confirm directly: ${escape(job.contact)}</span></div>
      <div class="job-bottom"><span>Not independently verified</span><div>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Employer site ↗</a>` : ''} <button class="small-primary" data-action="apply" data-id="${escape(job.id)}">${app ? 'View activity' : 'Prepare to apply'} →</button></div></div>
    </article>`;
}

const EMPLOYMENT_TYPES = { FULL_TIME: 'Full-time', PART_TIME: 'Part-time', TEMPORARY: 'Temporary', CONTRACTOR: 'Contract', INTERN: 'Internship', PER_DIEM: 'Per diem', SEASONAL: 'Seasonal' };
const employmentText = value => String(value || '').split(/,\s*/).map(type => EMPLOYMENT_TYPES[type] || type.replace(/_/g, ' ').toLocaleLowerCase()).filter(Boolean).join(', ');

function liveCard(job, index) {
  const url = safeUrl(job.url);
  const web = job.source === 'web_search';
  const age = ageText(daysAgo(job.datePosted, today()));
  const label = web ? `⌕ &nbsp; Web search result, ${escape(job.datePosted ? `from ${age}` : 'recent')}` : `↗ &nbsp; Live from employer site, posted ${escape(age)}`;
  const details = [employmentText(job.employmentType), job.pay].filter(Boolean).join(' • ');
  return `<article class="job-card live">
      <div class="job-top"><div class="company-logo">${escape((job.employer || '?').slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer || 'Unknown employer')} <span>•</span> ${web ? 'Found by web search' : 'Employer’s website'}</div><h3>${escape(job.title)}</h3></div><span class="source-tag ${web ? 'web' : 'live'}">${label}</span></div>
      <div class="job-meta">${job.location ? `<span>⌖ &nbsp;${escape(job.location)}</span>` : ''}${job.distanceMiles != null ? `<span>◎ &nbsp;${escape(formatMiles(job.distanceMiles))} away</span>` : ''}${details ? `<span>◷ &nbsp;${escape(details)}</span>` : ''}</div>
      ${job.summary ? `<p class="live-summary">${escape(job.summary)}</p>` : ''}
      <div class="job-bottom"><span>${web ? 'A web page, not a confirmed opening. Check it for details.' : 'Read from the employer’s posting. Confirm on their site before applying.'}</span><div>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">${web ? 'Open page' : 'View posting'} ↗</a>` : ''} <button class="small-primary" data-action="save-live" data-index="${index}">Save to my board →</button></div></div>
    </article>`;
}

// Listings employers posted on NextHour (from the server), and the signed-in employer's own.
let posted = [];
let myListings = [];
async function loadPosted() {
  try {
    const response = await fetch('/api/listings');
    if (!response.ok) return;
    posted = (await response.json()).listings.map(item => ({
      source: 'employer_posted', id: item.id, title: item.title, employer: item.employer, location: item.location, details: item.details,
      url: item.url, contact: item.contact, lat: item.lat, lon: item.lon, datePosted: item.updatedAt.slice(0, 10)
    }));
    renderJobs();
  } catch { /* No server (static mode): only saved and live results. */ }
}

async function loadMyListings() {
  if (account?.role !== 'employer') return;
  try {
    const response = await fetch('/api/listings/mine');
    if (response.ok) myListings = (await response.json()).listings;
  } catch { /* Shown as empty. */ }
  renderMyListings();
}

function renderMyListings() {
  const box = $('#my-listings');
  if (!box) return;
  box.innerHTML = `<div class="content-heading compact"><div><div class="eyebrow muted">YOUR LISTINGS</div><h2>Open roles <span class="count-pill">${myListings.filter(item => !item.closed).length} open</span></h2><p>Workers see open listings updated in the last ${MAX_SAVED_AGE_DAYS} days. Confirm a listing is still open to keep it showing.</p></div><button class="outline" data-action="add">＋ &nbsp; Post a listing</button></div>` +
    (myListings.length ? `<div class="jobs">${myListings.map(item => {
      const age = daysAgo(item.updatedAt.slice(0, 10), today());
      const hidden = !item.closed && age > MAX_SAVED_AGE_DAYS;
      const status = item.closed ? 'Closed' : hidden ? 'Hidden from workers' : 'Open';
      return `<article class="job-card my-listing${item.closed || hidden ? ' inactive' : ''}"><div class="job-top"><div class="job-title"><div class="company-name">${escape(item.location)}</div><h3>${escape(item.title)}</h3></div><span class="source-tag ${item.closed ? 'saved' : hidden ? 'web' : 'live'}">${status}</span></div>
        <div class="job-meta">${item.details ? `<span>◷ &nbsp;${escape(item.details)}</span>` : ''}<span>Updated ${escape(ageText(age))}</span>${item.lat == null ? '<span>Location not found on the map, so it only matches searches that mention it</span>' : ''}</div>
        ${hidden ? `<p class="reminder">Not updated for over ${MAX_SAVED_AGE_DAYS} days, so workers no longer see it. Confirm it is still open to show it again.</p>` : ''}
        <div class="job-bottom"><span>Posted ${escape(ageText(daysAgo(item.postedAt.slice(0, 10), today())))}</span><div>
          ${item.closed ? `<button class="text-button" data-action="post-reopen" data-id="${escape(item.id)}">Reopen</button>` : `<button class="text-button" data-action="post-confirm" data-id="${escape(item.id)}">Still open</button><button class="text-button" data-action="post-close" data-id="${escape(item.id)}">Close</button>`}
          <button class="text-button" data-action="post-edit" data-id="${escape(item.id)}">Edit</button><button class="text-button danger" data-action="post-delete" data-id="${escape(item.id)}">Delete</button></div></div></article>`;
    }).join('')}</div>` : '<div class="empty-state"><div class="empty-icon">＋</div><h3>No listings yet</h3><p>Post an open role so nearby workers can find it.</p></div>');
}

async function changeListing(method, id, body = {}) {
  const response = await fetch(id ? `/api/listings/${id}` : '/api/listings', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not save the listing.');
  await Promise.all([loadMyListings(), loadPosted()]);
  return data;
}

function openPost(listing = null) {
  const form = $('#post-form');
  form.reset();
  $('#post-heading').textContent = listing ? 'Edit listing' : 'Post a listing';
  form.elements.id.value = listing?.id || '';
  for (const key of ['title', 'location', 'details', 'url', 'contact']) form.elements[key].value = listing?.[key] || (key === 'location' ? account.profile.location || '' : '');
  $('#post-dialog').showModal();
}

function postedCard(job, index) {
  const url = safeUrl(job.url);
  const saved = state.jobs.find(item => item.id === `posted:${job.id}`);
  const app = saved && state.applications.find(item => item.jobId === saved.id);
  return `<article class="job-card posted">
      <div class="job-top"><div class="company-logo">${escape(job.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer)} <span>•</span> Posted on NextHour</div><h3>${escape(job.title)}</h3></div><span class="source-tag posted">✳ &nbsp; Posted by employer, updated ${escape(ageText(daysAgo(job.datePosted, today())))}</span></div>
      <div class="job-meta"><span>⌖ &nbsp;${escape(job.location)}</span>${job.distanceMiles != null ? `<span>◎ &nbsp;${escape(formatMiles(job.distanceMiles))} away</span>` : ''}${job.details ? `<span>◷ &nbsp;${escape(job.details)}</span>` : ''}</div>
      <div class="verification"><strong>How to apply</strong><span>${escape(job.contact)}</span></div>
      <div class="job-bottom"><span>Posted by a hiring account on NextHour</span><div>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Job link ↗</a>` : ''} ${account?.role === 'employer' ? '' : `<button class="small-primary" data-action="apply-posted" data-index="${index}">${app ? 'View activity' : 'Prepare to apply'} →</button>`}</div></div>
    </article>`;
}

let shownJobs = [];
function renderJobs() {
  const location = $('#location').value.trim();
  // Typing a new location filters by its text until the next search looks it up.
  const origin = searchOrigin?.query === location ? searchOrigin : null;
  const radiusMiles = selectedRadius();
  const saved = filterJobs(state.jobs, { location, origin, radiusMiles, today: today() });
  const live = liveResults.query === location && liveResults.radius === radiusMiles ? liveResults.jobs : [];
  // Posted listings with coordinates are matched by distance; others by their location text.
  const query = location.toLocaleLowerCase();
  const postedHere = posted.filter(job => !query || (origin && Number.isFinite(job.lat)) || job.location.toLocaleLowerCase().includes(query));
  shownJobs = mergeJobs(saved, [...postedHere, ...live], { origin, radiusMiles });
  $('#job-count').textContent = `${shownJobs.length} ${shownJobs.length === 1 ? 'job' : 'jobs'}`;
  $('#jobs-order').textContent = origin ? 'Nearest first' : 'Most recent first';
  const status = location ? [searchStatus, liveResults.query === location ? liveResults.status : ''].filter(Boolean).join(' ') : '';
  $('#search-status').hidden = !status;
  $('#search-status').textContent = status;
  const hidden = state.jobs.filter(job => !job.complete && daysAgo(job.checked, today()) > MAX_SAVED_AGE_DAYS).length;
  $('#stale-note').hidden = !hidden;
  $('#stale-note').textContent = hidden ? `${hidden} saved ${hidden === 1 ? 'listing is' : 'listings are'} hidden because ${hidden === 1 ? 'it was' : 'they were'} last checked more than ${MAX_SAVED_AGE_DAYS} days ago.` : '';
  $('#jobs').innerHTML = shownJobs.length ? shownJobs.map((job, index) => job.source === 'employer_posted' ? postedCard(job, index) : job.source ? liveCard(job, index) : savedCard(job)).join('')
    : `<div class="empty-state"><div class="empty-icon">⌕</div><h3>No opportunities here yet</h3><p>${location ? 'Try another location or a larger distance, or add a listing you found.' : 'Search a location to see openings that nearby restaurants and cafes posted in the last 3 days, or add a listing you found.'}</p><button class="outline" data-action="add">＋ &nbsp; Add a listing</button></div>`;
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
      searchStatus = `Couldn’t find “${location}” on the map, so these are listings whose location mentions it. Try a city and state or a ZIP code.`;
      renderJobs();
      return;
    }
    // Look up saved listings that have no coordinates for their current location yet.
    // Lookups are cached on the listing, so this only takes time the first time.
    let changed = false;
    for (const job of state.jobs.filter(job => !job.complete && job.geo?.query !== job.location)) {
      if (!current()) break;
      let found;
      try { found = await geocode(job.location); } catch { break; } // Try the rest on the next search.
      job.geo = found ? { query: job.location, lat: found.lat, lon: found.lon } : { query: job.location, failed: true };
      changed = true;
    }
    if (changed) save();
    if (!current()) return;
    searchOrigin = { query: location, lat: place.lat, lon: place.lon, displayName: place.displayName };
    const unlocated = state.jobs.filter(job => !job.complete && !jobCoords(job)).length;
    searchStatus = unlocated ? `${unlocated} saved ${unlocated === 1 ? 'listing has a location' : 'listings have locations'} we couldn’t find on the map. ${unlocated === 1 ? 'It is' : 'They are'} shown only if the location mentions “${location}”.` : '';
  } catch {
    if (!current()) return;
    searchOrigin = null;
    searchStatus = 'Distance search is unavailable right now (it needs the NextHour server and a network connection), so these are listings whose location mentions what you typed.';
  }
  renderJobs();
}

function search() {
  searchJobs();
  searchLive();
  loadPosted();
}

// Live postings for the last search: { query, radius, jobs, status }.
let liveResults = { query: null, radius: null, jobs: [], status: '' };
let liveSearch = 0;
async function searchLive() {
  const location = $('#location').value.trim();
  const radius = selectedRadius();
  const panel = $('#nearby');
  const search = ++liveSearch;
  if (!location) { panel.hidden = true; liveResults = { query: null, radius: null, jobs: [], status: '' }; renderJobs(); return; }
  liveResults = { query: location, radius, jobs: [], status: 'Finding restaurants and cafes nearby…' };
  panel.hidden = false;
  panel.innerHTML = `<div class="section-row"><strong>Restaurants and cafes near ${escape(location)}</strong><span>Searching…</span></div>`;
  renderJobs();
  const update = () => { if (search === liveSearch) renderJobs(); };
  let gotBusinesses = false;
  try {
    const response = await fetch(`/api/jobs/live?location=${encodeURIComponent(location)}${radius ? `&radius=${radius}` : ''}`);
    if (!response.ok || !response.body) throw new Error(`HTTP ${response.status}`);
    const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer = '';
    let total = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (search !== liveSearch) { reader.cancel(); return; }
      if (done) break;
      buffer += value;
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const event = JSON.parse(line);
        if (event.type === 'businesses') {
          gotBusinesses = true;
          renderNearby(event.restaurants);
          total = event.businesses.length;
          liveResults.status = total ? `Checking ${total} nearby ${total === 1 ? 'business' : 'businesses'} for openings posted in the last 3 days…` : 'Looking for openings posted in the last 3 days…';
        } else if (event.type === 'jobs') {
          liveResults.jobs.push(...event.jobs);
          liveResults.status = total ? `Checking ${total} nearby businesses for openings posted in the last 3 days… (${liveResults.jobs.length} found so far)` : liveResults.status;
        } else if (event.type === 'done') {
          const found = liveResults.jobs.length;
          const summary = event.source === 'employer_site' || event.checked
            ? `Checked ${event.checked} of ${event.total} nearby ${event.total === 1 ? 'business' : 'businesses'}: ${found ? `${found} ${found === 1 ? 'opening' : 'openings'} posted in the last 3 days.` : 'no openings posted in the last 3 days.'}${event.timedOut ? ' Stopped early to keep the search fast.' : ''}`
            : '';
          liveResults.status = [summary, event.note].filter(Boolean).join(' ');
        }
        update();
      }
    }
  } catch {
    if (search !== liveSearch) return;
    liveResults.status = 'Live search needs the NextHour server (npm start) and a network connection.';
    if (!gotBusinesses) renderNearby(fallbackResult({ location }, 'server_unavailable'));
  }
  update();
}

function renderNearby(result) {
  const panel = $('#nearby');
  const heading = result.locationSpecific === false ? 'Popular restaurant franchises' : `Restaurants and cafes ${result.radiusMiles ? `within ${escape(result.radiusMiles)} mi of` : 'near'} ${escape(result.location)}`;
  const banner = result.fallback ? `<div class="nearby-banner">◈ &nbsp; ${escape(result.note)}</div>` : '';
  const cards = result.restaurants.slice(0, 12).map(place => {
    const site = safeUrl(place.website);
    const map = safeUrl(place.mapUrl);
    const employer = place.brand || place.name;
    const meta = [place.cuisine, place.address, place.distanceMiles != null ? `${place.distanceMiles} mi` : ''].filter(Boolean).map(escape).join(' • ');
    return `<div class="nearby-card"><div class="company-logo">${escape(employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><h3>${escape(place.name)}</h3><span>${meta || escape(place.type || 'Restaurant')}</span></div><div class="nearby-actions">${site ? `<a class="text-link" href="${escape(site)}" target="_blank" rel="noopener noreferrer">Site ↗</a>` : ''}${map ? `<a class="text-link" href="${escape(map)}" target="_blank" rel="noopener noreferrer">Map ↗</a>` : ''}<button class="text-button" data-action="add-nearby" data-employer="${escape(employer)}" data-location="${escape(place.address || result.location)}">＋ Add listing</button></div></div>`;
  }).join('');
  const source = result.attribution ? `<p class="nearby-source">${escape(result.attribution)}</p>` : '';
  panel.innerHTML = `<div class="section-row"><strong>${heading}</strong><span>${result.fallback ? 'Fallback list' : 'Live map results'}</span></div>${banner}<div class="nearby-list">${cards}</div>${source}`;
}

function renderActivity() {
  $('#nav-count').textContent = state.applications.length;
  const counts = [
    ['Total applications', state.applications.length, '▤'],
    ['In progress', state.applications.filter(app => ['Applied', 'Interview'].includes(app.status)).length, '↗'],
    ['Interviews', state.applications.filter(app => app.status === 'Interview').length, '◷'],
    ['Hired', state.applications.filter(app => app.status === 'Hired').length, '☀']
  ];
  $('#stats').innerHTML = counts.map(([label, count, icon]) => `<div class="stat"><span>${icon}</span><strong>${count}</strong><small>${label}</small></div>`).join('');
  $('#applications').innerHTML = state.applications.length ? [...state.applications].reverse().map(app => {
    const job = state.jobs.find(item => item.id === app.jobId);
    if (!job) return '';
    const url = safeUrl(job.url);
    const reminder = app.followUp && !['Hired', 'Closed'].includes(app.status)
      ? `<div class="reminder">◷ &nbsp; ${app.followUp < today() ? 'Follow-up overdue' : app.followUp === today() ? 'Follow-up today' : 'Follow-up scheduled'}: ${escape(app.followUp)}. Contact the employer to confirm details.</div>` : '';
    return `<article class="activity-card"><div class="activity-header"><div class="company-logo">${escape(job.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer)} <span>•</span> ${escape(job.location)}</div><h3>${escape(job.title)}</h3></div><span class="status-tag">${escape(app.status)}</span></div>
      ${reminder}<div class="activity-controls"><label>Status<select data-action="status" data-id="${escape(app.id)}">${['Draft', 'Applied', 'Interview', 'Hired', 'Closed'].map(status => `<option${status === app.status ? ' selected' : ''}>${status}</option>`).join('')}</select></label><label>Follow-up / interview date<input type="date" data-action="followup" data-id="${escape(app.id)}" value="${escape(app.followUp || '')}"></label>${app.status === 'Hired' ? `<label>Your experience<select data-action="rating" data-id="${escape(app.id)}"><option value="">Choose rating</option>${[1, 2, 3, 4, 5].map(n => `<option value="${n}"${n === app.rating ? ' selected' : ''}>${n} / 5</option>`).join('')}</select></label>` : ''}</div>
      <div class="activity-bottom"><span>Confirm directly: ${escape(job.contact)}</span><div><button class="text-button" data-action="copy" data-id="${escape(app.id)}">Copy draft</button>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Employer site ↗</a>` : ''}</div></div>
      ${app.status === 'Draft' ? '<p class="draft-note">Not submitted. Apply on the employer’s site, then update your status.</p>' : ''}
    </article>`;
  }).join('') : `<div class="empty-state"><div class="empty-icon">▤</div><h3>A fresh start looks good on you</h3><p>When you prepare an application, you can follow its progress here.</p><a class="outline button-link" href="#discover">Explore jobs →</a></div>`;
}

function renderLeaders() {
  const leaders = leaderboard(state.applications, state.jobs);
  $('#leaders').innerHTML = leaders.length ? `<div class="leader-list">${leaders.map((entry, index) => `<div class="leader-row"><span class="rank">${String(index + 1).padStart(2, '0')}</span><div class="company-logo">${escape(entry.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><h3>${escape(entry.employer)}</h3><span>${entry.count} ${entry.count === 1 ? 'rating' : 'ratings'}</span></div><div class="score">★ &nbsp;${entry.average.toFixed(1)} <small>/ 5</small></div></div>`).join('')}</div>` : `<div class="empty-state"><div class="empty-icon">♧</div><h3>No ratings yet</h3><p>Once you’re hired, rate your experience in My activity to see employers here.</p><a class="outline button-link" href="#activity">View activity →</a></div>`;
}

function renderAccount() {
  if (!account) return;
  const name = displayName(account) || account.username || account.email;
  $('#avatar').textContent = name.slice(0, 1).toUpperCase();
  $('#avatar').title = `${name} (${account.role === 'employer' ? 'employer' : 'worker'})`;
  $('#top-sign-out').hidden = false;
  $('#account-link').hidden = false;
  $('#account-link .nav-label').textContent = account.role === 'employer' ? 'Business dashboard' : 'My profile';
  $('#account').innerHTML = renderAccountPage(account) + (account.role === 'employer' ? '<section id="my-listings" class="my-listings"></section>' : '');
  renderMyListings();
}

function render() {
  renderAccount();
  renderJobs();
  renderActivity();
  renderLeaders();
}

function navigate() {
  const pages = account ? ['discover', 'activity', 'leaderboard', 'account'] : ['discover', 'activity', 'leaderboard'];
  const page = pages.includes(location.hash.slice(1)) ? location.hash.slice(1) : 'discover';
  document.querySelectorAll('.page').forEach(element => { element.hidden = element.id !== page; });
  document.querySelectorAll('.nav-link').forEach(element => element.classList.toggle('active', element.dataset.page === page));
  $('#breadcrumb').textContent = { discover: 'Discover jobs', activity: 'My activity', leaderboard: 'Employer leaderboard', account: account?.role === 'employer' ? 'Business dashboard' : 'My profile' }[page];
}

function openJob(prefill = {}) {
  $('#job-form').reset();
  for (const [key, value] of Object.entries(prefill)) $('#job-form').elements[key].value = value;
  $('#job-form').elements.checked.value = today();
  $('#job-form').elements.checked.max = today();
  $('#job-dialog').showModal();
}

function openApply(jobId) {
  const app = state.applications.find(item => item.jobId === jobId);
  if (app) { location.hash = 'activity'; return; }
  const form = $('#apply-form');
  form.reset();
  const fromAccount = account?.role === 'worker' ? { name: account.profile.fullName, email: account.email, phone: account.profile.phone, availability: account.profile.availability, experience: account.profile.experience } : {};
  for (const field of ['name', 'email', 'phone', 'availability', 'experience']) form.elements[field].value = state.profile?.[field] || fromAccount[field] || '';
  form.elements.jobId.value = jobId;
  $('#apply-dialog').showModal();
}

document.addEventListener('click', async event => {
  const close = event.target.closest('[data-close]');
  if (close) { $(`#${close.dataset.close}`).close(); return; }
  if (event.target.closest('#add-job') || event.target.closest('[data-action="add"]')) { if (account?.role === 'employer') { event.preventDefault(); openPost(); } else openJob(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (button.dataset.action === 'save-live') {
    const job = shownJobs[Number(button.dataset.index)];
    if (!job) return;
    const details = [employmentText(job.employmentType), job.pay].filter(Boolean).join(', ');
    openJob({ title: job.title.slice(0, 100), employer: (job.employer || '').slice(0, 100), location: (job.location || $('#location').value.trim()).slice(0, 100), details: details.slice(0, 100), url: safeUrl(job.url) || '' });
    return;
  }
  if (button.dataset.action === 'add-nearby') { openJob({ employer: button.dataset.employer.slice(0, 100), location: button.dataset.location.slice(0, 100) }); return; }
  if (button.dataset.action === 'apply-posted') {
    // Keep a copy on this worker's board so the application has a job to track.
    const job = shownJobs[Number(button.dataset.index)];
    if (!job) return;
    const id = `posted:${job.id}`;
    if (!state.jobs.some(item => item.id === id)) {
      state.jobs.push({ id, title: job.title, employer: job.employer, location: job.location, details: job.details || '', url: safeUrl(job.url) || '', checked: today(), contact: job.contact, complete: false, postedId: job.id });
      save();
    }
    openApply(id);
    return;
  }
  if (['post-confirm', 'post-close', 'post-reopen', 'post-delete', 'post-edit'].includes(button.dataset.action)) {
    const id = button.dataset.id;
    if (button.dataset.action === 'post-edit') { openPost(myListings.find(item => item.id === id)); return; }
    if (button.dataset.action === 'post-delete' && !confirm('Delete this listing? Workers will no longer see it.')) return;
    try {
      if (button.dataset.action === 'post-delete') await changeListing('DELETE', id);
      else await changeListing('PUT', id, button.dataset.action === 'post-confirm' ? {} : { closed: button.dataset.action === 'post-close' });
      toast({ 'post-confirm': 'Thanks. The listing shows for another 30 days.', 'post-close': 'Listing closed.', 'post-reopen': 'Listing reopened.', 'post-delete': 'Listing deleted.' }[button.dataset.action]);
    } catch (error) { toast(error.message); }
    return;
  }
  if (button.dataset.action === 'apply') { openApply(button.dataset.id); return; }
  if (button.dataset.action === 'copy') {
    const app = state.applications.find(item => item.id === button.dataset.id);
    if (!app) return;
    const profile = app.profile;
    const text = `Name: ${profile.name}\nEmail: ${profile.email}\nPhone: ${profile.phone}\nAvailability: ${profile.availability}\nExperience: ${profile.experience}`;
    try { await navigator.clipboard.writeText(text); toast('Application draft copied.'); }
    catch { toast('Could not copy. Check your browser clipboard permissions.'); }
  }
});

document.addEventListener('change', event => {
  const { action, id } = event.target.dataset;
  const app = state.applications.find(item => item.id === id);
  if (!app) return;
  if (action === 'status') {
    app.status = event.target.value;
    const job = state.jobs.find(item => item.id === app.jobId);
    if (job) job.complete = app.status === 'Hired';
  } else if (action === 'followup') app.followUp = event.target.value;
  else if (action === 'rating') app.rating = event.target.value ? Number(event.target.value) : null;
  else return;
  save();
  render();
});

$('#job-form').addEventListener('submit', event => {
  event.preventDefault();
  const form = event.currentTarget;
  const data = Object.fromEntries(new FormData(form));
  if (!safeUrl(data.url)) { toast('Use an http or https employer URL.'); return; }
  if (data.checked > today()) { toast('The date checked cannot be in the future.'); return; }
  if (['title', 'employer', 'location', 'contact'].some(key => !data[key].trim())) { toast('Please complete all required fields.'); return; }
  for (const key of ['title', 'employer', 'location', 'details', 'contact']) data[key] = data[key].trim();
  state.jobs.push({ ...data, id: crypto.randomUUID(), complete: false });
  const saved = save();
  form.closest('dialog').close();
  render();
  if (saved) toast('Listing saved to your job board.');
});

$('#post-form').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const { id, ...fields } = Object.fromEntries(new FormData(form));
  if (['title', 'location', 'contact'].some(key => !fields[key].trim())) { toast('Please complete all required fields.'); return; }
  if (fields.url.trim() && !safeUrl(fields.url.trim())) { toast('Use an http or https job link.'); return; }
  try {
    await changeListing(id ? 'PUT' : 'POST', id || null, fields);
    form.closest('dialog').close();
    toast(id ? 'Listing updated.' : 'Listing posted. Nearby workers can see it now.');
  } catch (error) { toast(error.message); }
});

$('#apply-form').addEventListener('submit', event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(event.currentTarget));
  if (!state.jobs.some(job => job.id === data.jobId && !job.complete) || state.applications.some(app => app.jobId === data.jobId)) return;
  if (!data.name.trim() || !data.availability.trim()) { toast('Please complete all required fields.'); return; }
  const { jobId, ...profile } = data;
  state.profile = profile;
  state.applications.push({ id: crypto.randomUUID(), jobId, profile, status: 'Draft', followUp: '', rating: null });
  const saved = save();
  event.currentTarget.closest('dialog').close();
  render();
  location.hash = 'activity';
  if (saved) toast('Draft saved. Apply on the employer’s site.');
});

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
    renderAccount();
    toast('Profile saved.');
  } catch (error) { toast(error.message); }
});

$('#location').addEventListener('input', renderJobs);
$('#radius').addEventListener('change', () => { if ($('#location').value.trim()) search(); else renderJobs(); });
$('#search-button').addEventListener('click', search);
$('#location').addEventListener('keydown', event => { if (event.key === 'Enter') search(); });
window.addEventListener('hashchange', navigate);
render();
navigate();
loadPosted();
loadMyListings();
