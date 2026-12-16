// Employer hiring rules shared by the browser and the server: what a listing asks for, how a
// worker's profile and answers are ranked against it, and how the pipeline is counted.
// Everything an employer can tune later (weights, what "ready now" means, templates) lives at the top.
import { BLOCKS, DAYS, reach } from './job-profile.js';
import { meetsMinAge, minAgeLabel, suggestMinAge, validMinAge } from './age-rules.js';

// How a candidate's score is made (adds up to 100). Change these numbers to re-balance the ranking.
export const WEIGHTS = { shifts: 35, distance: 20, questions: 25, experience: 10, readiness: 10 };
// A worker counts as "ready to start right away" when their earliest start date is within this many days.
export const READY_WITHIN_DAYS = 3;
// A worker who can cover this many of the listing's shifts counts as a full shift match.
export const SHIFTS_FOR_FULL_FIT = 5;
// Shown wherever a listing welcomes workers under 18. A reminder only: the app does not enforce hour limits.
export const MINOR_HOURS_NOTE = 'Job seekers under 18 have legal limits on hours and tasks that vary by state. Check yours before you schedule them.';

// A worker is suggested to an employer as a match when they meet every must-have and score above this. Anyone at or below it is kept behind a "lower matches" action.
export const MIN_MATCH_SCORE = 50;

export const STATUSES = ['draft', 'live', 'closed'];
export const STAGES = ['interested', 'invited', 'applied', 'interview', 'hired', 'declined'];
// Shown in this order everywhere: Fresher, then Experienced, then Either last.
export const EXPERIENCE = [['fresh', 'Fresher welcome'], ['experienced', 'Experienced only'], ['either', 'Either']];
/** One plain line saying what each experience choice does. */
export const EXPERIENCE_HINTS = {
  fresh: 'Job seekers with no experience are ranked first. Experienced people can still apply.',
  experienced: 'Only job seekers with some experience are shown.',
  either: 'Everyone is welcome. Experience does not change the ranking much.'
};
export const RADII = [5, 10, 15, 25];
export const MAX_OPENINGS = 50;
export const MAX_QUESTIONS = 10;
export const MAX_SLOTS = 40;
export const MAX_MESSAGE_LENGTH = 1000;

// Yes/no questions. 'profile' ones are answered from the worker's saved profile, so the worker types nothing.
// 'custom' ones are asked with one tap when the worker applies.
// Each also has a `group`, which is how the employer finds it. Only things that can really rule someone out are
// here: "Can you communicate well?" or "Are you passionate?" would be answered yes by everyone, so they belong in
// the job description, not in a screening question.
export const QUESTION_GROUPS = [['physical', 'Physical'], ['skills', 'Skills and certificates'], ['schedule', 'Schedule and travel'], ['environment', 'Work environment']];
export const QUESTION_BANK = {
  evenings: { text: 'Can you work evenings?', kind: 'profile', group: 'schedule' },
  weekends: { text: 'Can you work weekends?', kind: 'profile', group: 'schedule' },
  'food-card': { text: 'Do you have a food handler card?', kind: 'profile', group: 'skills' },
  'drivers-license': { text: 'Do you have a driver license?', kind: 'profile', group: 'skills' },
  forklift: { text: 'Are you forklift certified?', kind: 'profile', group: 'skills' },
  cpr: { text: 'Do you have CPR or first aid training?', kind: 'profile', group: 'skills' },
  pos: { text: 'Can you use a register or POS system?', kind: 'profile', group: 'skills' },
  coffee: { text: 'Do you have barista or coffee experience?', kind: 'profile', group: 'skills' },
  transport: { text: 'Do you have a reliable way to get to work?', kind: 'profile', group: 'schedule' },
  'start-soon': { text: 'Can you start right away?', kind: 'profile', group: 'schedule' },
  'min-hours': { text: 'Can you work at least 15 hours a week?', kind: 'profile', group: 'schedule' },
  'full-time': { text: 'Can you work 30 or more hours a week?', kind: 'profile', group: 'schedule' },
  holidays: { text: 'Can you work holidays?', kind: 'custom', group: 'schedule' },
  stand: { text: 'Can you stand for a full shift?', kind: 'custom', group: 'physical' },
  lift: { text: 'Can you lift 25 lb?', kind: 'custom', group: 'physical' },
  'lift-50': { text: 'Can you lift 50 lb?', kind: 'custom', group: 'physical' },
  ladder: { text: 'Are you comfortable on a ladder?', kind: 'custom', group: 'physical' },
  rush: { text: 'Are you okay in a fast, loud rush?', kind: 'custom', group: 'environment' },
  heat: { text: 'Are you okay working near hot equipment and steam?', kind: 'custom', group: 'environment' },
  allergens: { text: 'Are you okay around food allergens like milk, nuts and wheat?', kind: 'custom', group: 'environment' },
  cash: { text: 'Are you comfortable handling cash?', kind: 'custom', group: 'skills' }
};
// Asking one of these makes the others in its row pointless (lifting 50 lb already covers 25 lb).
const OVERLAPS = [['lift', 'lift-50'], ['cash', 'pos'], ['min-hours', 'full-time']];
// Most listings need three to five questions; past that, each extra one costs applicants. Custom questions are the ones a job seeker must tap through on every application.
export const SOFT_QUESTION_LIMIT = 5;
export const SOFT_CUSTOM_LIMIT = 3;

