import test from 'node:test';
import assert from 'node:assert/strict';
import { MINOR_HOURS_NOTE, QUESTION_BANK, SHIFT_PRESETS, TEMPLATES, WEIGHTS, defaultHiring, firstNameAndInitial, funnel, hiringFromTemplate, appliedApplications, isApplied, isSaved, savedJobs, questionFor, rank, readyNow, EXPERIENCE, MAX_QUESTIONS, QUESTION_GROUPS, SOFT_CUSTOM_LIMIT, answerFor, offerableQuestions, suggestedQuestions, coveredByShifts, dedupeQuestions, parseSpoken, shiftSummary, validateHiring } from '../hiring.js';
import { emptyJobProfile } from '../job-profile.js';

const today = '2026-12-14';
const worker = (change = {}) => ({
  ...emptyJobProfile(), availability: SHIFT_PRESETS['weekday-evenings'], near: 10, level: '1-3', education: 'other', certs: ['food-handler'], startDate: '2026-12-15', ...change
});
const hiring = (change = {}) => ({ ...defaultHiring(), ...change });

test('weights add up to 100 and every template is valid hiring settings', () => {
  assert.equal(Object.values(WEIGHTS).reduce((a, b) => a + b, 0), 100);
  for (const template of TEMPLATES) assert.ok(validateHiring(hiringFromTemplate(template)).hiring, template.id);
  assert.match(MINOR_HOURS_NOTE, /vary by state/);
});

test('validateHiring keeps known fields only and rejects bad input', () => {
  const ok = validateHiring({ ...defaultHiring(), extra: 1, questions: [{ key: 'lift', text: 'ignored', must: true }, { key: 'cleanup', text: ' Can you close at 11 pm? ', must: false }] });
  assert.equal(ok.hiring.extra, undefined);
  assert.deepEqual(ok.hiring.questions, [{ key: 'lift', text: QUESTION_BANK.lift.text, kind: 'custom', must: true }, { key: 'cleanup', text: 'Can you close at 11 pm?', kind: 'custom', must: false }]);
  assert.ok(validateHiring({ ...defaultHiring(), shifts: ['Mon.noon'] }).error);
  assert.ok(validateHiring({ ...defaultHiring(), radius: 7 }).error);
  assert.ok(validateHiring({ ...defaultHiring(), experience: 'expert' }).error);
  assert.ok(validateHiring({ ...defaultHiring(), questions: [{ key: 'a', text: 'x' }, { key: 'a', text: 'y' }] }).error);
  assert.ok(validateHiring({ ...defaultHiring(), questions: [{ key: 'Bad Key', text: 'x' }] }).error);
  assert.ok(validateHiring(null).error);
});

test('a worker who fits ranks high, and answers to profile questions come from the profile', () => {
  const result = rank({ jobProfile: worker(), hiring: hiring(), miles: 2, answers: { lift: true, rush: true }, readiness: 90, today });
  assert.equal(result.fit, true);
  assert.ok(result.score >= 90, String(result.score));
  assert.equal(result.ready, true);
  assert.ok(result.reasons.some(item => item.question === 'food-card' && item.ok === true));
});

test('must-haves knock a worker out of the ranked list, nice-to-haves only lower the score', () => {
  const no = rank({ jobProfile: worker(), hiring: hiring(), miles: 2, answers: { lift: false, rush: true }, today });
  assert.equal(no.fit, false);
  assert.deepEqual(no.failed, ['Can you lift 25 lb']);
  const soft = rank({ jobProfile: worker(), hiring: hiring(), miles: 2, answers: { lift: true, rush: false }, today });
  assert.equal(soft.fit, true);
  assert.ok(soft.score < rank({ jobProfile: worker(), hiring: hiring(), miles: 2, answers: { lift: true, rush: true }, today }).score);
});

