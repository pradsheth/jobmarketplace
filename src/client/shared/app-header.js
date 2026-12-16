// The one header every NextHour page shares.
//   Signed out (landing, sign in, sign up): logo, "For job seekers" and "For employers", Sign in, Create account.
//   Signed in (job seeker and employer apps): logo, where you are, the main action for your role, and an account menu
//   that says who you are signed in as, what kind of account it is, and holds Sign out.
// The section links (Jobs, Saved, Listings and so on) stay in the side nav on desktop and the tab bar on phones, so nothing
// is listed twice. Markup is built here once, so a change to the header lands on every page.
const escape = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const BRAND = href => `<a class="brand" href="${href}" aria-label="NextHour home"><img class="brand-logo" src="/client/shared/logo.svg" alt=""><span class="brand-name">Next<span class="brand-hour">Hour</span></span></a>`;

// What each signed-in role sees in the account menu and as its main action.
export const ROLES = {
  employer: { label: 'Employer account', home: '#dashboard', profile: ['#profile', 'Business profile'], action: ['#new', 'Post a listing', 'Post'] },
  worker: { label: 'Job seeker account', home: '#discover', profile: ['#profile', 'My profile'], action: null }
};

// active: 'worker' | 'employer' | null (which audience page this is). page: 'landing' | 'login' | 'signup'.
// "For job seekers" is the home page; "For employers" opens sign-up with that choice made. The page you are on is never offered again.
export function signedOutHeader(active = null, page = 'landing') {
  const link = (key, href, text) => `<a class="hdr-link${active === key ? ' current' : ''}" href="${href}"${active === key ? ' aria-current="page"' : ''}>${text}</a>`;
  return `<div class="hdr-inner">${BRAND('/')}
    <nav class="hdr-audience" aria-label="Who NextHour is for">${link('worker', '/', 'For job seekers')}${link('employer', '/signup?role=employer', 'For employers')}</nav>
    <div class="hdr-right"><a class="hdr-link hdr-signin${page === 'login' ? ' current' : ''}" href="/login" data-cta="login"${page === 'login' ? ' aria-current="page"' : ''}>Sign in</a>${page === 'signup' ? '' : '<a class="hdr-button" href="/signup" data-cta="signup-nav">Create account</a>'}</div></div>`;
}

export function mountSignedOutHeader(element, active, page) {
  element.className = 'app-header signed-out';
  element.innerHTML = signedOutHeader(active, page);
}

// Signed-in header. The name and avatar fill in once the account has loaded (setHeaderUser).
export function appHeader(role) {
  const { label, home, action } = ROLES[role];
  return `<div class="hdr-inner">${BRAND(home)}<span class="hdr-page" id="breadcrumb" aria-live="polite"></span>
    <div class="hdr-right">${action ? `<a class="hdr-button" id="post-cta" href="${action[0]}"><span aria-hidden="true">＋</span><span class="hdr-long">${action[1]}</span><span class="hdr-short">${action[2]}</span></a>` : ''}
      <div class="acct-menu" id="acct-menu"><button type="button" class="acct-trigger" id="acct-trigger" aria-haspopup="true" aria-expanded="false" aria-controls="acct-panel" aria-label="Account menu"><span class="avatar" id="avatar" aria-hidden="true"></span><span class="acct-who"><b id="acct-name">Your account</b><small>${label}</small></span><span class="acct-caret" aria-hidden="true">▾</span></button>
        <div class="acct-panel" id="acct-panel" hidden></div></div></div></div>`;
}

export function mountAppHeader(element, role) {
  element.className = 'app-header';
  element.innerHTML = appHeader(role);
  const trigger = element.querySelector('#acct-trigger');
  const panel = element.querySelector('#acct-panel');
  const close = (restore = false) => { panel.hidden = true; trigger.setAttribute('aria-expanded', 'false'); if (restore) trigger.focus(); };
  trigger.addEventListener('click', () => {
    const open = panel.hidden;
    panel.hidden = !open;
    trigger.setAttribute('aria-expanded', String(open));
    if (open) panel.querySelector('a, button')?.focus();
  });
  document.addEventListener('click', event => { if (!panel.hidden && !event.target.closest('#acct-menu')) close(); });
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && !panel.hidden) close(true); });
  // Choosing a link in the menu closes it. Sign out is handled by each app (button id top-sign-out).
  panel.addEventListener('click', event => { if (event.target.closest('a')) close(); });
  window.addEventListener('hashchange', () => close());
}

// Fills in who is signed in. name: business or person name; email: the account email.
export function setHeaderUser(role, { name, email }) {
  const { label, profile } = ROLES[role];
  const shown = name || email || 'Your account';
  document.getElementById('avatar').textContent = shown.slice(0, 1).toUpperCase();
  document.getElementById('acct-name').textContent = shown;
  document.getElementById('acct-panel').innerHTML = `<div class="acct-head"><span class="avatar big" aria-hidden="true">${escape(shown.slice(0, 1).toUpperCase())}</span><div><b>${escape(shown)}</b><small>${label}</small>${email ? `<small class="acct-email">${escape(email)}</small>` : ''}</div></div>
    <a class="acct-item" href="${profile[0]}">${profile[1]}</a>
    <button type="button" class="acct-item" id="top-sign-out">Sign out</button>`;
}
