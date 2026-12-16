// Sign-in and sign-up pages.
import { profileInputs, readProfile } from '../shared/account.js';

const $ = selector => document.querySelector(selector);
const page = document.querySelector('main').dataset.page;
const params = new URLSearchParams(location.search);
const messages = {
  google_off: 'Google sign-in is not set up on this server yet. Use a username and password.',
  google_state: 'That Google sign-in expired or was started in another tab. Try again.',
  google_cancelled: 'Google sign-in was cancelled.',
  google_failed: 'Google sign-in did not work. Try again, or use a username and password.',
  email_exists: 'An account with that Google email already exists with a password. Sign in with your username and password.'
};

function showError(message) {
  $('#auth-error').textContent = message;
  $('#auth-error').hidden = !message;
  if (message) $('#auth-error').scrollIntoView({ block: 'nearest' });
}

async function post(url, body) {
  const response = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || 'Something went wrong. Try again.');
  return data;
}

async function submitting(form, action) {
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  showError('');
  try { await action(); } catch (error) { showError(error.message); } finally { button.disabled = false; }
}

const config = await fetch('/api/auth/config').then(r => r.json()).catch(() => ({ google: false, profileFields: {} }));
if (messages[params.get('error')]) showError(messages[params.get('error')]);

if (page === 'login') {
  $('#google-button').hidden = $('#google-divider').hidden = !config.google;
  $('#login-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    const { login, password } = Object.fromEntries(new FormData(form));
    if (!login.trim() || !password) { showError('Enter your username or email and your password.'); return; }
    submitting(form, async () => { location.href = (await post('/api/auth/login', { login, password })).landing; });
  });
}

if (page === 'signup') {
  const pending = params.get('google') ? await fetch('/api/auth/pending').then(r => r.ok ? r.json() : null).catch(() => null) : null;
  if (params.get('google') && !pending) showError('Your Google sign-in expired. Choose Sign up with Google again.');
  if (pending) {
    $('#signup-lead').textContent = `Signed in with Google as ${pending.email}. Tell us how you’ll use NextHour to finish.`;
    $('#credential-fields').remove();
  }
  let role = null;
  const headings = { employer: 'About your business', worker: 'About you' };
  const leads = { employer: 'Create your account, then post your first listing. It takes about a minute.', worker: 'Create your account, then see jobs near you. You can finish your profile later.' };
  document.querySelectorAll('input[name="role"]').forEach(input => input.addEventListener('change', () => {
    role = input.value;
    if (!pending) $('#signup-lead').textContent = leads[role];
    $('#signup-rest').hidden = false;
    $('#google-button').hidden = $('#google-divider').hidden = !config.google || Boolean(pending);
    $('#google-button').href = `/auth/google/start?role=${role}`;
    $('#profile-heading').textContent = headings[role];
    const fields = $('#profile-fields');
    const kept = readProfile(fields);
    fields.innerHTML = profileInputs(config.profileFields[role] || [], { ...kept, ...(pending?.name ? { fullName: kept.fullName || pending.name, contactName: kept.contactName || pending.name } : {}) });
  }));
  // /signup?role=employer (from "For employers") opens with that choice made.
  const asked = { employer: 'employer', worker: 'worker' }[params.get('role')];
  const preselected = (pending?.role || asked) && document.querySelector(`input[name="role"][value="${pending?.role || asked}"]`);
  if (preselected) { preselected.checked = true; preselected.dispatchEvent(new Event('change')); }
  $('#signup-form').addEventListener('submit', event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!role) { showError('Choose “I’m hiring” or “I’m a job seeker” first.'); return; }
    if (!form.reportValidity()) return;
    const profile = readProfile($('#profile-fields'));
    submitting(form, async () => {
      const data = pending
        ? await post('/api/auth/google/complete', { role, profile })
        : await post('/api/auth/signup', { role, profile, ...Object.fromEntries(['username', 'email', 'password'].map(key => [key, form.elements[key].value])) });
      location.href = data.landing;
    });
  });
}