test('experience and education preferences', () => {
  const fresher = worker({ level: 'first-job' });
  assert.equal(rank({ jobProfile: fresher, hiring: hiring({ experience: 'experienced' }), miles: 1, answers: { lift: true }, today }).fit, false);
  assert.equal(rank({ jobProfile: fresher, hiring: hiring({ experience: 'fresh' }), miles: 1, answers: { lift: true }, today }).fit, true);
  const student = worker({ education: 'high-school', age: '16-17' });
  assert.deepEqual(rank({ jobProfile: student, hiring: hiring({ highSchool: false }), miles: 1, answers: { lift: true }, today }).failed, ['High school students not accepted']);
  assert.equal(rank({ jobProfile: student, hiring: hiring({ highSchool: true }), miles: 1, answers: { lift: true }, today }).fit, true);
  assert.deepEqual(rank({ jobProfile: worker({ education: 'college' }), hiring: hiring({ college: false }), miles: 1, answers: { lift: true }, today }).failed, ['College students not accepted']);
});

test('distance: everyday radius, travelers who say yes, and too far', () => {
  const far = worker({ near: 10, farOn: true, maxMiles: 45 });
  assert.equal(rank({ jobProfile: far, hiring: hiring({ travelers: true }), miles: 30, answers: { lift: true }, today }).travels, true);
  assert.equal(rank({ jobProfile: far, hiring: hiring({ travelers: false }), miles: 30, answers: { lift: true }, today }).fit, false);
  assert.equal(rank({ jobProfile: worker(), hiring: hiring({ travelers: true }), miles: 30, answers: { lift: true }, today }).fit, false);
  const unknown = rank({ jobProfile: worker(), hiring: hiring(), miles: null, answers: { lift: true }, today });
  assert.equal(unknown.fit, true);
  assert.ok(unknown.reasons.some(item => item.text === 'Distance unknown'));
});

test('ready now means an earliest start date within three days', () => {
  assert.equal(readyNow({ startDate: '2026-12-17' }, today), true);
  assert.equal(readyNow({ startDate: '2026-12-18' }, today), false);
  assert.equal(readyNow({ startDate: '' }, today), false);
});

test('funnel counts only fitting workers in the pipeline and reports the rest apart', () => {
  const entries = [
    { stage: 'interested', fit: true, ready: true }, { stage: 'invited', fit: true, ready: false }, { stage: 'applied', fit: true, ready: true },
    { stage: 'interview', fit: true, ready: true }, { stage: 'hired', fit: true, ready: true }, { stage: 'declined', fit: true, ready: true },
    { stage: 'applied', fit: false, ready: true }
  ];
  assert.deepEqual(funnel(entries), { interested: 2, applied: 2, ready: 3, interviews: 1, hired: 1, waiting: 1, doesNotFit: 1 });
});

test('small helpers', () => {
  assert.equal(shiftSummary(SHIFT_PRESETS['weekday-evenings'].concat(SHIFT_PRESETS.weekends)), 'Weekdays and weekends · mornings, afternoons, evenings');
  assert.equal(firstNameAndInitial('Maya Tran'), 'Maya T.');
  assert.equal(firstNameAndInitial('Cher'), 'Cher');
  assert.equal(questionFor('rush', true).must, true);
});

import { guessTemplate, parseDescription } from '../hiring.js';

test('a pasted job description becomes a starting point the employer reviews', () => {
  const result = parseDescription(`# Evening Line Cook
Pay: $17 - $19 per hour
Weekday evenings and weekends.
- Must be able to lift 40 lbs
- Food handler card preferred
- No experience necessary, we will train
Must be 18 or older.`);
  assert.equal(result.title, 'Evening Line Cook');
  assert.equal(result.pay, '$17 - $19 per hour');
  assert.equal(result.hiring.experience, 'fresh');
  assert.equal(result.hiring.highSchool, false);
  assert.deepEqual(result.hiring.questions.map(item => [item.key, item.must]), [['lift', true], ['food-card', false]]);
  assert.ok(result.hiring.shifts.includes('Mon.evening') && result.hiring.shifts.includes('Sat.morning'));
  assert.deepEqual(result.found, ['title', 'pay', 'shifts', '2 requirements']);
  assert.ok(validateHiring(result.hiring).hiring);
  const bare = parseDescription('Barista\nHigh school students welcome.');
  assert.equal(bare.hiring.highSchool, true);
  assert.equal(bare.hiring.experience, 'either');
  assert.ok(validateHiring(parseDescription('').hiring).hiring);
});

