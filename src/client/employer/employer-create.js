// Creating and editing a listing. The goal is speed: pick a starting point (a built-in template, a past listing,
// a pasted job description or a position from the careers page) and land on a prefilled review where posting
// is one tap. Four sections open only when the employer wants to change something.
import { BLOCKS, DAYS } from '../../shared/job-profile.js';
import { EXPERIENCE, MAX_QUESTIONS, MINOR_HOURS_NOTE, QUESTION_BANK, RADII, SHIFT_PRESETS, SHIFT_PRESET_LABELS, TEMPLATES, defaultHiring, guessTemplate, hiringFromTemplate, parseDescription, questionFor, shiftSummary } from '../../shared/hiring.js';
import { api, attempt, escape, seg, setRow, toast, toggle } from './employer-kit.js';
import { safeUrl } from '../../shared/core.js';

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
  S = { step: 'start', d: null, open: new Set(), t0: Date.now(), import: null, text: '', saving: false };
  if (ctx.listing) {
    const l = ctx.listing;
    S.step = 'review';
    S.editing = l.status === 'draft' ? 'draft' : 'edit';
    S.reopen = !!ctx.reopen;
    S.d = { id: l.id, title: l.title, location: l.location, details: l.details, contact: l.contact, url: l.url || '', openings: l.openings, hiring: structuredClone(l.hiring) };
    S.source = S.editing === 'draft' ? 'your careers page' : 'your listing';
  }
  if (!root.dataset.bound) { root.dataset.bound = '1'; bind(); }
  draw();
  timer = setInterval(tick, 1000);
}
export function unmountCreate() { clearInterval(timer); }

const profile = () => ctx.account?.profile || {};
function start(template, extra = {}) {
  S.d = { title: template.title, location: profile().location || '', details: template.pay, contact: 'Message me on NextHour', url: '', openings: 2, hiring: hiringFromTemplate(template), ...extra };
  S.step = 'review';
  S.t0 = Date.now();
  S.source = extra.source || `the ${template.title} template`;
  S.open = new Set();
  draw();
  window.scrollTo(0, 0);
}

function startScreen() {
  const past = ctx.listings.filter(item => item.status !== 'draft').slice(0, 4);
  const imp = S.import;
  return `<div class="steps"><i class="on"></i><i></i></div>
    <div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>NEW LISTING</div><h1>Start <em>fast.</em></h1><p>Pick a starting point. Everything is prefilled, so you only change what is different.</p></div>
    <div class="card"><h3>Built-in templates</h3><p>Shifts, pay range and questions are already set.</p><div class="tpl-grid">${TEMPLATES.map(t => `<button class="tpl" data-act="template" data-id="${t.id}"><span class="tpl-e">${t.emoji}</span><b>${escape(t.title)}</b><small>${escape(t.pay)} · ${t.questions.length} questions</small></button>`).join('')}</div></div>
    ${past.length ? `<div class="card"><h3>Copy a past listing</h3><p>Reuse what already worked.</p><div class="tpl-grid">${past.map(l => `<button class="tpl" data-act="copy" data-id="${escape(l.id)}"><span class="tpl-e">📄</span><b>${escape(l.title)}</b><small>${escape(l.details || 'Posted before')}</small></button>`).join('')}</div></div>` : ''}
    <div class="card"><h3>Use your own job description</h3><p>Paste it or upload a text file. We read the title, pay, shifts and requirements, and turn them into questions you can edit. For a PDF or Word file, copy its text in here.</p>
      <textarea id="desc" rows="6" maxlength="20000" placeholder="Paste your job description">${escape(S.text)}</textarea>
      <div class="row-actions"><label class="outline file-button">⬆ Upload a .txt file<input type="file" id="desc-file" accept=".txt,.md,text/plain" hidden></label><button class="small-primary" data-act="description">Use this description →</button></div></div>
    <div class="card" id="import"><h3>🌐 Bring in positions from your careers page</h3><p>Paste the link. We list the open positions we can find and you pick which to import as drafts. Your careers page is only read once, now.</p>
      <div class="row-actions"><input id="careers-url" type="text" inputmode="url" placeholder="yourcompany.com/careers" value="${escape(imp?.url || '')}" autocomplete="url"><button class="small-primary" data-act="find" ${imp?.busy ? 'disabled' : ''}>${imp?.busy ? 'Reading…' : 'Find positions'}</button></div>
      ${imp?.error ? `<p class="reminder">${escape(imp.error)}</p>` : ''}
      ${imp?.positions ? (imp.positions.length ? `<div class="import-list">${imp.positions.map((p, index) => `<label class="import-row"><input type="checkbox" data-index="${index}" ${imp.selected.has(index) ? 'checked' : ''}><span><b>${escape(p.title)}</b><small>${escape([p.pay, p.location].filter(Boolean).join(' · ') || 'Matched to the closest template')}</small></span></label>`).join('')}</div><button class="primary" data-act="import" ${imp.selected.size && !imp.busy ? '' : 'disabled'}>Import ${imp.selected.size} as draft${imp.selected.size === 1 ? '' : 's'} →</button>` : '<p class="reminder">We did not find any positions on that page. Start from a template instead.</p>') : ''}</div>`;
}