const shifts = (days, blocks) => days.flatMap(day => blocks.map(block => `${day}.${block}`));
const WEEKDAYS = DAYS.slice(0, 5), WEEKEND = DAYS.slice(5);
export const SHIFT_PRESETS = {
  'weekday-evenings': shifts(WEEKDAYS, ['evening']),
  'weekday-mornings': shifts(WEEKDAYS, ['morning']),
  'weekday-afternoons': shifts(WEEKDAYS, ['afternoon']),
  weekends: shifts(WEEKEND, ['morning', 'afternoon', 'evening']),
  overnights: shifts(DAYS, ['overnight']),
  open: shifts(DAYS, ['morning', 'afternoon', 'evening'])
};
export const SHIFT_PRESET_LABELS = { 'weekday-evenings': 'Weekday evenings', 'weekday-mornings': 'Weekday mornings', 'weekday-afternoons': 'Weekday afternoons', weekends: 'Weekends', overnights: 'Overnights', open: 'Open all week' };
const SHIFT_KEYS = new Set(DAYS.flatMap(day => BLOCKS.map(([block]) => `${day}.${block}`)));

// Built-in starting points: title, pay, shifts, who is welcome and the questions to ask.
export const TEMPLATES = [
  { id: 'crew', emoji: '🍔', title: 'Crew member', pay: '$16-19/hour', shifts: ['weekday-evenings', 'weekends'], experience: 'either', highSchool: true, college: true, questions: [['evenings', true], ['food-card', false], ['rush', false], ['lift', true]], suggest: ['stand', 'heat', 'min-hours', 'holidays'] },
  { id: 'cashier', emoji: '🛒', title: 'Cashier', pay: '$16-18/hour', shifts: ['weekday-afternoons', 'weekends'], experience: 'fresh', highSchool: true, college: true, questions: [['cash', true], ['weekends', false], ['stand', false]], suggest: ['pos', 'holidays', 'min-hours', 'lift'] },
  { id: 'barista', emoji: '☕', title: 'Barista', pay: '$17-20/hour', shifts: ['weekday-mornings', 'weekends'], experience: 'either', highSchool: true, college: true, questions: [['coffee', false], ['rush', false], ['food-card', false], ['evenings', false]], suggest: ['heat', 'allergens', 'stand', 'holidays', 'min-hours'] },
  { id: 'stocker', emoji: '📦', title: 'Stocker', pay: '$17-20/hour', shifts: ['weekday-evenings'], experience: 'fresh', highSchool: false, college: true, questions: [['lift', true], ['stand', false], ['evenings', true]], suggest: ['ladder', 'lift-50', 'min-hours'] },
  { id: 'warehouse', emoji: '🏭', title: 'Warehouse picker', pay: '$20-24/hour', shifts: ['weekday-afternoons', 'overnights'], experience: 'experienced', highSchool: false, college: true, questions: [['lift', true], ['forklift', false], ['start-soon', true]], suggest: ['lift-50', 'ladder', 'stand', 'full-time'] },
  { id: 'driver', emoji: '🛵', title: 'Delivery driver', pay: '$18-24/hour', shifts: ['weekday-evenings', 'weekends'], experience: 'either', highSchool: false, college: true, questions: [['drivers-license', true], ['transport', true]], suggest: ['holidays', 'min-hours', 'start-soon'] }
];

