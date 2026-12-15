// Signed-in account: shared profile form helpers, the account page, and sign-out.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

// fields: [key, label, maxLength, required] from the server's PROFILE_FIELDS.
export function profileInputs(fields, values = {}) {
  return fields.map(([key, label, max, required]) => {
    const optional = required ? '' : ' <span>(optional)</span>';
    const attrs = `name="${key}" maxlength="${max}"${required ? ' required' : ''}`;
    const value = escape(values[key] || '');
    const name = `<b class="field-name">${escape(label)}${optional}</b>`;
    if (key === 'experience') return `<label class="wide">${name}<textarea ${attrs} rows="3">${value}</textarea></label>`;
    const type = key === 'website' ? 'url' : key === 'phone' ? 'tel' : 'text';
    const auto = { phone: ' autocomplete="tel"', fullName: ' autocomplete="name"', contactName: ' autocomplete="name"', businessName: ' autocomplete="organization"' }[key] || '';
    return `<label>${name}<input type="${type}" ${attrs} value="${value}"${auto}></label>`;
  }).join('');
}

export function readProfile(container) {
  const profile = {};
  container.querySelectorAll('input, textarea').forEach(input => { profile[input.name] = input.value; });
  return profile;
}

// Returns the signed-in user, or null when served without the Node server (npm run start:static).
// The server only serves each app page to its own role; if the role still does not match
// (a page kept from before signing in as someone else), go to this account's own dashboard.
export async function loadAccount(expectedRole) {
  try {
    const response = await fetch('/api/auth/me', { cache: 'no-store' });
    if (response.status === 401) { location.href = '/login'; return new Promise(() => {}); }
    if (!response.ok) return null;
    const { user, landing } = await response.json();
    if (expectedRole && user.role !== expectedRole) { location.replace(landing); return new Promise(() => {}); }
    const config = await fetch('/api/auth/config').then(r => r.json());
    return { ...user, fields: config.profileFields[user.role] || [] };
  } catch {
    return null;
  }
}

export const displayName = user => user.role === 'employer' ? user.profile.businessName : user.profile.fullName;

// Saved details are shown read-only with an Edit button. Fields open, with Cancel and Save changes, only after Edit is
// pressed, and Save changes stays off until something actually changed. Same pattern as the job seeker profile cards.
export function renderAccountPage(user, { heading = true, editing = false } = {}) {
  const employer = user.role === 'employer';
  const head = `<div class="page-heading"><div class="eyebrow"><span>✳</span> ${employer ? 'YOUR BUSINESS' : 'YOUR PROFILE'}</div><h1>${employer ? `Business <em>profile.</em>` : `My <em>profile.</em>`}</h1><p>${employer ? 'Keep your business details current so job seekers know who they are talking to.' : 'Your details fill in application drafts for you.'}</p></div>${employer ? '<div class="banner accent"><span>✎</span><div><b>Your story is on its own page</b><small>Your headline, a note from you, photos and perks. This is what makes people want to work for you.</small></div><a class="small-primary" href="#story">Open Our story</a></div>' : ''}`;
  const title = employer ? 'Business details' : 'Your details';
  const top = `<div class="content-heading compact"><div><div class="eyebrow muted">${employer ? 'BUSINESS PROFILE' : 'JOB SEEKER PROFILE'}</div><h2>${title}</h2></div>${editing ? '' : `<button type="button" class="outline edit-button" data-profile-edit aria-label="Edit ${title.toLowerCase()}"><span aria-hidden="true">✎</span> Edit</button>`}</div>`;
  const details = editing
    ? `<form id="profile-form" class="account-form" novalidate><div class="form-grid">${profileInputs(user.fields, user.profile)}</div>
        <div class="dialog-actions"><button type="button" class="outline" data-profile-cancel>Cancel</button><button class="primary" type="submit" id="profile-save" disabled>Save changes</button></div></form>`
    : `<dl class="acct-facts">${user.fields.map(([key, label]) => { const value = String(user.profile[key] || '').trim(); return `<div><dt>${escape(label)}</dt><dd>${value ? escape(value) : '<span class="acct-empty">Not added yet</span>'}</dd></div>`; }).join('')}</dl>`;
  const account = `<section class="job-card acct-card"><div class="content-heading compact"><div><h2>Account</h2><p>Signed in as ${escape(user.username || user.email)}${user.google ? ' with Google' : ''} · ${escape(user.email)}</p></div><button type="button" class="outline" id="sign-out">Sign out</button></div></section>`;
  return `${heading ? head : ''}<section class="job-card acct-card${editing ? ' editing' : ''}">${top}${details}</section>${account}`;
}

export async function saveProfile(form) {
  const response = await fetch('/api/auth/profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ profile: readProfile(form) }) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Could not save your profile.');
  return data.user;
}

export async function signOut() {
  await fetch('/api/auth/logout', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }).catch(() => {});
  location.href = '/login';
}
