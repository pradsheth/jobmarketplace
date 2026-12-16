// The job seeker's "My profile" page: a header card (initials, headline, availability, completeness),
// then one card per topic. Every card shows its answers and has a small Edit button that opens just that
// card for editing, with Save and Cancel. Job profile answers are saved with PUT /api/auth/job-profile,
// account details (name, phone, home area) with PUT /api/auth/profile.
import { AGES, AVAILABILITY_NOTES, BLOCKS, CERTS, DAYS, EDUCATION, FAR_IF, FAR_MAX, FAR_MIN, HOURS, LEVELS, NEAR_MAX, NEAR_MIN, OTHER_EXPERIENCE, PAY_MAX, PAY_MIN, PERKS, REFERENCE_KINDS, ROLES, SKILLS, TRANSPORT, availabilityText, emptyJobProfile, validateJobProfile } from '../../shared/job-profile.js';
import { formatRate, minimumWage } from '../../shared/minimum-wage.js';
import { addOwn, isCustomPay, payChoices, payText, startOptions, suggestedBadges, todayIso, validPay } from '../../shared/profile-suggestions.js';
import { chips, noneChip, ownAnswers } from './profile-fields.js';
import { PROFILE_CARDS, availabilityHeadline, initials, nextCardAfter, plainLabel, profileCompleteness, profileHeadline } from '../../shared/profile-summary.js';
import { profileInputs, readProfile, saveProfile } from '../shared/account.js';
import { escape, toast } from '../shared/ui.js';

const CARD_TIPS = {
  about: 'How managers reach you. Your name and phone are needed to apply in one tap.',
  availability: 'Managers can book you without back-and-forth. Usually the biggest time saver.',
  experience: 'First job or seasoned, both get matched to the right openings. Not on the list? Add your own.',
  skills: 'Tap what fits, or add your own. "None yet" is a fine answer. Optional.',
  preferences: 'How far you will go, when you can start and the lowest pay you will take.',
  eligibility: 'Answer once and skip these questions on every application. "Not sure" is okay.',
  reference: 'Lets an employer skip a call and move faster. No one yet? That is okay. Optional.'
};

let root;
let account;
let callbacks = {};
let saved;
let draft = null;
let editId = null;
let busy = false;
let focusKey = null;
let mountedFor = null;
let pending = {};
let payOpen = false;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const accountProfile = () => account?.profile || {};
/** The minimum wage where the job seeker lives: the lowest pay they can ask for. */
const wage = () => minimumWage(accountProfile().location);
const withDefaults = jobProfile => ({ ...emptyJobProfile(), ...(jobProfile || {}) });
const clone = value => JSON.parse(JSON.stringify(value));
const OWN_LISTS = ['customRoles', 'customSkills', 'customCerts', 'otherExperience', 'availabilityNotes'];

/** Draws the profile page into `element`. `handlers`: { onJobProfile(jobProfile), onAccount(user) } run after a save. */
export function mountProfilePage(element, user, handlers = {}) {
  root = element;
  account = user;
  callbacks = handlers;
  if (mountedFor !== user.id) { mountedFor = user.id; editId = null; draft = null; }
  saved = withDefaults(user.jobProfile);
  if (!root.dataset.bound) { root.dataset.bound = '1'; bind(); }
  draw();
}

const labelFor = (options, id) => plainLabel(options.find(([value]) => value === id)?.[1]);
const formatDate = iso => {
  const [year, month, day] = String(iso || '').split('-').map(Number);
  return year ? new Date(year, month - 1, day).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : '';
};
const percent = (value, min, max) => ((value - min) / (max - min)) * 100;
const toggleIn = (list, value) => (list.includes(value) ? list.filter(item => item !== value) : [...list, value]);

// --- Read-only pieces -------------------------------------------------------------------------------
const tags = (options, ids, own = []) => ids.length || own.length ? `<ul class="pp-tags">${ids.map(id => `<li>${escape(labelFor(options, id))}</li>`).join('')}${own.map(item => `<li class="own">${escape(item)}</li>`).join('')}</ul>` : '';
const fact = (label, value) => `<div><dt>${escape(label)}</dt><dd>${value ? escape(value) : '<span class="pp-none">Not added</span>'}</dd></div>`;
const factHtml = (label, html) => `<div><dt>${escape(label)}</dt><dd>${html}</dd></div>`;

