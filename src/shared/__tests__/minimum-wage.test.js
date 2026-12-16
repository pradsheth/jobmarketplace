import assert from 'node:assert/strict';
import { test } from 'node:test';
import { validateJobProfile } from '../job-profile.js';
import { floorMessage, hourlyAmounts, liftToFloor, minimumWage, payBelowFloor, placeOf } from '../minimum-wage.js';
import { isCustomPay, payChoices, payText, validPay } from '../profile-suggestions.js';

const D2026 = new Date('2026-12-16T12:00:00Z');
const D2027 = new Date('2027-01-02T12:00:00Z');

test('places are read from city names, state codes, state names and ZIP codes', () => {
  assert.deepEqual(placeOf('San Jose, CA'), { state: 'CA', city: 'San Jose' });
  assert.deepEqual(placeOf('san josé'), { state: 'CA', city: 'San Jose' });
  assert.deepEqual(placeOf('95112'), { state: 'CA', city: 'San Jose' });
  assert.deepEqual(placeOf('Fresno, California'), { state: 'CA', city: null });
  assert.deepEqual(placeOf('94087'), { state: 'CA', city: null }, 'Sunnyvale is not San Jose');
  assert.deepEqual(placeOf('Austin, TX 78701'), { state: 'TX', city: null });
  assert.deepEqual(placeOf('Seattle, Washington'), { state: 'WA', city: null });
  assert.deepEqual(placeOf('Washington, DC'), { state: 'DC', city: null });
  assert.equal(placeOf('Somewhere nice'), null);
  assert.equal(placeOf(''), null);
});

test('San Jose has its own rate above the state rate, and rates change on the date they take effect', () => {
  assert.deepEqual(minimumWage('San Jose, CA', D2026), { rate: 18.45, place: 'San Jose', known: true });
  assert.deepEqual(minimumWage('San Jose, CA', D2027), { rate: 19, place: 'San Jose', known: true });
  assert.deepEqual(minimumWage('Fresno, CA', D2026), { rate: 16.9, place: 'California', known: true });
  assert.deepEqual(minimumWage('Fresno, CA', D2027), { rate: 17.4, place: 'California', known: true });
  assert.equal(minimumWage('Austin, TX', D2026).rate, 7.25);
  assert.equal(minimumWage('Miami, FL', D2026).rate, 15);
});

test('an unknown place uses the federal rate and says nothing about a place', () => {
  assert.deepEqual(minimumWage('Somewhere nice', D2026), { rate: 7.25, place: 'the U.S.', known: false });
  assert.equal(floorMessage('Somewhere nice', D2026), '');
  assert.equal(floorMessage('San Jose, CA', D2026), 'Minimum wage in San Jose is $18.45/hr');
  assert.equal(floorMessage('Fresno, CA', D2027), 'Minimum wage in California is $17.40/hr');
});

test('hourly amounts are read from free text and yearly pay is ignored', () => {
  assert.deepEqual(hourlyAmounts('$16-19/hour'), [16, 19]);
  assert.deepEqual(hourlyAmounts('$18.50 an hour plus tips'), [18.5]);
  assert.deepEqual(hourlyAmounts('Part-time, $16/hour'), [16]);
  assert.deepEqual(hourlyAmounts('$45,000 a year'), []);
  assert.deepEqual(hourlyAmounts('$50k salary'), []);
  assert.deepEqual(hourlyAmounts('Pay depends on experience'), []);
});

test('a listing cannot pay under the minimum wage where it is', () => {
  assert.match(payBelowFloor('$16-19/hour', 'San Jose, CA', D2026), /San Jose, \$18\.45\/hr/);
  assert.equal(payBelowFloor('$18.45/hour', 'San Jose, CA', D2026), null);
  assert.equal(payBelowFloor('$16/hour', 'Austin, TX', D2026), null);
  assert.equal(payBelowFloor('', 'San Jose, CA', D2026), null, 'pay is optional');
  assert.equal(payBelowFloor('$12/hour', 'Somewhere nice', D2026), null, 'no place, no claim');
});

test('template pay is lifted to the minimum wage', () => {
  assert.equal(liftToFloor('$16-19/hour', 'San Jose, CA', D2026), '$18.45-19/hour');
  assert.equal(liftToFloor('$17-24/hour', 'San Jose, CA', D2026), '$18.45-24/hour');
  assert.equal(liftToFloor('$20-24/hour', 'San Jose, CA', D2026), '$20-24/hour');
  assert.equal(liftToFloor('$16-19/hour', 'Austin, TX', D2026), '$16-19/hour');
});

test('a job seeker cannot set a lowest pay under the minimum wage where they live', () => {
  const check = (payFloor, location) => validateJobProfile({ payFloor }, { location, date: D2026 });
  assert.match(check('15', 'San Jose, CA').error, /minimum wage in San Jose, \$18\.45\/hr/);
  assert.match(check('17.5', 'San Jose, CA').error, /San Jose/);
  assert.equal(check('18.45', 'San Jose, CA').jobProfile.payFloor, '18.45');
  assert.equal(check('19', 'San Jose, CA').jobProfile.payFloor, '19');
  assert.equal(check('flexible', 'San Jose, CA').jobProfile.payFloor, 'flexible');
  assert.equal(check('15', 'Austin, TX').jobProfile.payFloor, '15');
  assert.equal(check('15', '').jobProfile.payFloor, '15', 'no location, no local floor');
  assert.ok(check('3', 'Austin, TX').error);
});

test('the pay choices start at the minimum wage', () => {
  const sanJose = minimumWage('San Jose, CA', D2026);
  assert.deepEqual(payChoices(sanJose).map(([id]) => id), ['18.45', '19', '21-plus', 'flexible']);
  assert.deepEqual(payChoices(minimumWage('Fresno, CA', D2027)).map(([id]) => id), ['17.4', '19', '21-plus', 'flexible']);
  assert.deepEqual(payChoices(minimumWage('Somewhere nice', D2026)).map(([id]) => id), ['15', '17', '19', '21-plus', 'flexible']);
  assert.equal(isCustomPay('18.45', payChoices(sanJose)), false);
  assert.equal(isCustomPay('20', payChoices(sanJose)), true);
  assert.equal(validPay('18.45', 18.45), true);
  assert.equal(validPay('17', 18.45), false);
  assert.equal(payText('15', sanJose), '$18.45 an hour (minimum wage in San Jose)', 'an old saved amount reads as the minimum wage');
  assert.equal(payText('19', sanJose), '$19 an hour');
});
