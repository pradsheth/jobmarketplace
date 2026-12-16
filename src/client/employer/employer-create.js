// Creating and editing a listing. The goal is speed: pick a starting point (a built-in template, a past listing,
// a pasted job description or a position from the careers page) and land on a prefilled review where posting
// is one tap. Four sections open only when the employer wants to change something.
import { BLOCKS, DAYS } from '../../shared/job-profile.js';
import { EXPERIENCE, EXPERIENCE_HINTS, MAX_QUESTIONS, QUESTION_GROUPS, SOFT_CUSTOM_LIMIT, SOFT_QUESTION_LIMIT, coveredReason, offerableQuestions, suggestedQuestions, MINOR_HOURS_NOTE, QUESTION_BANK, RADII, dedupeQuestions, SHIFT_PRESETS, SHIFT_PRESET_LABELS, TEMPLATES, defaultHiring, guessTemplate, hiringFromTemplate, parseDescription, parseSpoken, questionFor, shiftSummary } from '../../shared/hiring.js';
import { api, attempt, escape, seg, setRow, toast, toggle } from './employer-kit.js';
import { safeUrl } from '../../shared/core.js';
import { MIN_AGES, minAgeLabel, suggestMinAge, whyMinAge } from '../../shared/age-rules.js';
import { floorMessage, formatRate, liftToFloor, minimumWage, payBelowFloor } from '../../shared/minimum-wage.js';

let root = null;
let ctx = null;
let S = null;
let timer = 0;

const SECTIONS = ['Role and pay', 'Shifts', 'Who you want', 'Questions'];
const BLOCK_LABELS = { morning: 'AM', afternoon: 'PM', evening: 'Eve', overnight: 'Night' };

/** Opens the create flow. ctx: { account, listings, onSaved(listing), onImported(count), onCancel() }, plus
 *  `listing` to edit one (or finish a draft). */
export function mountCreate(element, context) {
  root = element;
  ctx = context;
  clearInterval(timer);
  document.body.classList.add('is-creating');
  S = { step: 'start', d: null, open: new Set(), t0: Date.now(), import: null, text: '', saving: false, error: null, own: '' };
  if (ctx.listing) {
    const l = ctx.listing;
    S.step = 'review';
    S.editing = l.status === 'draft' ? 'draft' : 'edit';
    S.reopen = !!ctx.reopen;
    S.d = { id: l.id, title: l.title, location: l.location, details: l.details, contact: l.contact, url: l.url || '', openings: l.openings, hiring: structuredClone(l.hiring) };
    S.source = S.editing === 'draft' ? 'your careers page' : 'your listing';
    if (S.editing === 'edit') S.base = JSON.stringify(S.d); // Save changes stays off until something differs from this
  }
  if (!root.dataset.bound) { root.dataset.bound = '1'; bind(); }
  draw();
  timer = setInterval(tick, 1000);
}
export function unmountCreate() { clearInterval(timer); stopListening(); document.body.classList.remove('is-creating'); }

const profile = () => ctx.account?.profile || {};
function start(template, extra = {}) {
  S.d = { title: template.title, location: profile().location || '', details: liftToFloor(template.pay, profile().location), contact: 'Message me on NextHour', url: '', openings: 2, hiring: hiringFromTemplate(template), ...extra };
  S.step = 'review';
  S.t0 = Date.now();
  S.source = extra.source || `the ${template.title} template`;
  S.open = new Set();
  draw();
  window.scrollTo(0, 0);
}

const SpeechRecognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null;
let recognition = null;
function stopListening() { if (recognition) { recognition.onend = null; try { recognition.stop(); } catch { /* already stopped */ } recognition = null; } if (S) S.listening = false; }

