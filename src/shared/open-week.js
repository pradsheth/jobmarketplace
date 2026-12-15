// "I'm free this week": a one-week availability signal a job seeker can switch on between signing up and hearing back.
// It is the `openUntil` date on the job profile (validated in job-profile.js, passed on to employers by server/matching, who see an
// "Open this week" tag in Matching candidates). It lapses by itself, so a stale yes never misleads an employer.
import { addDaysIso } from './hiring.js';

/** The last day of "this week": a week that starts today. */
export const openWeekEnd = today => addDaysIso(today, 6);

const dayLabel = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });
};

/** { open, until, day, label } for the switch: `day` is the weekday it lapses after. */
export function openStatus(jobProfile, today) {
  const until = jobProfile?.openUntil || '';
  const open = Boolean(until) && until >= today;
  return { open, until: open ? until : '', day: open ? dayLabel(until) : '', label: open ? `Open until ${dayLabel(until)}` : 'Not shared' };
}

/** The job profile with the switch turned on (a week from today) or off. */
export const withOpen = (jobProfile, on, today) => ({ ...jobProfile, openUntil: on ? openWeekEnd(today) : '' });
