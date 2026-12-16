// Which page each path serves, and which role may open it. Workers and employers each get
// their own app page; neither can open the other's, and the API endpoints behind the
// worker's job search answer workers only.
import { landingFor } from './auth/index.js';

const LANDING = 'client/landing/landing.html';
const EMPLOYERS = 'client/landing/employers.html';

export const PAGES = {
  '/worker': { file: 'client/worker/worker.html', role: 'worker' },
  '/employer': { file: 'client/employer/employer.html', role: 'employer' },
  '/login': { file: 'client/auth/login.html' },
  '/signup': { file: 'client/auth/signup.html' }
};

// Returns { redirect } or { file } for a page path, or null when the path is not a page.
export function routePage(pathname, user) {
  // The home page is the public landing page; signed-in people go straight to their dashboard.
  if (pathname === '/' || pathname === '/index.html') return user ? { redirect: landingFor(user) } : { file: LANDING };
  // The public "For employers" page; signed-in people go to their own dashboard.
  if (pathname.replace(/\/$/, '') === '/employers') return user ? { redirect: landingFor(user) } : { file: EMPLOYERS };
  const page = PAGES[pathname.replace(/\/$/, '')] || PAGES[pathname];
  if (!page) return null;
  // The sign-in pages send signed-in people to their own dashboard.
  if (!page.role) return user ? { redirect: landingFor(user) } : { file: page.file };
  if (!user) return { redirect: '/login' };
  if (user.role !== page.role) return { redirect: landingFor(user) };
  return { file: page.file };
}

// API paths only one role may call. Listings and auth check roles themselves.
export const API_ROLES = {
  '/api/geocode': 'worker'
};

// Returns null when the request may go ahead, else { status, error }.
export function apiAccess(pathname, user) {
  const role = API_ROLES[pathname];
  if (!role) return null;
  if (!user) return { status: 401, error: 'Sign in first.' };
  if (user.role !== role) return { status: 403, error: role === 'worker' ? 'Job search is for job seeker accounts.' : 'This is for hiring accounts.' };
  return null;
}
