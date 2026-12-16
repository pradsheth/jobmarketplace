import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { appHeader, signedOutHeader, ROLES } from '../app-header.js';

const read = path => readFileSync(fileURLToPath(new URL(path, import.meta.url)), 'utf8');

test('signed out, the header offers both audiences, Sign in and Create account', () => {
  const html = signedOutHeader('worker', 'landing');
  for (const text of ['For job seekers', 'For employers', 'Sign in', 'Create account']) assert.ok(html.includes(text), text);
  assert.match(html, /href="\/signup\?role=employer"/);
  assert.match(html, /aria-current="page">For job seekers/);
});

test('the page you are on is not offered again', () => {
  assert.doesNotMatch(signedOutHeader(null, 'signup'), /Create account/);
  assert.match(signedOutHeader(null, 'login'), /aria-current="page"[^>]*>Sign in/);
});

test('signed in, the account menu names the kind of account instead of a vague role label', () => {
  assert.match(appHeader('employer'), /Employer account/);
  assert.match(appHeader('worker'), /Job seeker account/);
  for (const html of [appHeader('employer'), appHeader('worker'), signedOutHeader()]) assert.doesNotMatch(html, /Applicant|Worker/);
});

test('employers get one obvious main action in the header, job seekers do not', () => {
  assert.match(appHeader('employer'), /id="post-cta" href="#new"/);
  assert.doesNotMatch(appHeader('worker'), /post-cta/);
  assert.equal(ROLES.worker.action, null);
});

test('every page loads the shared header and none keeps its own copy of the logo bar', () => {
  for (const page of ['../../employer/employer.html', '../../worker/worker.html']) {
    const html = read(page);
    assert.match(html, /id="app-header"/);
    assert.match(html, /app-header\.css/);
    assert.doesNotMatch(html, /class="topbar"|class="brand"|class="post-cta"/);
  }
  for (const page of ['../../landing/landing.html', '../../auth/login.html', '../../auth/signup.html']) {
    const html = read(page);
    assert.match(html, /id="site-header"/);
    assert.match(html, /site-header\.js/);
  }
});

test('header styles use tokens only', () => {
  assert.doesNotMatch(read('../app-header.css'), /#[0-9a-f]{3,8}\b|font-size:\s*\d+px/i);
});