// Questions the listing already answers. A job seeker's availability is matched against the shifts the employer
// picked, so asking "Can you work evenings?" on a listing with evening shifts only repeats it. Asking for
// barista experience while welcoming freshers would contradict itself.
const COVERED = {
  evenings: ({ shifts }) => shifts.some(key => key.endsWith('.evening')),
  weekends: ({ shifts }) => shifts.some(key => key.startsWith('Sat.') || key.startsWith('Sun.')),
  coffee: ({ experience }) => experience === 'fresh'
};
/** Why a question would repeat the listing, or '' when it would not. */
export const coveredReason = (key, { shifts = [], experience = 'either' } = {}) => COVERED[key]?.({ shifts, experience })
  ? (key === 'coffee' ? 'you welcome people with no experience' : 'your shifts already say it') : '';
/** True when the shifts already say what this question would ask. */
export const coveredByShifts = (key, shiftKeys) => Boolean(COVERED[key]?.({ shifts: shiftKeys, experience: 'either' }));
/** Splits questions into the ones still worth asking and the ones the listing already covers. `settings` is { shifts, experience } (or just the shifts array). */
export function dedupeQuestions(questions, settings) {
  const given = Array.isArray(settings) ? { shifts: settings } : settings;
  const kept = questions.filter(question => !coveredReason(question.key, given));
  return { questions: kept, removed: questions.filter(question => !kept.includes(question)) };
}
/** The bank questions still worth offering: not asked, not repeating the listing, not overlapping one already asked. */
export function offerableQuestions(hiring) {
  const asked = new Set(hiring.questions.map(question => question.key));
  const blocked = new Set(OVERLAPS.filter(row => row.some(key => asked.has(key))).flat());
  return Object.keys(QUESTION_BANK).filter(key => !asked.has(key) && !blocked.has(key) && !coveredReason(key, hiring));
}
/** The offerable questions that fit a role best, from its template. */
export const suggestedQuestions = (hiring, template) => offerableQuestions(hiring).filter(key => template?.suggest?.includes(key));

export const questionFor = (key, must = false) => ({ key, text: QUESTION_BANK[key].text, kind: QUESTION_BANK[key].kind, must });
/** The hiring settings a template starts with. */
export function hiringFromTemplate(template) {
  const shiftKeys = [...new Set(template.shifts.flatMap(id => SHIFT_PRESETS[id]))];
  return {
    shifts: shiftKeys, experience: template.experience, highSchool: template.highSchool, college: template.college, minAge: suggestMinAge(template.title),
    radius: 10, travelers: true, questions: dedupeQuestions(template.questions.map(([key, must]) => questionFor(key, must)), { shifts: shiftKeys, experience: template.experience }).questions
  };
}
export const defaultHiring = () => hiringFromTemplate(TEMPLATES[0]);

/** Checks the hiring settings of a listing and returns { hiring } with only known fields, or { error }. */
export function validateHiring(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { error: 'Send the hiring settings.' };
  if (!Array.isArray(input.shifts) || input.shifts.some(key => !SHIFT_KEYS.has(key))) return { error: 'Choose valid shifts.' };
  if (!EXPERIENCE.some(([id]) => id === input.experience)) return { error: 'Choose the experience you want.' };
  if (!validMinAge(input.minAge)) return { error: 'Choose a valid minimum age.' };
  if (!RADII.includes(input.radius)) return { error: 'Choose a valid distance.' };
  if (!Array.isArray(input.questions) || input.questions.length > MAX_QUESTIONS) return { error: `Ask ${MAX_QUESTIONS} questions at most.` };
  const seen = new Set();
  const questions = [];
  for (const question of input.questions) {
    const key = typeof question?.key === 'string' ? question.key : '';
    const known = QUESTION_BANK[key];
    const text = known ? known.text : typeof question?.text === 'string' ? question.text.trim() : '';
    if (!/^[a-z0-9-]{1,24}$/.test(key) || seen.has(key)) return { error: 'Each question needs its own short id.' };
    if (!text || text.length > 140) return { error: 'Each question needs text of up to 140 characters.' };
    seen.add(key);
    questions.push({ key, text, kind: known ? known.kind : 'custom', must: question.must === true });
  }
  return { hiring: { shifts: [...new Set(input.shifts)], experience: input.experience, highSchool: input.highSchool === true, college: input.college === true, minAge: input.minAge ?? 0, radius: input.radius, travelers: input.travelers === true, questions } };
}