function startScreen() {
  const past = ctx.listings.filter(item => item.status !== 'draft').slice(0, 4);
  const imp = S.import;
  const careers = `<div class="card quick" id="import"><h3><span class="quick-n" aria-hidden="true">🌐</span>Bring in positions from your careers page</h3><p>Paste the link to your jobs page. We find your open positions and turn each one into a draft listing you only review. Nothing is posted until you say so.</p>
      <div class="row-actions"><input id="careers-url" type="text" inputmode="url" placeholder="yourcompany.com/careers" value="${escape(imp?.url || '')}" autocomplete="url" aria-label="Careers page link"><button class="small-primary" data-act="find" ${imp?.busy ? 'disabled' : ''}>${imp?.busy ? 'Reading…' : 'Find positions'}</button></div>
      ${imp?.error ? `<p class="reminder" role="alert">${escape(imp.error)} You can also use the next option or a template.</p>` : ''}
      ${imp?.positions ? (imp.positions.length ? `<div class="import-list">${imp.positions.map((p, index) => `<label class="import-row"><input type="checkbox" data-index="${index}" ${imp.selected.has(index) ? 'checked' : ''}><span><b>${escape(p.title)}</b><small>${escape([p.pay, p.location].filter(Boolean).join(' · ') || 'Matched to the closest template')}</small></span></label>`).join('')}</div><button class="primary" data-act="import" ${imp.selected.size && !imp.busy ? '' : 'disabled'}>Import ${imp.selected.size} as draft${imp.selected.size === 1 ? '' : 's'} →</button>` : '<p class="reminder">We did not find any positions on that page. Try the next option or a template.</p>') : ''}</div>`;
  const talk = `<div class="card quick" id="talk"><h3><span class="quick-n" aria-hidden="true">🎤</span>Create a listing by talking</h3><p>Tell us about the job like you would tell a friend: the role, how many people, pay, shifts and anything they must be able to do. We fill in the listing for you to check.</p>
      <textarea id="desc" rows="4" maxlength="20000" aria-label="Describe the job" placeholder="Example: I need two weekend cooks, $18 an hour, must be able to lift 25 pounds.">${escape(S.text)}</textarea>
      <div class="row-actions">${SpeechRecognition ? `<button type="button" class="${S.listening ? 'primary listening' : 'outline'}" data-act="talk" aria-pressed="${!!S.listening}">${S.listening ? '■ Stop listening' : '🎤 Tap and talk'}</button>` : ''}<button class="small-primary" data-act="description">Create my listing →</button><label class="text-button file-button">Or upload a .txt file<input type="file" id="desc-file" accept=".txt,.md,text/plain" hidden></label></div>
      <p class="hint-line">${S.listening ? 'Listening… say it, then tap Stop.' : SpeechRecognition ? 'Your browser turns your voice into text. Nothing is posted until you review it.' : 'Voice works in Chrome, Edge and Safari. Here you can type, or paste a whole job description.'}</p></div>`;
  return `<div class="steps"><i class="on"></i><i></i></div>
    <div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>NEW LISTING</div><h1>Post a <em>listing.</em></h1><p>Pick whichever way is quickest for you. We fill it in, you check it, and nothing goes live until you press Post.</p></div>
    ${careers}${talk}
    <div class="section-label">Or start from a template</div>
    <div class="card"><h3>Built-in templates</h3><p>Shifts, pay range and questions are already set.</p><div class="tpl-grid">${TEMPLATES.map(t => `<button class="tpl" data-act="template" data-id="${t.id}"><span class="tpl-e">${t.emoji}</span><b>${escape(t.title)}</b><small>${escape(t.pay)} · ${hiringFromTemplate(t).questions.length} questions</small></button>`).join('')}<button class="tpl" data-act="blank"><span class="tpl-e">✏️</span><b>Start blank</b><small>Fill in everything yourself</small></button></div></div>
    ${past.length ? `<div class="card"><h3>Copy a past listing</h3><p>Reuse what already worked.</p><div class="tpl-grid">${past.map(l => `<button class="tpl" data-act="copy" data-id="${escape(l.id)}"><span class="tpl-e">📄</span><b>${escape(l.title)}</b><small>${escape(l.details || 'Posted before')}</small></button>`).join('')}</div></div>` : ''}`;
}

