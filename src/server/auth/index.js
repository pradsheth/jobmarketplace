// Shared sign-in for employers and workers: username/password or Google, cookie sessions.
// createAuth() returns a request handler for /api/auth/* and /auth/google/*, plus helpers
// server.js uses to protect the app page.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { AuthStore, StoreConflict } from './store.js';
import { burnPasswordCheck, hashPassword, verifyPassword } from './passwords.js';
import { authorizationUrl, exchangeCode, pkcePair } from './google.js';
import { validateJobProfile } from '../../shared/job-profile.js';
import { PROFILE_FIELDS, normalizeEmail, normalizeUsername, validateCredentials, validateProfile, validateRole } from './validate.js';

export const SESSION_COOKIE = 'shiftly_session';
const OAUTH_COOKIE = 'shiftly_oauth';
const PENDING_COOKIE = 'shiftly_pending';
const TEN_MINUTES = 10 * 60 * 1000;

// Each role has its own app page; sign-in sends people to their own dashboard.
export const landingFor = user => user.role === 'employer' ? '/employer#dashboard' : '/worker#dashboard';

export function publicUser(user) {
  return { id: user.id, username: user.username, email: user.email, role: user.role, profile: user.profile, ...(user.role === 'worker' ? { jobProfile: user.jobProfile || null } : {}), google: Boolean(user.googleSub), password: Boolean(user.passwordHash) };
}

export function parseCookies(header = '') {
  const cookies = {};
  for (const part of header.split(';')) {
    const index = part.indexOf('=');
    if (index > 0) {
      try { cookies[part.slice(0, index).trim()] = decodeURIComponent(part.slice(index + 1).trim()); } catch { /* ignore bad cookie */ }
    }
  }
  return cookies;
}