export const addDaysIso = (day, days) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
/** True when the worker's earliest start date is within READY_WITHIN_DAYS of today. */
export const readyNow = (jobProfile, today) => Boolean(jobProfile?.startDate) && jobProfile.startDate <= addDaysIso(today, READY_WITHIN_DAYS);

/** The worker's answer to one question: true, false, or null when it is not known yet. */
export function answerFor(question, jobProfile, answers = {}, today) {
  if (question.kind === 'custom') return typeof answers[question.key] === 'boolean' ? answers[question.key] : null;
  const p = jobProfile || {};
  const slots = p.availability || [];
  switch (question.key) {
    case 'evenings': return slots.some(key => key.endsWith('.evening'));
    case 'weekends': return slots.some(key => key.startsWith('Sat.') || key.startsWith('Sun.'));
    case 'food-card': return (p.certs || []).includes('food-handler');
    case 'drivers-license': return (p.certs || []).includes('drivers-license');
    case 'forklift': return (p.certs || []).includes('forklift');
    case 'transport': return Boolean(p.transport);
    case 'start-soon': return readyNow(p, today);
    case 'cpr': return (p.certs || []).some(id => id === 'cpr' || id === 'first-aid');
    case 'pos': return (p.skills || []).length ? (p.skills || []).some(id => id === 'pos' || id === 'cash') : null;
    case 'coffee': return (p.roles || []).includes('barista');
    case 'min-hours': return p.hoursPerWeek ? p.hoursPerWeek !== 'under-15' : null;
    case 'full-time': return p.hoursPerWeek ? ['30-plus', 'flexible'].includes(p.hoursPerWeek) : null;
    default: return null;
  }
}

/**
 * Scores one worker against one listing. `miles` is the distance between them (null when unknown) and `readiness` is the worker's 0-100 profile score.
 * Returns { score 0-100, parts, reasons, failed, fit, ready, travels }. `failed` lists the must-haves the worker
 * misses; a worker with any is not `fit` and is shown apart from the ranked list.
 */
export function rank({ jobProfile, hiring, miles = null, answers = {}, readiness = 50, today }) {
  const p = jobProfile || {};
  const parts = {};
  const reasons = [];
  const failed = [];

  const wanted = hiring.shifts.length ? hiring.shifts : null;
  const have = new Set(p.availability || []);
  const overlap = wanted ? wanted.filter(key => have.has(key)).length : 0;
  const ratio = wanted ? Math.min(1, overlap / Math.min(wanted.length, SHIFTS_FOR_FULL_FIT)) : 1;
  parts.shifts = WEIGHTS.shifts * ratio;
  reasons.push({ ok: ratio >= .75 ? true : ratio > 0 ? null : false, text: ratio >= .75 ? 'Shifts fit' : ratio > 0 ? 'Some shifts fit' : 'Shifts do not overlap' });

  const reachFor = reach(miles, p);
  let travels = false;
  if (reachFor === 'unknown') { parts.distance = WEIGHTS.distance * .5; reasons.push({ ok: null, text: 'Distance unknown' }); }
  else if (reachFor === 'near' && miles <= hiring.radius) { parts.distance = WEIGHTS.distance; reasons.push({ ok: true, text: `${Math.round(miles * 10) / 10} mi away` }); }
  else if (hiring.travelers && reachFor !== 'out') { parts.distance = WEIGHTS.distance * .6; travels = true; reasons.push({ ok: null, text: `${Math.round(miles)} mi, will travel` }); }
  else { parts.distance = 0; failed.push(`Too far (${Math.round(miles)} mi)`); reasons.push({ ok: false, text: 'Too far' }); }

  const fresher = p.level === 'first-job';
  if (hiring.experience === 'experienced' && fresher) { parts.experience = 0; failed.push('Experience required'); reasons.push({ ok: false, text: 'No experience yet' }); }
  else if (hiring.experience === 'fresh') { parts.experience = fresher ? WEIGHTS.experience : WEIGHTS.experience * .6; reasons.push({ ok: true, text: fresher ? 'Fresher welcome' : 'Experienced' }); }
  else { parts.experience = WEIGHTS.experience; reasons.push({ ok: true, text: fresher ? 'First job' : 'Experienced' }); }

  const tooYoung = !meetsMinAge(p.age, hiring.minAge);
  if (tooYoung) failed.push(`Must be ${minAgeLabel(hiring.minAge)}`);
  if (p.education === 'high-school' && !hiring.highSchool) failed.push('High school students not accepted');
  if (p.education === 'college' && !hiring.college) failed.push('College students not accepted');

  let yes = 0, no = 0;
  for (const question of hiring.questions) {
    const answer = answerFor(question, p, answers, today);
    if (answer == null) continue;
    answer ? yes++ : no++;
    if (!answer && question.must) failed.push(question.text.replace(/\?$/, ''));
    reasons.push({ ok: answer, text: question.text.replace(/\?$/, ''), question: question.key, must: question.must });
  }
  parts.questions = WEIGHTS.questions * (yes + no ? yes / (yes + no) : .6);
  parts.readiness = WEIGHTS.readiness * readiness / 100;

  const total = Object.values(parts).reduce((sum, value) => sum + value, 0);
  return { score: Math.max(0, Math.min(100, Math.round(total))), parts, reasons, failed, fit: failed.length === 0, ready: readyNow(p, today), travels, tooYoung, minAge: hiring.minAge || 0 };
}

