// The employer's story: who they are and why a job seeker would want to work there.
// Used by the browser (editor, preview, job seeker views) and the server (validation, the writer).
//
// The writer (draftStory) never invents facts. It only restates what the owner said, in a warm, plain voice,
// and leaves a field empty when there is nothing to say. An AI service can write richer text (see
// src/server/story/ai.js); its output goes through the same validateStory, so both paths end up the same shape.

export const LIMITS = { tagline: 90, about: 700, ownerName: 60, ownerRole: 60, ownerNote: 500, workLike: 500, perks: 8, perk: 40, vibes: 4, photos: 3, photoChars: 180_000 };

/** One-tap perks. Owners can add their own too (up to LIMITS.perks in all). */
export const PERKS = ['Free staff meals', 'Keep all your tips', 'Flexible shifts', 'We train you', 'Paid breaks', 'Weekly pay', 'Staff discount', 'Room to grow', 'Schedule a week ahead', 'Near transit'];
/** What it feels like to work there, pick up to LIMITS.vibes. */
export const VIBES = ['Family-run', 'Friendly regulars', 'Fast-paced', 'Laid-back', 'Small close team', 'Great first job', 'Student-friendly'];
/**
 * How fast the employer promises to reply to every applicant, so nobody is left waiting. The owner picks it and job seekers read it
 * as written ("We reply to every applicant within 1 day"), so it is a commitment, not a setting. NextHour does not enforce it yet.
 */
export const REPLIES = [['one-day', 'Within 1 day'], ['two-days', 'Within 2 days'], ['week', 'Within a week']];
/** The earlier "Same day" choice is now "Within 1 day". */
const LEGACY_REPLIES = { 'same-day': 'one-day' };
export const normalizeReply = key => LEGACY_REPLIES[key] || (REPLIES.some(([id]) => id === key) ? key : '');
export const replyLabel = key => (REPLIES.find(([id]) => id === normalizeReply(key)) || [])[1] || '';
/** The same promise in a sentence, as a job seeker reads it. */
export const replySentence = key => replyLabel(key) ? `We reply to every applicant ${replyLabel(key).toLowerCase()}.` : '';

export const emptyStory = () => ({ tagline: '', about: '', ownerName: '', ownerRole: '', ownerNote: '', workLike: '', perks: [], vibes: [], reply: '', photos: [] });

const text = (value, max) => (typeof value === 'string' ? value.replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim() : '').slice(0, max);
const list = (value, max, each) => [...new Set((Array.isArray(value) ? value : []).map(item => text(item, each).replace(/\s+/g, ' ')).filter(Boolean))].slice(0, max);
const JPEG = /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/;

/** Cleans a story from the browser or the writer. Returns { story } or { error }. Unknown keys are dropped. */
export function validateStory(input = {}) {
  const story = {
    tagline: text(input.tagline, LIMITS.tagline).replace(/\s+/g, ' '),
    about: text(input.about, LIMITS.about),
    ownerName: text(input.ownerName, LIMITS.ownerName).replace(/\s+/g, ' '),
    ownerRole: text(input.ownerRole, LIMITS.ownerRole).replace(/\s+/g, ' '),
    ownerNote: text(input.ownerNote, LIMITS.ownerNote),
    workLike: text(input.workLike, LIMITS.workLike),
    perks: list(input.perks, LIMITS.perks, LIMITS.perk),
    vibes: list(input.vibes, LIMITS.vibes, LIMITS.perk).filter(vibe => VIBES.includes(vibe)),
    reply: normalizeReply(input.reply),
    photos: []
  };
  const photos = Array.isArray(input.photos) ? input.photos : [];
  if (photos.length > LIMITS.photos) return { error: `Add up to ${LIMITS.photos} photos.` };
  for (const photo of photos) {
    if (typeof photo !== 'string' || photo.length > LIMITS.photoChars || !JPEG.test(photo)) return { error: 'A photo could not be used. Try a different one.' };
    story.photos.push(photo);
  }
  return { story };
}

/**
 * The story is built one section at a time. Each section asks one plain question, shows as a read-only summary once filled in,
 * and can be edited and saved on its own. `done` says whether it has something in it.
 */