const payPlaceholder = location => { const wage = minimumWage(location); return wage.known ? `e.g. ${formatRate(wage.rate)}-${Math.ceil(wage.rate) + 3}/hour` : 'e.g. $16-19/hour'; };
const fieldError = name => S.error?.field === name ? `<span class="field-error" role="alert">${escape(S.error.message)}</span>` : '';
const invalid = name => S.error?.field === name ? ' aria-invalid="true" class="invalid"' : '';
const sectionBody = {
  0: d => `<div class="form-grid"><label><span class="lbl">Job title</span><input data-field="title"${invalid('title')} maxlength="100" value="${escape(d.title)}" placeholder="e.g. Line cook">${fieldError('title')}</label>
    <label><span class="lbl">Pay <em>(shown on the listing)</em></span><input data-field="details"${invalid('details')} maxlength="100" value="${escape(d.details)}" placeholder="${escape(payPlaceholder(d.location))}">${fieldError('details')}<small class="hint-line" id="pay-floor">${escape(floorMessage(d.location))}</small></label>
    <label><span class="lbl">Location</span><input data-field="location"${invalid('location')} maxlength="160" value="${escape(d.location)}" placeholder="Street, city, state or ZIP">${fieldError('location')}</label>
    <label><span class="lbl">Openings</span><span class="stepper"><button type="button" class="outline" data-act="openings" data-value="-1" aria-label="Fewer openings">−</button><b>${d.openings}</b><button type="button" class="outline" data-act="openings" data-value="1" aria-label="More openings">+</button></span></label>
    <label class="wide"><span class="lbl">Job link <em>(optional)</em></span><input data-field="url"${invalid('url')} type="url" maxlength="300" value="${escape(d.url)}" placeholder="https://...">${fieldError('url')}</label>
    <label class="wide"><span class="lbl">How job seekers reach you</span><input data-field="contact"${invalid('contact')} maxlength="160" value="${escape(d.contact)}">${fieldError('contact')}</label></div>`,
  1: d => {
    const chosen = new Set(d.hiring.shifts);
    return `<div class="chip-row">${Object.entries(SHIFT_PRESET_LABELS).map(([id, label]) => { const on = SHIFT_PRESETS[id].every(key => chosen.has(key)); return `<button type="button" class="chip${on ? ' on' : ''}" data-act="preset" data-value="${id}" aria-pressed="${on}">${on ? '✓ ' : '+ '}${escape(label)}</button>`; }).join('')}${chosen.size ? '<button type="button" class="chip" data-act="preset" data-value="clear">Clear all</button>' : ''}</div>
    ${chosen.size ? '' : '<p class="reminder" role="alert">Pick at least one shift. Job seekers are matched on these.</p>'}
    <p class="hint-line">Tap a group to add or remove it, or tap single boxes below.</p>
    <div class="shift-grid"><span></span>${BLOCKS.map(([block]) => `<span class="gh">${BLOCK_LABELS[block]}</span>`).join('')}${DAYS.map(day => `<span class="gd">${day}</span>${BLOCKS.map(([block]) => `<button type="button" class="cell${chosen.has(`${day}.${block}`) ? ' on' : ''}" data-act="cell" data-value="${day}.${block}" aria-pressed="${chosen.has(`${day}.${block}`)}" aria-label="${day} ${BLOCK_LABELS[block]}"></button>`).join('')}`).join('')}</div>`;
  },
  2: d => {
    const suggested = suggestMinAge(d.title);
    const current = d.hiring.minAge || 0;
    return `<label class="field-label">Minimum age</label>${seg('set', 'minAge', MIN_AGES, current)}
    <p class="hint-line" id="min-age-why">${escape(whyMinAge(d.title, current))}</p>
    ${current !== suggested ? `<p class="reminder" id="min-age-suggest">Most ${escape((d.title || 'jobs like this').toLowerCase())} listings use ${minAgeLabel(suggested)}. <button type="button" class="text-button" data-act="set" data-name="minAge" data-value="${suggested}">Use ${minAgeLabel(suggested)}</button></p>` : ''}
    <label class="field-label">Experience</label>${seg('set', 'experience', EXPERIENCE, d.hiring.experience)}<p class="hint-line">${escape(EXPERIENCE_HINTS[d.hiring.experience])}</p>
    <label class="field-label">Students</label>
    ${setRow('High school students', 'Ages 16-17 and school-year schedules', toggle('flip', 'highSchool', d.hiring.highSchool, 'High school students'))}
    ${d.hiring.highSchool ? `<p class="hint">${escape(MINOR_HOURS_NOTE)}</p>` : ''}
    ${setRow('College students and grads', 'Flexible around class schedules', toggle('flip', 'college', d.hiring.college, 'College students and grads'))}
    <label class="field-label">Distance</label>${seg('set', 'radius', RADII.map(r => [r, `${r} mi`]), d.hiring.radius)}
    ${setRow('Include people who will travel farther', 'Counts job seekers whose maximum travel reaches you, with their conditions shown', toggle('flip', 'travelers', d.hiring.travelers, 'Include travelers'))}`;
  },
  3: d => {
    const hiring = d.hiring;
    const custom = hiring.questions.filter(q => q.kind === 'custom').length;
    const offer = offerableQuestions(hiring);
    const template = guessTemplate(d.title || '');
    const suggested = d.title ? suggestedQuestions(hiring, template) : [];
    const chip = key => `<button type="button" class="chip" data-act="addq" data-value="${key}">+ ${escape(QUESTION_BANK[key].text.replace(/\?$/, ''))}</button>`;
    const covered = Object.keys(QUESTION_BANK).filter(key => coveredReason(key, hiring));
    const crowded = hiring.questions.length > SOFT_QUESTION_LIMIT || custom > SOFT_CUSTOM_LIMIT;
    return `<p>Ask only what could rule someone out. Yes or no, so job seekers answer in one tap. <b>From profile</b> questions are free: job seekers already answered them. Shifts, distance, experience and students are matched for you, so they are not asked again.</p>
    ${hiring.questions.map((q, i) => `<div class="q-row"><div><b>${escape(q.text)}</b><span class="tag ${q.kind === 'profile' ? '' : 'violet'}">${q.kind === 'profile' ? 'From profile' : 'Asked on apply'}</span></div>
      <div class="seg small"><button type="button" class="${q.must ? 'on' : ''}" data-act="must" data-name="${i}" data-value="1" aria-pressed="${q.must}">Must have</button><button type="button" class="${q.must ? '' : 'on'}" data-act="must" data-name="${i}" data-value="0" aria-pressed="${!q.must}">Nice to have</button></div><button type="button" class="x" data-act="removeq" data-name="${i}" aria-label="Remove: ${escape(q.text)}">×</button></div>`).join('') || '<p class="hint-line">No questions. Everyone who fits your shifts is shown. Add one or two only if they truly rule people out.</p>'}
    <p class="${crowded ? 'reminder' : 'hint-line'}" id="q-count">${hiring.questions.length ? `Job seekers tap ${custom} answer${custom === 1 ? '' : 's'} when they apply${hiring.questions.length - custom ? `; ${hiring.questions.length - custom} more come from their profile` : ''}. ` : ''}${crowded ? 'That is a lot. Most listings need three to five, and every extra question loses some applicants.' : hiring.questions.length ? 'Three to five is plenty.' : ''}</p>
    ${hiring.questions.length < MAX_QUESTIONS ? `${suggested.length ? `<label class="field-label">Suggested for ${escape(template.title.toLowerCase())}</label><div class="chip-row">${suggested.map(chip).join('')}</div>` : ''}
      ${QUESTION_GROUPS.map(([group, label]) => { const keys = offer.filter(key => QUESTION_BANK[key].group === group && !suggested.includes(key)); return keys.length ? `<label class="field-label">${label}</label><div class="chip-row">${keys.map(chip).join('')}</div>` : ''; }).join('')}
      ${covered.length ? '<p class="hint-line">Not offered because the listing already says it: evenings and weekends (your shifts)' + (covered.includes('coffee') ? ' and coffee experience (freshers welcome)' : '') + '.</p>' : ''}
      <label class="field-label" for="own-question">Your own question</label><div class="row-actions"><input id="own-question" maxlength="140" placeholder="Write your own yes/no question"><button type="button" class="outline" data-act="addown">Add</button></div>` : `<p class="hint">That is the most questions a listing can ask (${MAX_QUESTIONS}).</p>`}
    <p class="hint"><b>Must have</b> moves job seekers who answer no out of your ranked list. <b>Nice to have</b> only lowers their rank.</p>`;
  }
};