const ACTIVE = new Set(['interested', 'invited', 'applied', 'interview']);
/** Pipeline counts. Each entry is { stage, fit, ready }. Workers who miss a must-have are counted apart. */
export function funnel(entries) {
  const fit = entries.filter(entry => entry.fit);
  const count = test => fit.filter(test).length;
  return {
    interested: count(entry => ['interested', 'invited'].includes(entry.stage)),
    applied: count(entry => ['applied', 'interview'].includes(entry.stage)),
    ready: count(entry => entry.ready && ACTIVE.has(entry.stage)),
    interviews: count(entry => entry.stage === 'interview'),
    hired: entries.filter(entry => entry.stage === 'hired').length,
    waiting: count(entry => entry.stage === 'applied'),
    doesNotFit: entries.filter(entry => !entry.fit && ACTIVE.has(entry.stage)).length
  };
}

/** A worker has saved a job for later while their application is still only Interested (or the employer has invited them). */
export const isSaved = stage => stage === 'interested' || stage === 'invited';
/** The jobs a worker saved for later: listings (as shown on the board) that match one of their saved applications. Closed listings are not on the board, so they never appear. */
export function savedJobs(jobs, applications) {
  const saved = new Set(applications.filter(item => isSaved(item.stage)).map(item => item.listingId));
  return jobs.filter(job => saved.has(job.id));
}

/** A worker has applied once their application moved past Saved: waiting, interview, hired or not selected. */
export const isApplied = stage => ['applied', 'interview', 'hired', 'declined'].includes(stage);
/** The applications a worker has sent, newest first. Unlike saved jobs these stay even after the listing closes (a hire closes it). */
export const appliedApplications = applications => applications.filter(item => isApplied(item.stage)).sort((a, b) => String(b.updatedAt || b.createdAt || '').localeCompare(String(a.updatedAt || a.createdAt || '')));

/** A one-line summary of the shifts, like "Weekdays and weekends · evenings". */
export function shiftSummary(keys) {
  if (!keys.length) return 'No shifts picked';
  const days = new Set(keys.map(key => key.split('.')[0]));
  const part = [WEEKDAYS.some(day => days.has(day)) ? 'Weekdays' : '', WEEKEND.some(day => days.has(day)) ? 'weekends' : ''].filter(Boolean).join(' and ');
  const names = { morning: 'mornings', afternoon: 'afternoons', evening: 'evenings', overnight: 'overnights' };
  const blocks = BLOCKS.map(([block]) => block).filter(block => keys.some(key => key.endsWith(`.${block}`))).map(block => names[block]);
  return `${part} · ${blocks.join(', ')}`;
}

export const firstNameAndInitial = fullName => {
  const parts = String(fullName || '').trim().split(/\s+/).filter(Boolean);
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0] || 'Candidate';
};

const TEMPLATE_WORDS = [['crew', /crew|cook|kitchen|dish|prep|team member|server|host/i], ['cashier', /cashier|counter|register/i], ['barista', /barista|coffee/i], ['stocker', /stock|merchandis|shelf/i], ['warehouse', /warehouse|picker|packer|fulfil|forklift/i], ['driver', /driver|delivery|courier/i]];
/** The built-in template that best fits an imported position title (the first one when nothing fits). */
export const guessTemplate = title => TEMPLATES.find(template => template.id === (TEMPLATE_WORDS.find(([, pattern]) => pattern.test(title)) || [TEMPLATES[0].id])[0]);

