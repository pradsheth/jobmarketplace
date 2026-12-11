import { filterJobs, leaderboard, safeUrl } from './core.js';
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

function renderJobs() {
  const select = $('#franchise');
  const selected = select.value;
  const employers = [...new Set(state.jobs.filter(job => !job.complete).map(job => job.employer))].sort((a, b) => a.localeCompare(b));
  select.innerHTML = '<option value="">All franchises</option>' + employers.map(name => `<option value="${escape(name)}">${escape(name)}</option>`).join('');
  select.value = employers.includes(selected) ? selected : '';
  const jobs = filterJobs(state.jobs, $('#location').value, select.value);
  $('#job-count').textContent = `${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}`;
  $('#jobs').innerHTML = jobs.length ? jobs.map(job => {
    const url = safeUrl(job.url);
    const app = state.applications.find(item => item.jobId === job.id);
    return `<article class="job-card">
      <div class="job-top"><div class="company-logo">${escape(job.employer.slice(0, 1).toUpperCase())}</div><div class="job-title"><div class="company-name">${escape(job.employer)} <span>•</span> User-added listing</div><h3>${escape(job.title)}</h3></div><span class="source-tag">↗ &nbsp; Employer source</span></div>
      <div class="job-meta"><span>⌖ &nbsp;${escape(job.location)}</span>${job.details ? `<span>◷ &nbsp;${escape(job.details)}</span>` : ''}</div>
      <div class="verification"><strong>Source last checked by you: ${escape(job.checked)}</strong><span>Confirm directly: ${escape(job.contact)}</span></div>
      <div class="job-bottom"><span>Not independently verified</span><div>${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Employer site ↗</a>` : ''} <button class="small-primary" data-action="apply" data-id="${escape(job.id)}">${app ? 'View activity' : 'Prepare to apply'} →</button></div></div>
    </article>`;
  }).join('') : `<div class="empty-state"><div class="empty-icon">⌕</div><h3>No opportunities here yet</h3><p>${state.jobs.some(job => !job.complete) ? 'Try another location or franchise, or add a listing you found.' : 'Your job board is ready. Add a listing from an employer’s site to get started.'}</p><button class="outline" data-action="add">＋ &nbsp; Add a listing</button></div>`;
}

let nearbySearch = 0;
async function searchNearby() {
  const location = $('#location').value.trim();
  const panel = $('#nearby');
  if (!location) { panel.hidden = true; return; }
  const search = ++nearbySearch;
  panel.hidden = false;
  panel.innerHTML = `<div class="section-row"><strong>Restaurants and franchises near ${escape(location)}</strong><span>Searching…</span></div>`;
  let result;
  try {
    const response = await fetch(`/api/restaurants?location=${encodeURIComponent(location)}`);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    result = await response.json();
    if (!Array.isArray(result.restaurants)) throw new Error('Unexpected response');
  } catch {
    // No server (for example a plain static file server) or a network error: still show results.
    result = fallbackResult({ location }, 'server_unavailable');
  }
  if (search === nearbySearch) renderNearby(result);
}

function renderNearby(result) {
  const panel = $('#nearby');
  const heading = result.locationSpecific === false ? 'Popular restaurant franchises' : `Restaurants and franchises near ${escape(result.location)}`;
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
  $('#account').innerHTML = renderAccountPage(account);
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

document.addEventListener('click', async event => {
  const close = event.target.closest('[data-close]');
  if (close) { $(`#${close.dataset.close}`).close(); return; }
  if (event.target.closest('#add-job') || event.target.closest('[data-action="add"]')) { openJob(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  if (button.dataset.action === 'add-nearby') { openJob({ employer: button.dataset.employer.slice(0, 100), location: button.dataset.location.slice(0, 100) }); return; }
  if (button.dataset.action === 'apply') {
    const app = state.applications.find(item => item.jobId === button.dataset.id);
    if (app) { location.hash = 'activity'; return; }
    const form = $('#apply-form');
    form.reset();
    const fromAccount = account?.role === 'worker' ? { name: account.profile.fullName, email: account.email, phone: account.profile.phone, availability: account.profile.availability, experience: account.profile.experience } : {};
    for (const field of ['name', 'email', 'phone', 'availability', 'experience']) form.elements[field].value = state.profile?.[field] || fromAccount[field] || '';
    form.elements.jobId.value = button.dataset.id;
    $('#apply-dialog').showModal();
  }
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
$('#franchise').addEventListener('change', renderJobs);
$('#search-button').addEventListener('click', () => { renderJobs(); searchNearby(); });
$('#location').addEventListener('keydown', event => { if (event.key === 'Enter') { renderJobs(); searchNearby(); } });
window.addEventListener('hashchange', navigate);
render();
navigate();