function weekGrid(p, editable) {
  const chosen = new Set(p.availability);
  const cell = (day, block) => {
    const key = `${day}.${block}`;
    const on = chosen.has(key);
    return editable
      ? `<button type="button" class="pp-cell${on ? ' on' : ''}" data-cell="${key}" data-key="cell:${key}" aria-pressed="${on}" aria-label="${day} ${block}"></button>`
      : `<span class="pp-cell${on ? ' on' : ''}"></span>`;
  };
  const grid = `<span></span>${DAYS.map(day => `<span class="pp-col">${day}</span>`).join('')}${BLOCKS.map(([block, short]) => `<span class="pp-row">${short}</span>${DAYS.map(day => cell(day, block)).join('')}`).join('')}`;
  return editable
    ? `<div class="pp-week" role="group" aria-label="Weekly availability">${grid}</div>`
    : `<div class="pp-week" role="img" aria-label="${escape(availabilityText(p) || 'No availability chosen')}">${grid}</div>`;
}

const isEmpty = {
  about: () => false,
  availability: p => !p.availability.length && !p.hoursPerWeek && !p.availabilityNotes.length,
  experience: p => !p.roles.length && !p.customRoles.length && !p.level && !p.otherExperience.length,
  skills: p => !p.certs.length && !p.customCerts.length && !p.skills.length && !p.customSkills.length && !p.certsNone && !p.transport,
  preferences: p => p.near == null && !p.startDate && !p.payFloor && !p.farOn,
  eligibility: p => !p.age && !p.education && !p.workAuth,
  reference: p => !p.reference && !p.referenceNone
};

const views = {
  about: (p, a) => `<dl class="pp-facts">${fact('Full name', a.fullName)}${fact('Phone', a.phone)}${fact('Home area', a.location)}${fact('Availability note', a.availability)}</dl>${a.experience ? `<p class="pp-about">${escape(a.experience)}</p>` : ''}`,
  availability: p => `${weekGrid(p, false)}<dl class="pp-facts">${fact('Hours a week', labelFor(HOURS, p.hoursPerWeek))}</dl>${p.availabilityNotes.length ? `<h3 class="pp-mini">Good to know</h3>${tags([], [], p.availabilityNotes)}` : ''}`,
  experience: p => `<dl class="pp-facts">${fact('Experience level', labelFor(LEVELS, p.level))}</dl>${p.roles.length || p.customRoles.length ? `<h3 class="pp-mini">Roles you want</h3>${tags(ROLES, p.roles, p.customRoles)}` : ''}${p.otherExperience.length ? `<h3 class="pp-mini">Other experience</h3>${tags([], [], p.otherExperience)}` : ''}`,
  skills: p => `${p.certs.length || p.customCerts.length ? `<h3 class="pp-mini">Certifications</h3>${tags(CERTS, p.certs, p.customCerts)}` : p.certsNone ? '<p class="pp-note">No certifications yet. You can add them any time.</p>' : ''}${p.skills.length || p.customSkills.length ? `<h3 class="pp-mini">Skills</h3>${tags(SKILLS, p.skills, p.customSkills)}` : ''}<dl class="pp-facts">${fact('Getting to work', p.transport === 'other' && p.transportOther ? p.transportOther : labelFor(TRANSPORT, p.transport))}</dl>`,
  preferences: p => {
    const far = p.farOn ? (p.anyDistance ? 'Any distance' : `Up to ${p.maxMiles} mi`) : 'Not open to farther jobs';
    return `<dl class="pp-facts">${fact('Everyday distance', p.near == null ? '' : `${p.near} mi`)}${factHtml('Farther trips', `${escape(far)}${p.farOn && p.farIf.length ? tags(FAR_IF, p.farIf) : ''}`)}${fact('Earliest start', formatDate(p.startDate))}${fact('Lowest pay', payText(p.payFloor, wage()))}</dl>`;
  },
  eligibility: p => `<dl class="pp-facts">${fact('Age', labelFor(AGES, p.age))}${fact('In school', labelFor(EDUCATION, p.education))}${fact('Allowed to work in the U.S.', { yes: 'Yes', no: 'No', unsure: 'Not sure yet' }[p.workAuth])}</dl>`,
  reference: p => `<dl class="pp-facts">${p.referenceNone ? fact('Past manager or reference', 'None yet. You can add one any time.') : fact('Past manager or reference', p.reference)}</dl><p class="pp-note">Shared with an employer only after you apply.</p>`
};

