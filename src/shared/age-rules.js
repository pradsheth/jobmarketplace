// Minimum ages for jobs, shared by the browser (employer picker, job seeker explanation) and the server (enforced
// on apply). The job seeker profile keeps an age band (AGES in job-profile.js), so a listing can only ask for
// the band edges: any age, 16+ or 18+.
//
// Defaults follow California's youth employment rules (California DIR, Division of Labor Standards Enforcement):
// - 14-15: allowed in a few jobs with a work permit, but only 3 hours on a school day, 18 hours in a school week
//   and 7 am-7 pm. Not allowed to drive for work, run slicers or other power equipment, or work around alcohol.
// - 16-17: up to 4 hours on a school day and 48 hours a week with a work permit. Not allowed to drive for work
//   (delivery), run powered lifts like forklifts, or work where alcohol is the main business (bars).
// - 18+: no youth limits.
// These are starting points for the employer, not legal advice. The employer can always change them.

export const MIN_AGES = [[0, 'Any age'], [16, '16+'], [18, '18+']];
export const MIN_AGE_VALUES = MIN_AGES.map(([value]) => value);

/** The lowest age each stored job seeker age band guarantees. Under 16 includes 14 and 15 year olds. */
const BAND_FLOOR = { 'under-16': 0, '16-17': 16, '18-plus': 18 };

/** True when a listing's minimum age is one of the allowed choices (a missing one counts as any age). */
export const validMinAge = value => value === undefined || MIN_AGE_VALUES.includes(value);

/** Whether a job seeker with this age band may take a job asking for `minAge`. An unknown band is not blocked here: the profile must have an age before anyone can apply. */
export function meetsMinAge(ageBand, minAge) {
  if (!minAge) return true;
  if (!(ageBand in BAND_FLOOR)) return true;
  return BAND_FLOOR[ageBand] >= minAge;
}

export const minAgeLabel = minAge => minAge ? `${minAge}+` : '';

/** What each role usually needs, by the words in its title. The first match wins; anything else is 16+ so under-16s are only matched to jobs that say they welcome them. */
const ROLE_AGES = [
  [18, /driver|delivery|courier|warehouse|forklift|security|guard|bartend|bar back|barback|liquor|cannabis|night ?shift|overnight/i],
  [16, /./]
];
/** The age to suggest for a role title: 18 for driving, alcohol, forklift and security work, else 16. */
export const suggestMinAge = title => ROLE_AGES.find(([, pattern]) => pattern.test(String(title || '')))?.[0] ?? 16;

/** Why a role needs an age, in one plain line for the employer. */
export function whyMinAge(title, minAge) {
  const text = String(title || 'this job');
  if (minAge === 18) return /driver|delivery|courier/i.test(text) ? 'California does not let people under 18 drive for work.' : /bartend|bar back|barback|liquor|cannabis/i.test(text) ? 'Jobs around alcohol need workers 18 or older.' : 'Most warehouse, forklift, security and night work is limited to 18 and older.';
  if (minAge === 16) return 'Under 16s can only work a few hours a day in California and can not use most kitchen or coffee equipment.';
  return 'Open to 14 and 15 year olds with a work permit. California limits them to 3 hours on a school day.';
}

/** Shown to a job seeker who is too young for a job. Kind, specific and points to something to do next. */
export const tooYoungMessage = minAge => `This job is for people ${minAge} or older. Your profile is great as it is. Look for jobs that welcome your age, or come back when you turn ${minAge}.`;