export const SECTIONS = [
  { id: 'headline', title: 'Headline and about us', ask: 'Who are you, in a line or two?', hint: 'The first thing job seekers read about you.', keys: ['tagline', 'about', 'vibes'], done: s => Boolean(s.tagline || s.about) },
  { id: 'owner', title: 'A note from you', ask: 'What would you tell someone thinking of working for you?', hint: 'In a small place the owner is the draw. A few honest lines beat a polished paragraph.', keys: ['ownerName', 'ownerRole', 'ownerNote'], done: s => Boolean(s.ownerNote) },
  { id: 'work', title: 'Working here', ask: 'What is it like to work here, and what do you offer?', hint: 'A typical shift, who they will work with, and the perks.', keys: ['workLike', 'perks'], done: s => Boolean(s.workLike || s.perks.length) },
  { id: 'reply', title: 'Reply promise', ask: 'How fast will you reply to applicants?', hint: 'Waiting to hear back is the worst part of looking for work.', keys: ['reply'], done: s => Boolean(s.reply) },
  { id: 'photos', title: 'Photos', ask: 'Show your place.', hint: 'Your storefront, your team, your counter. Real photos beat stock ones.', keys: ['photos'], done: s => (s.photos?.length || s.photoCount || 0) > 0 }
];
export const storySections = (story = emptyStory()) => SECTIONS.map(section => ({ ...section, done: section.done(story) }));
export const hasStory = story => Boolean(story && (story.tagline || story.about || story.ownerNote || story.workLike || story.perks?.length));

/* ---------- the writer ---------- */

const KINDS = [
  [/bagel/i, 'bagel shop'], [/bakery|bakeshop/i, 'bakery'], [/pizz/i, 'pizzeria'], [/diner/i, 'diner'], [/coffee|cafe|café|espresso/i, 'cafe'],
  [/deli\b/i, 'deli'], [/restaurant|kitchen|grill|bistro|eatery/i, 'restaurant'], [/grocery|market\b/i, 'market'], [/\bbar\b|pub\b|brewery/i, 'bar'],
  [/warehouse|fulfillment/i, 'warehouse'], [/hardware/i, 'hardware store'], [/salon|barber/i, 'salon'], [/store|shop|boutique/i, 'shop']
];
const PERK_RULES = [
  [/free (?:staff )?(?:meals?|food|lunch|breakfast|coffee)|staff meals?|meals? (?:are )?(?:included|on us)|eat for free/i, 'Free staff meals'],
  [/\btips?\b/i, 'Keep all your tips'],
  [/flexible|work around (?:school|your)|swap shifts|you pick your (?:hours|shifts)/i, 'Flexible shifts'],
  [/\btrain(?:ing|ed|s)?\b|no experience|will teach|teach you|learn on the job/i, 'We train you'],
  [/paid breaks?/i, 'Paid breaks'],
  [/paid weekly|weekly pay|same[- ]day pay|paid every week/i, 'Weekly pay'],
  [/discount/i, 'Staff discount'],
  [/promot|room to grow|move up|advance|grow with us/i, 'Room to grow'],
  [/schedule[sd]? (?:a week|two weeks|ahead|in advance)|weekly schedule/i, 'Schedule a week ahead'],
  [/bus\b|train station|transit|bart|light rail/i, 'Near transit']
];
const VIBE_RULES = [
  [/family|mom\b|dad\b|mother|father|parents|grandpa|grandma|grandfather|grandmother|my wife|my husband|my brother|my sister|my son|my daughter/i, 'Family-run'],
  [/regulars?|neighbou?rhood|locals?|community/i, 'Friendly regulars'],
  [/fast[- ]paced|busy|rush|packed/i, 'Fast-paced'],
  [/laid[- ]back|relaxed|chill|easygoing/i, 'Laid-back'],
  [/small team|tight[- ]knit|close[- ]knit|like family|small crew/i, 'Small close team'],
  [/first job|no experience|beginners?/i, 'Great first job'],
  [/student|school|college/i, 'Student-friendly']
];

const sentencesOf = value => String(value || '').replace(/\s+/g, ' ').match(/[^.!?]+[.!?]*/g)?.map(sentence => sentence.trim()).filter(sentence => sentence.length > 2) || [];
const sentence = value => { const trimmed = value.trim(); return trimmed ? `${trimmed[0].toUpperCase()}${trimmed.slice(1)}${/[.!?]$/.test(trimmed) ? '' : '.'}` : ''; };
const cityOf = location => String(location || '').split(',')[0].replace(/^downtown\s+/i, '').trim();

