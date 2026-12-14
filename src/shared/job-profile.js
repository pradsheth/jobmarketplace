// The universal worker profile: one structured set of answers that most hourly employers ask for
// (availability, how far you will go, age and work eligibility, roles, experience, start date).
// Shared by the browser (profile builder, dashboard) and the server (validation on save).
// Every field is a choice, a number or a grid cell, never free text, so employers can filter on it later.

export const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const BLOCKS = [['morning', 'AM'], ['afternoon', 'PM'], ['evening', 'Eve'], ['overnight', 'Night']];
export const HOURS = [['under-15', 'Under 15'], ['15-29', '15-29'], ['30-plus', '30+']];
export const AGES = [['under-16', 'Under 16'], ['16-17', '16-17'], ['18-plus', '18 or older']];
export const EDUCATION = [['high-school', '🎒 High school'], ['college', '🎓 College'], ['other', 'Not in school']];
export const ROLES = [['food', '🍔 Food service'], ['cashier', '🛒 Cashier'], ['stocking', '📦 Stocking'], ['warehouse', '🏭 Warehouse'], ['delivery', '🛵 Delivery'], ['cleaning', '🧽 Cleaning'], ['hospitality', '🏨 Hospitality'], ['caregiving', '🧡 Caregiving']];
export const LEVELS = [['first-job', '🌱 First job'], ['under-1', 'Under 1 year'], ['1-3', '1-3 years'], ['3-plus', '3+ years']];
export const PAY_FLOORS = [['15', '$15'], ['17', '$17'], ['19', '$19'], ['21-plus', '$21+']];
export const CERTS = [['food-handler', 'Food handler card'], ['servsafe', 'ServSafe'], ['forklift', 'Forklift'], ['cpr', 'CPR'], ['drivers-license', 'Driver license']];
export const TRANSPORT = [['car', '🚗 Own car'], ['transit', '🚇 Transit'], ['bike-walk', '🚲 Bike or walk']];
export const FAR_IF = [['higher-pay', '💰 Pay is higher'], ['more-hours', '⏱️ 30+ hours a week'], ['transit', '🚇 Transit reaches it'], ['carpool', '🚗 I can carpool'], ['housing-shuttle', '🏠 Housing or shuttle helps']];

export const NEAR_MIN = 1;
export const NEAR_MAX = 25;
export const FAR_MIN = 25;
export const FAR_MAX = 100;
export const MAX_REFERENCE_LENGTH = 160;

const ids = list => list.map(([id]) => id);
const AVAILABILITY_KEYS = new Set(DAYS.flatMap(day => BLOCKS.map(([block]) => `${day}.${block}`)));

export const emptyJobProfile = () => ({
  availability: [], hoursPerWeek: '', near: null, farOn: false, maxMiles: 40, anyDistance: false, farIf: [],
  age: '', education: '', workAuth: '', roles: [], level: '', startDate: '', payFloor: '', certs: [], transport: '', reference: ''
});

const oneOf = (value, list, label) => {
  if (value === '' || value == null) return { value: '' };
  return ids(list).includes(value) ? { value } : { error: `Choose a valid ${label}.` };
};
const manyOf = (value, list, label) => {
  if (value == null) return { value: [] };
  if (!Array.isArray(value) || value.some(item => !ids(list).includes(item))) return { error: `Choose valid ${label}.` };
  return { value: [...new Set(value)] };
};
const whole = (value, min, max, label) => {
  const number = typeof value === 'string' && value.trim() !== '' ? Number(value) : value;
  return Number.isInteger(number) && number >= min && number <= max ? { value: number } : { error: `${label} must be a whole number from ${min} to ${max}.` };
};