const sectionBody = {
  0: d => `<div class="form-grid"><label>Job title<input data-field="title" maxlength="100" value="${escape(d.title)}" placeholder="e.g. Line cook"></label>
    <label>Pay <span>(shown on the listing)</span><input data-field="details" maxlength="100" value="${escape(d.details)}" placeholder="e.g. $16-19/hour"></label>
    <label>Location<input data-field="location" maxlength="160" value="${escape(d.location)}" placeholder="Street, city, state or ZIP"></label>
    <label>Openings<span class="stepper"><button type="button" class="outline" data-act="openings" data-value="-1" aria-label="Fewer openings">−</button><b>${d.openings}</b><button type="button" class="outline" data-act="openings" data-value="1" aria-label="More openings">+</button></span></label>
    <label class="wide">Job link <span>(optional)</span><input data-field="url" type="url" maxlength="300" value="${escape(d.url)}" placeholder="https://..."></label>
    <label class="wide">How job seekers reach you<input data-field="contact" maxlength="160" value="${escape(d.contact)}"></label></div>`,
  1: d => {
    const chosen = new Set(d.hiring.shifts);
    return `<div class="chip-row">${Object.entries(SHIFT_PRESET_LABELS).map(([id, label]) => `<button type="button" class="chip" data-act="preset" data-value="${id}">+ ${escape(label)}</button>`).join('')}<button type="button" class="chip" data-act="preset" data-value="clear">Clear</button></div>
    <div class="shift-grid"><span></span>${BLOCKS.map(([block]) => `<span class="gh">${BLOCK_LABELS[block]}</span>`).join('')}${DAYS.map(day => `<span class="gd">${day}</span>${BLOCKS.map(([block]) => `<button type="button" class="cell${chosen.has(`${day}.${block}`) ? ' on' : ''}" data-act="cell" data-value="${day}.${block}" aria-pressed="${chosen.has(`${day}.${block}`)}" aria-label="${day} ${BLOCK_LABELS[block]}"></button>`).join('')}`).join('')}</div>`;
  },
  2: d => `<label class="field-label">Experience</label>${seg('set', 'experience', EXPERIENCE, d.hiring.experience)}
    <label class="field-label">Students</label>
    ${setRow('High school students', 'Ages 16-17 and school-year schedules', toggle('flip', 'highSchool', d.hiring.highSchool, 'High school students'))}
    ${d.hiring.highSchool ? `<p class="hint">${escape(MINOR_HOURS_NOTE)}</p>` : ''}
    ${setRow('College students and grads', 'Flexible around class schedules', toggle('flip', 'college', d.hiring.college, 'College students and grads'))}
    <label class="field-label">Distance</label>${seg('set', 'radius', RADII.map(r => [r, `${r} mi`]), d.hiring.radius)}
    ${setRow('Include people who will travel farther', 'Counts job seekers whose maximum travel reaches you, with their conditions shown', toggle('flip', 'travelers', d.hiring.travelers, 'Include travelers'))}`,
  3: d => {
    const asked = new Set(d.hiring.questions.map(q => q.key));
    const suggestions = Object.keys(QUESTION_BANK).filter(key => !asked.has(key));
    return `<p>Yes or no only, so job seekers answer in one tap. Questions marked <b>From profile</b> are free: job seekers already answered them once.</p>
    ${d.hiring.questions.map((q, i) => `<div class="q-row"><div><b>${escape(q.text)}</b><span class="tag ${q.kind === 'profile' ? '' : 'violet'}">${q.kind === 'profile' ? 'From profile' : 'Asked on apply'}</span></div>
      <div class="seg small"><button type="button" class="${q.must ? 'on' : ''}" data-act="must" data-name="${i}" data-value="1">Must have</button><button type="button" class="${q.must ? '' : 'on'}" data-act="must" data-name="${i}" data-value="0">Nice to have</button></div><button type="button" class="x" data-act="removeq" data-name="${i}" aria-label="Remove question">×</button></div>`).join('') || '<p class="reminder">No questions. Everyone who fits your shifts is shown.</p>'}
    ${d.hiring.questions.length < MAX_QUESTIONS ? `<label class="field-label">Add a question</label><div class="chip-row">${suggestions.map(key => `<button type="button" class="chip" data-act="addq" data-value="${key}">+ ${escape(QUESTION_BANK[key].text.replace(/\?$/, ''))}</button>`).join('')}</div>
      <div class="row-actions"><input id="own-question" maxlength="140" placeholder="Write your own yes/no question"><button type="button" class="outline" data-act="addown">Add</button></div>` : `<p class="hint">That is the most questions a listing can ask (${MAX_QUESTIONS}).</p>`}
    <p class="hint"><b>Must have</b> moves job seekers who answer no out of your ranked list. <b>Nice to have</b> only lowers their rank.</p>`;
  }
};