// --- Editors ----------------------------------------------------------------------------------------
const nearValue = p => p.near ?? 10;
const slider = (id, field, min, max, value, text, extra = '', position = percent(value, min, max)) => `<div class="pp-slider"><output class="pp-bubble" id="${id}-out" style="left:${position}%">${text}</output><input id="${id}" data-range="${field}" type="range" min="${min}" max="${max}" value="${value}" ${extra} style="--v:${percent(value, min, max)}%"></div>`;
const own = (field, list, placeholder, suggestions, label) => ownAnswers({ field, list, placeholder, suggestions, label, pending: pending[field] || '' });

const startChips = p => `<div class="pp-opts" role="radiogroup" aria-label="Earliest start">${startOptions(todayIso()).map(option => {
  const on = p.startDate === option.date;
  return `<button type="button" class="pp-opt${on ? ' on' : ''}" data-start="${option.date}" data-key="start:${option.id}" aria-pressed="${on}">${escape(option.label)}</button>`;
}).join('')}</div>`;

const payChips = p => {
  const min = wage();
  const choices = payChoices(min);
  const custom = isCustomPay(p.payFloor, choices);
  const open = payOpen || custom;
  const note = min.known ? `<p class="pp-hint plain" data-pay-floor>Minimum wage in ${escape(min.place)} is ${formatRate(min.rate)}/hr. You cannot ask for less.</p>` : '';
  return `${note}${chips(choices, p.payFloor, 'payFloor')}<div class="pp-opts pp-more"><button type="button" class="pp-opt${open ? ' on' : ''}" data-pay-other data-key="pay-other" aria-pressed="${open}">＋ Other amount</button></div>${open ? `<label class="pp-label" for="pp-pay">Your lowest hourly pay</label><span class="pp-money"><b aria-hidden="true">$</b><input id="pp-pay" class="pp-input" type="number" inputmode="numeric" min="${min.rate}" max="${PAY_MAX}" step="0.01" data-pay-input value="${custom ? escape(p.payFloor) : ''}" placeholder="e.g. ${Math.ceil(min.rate) + 1}"><span>an hour</span></span>` : ''}`;
};

function skillsEditor(p) {
  const hints = suggestedBadges(p.roles);
  const pickCerts = hints.certs.filter(id => !p.certs.includes(id));
  const pickSkills = hints.skills.filter(id => !p.skills.includes(id));
  const names = p.roles.map(id => labelFor(ROLES, id)).filter(name => name && name !== 'Open to anything').slice(0, 2).join(', ');
  const quick = pickCerts.length || pickSkills.length ? `<div class="pp-ownbox"><span class="pp-own-label">Suggested${names ? ` for ${escape(names)}` : ''}</span><div class="pp-opts pp-suggest">${[...pickCerts.map(id => ['certs', id, CERTS]), ...pickSkills.map(id => ['skills', id, SKILLS])].map(([field, id, list]) => `<button type="button" class="pp-opt dashed" data-field="${field}" data-value="${id}" data-key="${field}:${id}" aria-pressed="false">＋ ${escape(labelFor(list, id))}</button>`).join('')}</div></div>` : '';
  return `${quick}<span class="pp-label">Certifications</span>${chips(CERTS, p.certs, 'certs', true)}${own('customCerts', p.customCerts, 'e.g. Barista course', [], 'Not listed? Add your own')}${noneChip('certsNone', p.certsNone, 'None yet')}
    <span class="pp-label">Skills</span>${chips(SKILLS, p.skills, 'skills', true)}${own('customSkills', p.customSkills, 'e.g. Sign language', [], 'Something else you are good at? Add it')}
    <span class="pp-label">How you get to work</span>${chips(TRANSPORT, p.transport, 'transport')}${p.transport === 'other' ? `<input class="pp-input pp-after" type="text" maxlength="40" data-input="transportOther" aria-label="How you get to work" placeholder="e.g. Scooter, shuttle bus" value="${escape(p.transportOther)}">` : ''}`;
}