const summaries = d => [
  `${d.title || 'Add a title'} · ${d.details || 'add pay'} · ${d.location || 'add a location'} · ${d.openings} opening${d.openings === 1 ? '' : 's'}`,
  shiftSummary(d.hiring.shifts).replace(/^./, letter => letter.toUpperCase()),
  `${EXPERIENCE.find(([id]) => id === d.hiring.experience)[1]} · ${[d.hiring.highSchool && 'high school', d.hiring.college && 'college'].filter(Boolean).join(' + ') || 'no students'} · ${d.hiring.minAge ? 'ages ' + minAgeLabel(d.hiring.minAge) + ' · ' : ''}${d.hiring.radius} mi${d.hiring.travelers ? ' + travelers' : ''}`,
  d.hiring.questions.length ? `${d.hiring.questions.length} question${d.hiring.questions.length === 1 ? '' : 's'} · ${d.hiring.questions.filter(q => q.kind === 'custom').length} to tap on apply · ${d.hiring.questions.filter(q => q.must).length} must have` : 'No questions'
];

function preview(d) {
  const custom = d.hiring.questions.filter(q => q.kind === 'custom').length;
  return `<div class="card preview"><h3>What job seekers see</h3><div class="preview-job"><b>${escape(d.title || 'Job title')}</b><small>${escape(profile().businessName || '')} · ${escape(d.location || 'Add a location')}</small>
    <div>${d.details ? `<span class="tag">${escape(d.details)}</span>` : ''}<span class="tag gray">${escape(shiftSummary(d.hiring.shifts).split(' · ')[0])}</span>${d.hiring.minAge ? `<span class="tag gray">Ages ${minAgeLabel(d.hiring.minAge)}</span>` : ''}${d.hiring.experience === 'fresh' ? '<span class="tag violet">Fresher welcome</span>' : d.hiring.experience === 'experienced' ? '<span class="tag gray">Experience needed</span>' : ''}${d.hiring.highSchool ? '<span class="tag violet">High school ok</span>' : ''}${d.hiring.college ? '<span class="tag violet">College ok</span>' : ''}</div>
    <p>${d.hiring.questions.length ? `${custom} one-tap question${custom === 1 ? '' : 's'} when they apply. The rest come from their profile.` : 'No questions to answer. Applying is one tap.'}</p></div></div>`;
}

