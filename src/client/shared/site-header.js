// Fills the shared signed-out header on the landing, sign in and sign up pages: <header id="site-header" data-active="worker">.
import { mountSignedOutHeader } from './app-header.js';
const element = document.getElementById('site-header');
const path = location.pathname.replace(/\/$/, '');
const page = path === '/login' ? 'login' : path === '/signup' ? 'signup' : 'landing';
// The sign-up page opened for employers (/signup?role=employer) highlights "For employers".
const employerSignup = page === 'signup' && new URLSearchParams(location.search).get('role') === 'employer';
if (element) mountSignedOutHeader(element, employerSignup ? 'employer' : element.dataset.active || null, page);