/** A minimum age the text says out loud ("must be 18", "16+", "21 or older"), or null. Anything over 18 counts as 18, the highest age a profile can confirm. */
const statedMinAge = text => {
  const found = /(?:must be|at least|ages?:?)\s*(?:at least\s*)?(21|18|16)\b|\b(21|18|16)\s*(?:\+|or older|or over|years)/i.exec(text);
  return found ? Math.min(18, Number(found[1] || found[2])) : null;
};
const MUST = /\b(required|must|need to|needs to|mandatory)\b/i;
const LINE_QUESTIONS = [
  [/lift(?:ing)?\s*(?:up to\s*)?\d+\s*(?:lbs?|pounds)/i, 'lift'], [/food handler|servsafe/i, 'food-card'], [/driver'?s? licen[cs]e/i, 'drivers-license'],
  [/forklift/i, 'forklift'], [/fast[- ]paced|rush/i, 'rush'], [/\bcash\b|register/i, 'cash'], [/on your feet|stand(?:ing)? for/i, 'stand'], [/reliable transportation|own transportation/i, 'transport']
];
/**
 * Reads a pasted or uploaded plain-text job description into a starting point: title, pay, shifts,
 * experience, who is welcome and the questions its requirements suggest. It only reads what the text says,
 * so the employer always reviews the result. Returns { title, pay, hiring, found } where `found` says what was read.
 */
export function parseDescription(text) {
  const raw = String(text || '').slice(0, 20000);
  const lines = raw.split(/\r?\n/).map(line => line.replace(/^[#*\-•\s]+/, '').trim()).filter(Boolean);
  const title = (lines[0] || '').slice(0, 100);
  const pay = (raw.match(/\$\s?\d{1,3}(?:\.\d{2})?(?:\s*(?:-|–|to)\s*\$?\s?\d{1,3}(?:\.\d{2})?)?\s*(?:\/|per\s)?\s*(?:hr|hour)/i)?.[0] || '').replace(/\s+/g, ' ').slice(0, 100);
  const questions = [];
  for (const line of lines) for (const [pattern, key] of LINE_QUESTIONS) {
    if (!pattern.test(line)) continue;
    const must = MUST.test(line);
    const known = questions.find(item => item[0] === key);
    if (known) known[1] = known[1] || must; else questions.push([key, must]);
  }
  const shiftIds = [[/evening|closing shift|after 5/i, 'weekday-evenings'], [/weekend|saturday|sunday/i, 'weekends'], [/morning|opening shift|early shift/i, 'weekday-mornings'], [/afternoon/i, 'weekday-afternoons'], [/overnight|night shift/i, 'overnights']].filter(([pattern]) => pattern.test(raw)).map(([, id]) => id);
  const experience = /no experience (?:needed|necessary|required)|entry[- ]level|will train|fresh/i.test(raw) ? 'fresh' : /(?:\d\+?\s*years?\s*(?:of\s*)?experience|experience (?:is )?required|previous experience required)/i.test(raw) ? 'experienced' : 'either';
  const adultsOnly = /must be (?:at least )?18|18\+|18 or older|18 years/i.test(raw);
  const highSchool = !adultsOnly && /high school students?|ages? 16|16 or older|16\+/i.test(raw);
  const base = hiringFromTemplate(TEMPLATES[0]);
  const minAge = statedMinAge(raw) ?? suggestMinAge(title);
  const hiring = {
    ...base, minAge, shifts: shiftIds.length ? [...new Set(shiftIds.flatMap(id => SHIFT_PRESETS[id]))] : base.shifts, experience, highSchool, college: true,
    questions: []
  };
  hiring.questions = dedupeQuestions(questions.map(([key, must]) => questionFor(key, must)), hiring).questions.slice(0, MAX_QUESTIONS);
  const found = [title && 'title', pay && 'pay', shiftIds.length && 'shifts', hiring.questions.length && `${hiring.questions.length} requirement${hiring.questions.length === 1 ? '' : 's'}`].filter(Boolean);
  return { title, pay, hiring, found };
}

const NUMBER_WORDS = { one: 1, a: 1, an: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10 };
const ROLE_PATTERN = /\b(?:need|needs|hiring|hire|looking for|want|seeking|find|get)\s+(?:(?:an?|the|some|(\d{1,2})|(one|two|three|four|five|six|seven|eight|nine|ten))\s+)?([a-z][a-z' -]{2,40}?)(?=\s+(?:for|who|to|at|on|in|from|starting|with|paying|that|and|every|this|next|by)\b|\s*[,.;$]|\s*\d|$)/i;
/**
 * Turns a short spoken or typed sentence ("I need two weekend cooks, $18 an hour, must lift 25 pounds") into a
 * starting point. It reads the role, how many, pay, shifts, experience and requirements, by the same rules as
 * parseDescription. Returns { title, pay, openings, hiring, found }; `found` is empty when nothing was understood.
 */
export function parseSpoken(text) {
  const raw = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  const money = raw.replace(/(\d+(?:\.\d+)?)\s*(?:dollars?|bucks)\b/gi, '$$$1').replace(/\b(?:an|a|each|per)\s+hour\b|\bhourly\b/gi, '/hour');
  const read = parseDescription(money);
  const match = raw.match(ROLE_PATTERN);
  const openings = match ? Math.max(1, Math.min(MAX_OPENINGS, Number(match[1]) || NUMBER_WORDS[(match[2] || '').toLowerCase()] || 1)) : 1;
  const filler = /\b(?:weekday|weekend|evening|morning|afternoon|overnight|night|part[- ]time|full[- ]time|experienced|new|fresh)s?\b/gi;
  const role = match ? match[3].replace(filler, ' ').replace(/\s+/g, ' ').trim().replace(/s$/i, '') : '';
  const word = TEMPLATE_WORDS.find(([, pattern]) => pattern.test(raw));
  const title = (role || (word ? TEMPLATES.find(template => template.id === word[0]).title : '')).replace(/^./, letter => letter.toUpperCase()).slice(0, 100);
  const pay = read.pay.replace(/\s+\//g, '/');
  // Whatever the sentence leaves out comes from the closest template, so the listing is never half empty.
  const base = hiringFromTemplate(word ? TEMPLATES.find(template => template.id === word[0]) : TEMPLATES[0]);
  const shiftsFound = read.found.includes('shifts');
  const experience = /no experience|entry[- ]level|first job|will train|fresher|beginner/i.test(raw) ? 'fresh' : /experienced|\d\+?\s*years?/i.test(raw) ? 'experienced' : base.experience;
  const asked = read.hiring.questions;
  const hiring = {
    ...base, minAge: statedMinAge(raw) ?? base.minAge, experience, shifts: shiftsFound ? read.hiring.shifts : base.shifts,
    questions: dedupeQuestions([...asked, ...base.questions.filter(question => !asked.some(item => item.key === question.key))], { shifts: shiftsFound ? read.hiring.shifts : base.shifts, experience }).questions.slice(0, MAX_QUESTIONS)
  };
  const found = [title && 'role', match && openings > 1 && 'openings', pay && 'pay', shiftsFound && 'shifts', asked.length && `${asked.length} requirement${asked.length === 1 ? '' : 's'}`].filter(Boolean);
  return { title, pay, openings, hiring, found };
}

/** The parts of a worker's profile an employer may see. Never contact details or an address. */
export const publicProfile = jobProfile => ({
  level: jobProfile.level, education: jobProfile.education, age: jobProfile.age, startDate: jobProfile.startDate, availability: jobProfile.availability, hoursPerWeek: jobProfile.hoursPerWeek,
  near: jobProfile.near, farOn: jobProfile.farOn, maxMiles: jobProfile.maxMiles, anyDistance: jobProfile.anyDistance, farIf: jobProfile.farIf, certs: jobProfile.certs, roles: jobProfile.roles,
  customRoles: jobProfile.customRoles || [], skills: jobProfile.skills || [], customSkills: jobProfile.customSkills || [], customCerts: jobProfile.customCerts || [], openUntil: jobProfile.openUntil || ''
});

/** True when a ranking is good enough to suggest: every must-have is met and the score is above MIN_MATCH_SCORE. */
export const isMatch = ranking => ranking.fit && ranking.score > MIN_MATCH_SCORE;

/** Best match first. Ties go to the one who can start sooner, then to the nearer one. */
export const byMatch = (a, b) => b.score - a.score || Number(b.ready) - Number(a.ready) || (a.miles ?? Infinity) - (b.miles ?? Infinity);

/** Matches an employer can still invite: people who have not said anything yet, or only tapped interested. */
export const canInvite = match => match.stage == null || match.stage === 'interested';