function review() {
  const d = S.d;
  const sums = summaries(d);
  const editing = S.editing === 'edit';
  const reopening = editing && S.reopen;
  return `${editing ? '' : '<div class="steps"><i class="on"></i><i class="on"></i></div>'}
    <div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>${reopening ? 'REOPEN LISTING' : editing ? 'EDIT LISTING' : 'REVIEW AND POST'}</div><h1>${reopening ? 'Review, then <em>reopen.</em>' : editing ? 'Edit your <em>listing.</em>' : 'Review, then <em>post.</em>'}</h1><p>${reopening ? `${ctx.filled ? 'Every opening was filled, so we added one. ' : ''}Check the details and openings. Nothing goes live until you press Reopen.` : `Prefilled from ${escape(S.source)}. Open a section only if you want to change it.`}</p></div>${editing && ctx.offBoard && !reopening ? '<div class="banner"><span>🔒</span><div><b>This listing is closed</b><small>Job seekers cannot see it. Save your changes, or reopen it to put it back on the job board.</small></div></div>' : ''}
    <div class="create-layout"><div>${SECTIONS.map((name, i) => `<details class="card acc" data-section="${i}" ${S.open.has(i) ? 'open' : ''}><summary><span class="num">${i + 1}</span><span><b>${name}</b><small id="sum-${i}">${escape(sums[i])}</small></span></summary><div class="acc-body">${sectionBody[i](d)}</div></details>`).join('')}</div>
    <aside><div id="preview">${preview(d)}</div></aside></div>
    <div class="post-bar"><div class="post-bar-inner">${S.editing === 'edit' ? '<div></div>' : '<div><b>⏱ <span id="timer">0:00</span></b><small>since you started</small></div>'}<div class="post-actions">${S.editing ? '' : '<button class="outline" data-act="draft">Save as draft</button>'}<button class="outline" data-act="cancel">Cancel</button>${reopening ? '' : `<button class="${editing && ctx.offBoard ? 'outline' : 'primary'}" data-act="post" ${S.saving ? 'disabled' : ''}>${editing ? 'Save changes' : 'Post listing →'}</button>`}${editing && ctx.offBoard ? `<button class="primary" data-act="reopen" ${S.saving ? 'disabled' : ''}>Reopen listing →</button>` : ''}</div></div></div>`;
}