test('imported position titles pick the closest template', () => {
  assert.equal(guessTemplate('Front counter cashier').id, 'cashier');
  assert.equal(guessTemplate('Delivery driver (evenings)').id, 'driver');
  assert.equal(guessTemplate('Line cook').id, 'crew');
  assert.equal(guessTemplate('Astronaut').id, 'crew');
});

test('saved for later is the jobs a worker is only interested in, and never a listing that left the board', () => {
  assert.deepEqual(['interested', 'invited', 'applied', 'interview', 'hired', 'declined'].filter(isSaved), ['interested', 'invited']);
  const board = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  const apps = [{ listingId: 'a', stage: 'interested' }, { listingId: 'b', stage: 'applied' }, { listingId: 'gone', stage: 'interested' }, { listingId: 'c', stage: 'invited' }];
  assert.deepEqual(savedJobs(board, apps).map(job => job.id), ['a', 'c']);
  assert.deepEqual(savedJobs(board, []), []);
});

test('matches need every must-have and a fair score, best first, and employers only get the public profile', async () => {
  const { MIN_MATCH_SCORE, byMatch, canInvite, isMatch, publicProfile } = await import('../hiring.js');
  const good = rank({ jobProfile: worker(), hiring: hiring(), miles: 2, answers: {}, readiness: 90, today });
  assert.equal(isMatch(good), true);
  assert.equal(isMatch(rank({ jobProfile: worker({ level: 'first-job' }), hiring: hiring({ experience: 'experienced' }), miles: 2, today })), false);
  assert.equal(isMatch({ fit: true, score: MIN_MATCH_SCORE }), false);
  assert.equal(isMatch({ fit: true, score: MIN_MATCH_SCORE + 1 }), true);
  const sorted = [{ score: 80, ready: false, miles: 1 }, { score: 90, ready: false, miles: 9 }, { score: 80, ready: true, miles: 5 }].sort(byMatch);
  assert.deepEqual(sorted.map(item => item.miles), [9, 5, 1]);
  assert.deepEqual([canInvite({ stage: null }), canInvite({ stage: 'interested' }), canInvite({ stage: 'invited' }), canInvite({ stage: 'applied' })], [true, true, false, false]);
  const shown = publicProfile({ ...worker(), reference: 'Call my old boss at 555-0100' });
  assert.equal(shown.reference, undefined);
  assert.ok(!JSON.stringify(shown).includes('555'));
});

test('applied covers every stage past Saved, newest first, and never overlaps Saved', () => {
  for (const stage of ['applied', 'interview', 'hired', 'declined']) assert.equal(isApplied(stage), true, stage);
  for (const stage of ['interested', 'invited']) assert.equal(isApplied(stage), false, stage);
  for (const stage of ['interested', 'invited', 'applied', 'interview', 'hired', 'declined']) assert.notEqual(isApplied(stage), isSaved(stage), stage);
  const apps = [{ id: 1, stage: 'applied', updatedAt: '2026-12-01' }, { id: 2, stage: 'interested', updatedAt: '2026-12-09' }, { id: 3, stage: 'hired', updatedAt: '2026-12-05' }];
  assert.deepEqual(appliedApplications(apps).map(item => item.id), [3, 1]);
});

test('experience choices are ordered Fresher, Experienced, Either', () => {
  assert.deepEqual(EXPERIENCE.map(([id]) => id), ['fresh', 'experienced', 'either']);
});

test('questions the shifts already answer are left out', () => {
  for (const template of TEMPLATES) {
    const { shifts, questions } = hiringFromTemplate(template);
    assert.ok(questions.every(question => !coveredByShifts(question.key, shifts)), template.title);
  }
  assert.equal(hiringFromTemplate(TEMPLATES.find(t => t.id === 'crew')).questions.some(q => q.key === 'evenings'), false);
  const asked = [questionFor('evenings'), questionFor('lift')];
  assert.deepEqual(dedupeQuestions(asked, SHIFT_PRESETS['weekday-mornings']).removed, []);
  assert.deepEqual(dedupeQuestions(asked, SHIFT_PRESETS['weekday-evenings']).questions.map(q => q.key), ['lift']);
});

