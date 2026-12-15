// The activity feed at the top of the job seeker Jobs page, built only from data the app already has:
// the job seeker's applications (messages, interviews, invitations, hires) and the match scores of open jobs.
// Nothing here needs new backend features. Items come back most important first.
import { addDaysIso } from './hiring.js';

const dayName = (slotDay, today) => {
  if (slotDay === today) return 'today';
  if (slotDay === addDaysIso(today, 1)) return 'tomorrow';
  const [y, m, d] = slotDay.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long' });
};
const timeText = time => {
  const [h, min] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

/**
 * activityFeed({ applications, matches, today, limit }) returns [{ id, icon, tone, text, href }].
 * `matches` are { job, match } for open jobs (match from job-match.js, or null); `today` is YYYY-MM-DD.
 */
export function activityFeed({ applications = [], matches = [], today, limit = 4 }) {
  const items = [];
  const soon = addDaysIso(today, 3);
  for (const app of applications) {
    const slot = app.interview?.slot;
    if (!slot || app.stage === 'hired' || app.stage === 'declined') continue;
    const [day, time] = slot.split('T');
    if (day >= today && day <= soon) items.push({ id: `interview:${app.id}`, icon: '🗓️', tone: 'hot', text: `Interview for ${app.title} ${dayName(day, today)} at ${timeText(time)}`, href: '#inbox', sort: `${day}T${time}` });
  }
  items.sort((a, b) => a.sort.localeCompare(b.sort));
  for (const app of applications.filter(item => item.unread)) items.push({ id: `message:${app.id}`, icon: '✉️', tone: 'hot', text: `${app.employer} sent ${app.unread === 1 ? 'a message' : `${app.unread} messages`} about ${app.title}`, href: '#inbox' });
  for (const app of applications.filter(item => item.stage === 'invited')) items.push({ id: `invite:${app.id}`, icon: '💌', tone: 'good', text: `${app.employer} invited you to apply for ${app.title}`, href: '#discover/saved' });
  const yesterday = addDaysIso(today, -1);
  const fresh = matches.filter(({ job, match }) => match && (match.tier === 'great' || match.tier === 'good') && (job.datePosted || '') >= yesterday && !applications.some(app => app.listingId === job.id));
  if (fresh.length) items.push({ id: 'new-matches', icon: '⚡', tone: 'good', text: `${fresh.length} new ${fresh.length === 1 ? 'match' : 'matches'} since yesterday`, href: '#discover' });
  for (const app of applications.filter(item => item.stage === 'hired')) items.push({ id: `hired:${app.id}`, icon: '🎉', tone: 'good', text: `You are hired at ${app.employer} as ${app.title}`, href: '#inbox' });
  return items.slice(0, limit).map(({ sort, ...item }) => item);
}
