import { ageText, daysAgo, MAX_SAVED_AGE_DAYS, safeUrl } from './core.js';
import { displayName, loadAccount, renderAccountPage, saveProfile, signOut } from './account.js';
import { $, escape, showPage, toast, today } from './ui.js';

// The employer app: hiring dashboard, the business's own job listings, and its profile.
// Workers have their own app (worker.js); the server never serves this page to them.
let account = await loadAccount('employer');
const PAGES = { dashboard: 'Dashboard', listings: 'Job listings', profile: 'Business profile' };
// Listings within this many days of being hidden are flagged on the dashboard.
const EXPIRING_DAYS = 7;

let myListings = [];
let loaded = false;

const age = item => daysAgo(item.updatedAt.slice(0, 10), today());
const statusOf = item => item.closed ? 'closed' : age(item) > MAX_SAVED_AGE_DAYS ? 'hidden' : age(item) > MAX_SAVED_AGE_DAYS - EXPIRING_DAYS ? 'expiring' : 'open';
const STATUS = { open: ['Open', 'live'], expiring: ['Confirm soon', 'web'], hidden: ['Hidden from workers', 'web'], closed: ['Closed', 'saved'] };

async function loadMyListings() {
  try {
    const response = await fetch('/api/listings/mine');
    if (response.ok) myListings = (await response.json()).listings;
    else if (response.status === 401) location.href = '/login';
  } catch { /* Shown as empty. */ }
  loaded = true;
  render();
}

function actions(item) {
  const id = escape(item.id);
  return item.closed
    ? `<button class="text-button" data-action="post-reopen" data-id="${id}">Reopen</button>`
    : `<button class="text-button" data-action="post-confirm" data-id="${id}">Still open</button><button class="text-button" data-action="post-close" data-id="${id}">Close</button>`;
}

function listingCard(item) {
  const status = statusOf(item);
  const [label, tag] = STATUS[status];
  const days = age(item);
  return `<article class="job-card my-listing${['closed', 'hidden'].includes(status) ? ' inactive' : ''}"><div class="job-top"><div class="job-title"><div class="company-name">${escape(item.location)}</div><h3>${escape(item.title)}</h3></div><span class="source-tag ${tag}">${label}</span></div>
    <div class="job-meta">${item.details ? `<span>◷ &nbsp;${escape(item.details)}</span>` : ''}<span>Updated ${escape(ageText(days))}</span>${item.lat == null ? '<span>Location not found on the map, so it only matches searches that mention it</span>' : ''}</div>
    ${status === 'hidden' ? `<p class="reminder">Not updated for over ${MAX_SAVED_AGE_DAYS} days, so workers no longer see it. Confirm it is still open to show it again.</p>` : ''}
    ${status === 'expiring' ? `<p class="reminder">Workers stop seeing this in ${MAX_SAVED_AGE_DAYS - days} ${MAX_SAVED_AGE_DAYS - days === 1 ? 'day' : 'days'} unless you confirm it is still open.</p>` : ''}
    <div class="job-bottom"><span>Posted ${escape(ageText(daysAgo(item.postedAt.slice(0, 10), today())))}</span><div>
      ${actions(item)}<button class="text-button" data-action="post-edit" data-id="${escape(item.id)}">Edit</button><button class="text-button danger" data-action="post-delete" data-id="${escape(item.id)}">Delete</button></div></div></article>`;
}

function renderListings() {
  const open = myListings.filter(item => !item.closed).length;
  $('#nav-count').textContent = open;
  $('#listings').innerHTML = `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR OPEN ROLES</div><h1>Job <em>listings.</em></h1><p>Workers see open listings updated in the last ${MAX_SAVED_AGE_DAYS} days. Confirm a listing is still open to keep it showing.</p></div>
    <div class="content-heading compact"><div><div class="eyebrow muted">ALL LISTINGS</div><h2>Your listings <span class="count-pill">${open} open</span></h2></div><button class="outline" data-action="add">＋ &nbsp; Post a listing</button></div>` +
    (myListings.length ? `<div class="jobs">${myListings.map(listingCard).join('')}</div>`
      : `<div class="empty-state"><div class="empty-icon">＋</div><h3>${loaded ? 'No listings yet' : 'Loading your listings…'}</h3><p>Post an open role so nearby workers can find it.</p><button class="outline" data-action="add">＋ &nbsp; Post a listing</button></div>`);
}

