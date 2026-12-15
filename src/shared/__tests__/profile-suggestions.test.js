import test from 'node:test';
import assert from 'node:assert/strict';
import { addOwn, isCustomPay, payText, startOptions, suggestedBadges, validPay } from '../profile-suggestions.js';

test('suggestions follow the roles picked and never repeat', () => {
  const { certs, skills } = suggestedBadges(['food', 'barista']);
  assert.deepEqual(certs, ['food-handler', 'servsafe']);
  assert.equal(new Set(skills).size, skills.length);
  assert.ok(skills.includes('customer-service'));
  assert.deepEqual(suggestedBadges([]), { certs: [], skills: [] });
  assert.deepEqual(suggestedBadges(['open']), { certs: [], skills: [] }, 'open to anything has no hints');
});

test('start options are tap-ready dates counted from today', () => {
  const options = startOptions('2026-12-28');
  assert.deepEqual(options.map(option => option.date), ['2026-12-28', '2027-01-04', '2027-01-11', '2027-01-27']);
  assert.equal(options[0].label, 'Right away');
});

test('pay reads naturally for ready-made and custom answers', () => {
  assert.equal(payText('17'), '$17 an hour');
  assert.equal(payText('21-plus'), '$21+ an hour');
  assert.equal(payText('flexible'), 'Flexible');
  assert.equal(payText('24'), '$24 an hour');
  assert.equal(payText(''), '');
  assert.equal(isCustomPay('24'), true);
  assert.equal(isCustomPay('17'), false);
  assert.equal(isCustomPay(''), false);
  assert.equal(validPay('18'), true);
  assert.equal(validPay('7'), false);
  assert.equal(validPay('100'), false);
  assert.equal(validPay('abc'), false);
});

test('adding your own answer trims, ignores blanks and repeats, and stops at the limit', () => {
  assert.deepEqual(addOwn([], '  Dog   walker '), { list: ['Dog walker'], added: true, reason: '' });
  assert.equal(addOwn(['Dog walker'], 'dog WALKER').added, false);
  assert.match(addOwn(['Dog walker'], 'dog WALKER').reason, /already there/);
  assert.deepEqual(addOwn(['a'], '   '), { list: ['a'], added: false, reason: '' });
  const full = Array.from({ length: 8 }, (_, index) => `item ${index}`);
  assert.equal(addOwn(full, 'one more').added, false);
  assert.match(addOwn(full, 'one more').reason, /plenty/);
  assert.equal(addOwn([], 'x'.repeat(100)).list[0].length, 40);
});