const editors = {
  about: () => `<div class="form-grid pp-form-grid">${profileInputs(account.fields, accountProfile())}</div>`,
  availability: p => `<div class="pp-opts pp-quick">${[['week', 'Weekdays'], ['weekend', 'Weekends'], ['evening', 'Evenings'], ['night', 'Overnights'], ['all', 'Open all week'], ['clear', 'Clear']].map(([id, label]) => `<button type="button" class="pp-opt small" data-quick="${id}" data-key="quick:${id}">${label}</button>`).join('')}</div>${weekGrid(p, true)}<span class="pp-label">Hours a week</span>${chips(HOURS, p.hoursPerWeek, 'hoursPerWeek')}<p class="pp-hint">Tap the times you can work, or use a shortcut. Pick at least 3. Not sure about hours? Choose Flexible.</p>${own('availabilityNotes', p.availabilityNotes, 'e.g. No Sundays before noon', AVAILABILITY_NOTES, 'Anything managers should know? Optional')}`,
  experience: p => `<span class="pp-label">Experience level</span>${chips(LEVELS, p.level, 'level')}<p class="pp-hint plain">Volunteering, family work and school jobs count. Pick the closest one.</p>
    <span class="pp-label">Roles you want</span>${chips(ROLES, p.roles, 'roles', true)}${own('customRoles', p.customRoles, 'e.g. Dog walker, tutor', [], 'Role not listed? Add your own')}
    <span class="pp-label">Other experience</span>${own('otherExperience', p.otherExperience, 'e.g. Ran a bake sale', OTHER_EXPERIENCE, 'Tap one or add your own. Optional')}`,
  skills: skillsEditor,
  preferences: p => `<label class="pp-label" for="pp-near">Everyday distance</label>${slider('pp-near', 'near', NEAR_MIN, NEAR_MAX, nearValue(p), `${nearValue(p)} mi`)}<div class="pp-ticks"><span>1</span><span>10</span><span>25 mi</span></div>
    <button type="button" class="pp-switch" data-toggle="farOn" data-key="toggle:farOn" role="switch" aria-checked="${p.farOn}"><span><b>Open to going farther?</b><small>Past 25 miles for the right job</small></span><i class="pp-tog${p.farOn ? ' on' : ''}"></i></button>
    ${p.farOn ? `<label class="pp-label" for="pp-max">Most you will travel</label>${slider('pp-max', 'maxMiles', FAR_MIN, FAR_MAX, p.maxMiles, p.anyDistance ? 'Anywhere' : `${p.maxMiles} mi`, `step="5"${p.anyDistance ? ' disabled' : ''}`, p.anyDistance ? 100 : percent(p.maxMiles, FAR_MIN, FAR_MAX))}<div class="pp-ticks"><span>25</span><span>60</span><span>100 mi</span></div>
    <div class="pp-opts"><button type="button" class="pp-opt${p.anyDistance ? ' on' : ''}" data-toggle="anyDistance" data-key="toggle:anyDistance" aria-pressed="${p.anyDistance}">Any distance</button></div>
    <span class="pp-label">I will go farther if</span>${chips(FAR_IF, p.farIf, 'farIf', true)}<p class="pp-hint">Employers see your everyday distance, your most, and these conditions. They never see your home address.</p>` : ''}
    <span class="pp-label">Earliest start</span>${startChips(p)}<label class="pp-label small" for="pp-start">Or pick a date</label><input id="pp-start" class="pp-input" type="date" data-input="startDate" data-key="startDate-input" value="${escape(p.startDate)}">
    <span class="pp-label">Lowest hourly pay</span>${payChips(p)}`,
  eligibility: p => `<span class="pp-label">Age</span>${chips(AGES, p.age, 'age')}<span class="pp-label">In school?</span>${chips(EDUCATION, p.education, 'education')}<span class="pp-label">Allowed to work in the U.S.?</span>${chips([['yes', 'Yes'], ['no', 'No'], ['unsure', 'Not sure']], p.workAuth, 'workAuth')}<p class="pp-hint">Age is only used to match legal minimums and hour limits. We never ask for your SSN or ID here. Employers ask after an offer.</p>`,
  reference: p => `${p.referenceNone ? '' : `<label class="pp-label" for="pp-ref">Past manager or reference</label><input id="pp-ref" class="pp-input" data-key="ref-input" type="text" maxlength="160" data-input="reference" placeholder="Name and phone" value="${escape(p.reference)}"><div class="pp-opts pp-suggest" role="group" aria-label="Who could vouch for you">${REFERENCE_KINDS.map(kind => `<button type="button" class="pp-opt dashed" data-ref-kind="${escape(kind)}" data-key="ref:${escape(kind)}">＋ ${escape(kind)}</button>`).join('')}</div>`}${noneChip('referenceNone', p.referenceNone, "I don't have one yet")}<p class="pp-hint">Shared with an employer only after you apply. No reference yet is fine, and you can add one later.</p>`
};