/** Checks the input and returns { jobProfile } with only known fields, or { error }. */
export function validateJobProfile(input = {}) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Send your profile answers.' };
  const profile = emptyJobProfile();
  const take = (key, result) => { if (result.error) return result.error; profile[key] = result.value; return null; };

  if (input.availability != null) {
    if (!Array.isArray(input.availability) || input.availability.some(key => !AVAILABILITY_KEYS.has(key))) return { error: 'Choose valid availability times.' };
    profile.availability = [...new Set(input.availability)];
  }
  const errors = [
    take('hoursPerWeek', oneOf(input.hoursPerWeek, HOURS, 'hours per week')),
    take('age', oneOf(input.age, AGES, 'age')),
    take('education', oneOf(input.education, EDUCATION, 'education')),
    take('workAuth', oneOf(input.workAuth, [['yes', ''], ['no', '']], 'work eligibility answer')),
    take('roles', manyOf(input.roles, ROLES, 'roles')),
    take('level', oneOf(input.level, LEVELS, 'experience level')),
    take('payFloor', oneOf(input.payFloor, PAY_FLOORS, 'pay')),
    take('certs', manyOf(input.certs, CERTS, 'certifications')),
    take('transport', oneOf(input.transport, TRANSPORT, 'transportation')),
    take('farIf', manyOf(input.farIf, FAR_IF, 'travel conditions'))
  ];
  if (input.near != null) errors.push(take('near', whole(input.near, NEAR_MIN, NEAR_MAX, 'Everyday distance')));
  if (input.maxMiles != null) errors.push(take('maxMiles', whole(input.maxMiles, FAR_MIN, FAR_MAX, 'Maximum distance')));
  const firstError = errors.find(Boolean);
  if (firstError) return { error: firstError };

  profile.farOn = input.farOn === true;
  profile.anyDistance = input.anyDistance === true;
  if (input.startDate) {
    if (typeof input.startDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(input.startDate) || Number.isNaN(Date.parse(input.startDate))) return { error: 'Start date must be a valid date.' };
    profile.startDate = input.startDate;
  }
  if (input.reference != null) {
    if (typeof input.reference !== 'string') return { error: 'Reference must be text.' };
    profile.reference = input.reference.trim().slice(0, MAX_REFERENCE_LENGTH);
  }
  return { jobProfile: profile };
}

// Progress meter: each section has a weight (they add up to 100). `required` sections are
// needed for one-tap apply. `account` is the worker's account profile (name, phone, location).
const has = value => typeof value === 'string' && value.trim() !== '';
export const SECTIONS = [
  { id: 'basics', label: 'Basics', weight: 10, required: true, emoji: '👋', title: 'What should we call you?', tip: 'Add your name and a phone number so managers can text you an interview time.', done: (p, a = {}) => has(a.fullName) && has(a.phone) },
  { id: 'location', label: 'Distance', weight: 10, required: true, emoji: '📍', title: 'How far will you go?', tip: 'Say how far you will go. Open to longer trips? You see more jobs and employers can reach you.', done: (p, a = {}) => has(a.location) && p.near != null },
  { id: 'availability', label: 'Availability', weight: 20, required: true, emoji: '🗓️', title: 'When can you work?', tip: 'Managers can book you without back-and-forth. Usually the biggest time saver.', done: p => p.availability.length >= 3 && has(p.hoursPerWeek) },
  { id: 'eligibility', label: 'Eligibility', weight: 10, required: true, emoji: '✅', title: 'Quick checks', tip: 'Answer once and skip these questions on every application.', done: p => has(p.age) && has(p.workAuth) },
  { id: 'roles', label: 'Roles', weight: 10, required: true, emoji: '🍔', title: 'What are you into?', tip: 'Pick roles and we match you to the right openings.', done: p => p.roles.length > 0 },
  { id: 'experience', label: 'Experience', weight: 15, required: true, emoji: '⚡', title: 'Your experience', tip: 'First job or seasoned, both get matched to the right openings.', done: p => has(p.level) },
  { id: 'start', label: 'Start and pay', weight: 10, required: false, emoji: '💸', title: 'Start date and pay', tip: 'Skip surprises at the offer stage.', done: p => has(p.startDate) && has(p.payFloor) },
  { id: 'certs', label: 'Badges', weight: 5, required: false, emoji: '🏅', title: 'Any certs?', tip: 'A food handler card or license helps you stand out for those roles.', done: p => p.certs.length > 0 },
  { id: 'ride', label: 'Ride', weight: 5, required: false, emoji: '🛵', title: 'How do you get to work?', tip: 'Delivery and early shifts ask.', done: p => has(p.transport) },
  { id: 'reference', label: 'Reference', weight: 5, required: false, emoji: '🤝', title: 'A reference?', tip: 'A reference lets an employer skip a call and move faster.', done: p => has(p.reference) }
];