/** A selector that finds the same control again after the page is redrawn. */
function selectorFor(element) {
  if (!element || !root.contains(element)) return '';
  if (element.id) return `#${element.id}`;
  const { field, act, name, value, index } = element.dataset;
  if (field) return `[data-field="${field}"]`;
  if (act) return `[data-act="${act}"]${name != null ? `[data-name="${name}"]` : ''}${value != null ? `[data-value="${value}"]` : ''}`;
  if (index != null) return `[data-index="${index}"]`;
  return '';
}
// Every tap redraws the page. The scroll position, the focused control and half-typed text are put back so
// nothing jumps, loses the keyboard or empties a box the employer is typing in.
// Editing a live or closed listing: Save changes is off until something changed, and Cancel asks before throwing changes away.
const dirty = () => S.base !== undefined && JSON.stringify(S.d) !== S.base;
function syncSave() {
  const button = root.querySelector('[data-act=post]');
  if (button && S.editing === 'edit') button.disabled = S.saving || !dirty();
}
function draw() {
  const y = window.scrollY;
  const focus = selectorFor(document.activeElement);
  const field = document.activeElement;
  const caret = field && 'selectionStart' in field ? [field.selectionStart, field.selectionEnd] : null;
  root.innerHTML = `<div class="back-row"><button class="text-button" data-act="cancel">← Back</button></div>${S.step === 'start' ? startScreen() : review()}`;
  const own = root.querySelector('#own-question');
  if (own) own.value = S.own || '';
  window.scrollTo(0, y);
  const again = focus && root.querySelector(focus);
  if (again) { again.focus({ preventScroll: true }); if (caret && 'setSelectionRange' in again) try { again.setSelectionRange(...caret); } catch { /* not a text box */ } }
  syncSave();
  tick();
}
function tick() {
  const element = root.querySelector('#timer');
  if (!element) return;
  const seconds = Math.floor((Date.now() - S.t0) / 1000);
  element.textContent = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
function refreshSummaries() {
  summaries(S.d).forEach((text, i) => { const element = root.querySelector(`#sum-${i}`); if (element) element.textContent = text; });
  const element = root.querySelector('#preview');
  if (element) element.innerHTML = preview(S.d);
}

const REQUIRED = [['title', 'Add a job title.'], ['location', 'Add a location so job seekers can see how far it is.'], ['contact', 'Tell job seekers how to reach you.']];
/** The first problem that stops a listing from being saved, shown next to its field. */
function problem() {
  const d = S.d;
  const missing = REQUIRED.find(([field]) => !String(d[field] || '').trim());
  if (missing) return { field: missing[0], message: missing[1] };
  const lowPay = payBelowFloor(d.details, d.location);
  if (lowPay) return { field: 'details', message: lowPay };
  if (d.url.trim() && !safeUrl(d.url.trim())) return { field: 'url', message: 'Use a link that starts with http:// or https://.' };
  if (!d.hiring.shifts.length) return { field: 'shifts', message: 'Pick at least one shift.' };
  return null;
}
async function savedListing() {
  const d = S.d;
  return { title: d.title, location: d.location, details: d.details, url: d.url, contact: d.contact, openings: d.openings, hiring: d.hiring };
}

async function post(status) {
  if (S.saving) return;
  const found = problem();
  if (found) {
    S.error = found;
    S.open.add(found.field === 'shifts' ? 1 : 0);
    draw();
    const target = found.field === 'shifts' ? root.querySelector('[data-section="1"]') : root.querySelector(`[data-field="${found.field}"]`);
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    if (found.field !== 'shifts') target?.focus({ preventScroll: true });
    toast(found.message);
    return;
  }
  const fields = await attempt(savedListing);
  if (!fields) return;
  S.saving = true;
  const done = await attempt(async () => {
    const wanted = status === 'draft' ? 'draft' : 'live';
    if (S.d.id) return (await api('PUT', `/api/listings/${S.d.id}`, status === 'reopen' ? { ...fields, status: 'live' } : S.editing === 'edit' ? fields : { ...fields, status: wanted })).listing;
    return (await api('POST', '/api/listings', { ...fields, status: wanted })).listing;
  });
  S.saving = false;
  if (!done) { draw(); return; }
  const seconds = Math.floor((Date.now() - S.t0) / 1000);
  ctx.onSaved(done, { seconds, draft: status === 'draft', edited: S.editing === 'edit', reopened: status === 'reopen' });
}

async function importDrafts() {
  const imp = S.import;
  const chosen = [...imp.selected].map(index => imp.positions[index]);
  imp.busy = true;
  draw();
  let count = 0;
  for (const position of chosen) {
    const template = guessTemplate(position.title);
    const url = safeUrl(position.url || '');
    const ok = await attempt(() => api('POST', '/api/listings', {
      title: position.title, location: position.location || profile().location || '', details: liftToFloor(position.pay || template.pay, position.location || profile().location), url: url || '', contact: 'Message me on NextHour',
      openings: 1, hiring: hiringFromTemplate(template), status: 'draft'
    }));
    if (ok) count++;
  }
  imp.busy = false;
  if (count) ctx.onImported(count); else draw();
}

function bind() {
  root.addEventListener('input', event => {
    const field = event.target.dataset.field;
    if (field && S.d) {
      S.d[field] = event.target.value; refreshSummaries(); syncSave();
      if (S.error?.field === field) { S.error = null; event.target.removeAttribute('aria-invalid'); event.target.classList.remove('invalid'); event.target.parentElement.querySelector('.field-error')?.remove(); }
    }
    if ((field === 'location' || field === 'details') && S.d) {
      const hint = root.querySelector('#pay-floor');
      if (hint) hint.textContent = floorMessage(S.d.location);
    }
    if (event.target.id === 'desc') S.text = event.target.value;
    if (event.target.id === 'own-question') S.own = event.target.value;
  });
  root.addEventListener('change', async event => {
    if (event.target.id === 'desc-file') {
      const file = event.target.files[0];
      if (!file) return;
      if (file.size > 200000) { toast('That file is too big. Paste the text instead.'); return; }
      S.text = await file.text();
      draw();
    }
    if (event.target.matches('.import-row input')) {
      const index = Number(event.target.dataset.index);
      event.target.checked ? S.import.selected.add(index) : S.import.selected.delete(index);
      draw();
    }
  });
  root.addEventListener('toggle', event => {
    const section = event.target.dataset?.section;
    if (section == null) return;
    event.target.open ? S.open.add(Number(section)) : S.open.delete(Number(section));
  }, true);
  root.addEventListener('click', async event => {
    const button = event.target.closest('[data-act]');
    if (!button) return;
    const { act, name, value, id } = button.dataset;
    const h = S.d?.hiring;
    // Picking shifts that already answer a question removes it, and says so.
    const dropRepeated = () => {
      if (S.error?.field === 'shifts' && h.shifts.length) S.error = null;
      const { questions, removed } = dedupeQuestions(h.questions, h);
      if (!removed.length) return;
      h.questions = questions;
      toast(`Removed "${removed.map(q => q.text).join('", "')}" because the listing already says it.`);
    };
    switch (act) {
      case 'cancel': if (dirty() && !confirm('Discard your changes?')) return; ctx.onCancel(); return;
      case 'template': start(TEMPLATES.find(t => t.id === id)); return;
      case 'blank':
        start(TEMPLATES[0], { title: '', details: '', source: 'a blank listing' });
        S.d.hiring = { ...defaultHiring(), shifts: [], questions: [] };
        S.open = new Set([0, 1]);
        draw();
        return;
      case 'copy': {
        const l = ctx.listings.find(item => item.id === id);
        S.d = { title: l.title, location: l.location, details: l.details, contact: l.contact, url: l.url || '', openings: l.openings, hiring: structuredClone(l.hiring) };
        S.step = 'review'; S.t0 = Date.now(); S.source = 'your past listing'; S.open = new Set(); draw(); window.scrollTo(0, 0); return;
      }
      case 'talk': {
        if (S.listening) { stopListening(); draw(); return; }
        const box = root.querySelector('#desc');
        const before = box.value.trim();
        recognition = new SpeechRecognition();
        recognition.lang = navigator.language || 'en-US';
        recognition.interimResults = true;
        recognition.continuous = true;
        recognition.onresult = result => {
          const said = [...result.results].map(item => item[0].transcript).join(' ');
          S.text = `${before}${before ? ' ' : ''}${said}`.trim();
          const field = root.querySelector('#desc');
          if (field) field.value = S.text;
        };
        recognition.onerror = error => { stopListening(); draw(); toast(error.error === 'not-allowed' ? 'Allow the microphone to talk, or type instead.' : 'We could not hear that. Try again or type it.'); };
        recognition.onend = () => { S.listening = false; recognition = null; if (S.step === 'start') draw(); };
        S.listening = true;
        recognition.start();
        draw();
        return;
      }
      case 'description': {
        stopListening();
        const text = (root.querySelector('#desc')?.value || '').trim();
        if (text.length < 10) { toast('Say or type a little about the job first.'); return; }
        S.text = text;
        const long = /\n/.test(text) || text.length > 400;
        const read = long ? parseDescription(text) : parseSpoken(text);
        if (!read.found.length) { draw(); toast('We could not tell the role yet. Try: "I need two cooks for weekends, $18 an hour".'); return; }
        start(TEMPLATES[0], { title: read.title || 'New listing', details: read.pay || '', openings: read.openings || 2, source: long ? 'your job description' : 'what you told us' });
        S.d.hiring = read.hiring;
        toast(`Read ${read.found.join(', ')}. Check each section.`);
        draw();
        return;
      }
      case 'find': {
        const url = (root.querySelector('#careers-url')?.value || '').trim();
        if (!url) { toast('Paste your careers page link first.'); return; }
        S.import = { url, busy: true, positions: null, selected: new Set(), error: '' };
        draw();
        try {
          const { positions } = await api('POST', '/api/listings/import-preview', { url });
          S.import = { url, positions, selected: new Set(positions.map((_, index) => index)), error: '' };
        } catch (error) { S.import = { url, positions: null, selected: new Set(), error: /ENOTFOUND|ECONN|fetch|timed? ?out|could not read/i.test(error.message) ? 'We could not open that page. Check the link.' : error.message }; }
        draw();
        return;
      }
      case 'import': importDrafts(); return;
      case 'post': post('live'); return;
      case 'draft': post('draft'); return;
      case 'reopen': post('reopen'); return;
      case 'openings': S.d.openings = Math.max(1, Math.min(50, S.d.openings + Number(value))); break;
      case 'preset': {
        const group = SHIFT_PRESETS[value];
        h.shifts = value === 'clear' ? [] : group.every(key => h.shifts.includes(key)) ? h.shifts.filter(key => !group.includes(key)) : [...new Set([...h.shifts, ...group])];
        dropRepeated(); break;
      }
      case 'cell': h.shifts = h.shifts.includes(value) ? h.shifts.filter(key => key !== value) : [...h.shifts, value]; dropRepeated(); break;
      case 'set': h[name] = name === 'radius' || name === 'minAge' ? Number(value) : value; if (name === 'experience') dropRepeated(); break;
      case 'flip': h[name] = !h[name]; break;
      case 'must': h.questions[Number(name)].must = value === '1'; break;
      case 'removeq': h.questions.splice(Number(name), 1); break;
      case 'addq': h.questions.push(questionFor(value)); break;
      case 'addown': {
        const text = (root.querySelector('#own-question')?.value || '').trim();
        if (!text) { toast('Write your question first.'); return; }
        let key; let n = 1;
        do key = `own-${n++}`; while (h.questions.some(q => q.key === key));
        h.questions.push({ key, text: text.endsWith('?') ? text : `${text}?`, kind: 'custom', must: false });
        S.own = '';
        break;
      }
      default: return;
    }
    draw();
  });
}