// --- Page -------------------------------------------------------------------------------------------
function heroHtml(result) {
  const a = accountProfile();
  const name = a.fullName || account.username || account.email;
  const headline = profileHeadline(saved);
  const open = availabilityHeadline(saved);
  const next = result.next;
  return `<section class="pp-card pp-hero" aria-labelledby="pp-name">
    <div class="pp-cover" aria-hidden="true"></div>
    <div class="pp-hero-body">
      <div class="pp-avatar" aria-hidden="true">${escape(initials(a.fullName || name))}</div>
      <div class="pp-id">
        <h1 id="pp-name">${escape(name)}</h1>
        <p class="pp-headline">${headline ? escape(headline) : '<span class="pp-none">Add your roles and experience so employers see what you do best</span>'}</p>
        <p class="pp-meta">${a.location ? `<span>⌖ ${escape(a.location)}</span>` : ''}${a.phone ? `<span>${escape(a.phone)}</span>` : ''}</p>
        <div class="pp-badges">${open ? `<span class="pp-pill ok">● ${escape(open)}</span>` : '<span class="pp-pill">Availability not set</span>'}${saved.farOn ? '<span class="pp-pill">Open to farther jobs</span>' : ''}${result.ready ? '<span class="pp-pill ok">✓ Ready to apply in one tap</span>' : ''}</div>
      </div>
      <button type="button" class="outline pp-edit-top" data-edit="about" aria-label="Edit your details" ${busy ? 'disabled' : ''}>✎ Edit details</button>
    </div>
    <div class="pp-meter">
      <div class="pp-meter-top"><strong id="pp-meter-label">Profile completeness</strong><span><b>${result.percent}%</b> · ${escape(result.level)}: ${escape(result.name)}</span></div>
      <div class="pp-bar${result.complete ? ' full' : ''}" role="progressbar" aria-labelledby="pp-meter-label" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${result.percent}"><i style="width:${result.percent}%"></i></div>
      ${next ? `<div class="pp-next"><p><b>Next: ${escape(next.label)} (+${next.weight} pts).</b> ${escape(next.tip)}</p><button type="button" class="primary" data-edit="${next.card}" ${busy ? 'disabled' : ''}>${next.id === 'basics' ? 'Add details' : 'Add now'}</button></div>` : '<p class="pp-next-done">Your profile is complete. Employers see you first.</p>'}
    </div>
  </section>`;
}

function cardHtml(card, result) {
  const status = result.cards[card.id];
  const editing = editId === card.id;
  const empty = isEmpty[card.id](saved);
  const head = `<header class="pp-section-head"><div><h2 id="pp-h-${card.id}">${escape(card.title)}${status.done || card.id === 'about' ? '' : ` <span class="pp-pts">+${status.points} pts</span>`}</h2><p class="pp-sub">${escape(CARD_TIPS[card.id])}</p></div>${editing ? '' : `<button type="button" class="pp-edit" data-edit="${card.id}" data-key="edit:${card.id}" aria-label="${empty ? 'Add' : 'Edit'} ${escape(card.title.toLowerCase())}" ${busy ? 'disabled' : ''}>${empty ? '＋ Add' : '✎ Edit'}</button>`}</header>`;
  if (editing) {
    const body = editors[card.id](draft, accountProfile());
    const following = card.id === 'about' ? null : nextCardAfter(card.id, withDefaults(draft), accountProfile());
    const lock = busy ? 'disabled' : '';
    const saveButton = `<button type="${card.id === 'about' ? 'submit' : 'button'}" class="${following ? 'outline' : 'primary'}" data-save ${lock}>${busy ? 'Saving…' : 'Save changes'}</button>`;
    const nextButton = following ? `<button type="button" class="primary" data-save-next ${lock}>Save and next: ${escape(following.title)} →</button>` : '';
    const actions = `<div class="pp-actions"><button type="button" class="outline" data-cancel ${lock}>Cancel</button>${saveButton}${nextButton}</div>`;
    const inner = `<div class="pp-editor">${body}${actions}</div>`;
    return `<section class="pp-card pp-section editing" id="pp-card-${card.id}" aria-labelledby="pp-h-${card.id}">${head}${card.id === 'about' ? `<form data-form="about" novalidate>${inner}</form>` : inner}</section>`;
  }
  const body = empty ? '<p class="pp-empty">Nothing here yet.</p>' : views[card.id](saved, accountProfile());
  return `<section class="pp-card pp-section${status.done ? ' done' : ''}" id="pp-card-${card.id}" aria-labelledby="pp-h-${card.id}">${head}${body}</section>`;
}