test('a spoken sentence becomes a filled-in listing', () => {
  const read = parseSpoken('I need two weekend cooks, $18 an hour, must lift 25 pounds');
  assert.equal(read.title, 'Cook');
  assert.equal(read.openings, 2);
  assert.equal(read.pay, '$18/hour');
  assert.deepEqual([...new Set(read.hiring.shifts.map(key => key.split('.')[0]))].sort(), ['Sat', 'Sun']);
  assert.equal(read.hiring.questions.find(q => q.key === 'lift').must, true);
  assert.equal(parseSpoken('blah').found.length, 0);
});

test('every template asks a small, sensible set of questions', () => {
  for (const template of TEMPLATES) {
    const { questions } = hiringFromTemplate(template);
    assert.ok(questions.length >= 2 && questions.length <= 4, `${template.title} asks ${questions.length}`);
    assert.ok(questions.filter(q => q.kind === 'custom').length <= SOFT_CUSTOM_LIMIT, `${template.title} custom`);
    for (const key of template.suggest) assert.ok(QUESTION_BANK[key], key);
  }
});

test('every question belongs to a group and validates on a listing', () => {
  const groups = new Set(QUESTION_GROUPS.map(([id]) => id));
  const keys = Object.keys(QUESTION_BANK);
  assert.ok(keys.length - MAX_QUESTIONS > 0);
  for (const key of keys) assert.ok(groups.has(QUESTION_BANK[key].group), key);
  const result = validateHiring({ ...defaultHiring(), questions: keys.slice(0, MAX_QUESTIONS).map(key => questionFor(key)) });
  assert.ok(result.hiring, result.error);
});

test('offered questions never repeat the listing or each other', () => {
  const crew = hiringFromTemplate(TEMPLATES.find(t => t.id === 'crew'));
  const offered = offerableQuestions(crew);
  assert.ok(!offered.includes('evenings') && !offered.includes('weekends'), 'shifts cover evenings and weekends');
  assert.ok(!offered.includes('lift-50'), 'lift 25 is already asked');
  assert.ok(offered.includes('stand') && offered.includes('heat'));
  assert.deepEqual(suggestedQuestions(crew, TEMPLATES.find(t => t.id === 'crew')).sort(), ['heat', 'holidays', 'min-hours', 'stand']);
  const morningsOnly = { ...crew, shifts: SHIFT_PRESETS['weekday-mornings'] };
  assert.ok(offerableQuestions(morningsOnly).includes('evenings'));
  assert.ok(!offerableQuestions({ ...crew, questions: [questionFor('cash')] }).includes('pos'));
  assert.ok(!offerableQuestions({ ...crew, experience: 'fresh' }).includes('coffee'));
  assert.ok(offerableQuestions({ ...crew, experience: 'either' }).includes('coffee'));
});

test('new profile questions are answered from the profile, or left unknown', () => {
  const ask = (key, profile) => answerFor(questionFor(key), { ...emptyJobProfile(), ...profile }, {}, today);
  assert.equal(ask('min-hours', { hoursPerWeek: 'under-15' }), false);
  assert.equal(ask('min-hours', { hoursPerWeek: '15-29' }), true);
  assert.equal(ask('min-hours', {}), null);
  assert.equal(ask('full-time', { hoursPerWeek: 'flexible' }), true);
  assert.equal(ask('full-time', { hoursPerWeek: '15-29' }), false);
  assert.equal(ask('pos', { skills: ['pos'] }), true);
  assert.equal(ask('pos', { skills: ['cooking'] }), false);
  assert.equal(ask('pos', { skills: [] }), null);
  assert.equal(ask('coffee', { roles: ['barista'] }), true);
  assert.equal(ask('cpr', { certs: ['first-aid'] }), true);
});