const summaries = d => [
  `${d.title || 'Add a title'} · ${d.details || 'add pay'} · ${d.openings} opening${d.openings === 1 ? '' : 's'}`,
  shiftSummary(d.hiring.shifts),
  `${EXPERIENCE.find(([id]) => id === d.hiring.experience)[1]} · ${[d.hiring.highSchool && 'high school', d.hiring.college && 'college'].filter(Boolean).join(' + ') || 'no students'} · ${d.hiring.radius} mi${d.hiring.travelers ? ' + travelers' : ''}`,
  `${d.hiring.questions.length} question${d.hiring.questions.length === 1 ? '' : 's'} · ${d.hiring.questions.filter(q => q.kind === 'profile').length} from profiles · ${d.hiring.questions.filter(q => q.must).length} must have`
];

function preview(d) {
  const custom = d.hiring.questions.filter(q => q.kind === 'custom').length;
  return `<div class="card preview"><h3>What job seekers see</h3><div class="preview-job"><b>${escape(d.title || 'Job title')}</b><small>${escape(profile().businessName || '')} · ${escape(d.location || 'Add a location')}</small>
    <div>${d.details ? `<span class="tag">${escape(d.details)}</span>` : ''}<span class="tag gray">${escape(shiftSummary(d.hiring.shifts).split(' · ')[0])}</span>${d.hiring.experience !== 'experienced' ? '<span class="tag violet">Fresher welcome</span>' : ''}${d.hiring.highSchool ? '<span class="tag violet">High school ok</span>' : ''}${d.hiring.college ? '<span class="tag violet">College ok</span>' : ''}</div>
    <p>${custom} one-tap question${custom === 1 ? '' : 's'}. The rest come from the job seeker's profile.</p></div></div>`;
}

