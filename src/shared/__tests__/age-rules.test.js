import test from 'node:test';
import assert from 'node:assert/strict';
import { meetsMinAge, suggestMinAge, validMinAge } from '../age-rules.js';
import { SHIFT_PRESETS, TEMPLATES, defaultHiring, hiringFromTemplate, parseDescription, parseSpoken, rank, validateHiring } from '../hiring.js';
import { emptyJobProfile } from '../job-profile.js';

const worker = change => ({ ...emptyJobProfile(), availability: SHIFT_PRESETS['weekday-mornings'], near: 10, level: 'first-job', education: 'high-school', ...change });
const barista = () => hiringFromTemplate(TEMPLATES.find(template => template.id === 'barista'));

test('age bands only meet the minimum ages they guarantee', () => {
  assert.equal(meetsMinAge('under-16', 16), false);
  assert.equal(meetsMinAge('16-17', 16), true);
  assert.equal(meetsMinAge('16-17', 18), false);
  assert.equal(meetsMinAge('18-plus', 18), true);
  assert.equal(meetsMinAge('under-16', 0), true);
  assert.equal(meetsMinAge('under-16', undefined), true);
});

test('roles get a sensible default: 18 to drive or serve alcohol, 16 for the rest', () => {
  assert.equal(suggestMinAge('Delivery driver'), 18);
  assert.equal(suggestMinAge('Bartender'), 18);
  assert.equal(suggestMinAge('Barista'), 16);
  assert.equal(suggestMinAge('Cashier'), 16);
  assert.equal(suggestMinAge(''), 16);
  for (const template of TEMPLATES) assert.equal(hiringFromTemplate(template).minAge, suggestMinAge(template.title));
});

test('reported bug: an under-16 high schooler is not a fit for a barista listing', () => {
  const ranking = rank({ jobProfile: worker({ age: 'under-16' }), hiring: barista(), today: '2026-12-16' });
  assert.equal(ranking.fit, false);
  assert.equal(ranking.tooYoung, true);
  assert.ok(ranking.failed.includes('Must be 16+'));
  assert.equal(rank({ jobProfile: worker({ age: '16-17' }), hiring: barista(), today: '2026-12-16' }).fit, true);
});

test('an 18+ listing turns away 16 and 17 year olds, and any-age listings welcome everyone', () => {
  assert.equal(rank({ jobProfile: worker({ age: '16-17' }), hiring: { ...barista(), minAge: 18 }, today: '2026-12-16' }).tooYoung, true);
  assert.equal(rank({ jobProfile: worker({ age: 'under-16' }), hiring: { ...barista(), minAge: 0 }, today: '2026-12-16' }).tooYoung, false);
});

test('validateHiring accepts only the offered minimum ages', () => {
  assert.equal(validateHiring({ ...defaultHiring(), minAge: 18 }).hiring.minAge, 18);
  assert.equal(validateHiring({ ...defaultHiring(), minAge: undefined }).hiring.minAge, 0);
  assert.ok(validateHiring({ ...defaultHiring(), minAge: 14 }).error);
  assert.equal(validMinAge(21), false);
});

test('pasted and spoken descriptions read an age they state, else fall back to the role', () => {
  assert.equal(parseDescription('Delivery driver\nMust be 18 or older').hiring.minAge, 18);
  assert.equal(parseDescription('Cashier\nAges 16+ welcome').hiring.minAge, 16);
  assert.equal(parseDescription('Delivery courier\nWeekends').hiring.minAge, 18);
  assert.equal(parseSpoken('I need a barista for mornings, $18 an hour').hiring.minAge, 16);
  assert.equal(parseSpoken('I need a delivery driver on weekends').hiring.minAge, 18);
  assert.equal(parseSpoken('I need a cook, must be 18+').hiring.minAge, 18);
});
