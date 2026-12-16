// Helpers that make the job seeker's profile quick to finish: suggestions based on what they already picked,
// one-tap start dates, a readable pay answer, and the rule for adding an answer of their own.
// Pure functions shared by the profile page and tests.
import { MAX_CUSTOM_ITEMS, MAX_CUSTOM_LENGTH, PAY_FLOORS, PAY_MAX, PAY_MIN } from './job-profile.js';
import { formatRate } from './minimum-wage.js';

// Which certifications and skills usually matter for a role (ids from CERTS and SKILLS in job-profile.js).
const BADGES_BY_ROLE = {
  food: { certs: ['food-handler', 'servsafe'], skills: ['customer-service', 'fast-paced', 'cooking'] },
  barista: { certs: ['food-handler'], skills: ['customer-service', 'fast-paced', 'cash'] },
  cashier: { certs: [], skills: ['cash', 'customer-service', 'pos'] },
  retail: { certs: [], skills: ['customer-service', 'cash', 'inventory'] },
  stocking: { certs: ['pallet-jack'], skills: ['lifting', 'inventory'] },
  warehouse: { certs: ['forklift', 'osha', 'pallet-jack'], skills: ['lifting', 'inventory'] },
  delivery: { certs: ['drivers-license'], skills: ['customer-service'] },
  cleaning: { certs: [], skills: ['lifting'] },
  hospitality: { certs: ['alcohol', 'first-aid'], skills: ['customer-service', 'bilingual'] },
  caregiving: { certs: ['cpr', 'first-aid'], skills: ['customer-service', 'bilingual'] },
  events: { certs: ['alcohol', 'first-aid'], skills: ['customer-service', 'lifting'] },
  outdoors: { certs: ['drivers-license', 'osha'], skills: ['lifting'] },
  security: { certs: ['first-aid', 'cpr'], skills: ['customer-service'] }
};

/** Certifications and skills worth a tap for the roles picked, most common first. `{ certs: [], skills: [] }` when no role gives a hint. */
export function suggestedBadges(roles = []) {
  const certs = [];
  const skills = [];
  for (const role of roles) {
    for (const id of BADGES_BY_ROLE[role]?.certs || []) if (!certs.includes(id)) certs.push(id);
    for (const id of BADGES_BY_ROLE[role]?.skills || []) if (!skills.includes(id)) skills.push(id);
  }
  return { certs, skills };
}

const pad = number => String(number).padStart(2, '0');
const isoOf = date => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const inDays = (today, days) => { const date = new Date(`${today}T12:00:00`); date.setDate(date.getDate() + days); return isoOf(date); };

/** Today as YYYY-MM-DD in the browser's own time zone. */
export const todayIso = () => isoOf(new Date());

/** One-tap start dates for `today` (YYYY-MM-DD): right away, next week, in two weeks, in a month. */
export const startOptions = today => [['now', 'Right away', 0], ['week', 'Next week', 7], ['two-weeks', 'In 2 weeks', 14], ['month', 'In a month', 30]].map(([id, label, days]) => ({ id, label, date: inDays(today, days) }));

/** The pay choices to show for a place: the minimum wage first, then the ready-made amounts above it. `wage` comes
 *  from minimumWage(location). Where the place is not known, every ready-made choice stays. */
export function payChoices(wage) {
  const above = PAY_FLOORS.filter(([id]) => !(Number.parseFloat(id) < wage.rate));
  if (!wage.known || above.some(([id]) => Number.parseFloat(id) === wage.rate)) return above;
  return [[String(wage.rate), `${formatRate(wage.rate)} minimum`], ...above];
}

/** How a saved pay answer reads: "$17 an hour", "$18.45 an hour", "Flexible", or ''. A saved amount under today's
 *  minimum wage (the rate went up since) reads as the minimum wage. */
export function payText(payFloor, wage = null) {
  if (!payFloor) return '';
  if (payFloor === 'flexible') return 'Flexible';
  if (wage?.known && Number.parseFloat(payFloor) < wage.rate) return `${formatRate(wage.rate)} an hour (minimum wage in ${wage.place})`;
  const known = PAY_FLOORS.find(([id]) => id === payFloor);
  return `${known ? known[1] : `$${payFloor}`} an hour`;
}

/** The pay choices that are the job seeker's own number, not a ready-made one. */
export const isCustomPay = (payFloor, choices = PAY_FLOORS) => Boolean(payFloor) && !choices.some(([id]) => id === payFloor);

/** Whether a typed pay is a dollar amount the profile accepts: dollars and cents, and not under `floor`. */
export const validPay = (text, floor = PAY_MIN) => /^\d{1,2}(\.\d{1,2})?$/.test(String(text).trim()) && Number(text) >= Math.max(PAY_MIN, floor) && Number(text) <= PAY_MAX;

/**
 * Adds the job seeker's own answer to a list: trims it, ignores blanks and repeats (any case), and stops at the limit.
 * Returns { list, added, reason } where reason explains a refusal in plain words.
 */
export function addOwn(list, text, { max = MAX_CUSTOM_ITEMS } = {}) {
  const clean = String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_CUSTOM_LENGTH);
  if (!clean) return { list, added: false, reason: '' };
  if (list.some(item => item.toLowerCase() === clean.toLowerCase())) return { list, added: false, reason: `${clean} is already there.` };
  if (list.length >= max) return { list, added: false, reason: `That is plenty. Remove one to add another (up to ${max}).` };
  return { list: [...list, clean], added: true, reason: '' };
}
