import test from 'node:test';
import assert from 'node:assert/strict';
import { PERKS, SECTIONS, availabilityText, defaultSearchRadius, canApply, emptyJobProfile, levelFor, levelText, nextSection, reach, readyToApply, score, validateJobProfile } from '../job-profile.js';

const account = { fullName: 'Sam Lee', phone: '555-0100', location: 'Austin, TX' };
const complete = () => ({
  ...emptyJobProfile(),
  availability: ['Mon.evening', 'Tue.evening', 'Sat.morning'], hoursPerWeek: '15-29', near: 10,
  age: '18-plus', workAuth: 'yes', roles: ['food'], level: '1-3', startDate: '2026-12-20', payFloor: '17',
  certs: ['food-handler'], transport: 'transit', reference: 'Pat, 555-0111'
});

test('section weights add up to 100', () => {
  assert.equal(SECTIONS.reduce((total, section) => total + section.weight, 0), 100);
});

test('an empty profile scores 0 and starts at the first required section', () => {
  assert.equal(score(emptyJobProfile(), {}), 0);
  assert.equal(nextSection(emptyJobProfile(), {}).id, 'basics');
  assert.equal(readyToApply(emptyJobProfile(), account), false);
});

test('a complete profile scores 100 and is hire-ready', () => {
  assert.equal(score(complete(), account), 100);
  assert.equal(nextSection(complete(), account), null);
  assert.deepEqual(levelFor(100), { level: 'Level 4', name: 'Hire-ready ⚡' });
  assert.ok(PERKS.filter(perk => perk.id !== 'stretch').every(perk => perk.unlocked(complete(), account)));
});

test('required sections unlock one-tap apply at 65 points, before the optional ones', () => {
  const profile = { ...complete(), startDate: '', payFloor: '', certs: [], transport: '', reference: '' };
  assert.equal(score(profile, account), 75);
  assert.equal(readyToApply(profile, account), true);
  assert.equal(readyToApply({ ...profile, availability: ['Mon.evening'] }, account), false, 'needs at least 3 availability cells');
  assert.equal(readyToApply(profile, { ...account, phone: '' }), false, 'needs a phone number');
});

test('only required fields decide whether a worker can apply', () => {
  const required = { ...complete(), startDate: '', payFloor: '', certs: [], transport: '', reference: '' };
  assert.equal(canApply({ jobProfile: required, profile: account }), true, 'optional fields left empty');
  assert.equal(nextSection(required, account), null, 'nothing left to finish once required parts are done');
  assert.equal(canApply({ jobProfile: { ...required, level: '' }, profile: account }), false, 'a required field is missing');
  assert.equal(canApply({ profile: account }), false, 'no job profile saved yet');
});

test('apply is allowed right after the missing details are filled in', () => {
  const before = { jobProfile: complete(), profile: { ...account, phone: '' } };
  assert.equal(canApply(before), false);
  assert.equal(canApply({ ...before, profile: { ...before.profile, phone: '555-0100' } }), true);
});

test('level names follow the score thresholds', () => {
  assert.equal(levelFor(0).level, 'Level 1');
  assert.equal(levelFor(30).level, 'Level 2');
  assert.equal(levelFor(65).level, 'Level 3');
  assert.equal(levelFor(85).level, 'Level 4');
});

test('reach: near, stretch beyond the everyday distance, out past the most travel', () => {
  const profile = { ...emptyJobProfile(), near: 10 };
  assert.equal(reach(4, profile), 'near');
  assert.equal(reach(30, profile), 'out');
  const far = { ...profile, farOn: true, maxMiles: 40 };
  assert.equal(reach(10, far), 'near');
  assert.equal(reach(34, far), 'stretch');
  assert.equal(reach(52, far), 'out');
  assert.equal(reach(900, { ...far, anyDistance: true }), 'stretch');
  assert.equal(reach(null, far), 'unknown');
  assert.equal(reach(5, emptyJobProfile()), 'unknown');
  assert.equal(reach(5, null), 'unknown');
});

test('default search distance comes from the profile', () => {
  const options = [1, 3, 5, 10, 25, 50, Infinity];
  assert.equal(defaultSearchRadius(emptyJobProfile(), options), undefined);
  assert.equal(defaultSearchRadius({ ...emptyJobProfile(), near: 8 }, options), 10);
  assert.equal(defaultSearchRadius({ ...emptyJobProfile(), near: 8, farOn: true, maxMiles: 40 }, options), 50);
  assert.equal(defaultSearchRadius({ ...emptyJobProfile(), near: 8, farOn: true, maxMiles: 100 }, [1, 25, 50]), 50);
  assert.equal(defaultSearchRadius({ ...emptyJobProfile(), near: 8, farOn: true, anyDistance: true }, options), null);
});

test('availability and experience text for application drafts', () => {
  assert.equal(availabilityText(complete()), 'Mornings: Sat; Evenings: Mon, Tue; 15-29 hrs/week');
  assert.equal(availabilityText(emptyJobProfile()), '');
  assert.equal(levelText({ level: 'first-job' }), 'First job');
  assert.equal(levelText({ level: '1-3' }), '1-3 years');
  assert.equal(levelText({ level: '' }), '');
});