export function createAuth({ dataDir, env = process.env, fetchImpl = fetch, log = () => {} }) {
  const store = new AuthStore(dataDir);
  const appUrl = (env.APP_URL || `http://localhost:${env.PORT || 3000}`).replace(/\/$/, '');
  const secure = appUrl.startsWith('https://');
  const google = env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
    ? { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, redirectUri: `${appUrl}/auth/google/callback` }
    : null;
  let secret = env.SESSION_SECRET;
  if (!secret || secret.length < 32) {
    if (secure) throw new Error('SESSION_SECRET must be set to at least 32 characters when APP_URL uses https.');
    log('SESSION_SECRET is not set (or shorter than 32 characters); using a random one for this run. Google sign-ins in progress will not survive a restart.');
    secret = randomBytes(32).toString('hex');
  }
  const pending = new Map(); // Google sign-ins waiting for the person to pick a role.
  const failures = new Map(); // Failed password attempts per IP, for a simple lockout.

  const sign = value => {
    const body = Buffer.from(JSON.stringify(value)).toString('base64url');
    return `${body}.${createHmac('sha256', secret).update(body).digest('base64url')}`;
  };
  const unsign = token => {
    const [body, mac] = String(token || '').split('.');
    if (!body || !mac) return null;
    const expected = createHmac('sha256', secret).update(body).digest();
    const given = Buffer.from(mac, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    const value = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    return value.exp > Date.now() ? value : null;
  };

  const cookie = (name, value, { maxAge, path = '/' } = {}) =>
    `${name}=${encodeURIComponent(value)}; Path=${path}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${maxAge !== undefined ? `; Max-Age=${maxAge}` : ''}`;
  const clear = (name, path = '/') => cookie(name, '', { maxAge: 0, path });

  const json = (res, status, body, cookies = []) => {
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
    res.end(JSON.stringify(body));
  };
  const redirect = (res, location, cookies = []) => {
    res.writeHead(302, { Location: location, 'Cache-Control': 'no-store', ...(cookies.length ? { 'Set-Cookie': cookies } : {}) });
    res.end();
  };

  async function readJson(req, { limit = 20000 } = {}) {
    if (!String(req.headers['content-type'] || '').startsWith('application/json')) throw new HttpError(415, 'Send JSON.');
    const origin = req.headers.origin;
    if (origin && origin !== appUrl && origin !== `http://${req.headers.host}` && origin !== `https://${req.headers.host}`) throw new HttpError(403, 'Cross-site request blocked.');
    let body = '';
    for await (const chunk of req) {
      body += chunk;
      if (body.length > limit) throw new HttpError(413, 'Request too large.');
    }
    try { return JSON.parse(body || '{}'); } catch { throw new HttpError(400, 'Invalid JSON.'); }
  }

  const ip = req => req.socket.remoteAddress || 'unknown';
  function checkLockout(req) {
    const entry = failures.get(ip(req));
    if (entry && entry.count >= 10 && entry.until > Date.now()) throw new HttpError(429, 'Too many failed sign-in attempts. Try again in 15 minutes.');
  }
  function recordFailure(req) {
    const key = ip(req);
    const entry = failures.get(key);
    const fresh = !entry || entry.until <= Date.now();
    failures.set(key, { count: fresh ? 1 : entry.count + 1, until: Date.now() + 15 * 60 * 1000 });
    if (failures.size > 10000) failures.delete(failures.keys().next().value);
  }

  async function startSession(user) {
    const { token } = await store.createSession(user.id);
    return cookie(SESSION_COOKIE, token, { maxAge: 14 * 24 * 60 * 60 });
  }

  const currentUser = req => store.userForSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);

  function takePending(req, remove = false) {
    const id = parseCookies(req.headers.cookie)[PENDING_COOKIE];
    const entry = id && pending.get(id);
    if (!entry || entry.exp <= Date.now()) return null;
    if (remove) pending.delete(id);
    return entry;
  }

  const routes = {
    'GET /api/auth/config': async (req, res) => json(res, 200, { google: Boolean(google), profileFields: PROFILE_FIELDS }),

    'GET /api/auth/me': async (req, res) => {
      const user = await currentUser(req);
      if (!user) return json(res, 401, { error: 'Not signed in.' });
      json(res, 200, { user: publicUser(user), landing: landingFor(user) });
    },

    'POST /api/auth/signup': async (req, res) => {
      const body = await readJson(req);
      const roleError = validateRole(body.role);
      if (roleError) throw new HttpError(400, roleError);
      const credentialError = validateCredentials(body);
      if (credentialError) throw new HttpError(400, credentialError);
      const { profile, error } = validateProfile(body.role, body.profile);
      if (error) throw new HttpError(400, error);
      const user = await store.createUser({ username: normalizeUsername(body.username), email: normalizeEmail(body.email), passwordHash: await hashPassword(body.password), role: body.role, profile });
      json(res, 201, { user: publicUser(user), landing: landingFor(user) }, [await startSession(user)]);
    },

    'POST /api/auth/login': async (req, res) => {
      checkLockout(req);
      const body = await readJson(req);
      const login = String(body.login || '').trim().toLowerCase();
      const password = typeof body.password === 'string' ? body.password.slice(0, 200) : '';
      const user = login && await store.findByLogin(login);
      const ok = user?.passwordHash ? await verifyPassword(password, user.passwordHash) : await burnPasswordCheck(password);
      if (!ok) {
        recordFailure(req);
        const hint = user && !user.passwordHash ? ' This account uses Google sign-in.' : '';
        throw new HttpError(401, `That username or password is not right.${hint}`);
      }
      failures.delete(ip(req));
      json(res, 200, { user: publicUser(user), landing: landingFor(user) }, [await startSession(user)]);
    },

    'POST /api/auth/logout': async (req, res) => {
      await readJson(req);
      await store.deleteSession(parseCookies(req.headers.cookie)[SESSION_COOKIE]);
      json(res, 200, { ok: true }, [clear(SESSION_COOKIE)]);
    },

    'PUT /api/auth/profile': async (req, res) => {
      const user = await currentUser(req);
      if (!user) throw new HttpError(401, 'Not signed in.');
      const body = await readJson(req);
      const { profile, error } = validateProfile(user.role, body.profile);
      if (error) throw new HttpError(400, error);
      json(res, 200, { user: publicUser(await store.updateProfile(user.id, profile)) });
    },

    // The worker's universal job profile (availability, distance, eligibility, roles, experience...).
    'PUT /api/auth/job-profile': async (req, res) => {
      const user = await currentUser(req);
      if (!user) throw new HttpError(401, 'Not signed in.');
      if (user.role !== 'worker') throw new HttpError(403, 'Job profiles are for job seeker accounts.');
      const body = await readJson(req);
      const { jobProfile, error } = validateJobProfile(body.jobProfile, { location: user.profile?.location });
      if (error) throw new HttpError(400, error);
      json(res, 200, { user: publicUser(await store.updateJobProfile(user.id, jobProfile)) });
    },

    'GET /api/auth/pending': async (req, res) => {
      const entry = takePending(req);
      if (!entry) return json(res, 404, { error: 'No Google sign-up in progress.' });
      json(res, 200, { email: entry.email, name: entry.name, role: entry.role });
    },

    'POST /api/auth/google/complete': async (req, res) => {
      const body = await readJson(req);
      const entry = takePending(req);
      if (!entry) throw new HttpError(400, 'Your Google sign-in expired. Start again.');
      const roleError = validateRole(body.role);
      if (roleError) throw new HttpError(400, roleError);
      const { profile, error } = validateProfile(body.role, body.profile);
      if (error) throw new HttpError(400, error);
      const user = await store.createUser({ email: entry.email, googleSub: entry.sub, role: body.role, profile });
      takePending(req, true);
      json(res, 201, { user: publicUser(user), landing: landingFor(user) }, [await startSession(user), clear(PENDING_COOKIE)]);
    },

    'GET /auth/google/start': async (req, res, url) => {
      if (!google) return redirect(res, '/login?error=google_off');
      const { verifier, challenge } = pkcePair();
      const state = randomBytes(16).toString('base64url');
      const nonce = randomBytes(16).toString('base64url');
      const role = ['employer', 'worker'].includes(url.searchParams.get('role')) ? url.searchParams.get('role') : null;
      const flow = sign({ state, verifier, nonce, role, exp: Date.now() + TEN_MINUTES });
      redirect(res, authorizationUrl({ ...google, state, challenge, nonce }), [cookie(OAUTH_COOKIE, flow, { maxAge: 600, path: '/auth/google' })]);
    },

    'GET /auth/google/callback': async (req, res, url) => {
      const done = [clear(OAUTH_COOKIE, '/auth/google')];
      const flow = unsign(parseCookies(req.headers.cookie)[OAUTH_COOKIE]);
      if (!google || !flow || url.searchParams.get('state') !== flow.state) return redirect(res, '/login?error=google_state', done);
      if (url.searchParams.get('error') || !url.searchParams.get('code')) return redirect(res, '/login?error=google_cancelled', done);
      let identity;
      try {
        identity = await exchangeCode({ ...google, code: url.searchParams.get('code'), verifier: flow.verifier, nonce: flow.nonce, fetchImpl });
      } catch (error) {
        log(`Google sign-in failed: ${error.message}`);
        return redirect(res, '/login?error=google_failed', done);
      }
      const existing = await store.findByGoogleSub(identity.sub);
      if (existing) return redirect(res, landingFor(existing), [...done, await startSession(existing)]);
      // Do not attach Google to a password account automatically: anyone could have
      // registered that email with a password before its owner signed in with Google.
      if (await store.findByEmail(identity.email)) return redirect(res, '/login?error=email_exists', done);
      const id = randomBytes(24).toString('base64url');
      pending.set(id, { ...identity, role: flow.role, exp: Date.now() + TEN_MINUTES });
      for (const [key, entry] of pending) if (entry.exp <= Date.now()) pending.delete(key);
      redirect(res, '/signup?google=1', [...done, cookie(PENDING_COOKIE, id, { maxAge: 600 })]);
    }
  };

  async function handle(req, res, url) {
    const route = routes[`${req.method} ${url.pathname}`];
    if (!route) return false;
    try {
      await route(req, res, url);
    } catch (error) {
      if (error instanceof HttpError) json(res, error.status, { error: error.message });
      else if (error instanceof StoreConflict) json(res, 409, { error: error.message });
      else { log(`Auth error: ${error.stack || error.message}`); json(res, 500, { error: 'Something went wrong. Try again.' }); }
    }
    return true;
  }

  return { handle, currentUser, readJson, json, google: Boolean(google), store };
}

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
