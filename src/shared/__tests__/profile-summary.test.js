import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyJobProfile, SECTIONS } from '../job-profile.js';
import { PROFILE_CARDS, availabilityHeadline, cardFor, initials, nextCardAfter, plainLabel, profileCompleteness, profileHeadline } from '../profile-summary.js';

const account = { fullName: 'Sam Lee', phone: '555-0100', location: 'Austin, TX' };
const complete = () => ({
  ...emptyJobProfile(),
  availability: ['Mon.evening', 'Tue.evening', 'Sat.morning'], hoursPerWeek: '15-29', near: 10,
  age: '18-plus', workAuth: 'yes', roles: ['food', 'cashier', 'delivery'], level: '1-3', startDate: '2026-12-20', payFloor: '17',
  certs: ['food-handler'], transport: 'transit', reference: 'Pat, 555-0111'
});

test('every question belongs to exactly one card', () => {
  for (const section of SECTIONS) assert.ok(cardFor(section.id), `${section.id} has a card`);
  const listed = PROFILE_CARDS.flatMap(card => card.sections);
  assert.equal(new Set(listed).size, listed.length);
  assert.equal(listed.length, SECTIONS.length);
});

test('an empty profile is 0 percent complete and points at the first required step', () => {
  const result = profileCompleteness(null, {});
  assert.equal(result.percent, 0);
  assert.equal(result.ready, false);
  assert.equal(result.complete, false);
  assert.equal(result.next.id, 'basics');
  assert.equal(result.next.card, 'about');
  assert.equal(result.items.length, SECTIONS.length);
});

test('a finished profile is 100 percent with nothing left to suggest', () => {
  const result = profileCompleteness(complete(), account);
  assert.equal(result.percent, 100);
  assert.equal(result.complete, true);
  assert.equal(result.ready, true);
  assert.equal(result.next, null);
  assert.ok(Object.values(result.cards).every(card => card.done && card.points === 0));
});

test('once the required answers are in, the suggestion is the most valuable optional one', () => {
  const profile = { ...complete(), startDate: '', payFloor: '', certs: [], transport: '', reference: '' };
  const result = profileCompleteness(profile, account);
  assert.equal(result.ready, true);
  assert.equal(result.percent, 75);
  assert.equal(result.next.id, 'start');
});

test('card progress counts answered questions and the points still to earn', () => {
  const profile = { ...complete(), certs: [] };
  const { cards } = profileCompleteness(profile, account);
  assert.deepEqual(cards.skills, { done: false, answered: 1, total: 2, points: 5 });
  assert.equal(cards.availability.done, true);
});

test('initials use the first and last word of the name', () => {
  assert.equal(initials('Maya Chen'), 'MC');
  assert.equal(initials('  sam '), 'S');
  assert.equal(initials('Ana Maria de la Cruz'), 'AC');
  assert.equal(initials(''), '?');
  assert.equal(initials(undefined), '?');
});

test('labels lose their leading emoji', () => {
  assert.equal(plainLabel('🍔 Food service'), 'Food service');
  assert.equal(plainLabel('Under 1 year'), 'Under 1 year');
});

test('the headline lists up to two roles and the experience level', () => {
  assert.equal(profileHeadline(complete()), 'Food service, Cashier +1 · 1-3 years experience');
  assert.equal(profileHeadline({ ...emptyJobProfile(), roles: ['food'], level: 'first-job' }), 'Food service · First job');
  assert.equal(profileHeadline(emptyJobProfile()), '');
  assert.equal(profileHeadline(null), '');
});

test('the availability headline counts days and shows hours', () => {
  assert.equal(availabilityHeadline(complete()), 'Open 3 days a week · 15-29 hrs');
  assert.equal(availabilityHeadline({ ...emptyJobProfile(), availability: ['Sat.morning', 'Sat.evening'] }), 'Open 1 day a week');
  assert.equal(availabilityHeadline(emptyJobProfile()), '');
});

test('the headline includes roles a job seeker added themselves', () => {
  assert.equal(profileHeadline({ roles: ['food'], customRoles: ['Dog walker'], level: '1-3' }), 'Food service, Dog walker · 1-3 years experience');
  assert.equal(profileHeadline({ roles: [], customRoles: ['Dog walker'] }), 'Dog walker');
});

test('Save and next only moves down the page and ends, so skipped optional cards never loop', () => {
  const account = { fullName: 'Sam Lee', phone: '555-0100', location: 'Austin, TX' };
  const profile = { ...emptyJobProfile(), roles: ['food'], level: '1-3' };
  // Walk the way a job seeker would who answers nothing new on each card: every hop must go forward.
  const order = PROFILE_CARDS.map(card => card.id);
  const visited = [];
  let at = 'experience';
  while (at && visited.length < 20) {
    visited.push(at);
    at = nextCardAfter(at, profile, account)?.id;
  }
  assert.deepEqual(visited, ['experience', 'skills', 'preferences', 'eligibility', 'reference']);
  assert.ok(visited.every((id, index) => index === 0 || order.indexOf(id) > order.indexOf(visited[index - 1])));
  assert.equal(nextCardAfter('reference', profile, account), null, 'the last card has no next');
  assert.equal(nextCardAfter('skills', { ...profile, certs: ['cpr'], transport: 'car', near: 5, startDate: '2026-12-20', payFloor: '17', age: '18-plus', workAuth: 'yes', referenceNone: true }, account), null, 'nothing unfinished below');
});