test('validateJobProfile keeps known fields and rejects bad values', () => {
  const { jobProfile, error } = validateJobProfile({ ...complete(), isAdmin: true, near: '12' });
  assert.equal(error, undefined);
  assert.equal(jobProfile.near, 12);
  assert.equal(jobProfile.isAdmin, undefined);
  assert.deepEqual(validateJobProfile({}).jobProfile, emptyJobProfile());
  for (const bad of [{ near: 0 }, { near: 26 }, { near: 2.5 }, { maxMiles: 10 }, { maxMiles: 101 }, { availability: ['Mon.noon'] }, { availability: 'Mon.evening' }, { age: 'old' }, { roles: ['pirate'] }, { startDate: 'tomorrow' }, { startDate: '2026-13-45' }, { reference: 5 }, { workAuth: 'maybe' }, { farIf: ['free-car'] }]) {
    assert.ok(validateJobProfile(bad).error, JSON.stringify(bad));
  }
  assert.ok(validateJobProfile(null).error);
  assert.ok(validateJobProfile([]).error);
  assert.equal(validateJobProfile({ availability: ['Mon.evening', 'Mon.evening'] }).jobProfile.availability.length, 1);
  assert.equal(validateJobProfile({ reference: 'x'.repeat(500) }).jobProfile.reference.length, 160);
});

test('education is one of the known choices', () => {
  assert.equal(validateJobProfile({ education: 'college' }).jobProfile.education, 'college');
  assert.equal(validateJobProfile({}).jobProfile.education, '');
  assert.ok(validateJobProfile({ education: 'grad-school' }).error);
});

test('an answer of your own finishes a question when the ready-made list has no match', () => {
  const base = { ...complete(), roles: [], certs: [], reference: '' };
  assert.equal(SECTIONS.find(section => section.id === 'roles').done(base, account), false);
  assert.equal(SECTIONS.find(section => section.id === 'roles').done({ ...base, customRoles: ['Dog walker'] }, account), true, 'an own role counts');
  const badges = SECTIONS.find(section => section.id === 'certs');
  assert.equal(badges.done(base, account), false);
  for (const change of [{ customCerts: ['Barista course'] }, { skills: ['cash'] }, { customSkills: ['Sign language'] }, { certsNone: true }]) assert.equal(badges.done({ ...base, ...change }, account), true, JSON.stringify(change));
  const reference = SECTIONS.find(section => section.id === 'reference');
  assert.equal(reference.done(base, account), false);
  assert.equal(reference.done({ ...base, referenceNone: true }, account), true, 'no reference yet is an answer');
});

test('own answers, a custom pay and the extra choices are validated and cleaned', () => {
  const { jobProfile, error } = validateJobProfile({
    customRoles: ['  Dog   walker ', 'dog walker', ''], skills: ['cash'], customSkills: ['Sign language'], customCerts: ['Barista course'], otherExperience: ['Volunteering'],
    availabilityNotes: ['Can work holidays'], payFloor: '24', workAuth: 'unsure', hoursPerWeek: 'flexible', transport: 'other', transportOther: ' Scooter ', certsNone: true, referenceNone: true
  });
  assert.equal(error, undefined);
  assert.deepEqual(jobProfile.customRoles, ['Dog walker']);
  assert.equal(jobProfile.payFloor, '24');
  assert.equal(jobProfile.transportOther, 'Scooter');
  assert.equal(jobProfile.certsNone, true);
  assert.equal(jobProfile.workAuth, 'unsure');
  assert.equal(validateJobProfile({ payFloor: 24 }).jobProfile.payFloor, '24', 'a number works too');
  assert.equal(validateJobProfile({ payFloor: 'flexible' }).jobProfile.payFloor, 'flexible');
  assert.ok(validateJobProfile({ payFloor: '3' }).error);
  assert.ok(validateJobProfile({ payFloor: '250' }).error);
  assert.ok(validateJobProfile({ customRoles: 'cook' }).error);
  assert.ok(validateJobProfile({ customCerts: [1] }).error);
  assert.ok(validateJobProfile({ skills: ['juggling'] }).error, 'ready-made skills must be known ids');
  assert.ok(validateJobProfile({ customSkills: Array.from({ length: 9 }, (_, index) => `skill ${index}`) }).error, 'at most 8 own answers');
  assert.equal(validateJobProfile({ customRoles: ['x'.repeat(80)] }).jobProfile.customRoles[0].length, 40);
});

test('a profile saved before own answers existed still validates and keeps the new fields empty', () => {
  const { jobProfile } = validateJobProfile({ roles: ['food'], level: '1-3' });
  assert.deepEqual([jobProfile.customRoles, jobProfile.skills, jobProfile.customCerts, jobProfile.otherExperience, jobProfile.availabilityNotes], [[], [], [], [], []]);
  assert.equal(jobProfile.certsNone, false);
});
