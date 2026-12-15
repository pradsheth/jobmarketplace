import test from 'node:test';
import assert from 'node:assert/strict';
import { onboardingState, showChecklist } from '../onboarding.js';
import { emptyJobProfile } from '../job-profile.js';
import { SHIFT_PRESETS } from '../hiring.js';

const basics = { fullName: 'Ana Lee', phone: '5551234567', location: 'San Jose, CA' };
const complete = { ...emptyJobProfile(), near: 10, availability: SHIFT_PRESETS['weekday-evenings'], hoursPerWeek: '15-29', age: '18-plus', workAuth: 'yes', roles: ['food'], level: 'under-1' };

test('a brand-new job seeker has one step done and is not match-ready', () => {
  const state = onboardingState(undefined, { fullName: 'Ana Lee' }, []);
  assert.equal(state.done, 1);
  assert.equal(state.total, 5);
  assert.equal(state.points, 0);
  assert.equal(state.matchReady, false);
  assert.equal(showChecklist(state, false), true);
});

test('steps tick as the profile fills in and matchReady follows the required sections', () => {
  const partial = onboardingState({ ...emptyJobProfile(), near: 10 }, basics, []);
  assert.deepEqual(partial.steps.map(step => step.done), [true, true, false, false, false]);
  const ready = onboardingState(complete, basics, []);
  assert.equal(ready.matchReady, true);
  assert.deepEqual(ready.steps.map(step => step.done), [true, true, true, true, false]);
  assert.equal(onboardingState(complete, basics, [{ id: 'a' }]).done, 5);
});

test('the checklist hides once dismissed or once the profile is match-ready', () => {
  const fresh = onboardingState(undefined, {}, []);
  assert.equal(showChecklist(fresh, true), false);
  assert.equal(showChecklist(onboardingState(complete, basics, []), false), false);
});