function sideHtml(result) {
  const rows = result.items.map(item => `<li><button type="button" class="pp-check${item.done ? ' done' : ''}" data-edit="${item.card}" ${busy ? 'disabled' : ''}><span class="pp-tick" aria-hidden="true">${item.done ? '✓' : ''}</span><span class="pp-check-label">${escape(item.label)}${item.required ? '' : ' <small>optional</small>'}</span><span class="pp-check-pts">${item.done ? `${item.weight}` : `+${item.weight}`}</span></button></li>`).join('');
  const perks = PERKS.map(perk => { const on = perk.unlocked(saved, accountProfile()); return `<li class="${on ? 'on' : ''}"><span aria-hidden="true">${on ? '✓' : '🔒'}</span> ${escape(plainLabel(perk.label))}<span class="pp-sr">${on ? ' unlocked' : ' locked'}</span></li>`; }).join('');
  const user = account.username || account.email;
  return `<aside class="pp-side" aria-label="Profile checklist">
    <section class="pp-card pp-strength"><h2>What counts toward ${result.percent}%</h2><ul class="pp-checks">${rows}</ul></section>
    <section class="pp-card"><h2>What you unlock</h2><ul class="pp-perks">${perks}</ul></section>
    <section class="pp-card pp-account"><h2>Account</h2><p>Signed in as <strong>${escape(user)}</strong>${account.google ? ' with Google' : ''}<br>${escape(account.email)}</p><button type="button" class="outline" id="sign-out">Sign out</button></section>
  </aside>`;
}

function draw() {
  const result = profileCompleteness(saved, accountProfile());
  root.innerHTML = `<div class="pp">${heroHtml(result)}<div class="pp-layout"><div class="pp-main">${PROFILE_CARDS.map(card => cardHtml(card, result)).join('')}</div>${sideHtml(result)}</div></div>`;
  if (focusKey) {
    const target = focusKey === 'editor' ? root.querySelector('.pp-editor input, .pp-editor button.pp-opt, .pp-editor button.pp-cell') : root.querySelector(`[data-key="${focusKey}"]`);
    target?.focus({ preventScroll: focusKey !== 'editor' });
    if (target?.type === 'text') target.setSelectionRange(target.value.length, target.value.length);
    focusKey = null;
  }
}

// --- Actions ----------------------------------------------------------------------------------------
/** What to tell the job seeker after a save: the points they just earned and where they stand. */
function savedMessage(before, after) {
  if (!before.ready && after.ready) return 'Saved. You can now apply in one tap.';
  if (after.complete && !before.complete) return 'Profile complete. Employers see you first.';
  const gained = after.percent - before.percent;
  return gained > 0 ? `Saved. +${gained} pts, you are at ${after.percent}%.` : 'Saved.';
}

/** Adds what was typed in an "add your own" box but not added yet, so nothing typed is lost on Save. */
function flushPending() {
  for (const field of OWN_LISTS) {
    const text = pending[field];
    if (text && Array.isArray(draft[field])) draft[field] = addOwn(draft[field], text).list;
  }
  pending = {};
}

const dirty = () => Boolean(draft) && JSON.stringify(draft) !== JSON.stringify(saved);

/** Whether the About form differs from what is saved. */
// Cancel and Escape ask before throwing away typed changes (the same rule as the Business profile).
const hasUnsaved = () => {
  if (!editId) return false;
  if (editId === 'about') { const form = root.querySelector('form[data-form=about]'); return Boolean(form) && aboutChanged(form); }
  return dirty() || Object.values(pending || {}).some(value => String(value || '').trim());
};
const confirmDiscard = () => !hasUnsaved() || confirm('Discard your changes?');
const aboutChanged = form => Object.entries(readProfile(form)).some(([key, value]) => value !== (accountProfile()[key] || ''));