/**
 * Turns a few lines (typed or spoken) into a first draft of the story. `business` is { businessName, industry, location, contactName };
 * `site` is optional text read from the owner's website. Returns a story-shaped object (no photos) plus `found`, the plain list of
 * what it picked up, so the page can say "I used: ...".
 */
export function draftStory(notes, business = {}, site = '') {
  const raw = String(notes || '').replace(/\s+/g, ' ').trim().slice(0, 2000);
  const siteText = String(site || '').replace(/\s+/g, ' ').trim().slice(0, 1500);
  const all = `${raw} ${siteText}`;
  const name = business.businessName || 'We';
  const kind = (KINDS.find(([pattern]) => pattern.test(all)) || KINDS.find(([pattern]) => pattern.test(`${business.industry || ''} ${name}`)) || [])[1] || '';
  const city = cityOf(business.location);
  const since = (all.match(/\b(?:since|established|est\.?|(?:opened|started|founded|began|open)(?: it| up)?(?: back)? in)\s+(19\d{2}|20[0-2]\d)\b/i) || [])[1];
  const years = !since && (all.match(/\b(\d{1,2})\+?\s*years?\b/i) || [])[1];
  const vibes = VIBE_RULES.filter(([pattern]) => pattern.test(all)).map(([, label]) => label).slice(0, 4);
  const perks = PERK_RULES.filter(([pattern]) => pattern.test(all)).map(([, label]) => label);
  const family = vibes.includes('Family-run');

  const place = [`${family ? 'family-run ' : ''}${kind}`.trim(), city && `in ${city}`].filter(Boolean).join(' ');
  const age = since ? `since ${since}` : years ? `for ${years} years` : '';
  const tagline = place ? `${place[0].toUpperCase()}${place.slice(1)}${age ? `, serving the neighborhood ${age}` : ''}` : (age ? `Serving the neighborhood ${age}` : '');

  // The owner's own sentences, split into "about us" (we/our) and "a note from me" (I/my), so the voice stays theirs.
  const mine = sentencesOf(raw);
  const personal = mine.filter(item => /\b(i|i'm|i've|my)\b/i.test(item) && !/^\s*(we|our)\b/i.test(item));
  const rest = mine.filter(item => !personal.includes(item));
  const intro = place ? sentence(`${name === 'We' ? "We're" : `${name} is`} a ${place}${age ? `, here ${age}` : ''}`) : '';
  // If the owner wrote about the place themselves, their words are the about text. We only add an introduction when they wrote none.
  const about = [rest.length ? '' : intro, ...rest.map(sentence), !rest.length && siteText ? sentence(siteText.split(/(?<=[.!?])\s/)[0].slice(0, 220)) : ''].filter(Boolean).join(' ').slice(0, LIMITS.about);
  const ownerNote = personal.map(sentence).join(' ').slice(0, LIMITS.ownerNote);

  const workBits = [];
  if (vibes.includes('Fast-paced')) workBits.push('Shifts here move fast');
  if (vibes.includes('Laid-back')) workBits.push('Shifts here are laid-back');
  if (vibes.includes('Small close team')) workBits.push('you will work with a small, close team');
  if (vibes.includes('Friendly regulars')) workBits.push('you will get to know our regulars');
  if (perks.includes('We train you')) workBits.push('we train you, so no experience is needed');
  const workLike = workBits.length ? sentence(workBits.length > 1 ? `${workBits.slice(0, -1).join(', ')}, and ${workBits.at(-1)}` : workBits[0]) : '';

  const found = [kind && 'what you do', city && 'where', age && 'how long', vibes.length && `${vibes.length} thing${vibes.length === 1 ? '' : 's'} about the feel`, perks.length && `${perks.length} perk${perks.length === 1 ? '' : 's'}`, ownerNote && 'your own words'].filter(Boolean);
  return { tagline: tagline.slice(0, LIMITS.tagline), about, ownerName: business.contactName || '', ownerRole: family ? 'Owner' : '', ownerNote, workLike, perks, vibes, reply: '', found };
}

/** The questions for the chat way of telling the story: one at a time, answered by typing or talking, any can be skipped. */
export const CHAT_QUESTIONS = [
  ['What do you do, and where?', 'We run a family diner on Lincoln Ave.'],
  ['How did it start, and how long have you been going?', 'My parents opened it in 1987 and I took over.'],
  ['What is a shift like, and who will they work with?', 'Busy mornings, a small team, friendly regulars.'],
  ['What do you give your team?', 'Free staff meals, flexible shifts, we train you.']
];