function review() {
  const d = S.d;
  const sums = summaries(d);
  const editing = S.editing === 'edit';
  const reopening = editing && S.reopen;
  return `<div class="steps"><i class="on"></i><i class="on"></i></div>
    <div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>${reopening ? 'REOPEN LISTING' : editing ? 'EDIT LISTING' : 'REVIEW AND POST'}</div><h1>${reopening ? 'Review, then <em>reopen.</em>' : editing ? 'Edit your <em>listing.</em>' : 'Review, then <em>post.</em>'}</h1><p>${reopening ? `${ctx.filled ? 'Every opening was filled, so we added one. ' : ''}Check the details and openings. Nothing goes live until you press Reopen.` : `Prefilled from ${escape(S.source)}. Open a section only if you want to change it.`}</p></div>${editing && ctx.offBoard && !reopening ? '<div class="banner"><span>🔒</span><div><b>This listing is closed</b><small>Job seekers cannot see it. Save your changes, or reopen it to put it back on the job board.</small></div></div>' : ''}
    <div class="create-layout"><div>${SECTIONS.map((name, i) => `<details class="card acc" data-section="${i}" ${S.open.has(i) ? 'open' : ''}><summary><span class="num">${i + 1}</span><span><b>${name}</b><small id="sum-${i}">${escape(sums[i])}</small></span></summary><div class="acc-body">${sectionBody[i](d)}</div></details>`).join('')}</div>
    <aside><div id="preview">${preview(d)}</div></aside></div>
    <div class="post-bar"><div class="post-bar-inner"><div><b>⏱ <span id="timer">0:00</span></b><small>since you started</small></div><div class="post-actions">${S.editing ? '' : '<button class="outline" data-act="draft">Save as draft</button>'}<button class="outline" data-act="cancel">Cancel</button>${reopening ? '' : `<button class="${editing && ctx.offBoard ? 'outline' : 'primary'}" data-act="post" ${S.saving ? 'disabled' : ''}>${editing ? 'Save changes' : 'Post listing →'}</button>`}${editing && ctx.offBoard ? `<button class="primary" data-act="reopen" ${S.saving ? 'disabled' : ''}>Reopen listing →</button>` : ''}</div></div></div>`;
}

function draw() {
  root.innerHTML = `<div class="back-row"><button class="text-button" data-act="cancel">← Back</button></div>${S.step === 'start' ? startScreen() : review()}`;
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

async function savedListing() {
  const d = S.d;
  if (!d.title.trim() || !d.location.trim() || !d.contact.trim()) throw new Error('Add a title, a location and how job seekers reach you.');
  if (d.url.trim() && !safeUrl(d.url.trim())) throw new Error('Use an http or https job link.');
  return { title: d.title, location: d.location, details: d.details, url: d.url, contact: d.contact, openings: d.openings, hiring: d.hiring };
}

async function post(status) {
  if (S.saving) return;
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
      title: position.title, location: position.location || profile().location || '', details: position.pay || template.pay, url: url || '', contact: 'Message me on NextHour',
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
    if (field && S.d) { S.d[field] = event.target.value; refreshSummaries(); }
    if (event.target.id === 'desc') S.text = event.target.value;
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
    switch (act) {
      case 'cancel': ctx.onCancel(); return;
      case 'template': start(TEMPLATES.find(t => t.id === id)); return;
      case 'copy': {
        const l = ctx.listings.find(item => item.id === id);
        S.d = { title: l.title, location: l.location, details: l.details, contact: l.contact, url: l.url || '', openings: l.openings, hiring: structuredClone(l.hiring) };
        S.step = 'review'; S.t0 = Date.now(); S.source = 'your past listing'; S.open = new Set(); draw(); window.scrollTo(0, 0); return;
      }
      case 'description': {
        const text = (root.querySelector('#desc')?.value || '').trim();
        if (text.length < 10) { toast('Paste your job description first.'); return; }
        const read = parseDescription(text);
        start(TEMPLATES[0], { title: read.title || 'New listing', details: read.pay || '', source: 'your job description' });
        S.d.hiring = read.hiring;
        toast(read.found.length ? `Read ${read.found.join(', ')}. Check the sections below.` : 'We could not read much from that. Review each section.');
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
        } catch (error) { S.import = { url, positions: null, selected: new Set(), error: error.message }; }
        draw();
        return;
      }
      case 'import': importDrafts(); return;
      case 'post': post('live'); return;
      case 'draft': post('draft'); return;
      case 'reopen': post('reopen'); return;
      case 'openings': S.d.openings = Math.max(1, Math.min(50, S.d.openings + Number(value))); break;
      case 'preset': h.shifts = value === 'clear' ? [] : [...new Set([...h.shifts, ...SHIFT_PRESETS[value]])]; break;
      case 'cell': h.shifts = h.shifts.includes(value) ? h.shifts.filter(key => key !== value) : [...h.shifts, value]; break;
      case 'set': h[name] = name === 'radius' ? Number(value) : value; break;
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
        break;
      }
      default: return;
    }
    draw();
  });
}
