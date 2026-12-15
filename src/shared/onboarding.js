// First sign-in onboarding for job seekers: the getting-started checklist and its profile-completeness meter.
// Shared by the browser (the Jobs page card) and tests. It reuses profileCompleteness from profile-summary.js (the same numbers as the My profile page), so the
// meter and the server's matching agree on what "complete" means: employers only see a job seeker as a match
// once every required section is done (see server/matching), which is the same test as one-tap apply.
import { SECTIONS, emptyJobProfile } from './job-profile.js';
import { profileCompleteness } from './profile-summary.js';

// The checklist groups the profile sections into a few steps a person can finish in a minute or two each.
const GROUPS = [
  { id: 'basics', title: 'Add your name, phone and area', hint: 'So employers know who you are and how far away you live. Messages stay in NextHour.', sections: ['basics', 'location'] },
  { id: 'availability', title: 'Say when you can work', hint: 'Employers match you to shifts that fit. This is the biggest part of your match.', sections: ['availability'] },
  { id: 'fit', title: 'Pick your roles and experience', hint: 'First job or seasoned, you get matched to the right openings.', sections: ['eligibility', 'roles', 'experience'] }
];

/**
 * The getting-started steps for a job seeker: { steps, done, total, points, matchReady, hasSavedOrApplied }.
 * `applications` is the job seeker's applications (saved jobs count too). Only profile steps decide matchReady.
 */
export function onboardingState(jobProfile, profile, applications = []) {
  const p = { ...emptyJobProfile(), ...(jobProfile || {}) };
  const account = profile || {};
  const steps = [
    { id: 'account', title: 'Create your account', hint: 'Done. You are in.', done: true },
    ...GROUPS.map(group => ({
      id: group.id, title: group.title, hint: group.hint,
      done: group.sections.every(id => SECTIONS.find(section => section.id === id).done(p, account))
    })),
    { id: 'job', title: 'Save a job or apply to one', hint: 'Tap Save on a job you like. Employers see you are interested and can invite you.', done: applications.length > 0 }
  ];
  const done = steps.filter(step => step.done).length;
  const { percent, ready } = profileCompleteness(p, account);
  return { steps, done, total: steps.length, points: percent, matchReady: ready };
}

/** Whether the checklist should still show: not dismissed and the profile is not yet match-ready. */
export const showChecklist = (state, dismissed) => !dismissed && !state.matchReady;