export const score = (profile, account) => SECTIONS.reduce((total, section) => total + (section.done(profile, account) ? section.weight : 0), 0);
export const readyToApply = (profile, account) => SECTIONS.filter(section => section.required).every(section => section.done(profile, account));
/** Whether this signed-in worker account can apply in one tap: only the required sections count, optional ones never block. */
export const canApply = user => Boolean(user?.jobProfile) && readyToApply(user.jobProfile, user.profile || {});
/** The first unfinished required section, or null once the required parts are done (optional sections never count). */
export const nextSection = (profile, account) => SECTIONS.find(section => section.required && !section.done(profile, account)) || null;

export const LEVEL_NAMES = [[85, 'Level 4', 'Hire-ready ⚡'], [65, 'Level 3', 'Shortlist material'], [30, 'Level 2', 'Getting noticed'], [0, 'Level 1', 'Just getting started']];
export function levelFor(points) {
  const [, level, name] = LEVEL_NAMES.find(([min]) => points >= min);
  return { level, name };
}

export const PERKS = [
  { id: 'one-tap', label: '📲 One-tap apply', unlocked: (p, a) => readyToApply(p, a) },
  { id: 'booking', label: '🗓️ Instant interview booking', unlocked: (p, a) => SECTIONS[2].done(p, a) },
  { id: 'stretch', label: '📍 Stretch jobs unlocked', unlocked: (p, a) => SECTIONS[1].done(p, a) && p.farOn },
  { id: 'badge', label: '🏅 Badge on your card', unlocked: (p, a) => SECTIONS[7].done(p, a) },
  { id: 'top', label: '⚡ Top of the list', unlocked: (p, a) => score(p, a) >= 85 }
];

/** How far a job is for this worker: 'near' (inside the everyday distance), 'stretch' (past it but
 *  within the most they will travel), 'out', or 'unknown' when the distance or the answer is missing. */
export function reach(miles, profile) {
  if (miles == null || !profile || profile.near == null) return 'unknown';
  if (miles <= profile.near) return 'near';
  if (profile.farOn && (profile.anyDistance || miles <= profile.maxMiles)) return 'stretch';
  return 'out';
}

/** The search distance (in miles, null for any distance) to start from, picked from the select's options. */
export function defaultSearchRadius(profile, options) {
  if (!profile || profile.near == null) return undefined;
  if (profile.farOn && profile.anyDistance) return null;
  const want = profile.farOn ? profile.maxMiles : profile.near;
  return options.find(option => option >= want) ?? options[options.length - 1];
}

/** A short line like "Evenings: Mon, Tue · Weekends mornings" built from the grid, for application drafts. */
export function availabilityText(profile) {
  const chosen = new Set(profile.availability);
  const parts = BLOCKS.map(([block, short]) => {
    const days = DAYS.filter(day => chosen.has(`${day}.${block}`));
    if (!days.length) return '';
    const label = { morning: 'Mornings', afternoon: 'Afternoons', evening: 'Evenings', overnight: 'Overnights' }[block];
    return `${label}: ${days.length === 7 ? 'every day' : days.join(', ')}`;
  }).filter(Boolean);
  const hours = HOURS.find(([id]) => id === profile.hoursPerWeek)?.[1];
  return [...parts, hours ? `${hours} hrs/week` : ''].filter(Boolean).join('; ').slice(0, 160);
}

export const levelText = profile => LEVELS.find(([id]) => id === profile.level)?.[1].replace(/^\p{Extended_Pictographic}\s*/u, '') || '';
