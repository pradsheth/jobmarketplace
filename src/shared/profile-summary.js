// What the job seeker's profile page shows at a glance: how complete the profile is, which card each
// question lives on, a one-line headline and the initials for the photo. Built on job-profile.js
// and shared by the browser (profile page, dashboard) so the numbers never disagree.
import { DAYS, HOURS, LEVELS, ROLES, SECTIONS, emptyJobProfile, levelFor, nextSection, readyToApply, score } from './job-profile.js';

/** The cards on the profile page, in order. `sections` are the SECTIONS ids whose answers live on that card. */
export const PROFILE_CARDS = [
  { id: 'about', title: 'About you', sections: ['basics'] },
  { id: 'availability', title: 'Availability', sections: ['availability'] },
  { id: 'experience', title: 'Experience', sections: ['roles', 'experience'] },
  { id: 'skills', title: 'Skills and badges', sections: ['certs', 'ride'] },
  { id: 'preferences', title: 'Preferences', sections: ['location', 'start'] },
  { id: 'eligibility', title: 'Eligibility', sections: ['eligibility'] },
  { id: 'reference', title: 'Reference', sections: ['reference'] }
];

/** The card that holds a section's answers. */
export const cardFor = sectionId => PROFILE_CARDS.find(card => card.sections.includes(sectionId))?.id;

/** Drops the leading emoji from a list label, so "🍔 Food service" reads "Food service". */
export const plainLabel = label => String(label || '').replace(/^[\p{Extended_Pictographic}️‍]+\s*/u, '');

const labelOf = (list, id) => plainLabel(list.find(([value]) => value === id)?.[1] || '');

/** Up to two initials for the avatar: "Maya Chen" gives "MC", "Sam" gives "S", nothing gives "?". */
export function initials(name) {
  const words = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return '?';
  const letters = words.length === 1 ? [words[0]] : [words[0], words[words.length - 1]];
  return letters.map(word => [...word][0].toUpperCase()).join('');
}

/**
 * Completeness of the profile, from 0 to 100, with what is missing.
 * `items` has one entry per question (in page order) and `cards` the progress of each card.
 */
export function profileCompleteness(jobProfile, account = {}) {
  const profile = { ...emptyJobProfile(), ...jobProfile };
  const items = SECTIONS.map(section => ({ id: section.id, label: section.label, weight: section.weight, required: section.required, done: Boolean(section.done(profile, account)), card: cardFor(section.id), tip: section.tip }));
  const percent = score(profile, account);
  const next = nextSection(profile, account);
  // Once the required answers are in, point at the most valuable optional one.
  const suggestion = next ? items.find(item => item.id === next.id) : items.filter(item => !item.done).sort((a, b) => b.weight - a.weight)[0] || null;
  const cards = Object.fromEntries(PROFILE_CARDS.map(card => {
    const own = items.filter(item => item.card === card.id);
    return [card.id, { done: own.every(item => item.done), answered: own.filter(item => item.done).length, total: own.length, points: own.filter(item => !item.done).reduce((total, item) => total + item.weight, 0) }];
  }));
  return { percent, ...levelFor(percent), ready: readyToApply(profile, account), complete: percent === 100, next: suggestion, items, cards };
}

/** "Food service, Cashier · 1-3 years", or '' when neither roles nor experience are answered. */
export function profileHeadline(jobProfile) {
  const profile = jobProfile || {};
  const roles = [...(profile.roles || []).map(id => labelOf(ROLES, id)), ...(profile.customRoles || [])].filter(Boolean);
  const level = labelOf(LEVELS, profile.level);
  const shown = roles.length > 2 ? `${roles.slice(0, 2).join(', ')} +${roles.length - 2}` : roles.join(', ');
  return [shown, level ? (profile.level === 'first-job' ? level : `${level} experience`) : ''].filter(Boolean).join(' · ');
}

/** "Open 5 days a week · 15-29 hrs", or '' until the availability grid is filled in. */
export function availabilityHeadline(jobProfile) {
  const profile = jobProfile || {};
  const chosen = new Set((profile.availability || []).map(key => key.split('.')[0]));
  const days = DAYS.filter(day => chosen.has(day)).length;
  if (!days) return '';
  const hours = labelOf(HOURS, profile.hoursPerWeek);
  return [`Open ${days} ${days === 1 ? 'day' : 'days'} a week`, hours ? `${hours} hrs` : ''].filter(Boolean).join(' · ');
}

/**
 * The card "Save and next" should open after `id`: the next one further down the page with an unanswered question, or null
 * at the end. It never wraps back to an earlier card, so a job seeker who skips an optional card is not sent round in circles.
 */
export function nextCardAfter(id, jobProfile, account = {}) {
  const { cards } = profileCompleteness(jobProfile, account);
  const at = PROFILE_CARDS.findIndex(card => card.id === id);
  return PROFILE_CARDS.slice(at + 1).find(card => !cards[card.id].done) || null;
}