/**
 * Opens a card. Moving between job profile cards keeps one shared draft. Leaving or entering About (a separate form)
 * saves what was changed first, so nothing is lost and the job seeker is never told to save before moving on.
 */
async function startEdit(id) {
  if (editId === id) { root.querySelector('.pp-editor input, .pp-editor button')?.focus(); return; }
  if (busy) return;
  if (editId === 'about') {
    const form = root.querySelector('form[data-form=about]');
    if (form && aboutChanged(form)) await saveAbout(form);
    else stopEdit('about');
    if (editId) return; // the save did not go through (a required field is empty); stay here
  } else if (editId && id === 'about') {
    if (dirty()) await saveJobProfile();
    else stopEdit(editId);
    if (editId) return;
  } else if (editId) {
    flushPending();
    editId = id;
    focusKey = 'editor';
    draw();
    root.querySelector(`#pp-card-${id}`)?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
    return;
  }
  editId = id;
  draft = clone(saved);
  pending = {};
  payOpen = false;
  focusKey = 'editor';
  draw();
  root.querySelector(`#pp-card-${id}`)?.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

function stopEdit(id) {
  editId = null;
  draft = null;
  focusKey = `edit:${id}`;
  draw();
}

async function saveJobProfile(advance = false) {
  flushPending();
  const min = wage();
  const typedPay = root.querySelector('[data-pay-input]')?.value;
  if (typedPay && !validPay(typedPay, min.rate)) { toast(`Enter your lowest pay as a dollar amount from ${formatRate(Math.max(PAY_MIN, min.rate))}${min.known ? ` (minimum wage in ${min.place})` : ''} to $${PAY_MAX}.`); root.querySelector('[data-pay-input]').focus(); return; }
  // A saved amount that is now under the minimum wage (the rate went up) is lifted to it, as the page already shows.
  if (min.known && draft.payFloor && draft.payFloor !== 'flexible' && Number.parseFloat(draft.payFloor) < min.rate) draft.payFloor = String(min.rate);
  const { jobProfile, error } = validateJobProfile(draft, { location: accountProfile().location });
  if (error) { toast(error); draw(); return; }
  const before = profileCompleteness(saved, accountProfile());
  busy = true; draw();
  try {
    const response = await fetch('/api/auth/job-profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobProfile }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not save your profile.');
    account = { ...account, jobProfile: data.user.jobProfile };
    saved = withDefaults(data.user.jobProfile);
    callbacks.onJobProfile?.(data.user.jobProfile);
    const id = editId;
    busy = false;
    stopEdit(id);
    toast(savedMessage(before, profileCompleteness(saved, accountProfile())));
    const following = advance ? nextCardAfter(id, saved, accountProfile()) : null;
    if (following) startEdit(following.id);
  } catch (error_) {
    busy = false; draw();
    toast(error_.message);
  }
}

async function saveAbout(form) {
  if (!form.reportValidity()) return;
  const before = profileCompleteness(saved, accountProfile());
  busy = true;
  form.querySelectorAll('button').forEach(button => { button.disabled = true; });
  try {
    const user = await saveProfile(form);
    account = { ...account, ...user };
    callbacks.onAccount?.(account);
    busy = false;
    stopEdit('about');
    toast(savedMessage(before, profileCompleteness(saved, accountProfile())));
  } catch (error_) {
    busy = false;
    form.querySelectorAll('button').forEach(button => { button.disabled = false; });
    toast(error_.message);
  }
}

function bind() {
  root.addEventListener('click', event => {
    const target = event.target.closest('button');
    if (!target || target.disabled) return;
    const { dataset } = target;
    if (dataset.edit) { startEdit(dataset.edit); return; }
    if (dataset.cancel != null) { if (confirmDiscard()) stopEdit(editId); return; }
    if (dataset.save != null && editId !== 'about') { saveJobProfile(); return; }
    if (dataset.saveNext != null) { saveJobProfile(true); return; }
    if (!editId || editId === 'about') return;
    if (dataset.ownAdd) {
      const field = dataset.ownAdd;
      const result = addOwn(draft[field], pending[field]);
      if (result.reason) toast(result.reason);
      draft[field] = result.list;
      pending[field] = '';
      focusKey = `own-add:${field}`;
      draw();
      root.querySelector(`[data-own-input="${field}"]`)?.focus();
      return;
    }
    if (dataset.cell) { draft.availability = toggleIn(draft.availability, dataset.cell); }
    else if (dataset.quick) {
      const quick = dataset.quick;
      if (quick === 'clear') draft.availability = [];
      else {
        const picked = new Set(draft.availability);
        DAYS.forEach((day, index) => BLOCKS.forEach(([block]) => {
          const match = quick === 'all' || (quick === 'week' && index < 5 && block !== 'overnight') || (quick === 'weekend' && index >= 5 && block !== 'overnight') || (quick === 'evening' && block === 'evening') || (quick === 'night' && block === 'overnight');
          if (match) picked.add(`${day}.${block}`);
        }));
        draft.availability = [...picked];
      }
    } else if (dataset.ownRemove) {
      draft[dataset.ownRemove] = draft[dataset.ownRemove].filter(item => item !== dataset.value);
    } else if (dataset.ownSuggest) {
      draft[dataset.ownSuggest] = addOwn(draft[dataset.ownSuggest], dataset.value).list;
    } else if (dataset.none) {
      const field = dataset.none;
      draft[field] = !draft[field];
      if (draft[field] && field === 'certsNone') Object.assign(draft, { certs: [], customCerts: [], skills: [], customSkills: [] });
      if (draft[field] && field === 'referenceNone') draft.reference = '';
    } else if (dataset.start) {
      draft.startDate = draft.startDate === dataset.start ? '' : dataset.start;
    } else if (dataset.payOther != null) {
      payOpen = !(payOpen || isCustomPay(draft.payFloor, payChoices(wage())));
      draft.payFloor = '';
    } else if (dataset.refKind) {
      const kinds = REFERENCE_KINDS.map(kind => `${kind}: `);
      if (!draft.reference || kinds.includes(draft.reference)) draft.reference = `${dataset.refKind}: `;
      else toast('Add their name and phone after what you already typed.');
      focusKey = 'ref-input';
    } else if (dataset.toggle) {
      draft[dataset.toggle] = !draft[dataset.toggle];
      if (dataset.toggle === 'farOn' && draft.farOn && draft.near == null) draft.near = 10;
    } else if (dataset.field) {
      const { field, value } = dataset;
      draft[field] = Array.isArray(draft[field]) ? toggleIn(draft[field], value) : (draft[field] === value ? '' : value);
      if (field === 'certs' || field === 'skills') draft.certsNone = false;
      if (field === 'payFloor') payOpen = false;
    } else return;
    focusKey = dataset.key || null;
    draw();
  });
  root.addEventListener('submit', event => {
    if (event.target.dataset.form !== 'about') return;
    event.preventDefault();
    saveAbout(event.target);
  });
  root.addEventListener('input', event => {
    const input = event.target;
    if (!draft) return;
    if (input.dataset.range) {
      const field = input.dataset.range;
      const value = Number(input.value);
      const [min, max] = field === 'near' ? [NEAR_MIN, NEAR_MAX] : [FAR_MIN, FAR_MAX];
      const share = percent(value, min, max);
      input.style.setProperty('--v', `${share}%`);
      const bubble = root.querySelector(`#${input.id}-out`);
      bubble.style.left = `${share}%`;
      bubble.textContent = `${value} mi`;
      draft[field] = value;
    } else if (input.dataset.ownInput) pending[input.dataset.ownInput] = input.value;
    else if (input.dataset.payInput != null) draft.payFloor = validPay(input.value, wage().rate) ? String(Number(input.value)) : '';
    else if (input.dataset.input) draft[input.dataset.input] = input.value;
  });
  root.addEventListener('change', event => {
    const input = event.target;
    if (draft && input.dataset.input === 'startDate') { focusKey = 'startDate-input'; draw(); }
  });
  // Escape works wherever focus is on the page (a click on the checklist leaves focus on the page body).
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && editId && !busy && root.isConnected && root.offsetParent !== null && !document.querySelector('dialog[open]')) { event.preventDefault(); if (confirmDiscard()) stopEdit(editId); }
  });
  root.addEventListener('keydown', event => {
    const field = event.target.dataset?.ownInput;
    if (field && event.key === 'Enter') { event.preventDefault(); root.querySelector(`[data-own-add="${field}"]`)?.click(); }
  });
}