function renderDashboard() {
  const name = account ? displayName(account) : '';
  $('#dash-greeting').innerHTML = name ? `${escape(name)} <em>dashboard.</em>` : 'Your <em>dashboard.</em>';
  const by = status => myListings.filter(item => statusOf(item) === status);
  const counts = [
    ['Open and showing', by('open').length + by('expiring').length, '✳'],
    ['Confirm within a week', by('expiring').length, '◷'],
    ['Hidden from workers', by('hidden').length, '!'],
    ['Closed', by('closed').length, '▤']
  ];
  $('#dash-stats').innerHTML = counts.map(([label, count, icon]) => `<a class="stat" href="#listings"><span>${icon}</span><strong>${count}</strong><small>${label}</small></a>`).join('');
  const attention = [...by('hidden'), ...by('expiring')];
  $('#dash-attention').innerHTML = attention.length
    ? `<div class="dash-list">${attention.map(item => `<div class="dash-row"><div class="job-title"><div class="company-name">${escape(item.location)}</div><h3>${escape(item.title)}</h3></div><span class="status-tag">${STATUS[statusOf(item)][0]}</span><button class="small-primary" data-action="post-confirm" data-id="${escape(item.id)}">Still open</button></div>`).join('')}</div>`
    : `<div class="empty-state compact-empty"><h3>${loaded ? 'All caught up' : 'Loading…'}</h3><p>${myListings.some(item => !item.closed) ? 'Every open listing is showing to workers.' : 'When you post a listing, reminders to keep it current show up here.'}</p></div>`;
  const recent = myListings.slice(0, 3);
  $('#dash-recent').innerHTML = recent.length
    ? `<div class="dash-list">${recent.map(item => `<a class="dash-row" href="#listings"><div class="job-title"><div class="company-name">${escape(item.location)}${item.details ? ` • ${escape(item.details)}` : ''}</div><h3>${escape(item.title)}</h3></div><span class="status-tag">${STATUS[statusOf(item)][0]}</span></a>`).join('')}</div>`
    : `<div class="empty-state compact-empty"><h3>No listings yet</h3><p>Post your first open role to reach nearby workers.</p><button class="outline" data-action="add">＋ &nbsp; Post a listing</button></div>`;
  if (account) {
    const p = account.profile;
    $('#dash-business').innerHTML = `<div class="trust-card"><span>◈</span><div><strong>${escape(p.businessName)}</strong><p>${[p.location, p.contactName, p.phone].filter(Boolean).map(escape).join('<br>')}</p><a class="text-link" href="#profile">Edit business profile →</a></div></div>`;
  }
}

function renderAccount() {
  if (!account) return;
  const name = displayName(account) || account.username || account.email;
  $('#avatar').textContent = name.slice(0, 1).toUpperCase();
  $('#avatar').title = `${name} (employer)`;
  $('#profile').innerHTML = renderAccountPage(account);
}

function render() {
  renderDashboard();
  renderListings();
}

async function changeListing(method, id, body = {}) {
  const response = await fetch(id ? `/api/listings/${id}` : '/api/listings', { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not save the listing.');
  await loadMyListings();
  return data;
}

function openPost(listing = null) {
  const form = $('#post-form');
  form.reset();
  $('#post-heading').textContent = listing ? 'Edit listing' : 'Post a listing';
  form.elements.id.value = listing?.id || '';
  for (const key of ['title', 'location', 'details', 'url', 'contact']) form.elements[key].value = listing?.[key] || (key === 'location' ? account?.profile.location || '' : '');
  $('#post-dialog').showModal();
}

document.addEventListener('click', async event => {
  const close = event.target.closest('[data-close]');
  if (close) { $(`#${close.dataset.close}`).close(); return; }
  if (event.target.closest('#sign-out, #top-sign-out')) { signOut(); return; }
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  if (action === 'add') { event.preventDefault(); openPost(); return; }
  if (action === 'post-edit') { openPost(myListings.find(item => item.id === id)); return; }
  if (!['post-confirm', 'post-close', 'post-reopen', 'post-delete'].includes(action)) return;
  if (action === 'post-delete' && !confirm('Delete this listing? Workers will no longer see it.')) return;
  try {
    if (action === 'post-delete') await changeListing('DELETE', id);
    else await changeListing('PUT', id, action === 'post-confirm' ? {} : { closed: action === 'post-close' });
    toast({ 'post-confirm': 'Thanks. The listing shows for another 30 days.', 'post-close': 'Listing closed.', 'post-reopen': 'Listing reopened.', 'post-delete': 'Listing deleted.' }[action]);
  } catch (error) { toast(error.message); }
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

window.addEventListener('hashchange', () => showPage(PAGES));
renderAccount();
render();
showPage(PAGES);
loadMyListings();
