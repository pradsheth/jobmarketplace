// Our story: the employer tells job seekers who they are. Start from a few lines (typed or spoken), a short chat, or
// their website, get a draft written, then edit anything. A live preview shows exactly what job seekers see.
import { $, escape, toast } from '../shared/ui.js';
import { api } from './employer-kit.js';
import { bindTalk, canTalk } from '../shared/voice.js';
import { storyCard, storyPage } from '../shared/story-view.js';
import { CHAT_QUESTIONS, LIMITS, PERKS, REPLIES, SECTIONS, VIBES, draftStory, replySentence, emptyStory, hasStory, storySections } from '../../shared/story.js';

const EXAMPLE = "We're a family-run place on Main Street. My parents opened it in 1987 and I took over. It's busy in the mornings, with a small team and friendly regulars. We give free staff meals and flexible shifts, and we train you.";
let state = null;

/** Mounts the page into `root`. ctx: { account, onChange(story) }. */
export async function mountStory(root, ctx) {
  state = { root, ctx, story: emptyStory(), saved: emptyStory(), mode: 'loading', way: 'talk', notes: '', chat: [], step: 0, website: ctx.account.profile.website || '', view: 'edit', busy: false, error: '', note: null, stops: [], edit: new Map(), errors: {}, flash: null, saving: null, pending: false };
  paint();
  try {
    const { story } = await api('GET', '/api/story');
    state.story = story;
    state.saved = structuredClone(story); // a separate copy, so changing one never changes the other
    state.mode = hasStory(story) ? 'edit' : 'start';
  } catch (error) { toast(error.message); state.mode = 'start'; }
  paint();
}
export function unmountStory() { state?.stops.forEach(stop => stop()); state = null; }

const head = (title, sub) => `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR STORY</div><h1>${title}</h1><p>${sub}</p></div>`;

function paint() {
  if (!state) return;
  state.stops.forEach(stop => stop());
  state.stops = [];
  const { root, mode } = state;
  root.onclick = root.oninput = root.onkeydown = root.onchange = null;
  if (mode === 'loading') root.innerHTML = head('Our <em>story.</em>', 'Loading…');
  else if (mode === 'start') { root.innerHTML = startHtml(); bindStart(); }
  else { root.innerHTML = editHtml(); bindEdit(); }
}

/* ---------- start: tell us a little ---------- */
const WAYS = [['talk', 'Type or talk'], ['chat', 'Answer 4 questions'], ['site', 'Use my website']];
function startHtml() {
  const { way, notes, chat, step, website, busy, error } = state;
  let body;
  if (way === 'talk') {
    body = `<label class="sty-field"><b>Tell us about your place in a few lines <span>Say it like you would to a new neighbor</span></b><textarea id="notes" rows="6" maxlength="2000" placeholder="${escape(EXAMPLE)}">${escape(notes)}</textarea></label>
      <div class="sty-row"><button type="button" class="outline sty-mic" id="talk" aria-pressed="false"${canTalk ? '' : ' hidden'}><span aria-hidden="true">🎤</span> Talk instead</button><button type="button" class="text-button" id="example">Show me an example</button></div>`;
  } else if (way === 'chat') {
    const [question, hint] = CHAT_QUESTIONS[step];
    body = `<p class="sty-step">Question ${step + 1} of ${CHAT_QUESTIONS.length}</p><p class="sty-chat-q">${escape(question)}</p>
      <label class="sty-field"><b class="sr-only">Your answer</b><textarea id="answer" rows="4" maxlength="500" placeholder="For example: ${escape(hint)}">${escape(chat[step] || '')}</textarea></label>
      <div class="sty-row"><button type="button" class="outline sty-mic" id="talk" aria-pressed="false"${canTalk ? '' : ' hidden'}><span aria-hidden="true">🎤</span> Talk instead</button>${step ? '<button type="button" class="text-button" id="back">← Back</button>' : ''}${step < CHAT_QUESTIONS.length - 1 ? '<button type="button" class="outline" id="next">Next →</button>' : ''}</div>`;
  } else {
    body = `<label class="sty-field"><b>Your website <span>The words on your home page</span></b><input id="website" type="url" inputmode="url" placeholder="https://yourplace.com" value="${escape(website)}"><small>We read the public text on that page to write a first draft. Nothing is saved from it unless you keep it.</small></label>
      <label class="sty-field"><b>Anything to add? <span>(optional)</span></b><textarea id="notes" rows="3" maxlength="2000" placeholder="Like how long you've been open, or what you give your team.">${escape(notes)}</textarea></label>`;
  }
  const have = hasStory(state.saved);
  return `<div class="sty-start">${head('Tell job seekers <em>who you are.</em>', 'This is why someone picks your place over the next one. Share a few lines and we will write the first draft. You can change every word.')}
    <div class="job-card"><div class="sty-tabs chip-row" role="group" aria-label="How do you want to start?">${WAYS.map(([id, label]) => `<button type="button" class="chip${way === id ? ' on' : ''}" data-way="${id}" aria-pressed="${way === id}">${label}</button>`).join('')}</div>
      ${body}${error ? `<p class="sty-error" role="alert">${escape(error)}</p>` : ''}
      <div class="sty-row"><button type="button" class="primary" id="write"${busy ? ' disabled' : ''}>${busy ? 'Writing your story…' : 'Write my story →'}</button><button type="button" class="outline" id="skip"${busy ? ' disabled' : ''}>${have ? 'Back to my story' : 'Skip, I will write it myself'}</button></div></div></div>`;
}

function collectNotes() {
  if (state.way === 'chat') return state.chat.filter(Boolean).join(' ');
  return [state.notes].filter(Boolean).join(' ');
}

function bindStart() {
  const { root } = state;
  root.querySelectorAll('[data-way]').forEach(button => button.addEventListener('click', () => { keepInputs(); state.way = button.dataset.way; state.error = ''; paint(); }));
  const box = $('#notes') || $('#answer');
  if (box) { box.addEventListener('input', keepInputs); const mic = $('#talk'); if (mic) state.stops.push(bindTalk(mic, box, { onText: keepInputs, onError: message => { state.error = message; } })); }
  $('#website')?.addEventListener('input', keepInputs);
  $('#example')?.addEventListener('click', () => { state.notes = EXAMPLE; paint(); });
  $('#next')?.addEventListener('click', () => { keepInputs(); state.step++; paint(); });
  $('#back')?.addEventListener('click', () => { keepInputs(); state.step--; paint(); });
  $('#skip').addEventListener('click', () => { state.mode = 'edit'; state.error = ''; paint(); });
  $('#write').addEventListener('click', async () => {
    keepInputs();
    const notes = collectNotes();
    if (state.way === 'site' && !state.website.trim()) { state.error = 'Paste your website address, or choose another way to start.'; paint(); return; }
    if (state.way !== 'site' && !notes.trim()) { state.error = state.way === 'chat' ? 'Answer at least one question, or skip to the next.' : 'Write a line or two about your place first, or tap Show me an example.'; paint(); return; }
    state.busy = true; state.error = ''; paint();
    try {
      const result = await api('POST', '/api/story/draft', { notes, website: state.way === 'site' ? state.website.trim() : '' });
      // Keep what the owner already wrote if they are rewriting: the new draft fills the words, photos stay.
      state.story = { ...result.story, photos: state.story.photos, reply: state.story.reply, ownerName: result.story.ownerName || state.ctx.account.profile.contactName };
      state.note = { found: result.found, ai: result.ai, siteNote: result.siteNote };
      state.pending = true; // not saved yet: the owner reviews it and presses Save my story
      state.edit.clear();
      state.mode = 'edit';
    } catch (error) {
      // The server is unreachable: the same plain-rules writer runs in the browser, so the owner is never stuck.
      if (/Failed to fetch|NetworkError/i.test(error.message)) {
        const draft = draftStory(notes, state.ctx.account.profile);
        const { found, ...story } = draft;
        state.story = { ...emptyStory(), ...story, photos: state.story.photos };
        state.note = { found, ai: false, siteNote: '' };
        state.pending = true;
        state.edit.clear();
        state.mode = 'edit';
      } else state.error = error.message;
    }
    state.busy = false;
    paint();
    window.scrollTo(0, 0);
  });
}
function keepInputs() {
  const notes = $('#notes'), answer = $('#answer'), site = $('#website');
  if (notes) state.notes = notes.value;
  if (answer) state.chat[state.step] = answer.value;
  if (site) state.website = site.value;
}

/* ---------- the story, one section at a time ---------- */
// Each section is a card with three looks: empty (one plain question and an Add button), saved (a read-only summary with a pencil),
// and editing (the fields, with Save changes and Cancel). Only the card being changed is redrawn, so scroll and focus are never lost.
const chipPicker = (name, options, picked, max) => `<div class="chip-row" role="group" data-slot="${name}">${chipsInner(name, options, picked, max)}</div>`;
const chipsInner = (name, options, picked, max) => [...new Set([...options, ...picked])].map(option => {
  const on = picked.includes(option);
  return `<button type="button" class="chip${on ? ' on' : ''}" data-pick="${name}" data-value="${escape(option)}" aria-pressed="${on}"${!on && picked.length >= max ? ' disabled' : ''}>${on ? '✓ ' : ''}${escape(option)}</button>`;
}).join('');
const ALL = { vibes: VIBES, perks: PERKS };
const replyInner = story => `<div class="chip-row" role="group" aria-label="How fast will you reply to applicants?">${REPLIES.map(([id, label]) => `<button type="button" class="chip${story.reply === id ? ' on' : ''}" data-reply="${id}" aria-pressed="${story.reply === id}">${story.reply === id ? '✓ ' : ''}${label}</button>`).join('')}<button type="button" class="chip${story.reply ? '' : ' on'}" data-reply="" aria-pressed="${!story.reply}">${story.reply ? '' : '✓ '}Skip for now</button></div>
  <p class="sty-promise-line">${story.reply ? `Job seekers will read: <b>“${escape(replySentence(story.reply))}”</b>` : 'No promise will be shown. You can add one any time.'}</p>`;
const photosInner = story => `${story.photos.map((photo, index) => `<div class="sty-photo"><img src="${escape(photo)}" alt="Photo ${index + 1}"><button type="button" data-remove-photo="${index}" aria-label="Remove photo ${index + 1}">×</button></div>`).join('')}${story.photos.length < LIMITS.photos ? '<label class="sty-add">+ Add photo<input type="file" id="photo" accept="image/*" multiple hidden></label>' : ''}`;

const field = (draft, key, label, { rows = 0, max, placeholder = '' } = {}) => `<label class="sty-field"><b>${escape(label)} <span data-count="${key}">${(draft[key] || '').length}/${max}</span></b>${rows
  ? `<textarea data-key="${key}" rows="${rows}" maxlength="${max}" placeholder="${escape(placeholder)}">${escape(draft[key])}</textarea>` : `<input data-key="${key}" maxlength="${max}" placeholder="${escape(placeholder)}" value="${escape(draft[key])}">`}</label>`;

/** The fields of one section, filled from `d` (the working copy while editing). */
function formHtml(id, d) {
  if (id === 'headline') return `${field(d, 'tagline', 'One-line headline', { max: LIMITS.tagline, placeholder: 'Family-run bagel shop, serving the neighborhood since 1987' })}
    ${field(d, 'about', 'About us', { rows: 5, max: LIMITS.about, placeholder: 'Who you are, what you make or sell, and who comes in.' })}
    <b class="field-name">The feel (pick up to ${LIMITS.vibes})</b>${chipPicker('vibes', VIBES, d.vibes, LIMITS.vibes)}`;
  if (id === 'owner') return `<div class="form-grid">${field(d, 'ownerName', 'Your name', { max: LIMITS.ownerName, placeholder: 'Dana' })}${field(d, 'ownerRole', 'Your role', { max: LIMITS.ownerRole, placeholder: 'Owner' })}</div>
    ${field(d, 'ownerNote', 'Your note to job seekers', { rows: 4, max: LIMITS.ownerNote, placeholder: 'I started this place to… If you show up and care about people, you will fit right in.' })}`;
  if (id === 'work') return `${field(d, 'workLike', 'What it is like to work here', { rows: 4, max: LIMITS.workLike, placeholder: 'A typical shift, who they will work with, what the busy hour feels like.' })}
    <b class="field-name">What you offer (pick up to ${LIMITS.perks}, or add your own)</b>${chipPicker('perks', PERKS, d.perks, LIMITS.perks)}
    <div class="sty-row"><input id="own-perk" class="own-input" maxlength="${LIMITS.perk}" placeholder="Something else you offer" aria-label="Add your own perk"><button type="button" class="outline" id="add-perk">Add</button></div>`;
  if (id === 'reply') return `<div data-slot="reply">${replyInner(d)}</div>`;
  return `<div class="sty-photos" data-slot="photos">${photosInner(d)}</div>`;
}

/** The read-only summary of a filled-in section. */
function summaryHtml(id, s) {
  const chips = list => `<div class="st-chips">${list.map(item => `<span class="st-chip vibe">${escape(item)}</span>`).join('')}</div>`;
  if (id === 'headline') return `${s.tagline ? `<p class="sty-sum-lead">${escape(s.tagline)}</p>` : ''}${s.about ? `<p>${escape(s.about)}</p>` : ''}${s.vibes.length ? chips(s.vibes) : ''}`;
  if (id === 'owner') return `${s.ownerName ? `<p class="sty-sum-lead">${escape(s.ownerName)}${s.ownerRole ? `, ${escape(s.ownerRole)}` : ''}</p>` : ''}<p>“${escape(s.ownerNote)}”</p>`;
  if (id === 'work') return `${s.workLike ? `<p>${escape(s.workLike)}</p>` : ''}${s.perks.length ? `<div class="st-chips">${s.perks.map(perk => `<span class="st-chip">✓ ${escape(perk)}</span>`).join('')}</div>` : ''}`;
  if (id === 'reply') return `<p class="sty-sum-lead">${escape(replySentence(s.reply))}</p>`;
  return `<div class="sty-photos">${s.photos.map((photo, index) => `<div class="sty-photo"><img src="${escape(photo)}" alt="Photo ${index + 1}"></div>`).join('')}</div>`;
}

const sectionOf = id => storySections(state.story).find(section => section.id === id);
const editing = id => state.edit.has(id);

function cardInner(id) {
  const section = sectionOf(id);
  const flash = state.flash === id;
  if (editing(id)) {
    return `<div class="sty-card-head"><div><h3>${escape(section.title)}</h3><p class="sty-ask">${escape(section.ask)}</p></div></div><p class="muted-note">${escape(section.hint)}</p>
      ${formHtml(id, state.edit.get(id))}
      ${state.errors[id] ? `<p class="sty-error" role="alert">${escape(state.errors[id])}</p>` : ''}
      <div class="sty-card-actions"><button type="button" class="outline" data-cancel="${id}">Cancel</button><button type="button" class="primary" data-save="${id}"${state.saving === id ? ' disabled' : ''}>${state.saving === id ? 'Saving…' : 'Save changes'}</button></div>`;
  }
  const badge = flash ? '<span class="sty-badge ok" role="status">✓ Saved</span>' : section.done && state.pending ? '<span class="sty-badge">Suggested</span>' : '';
  const pencil = `<button type="button" class="sty-pencil" data-edit="${id}" aria-label="${section.done ? 'Edit' : 'Add'} ${escape(section.title)}"><span aria-hidden="true">✎</span> ${section.done ? 'Edit' : 'Add'}</button>`;
  return `<div class="sty-card-head"><div><h3>${escape(section.title)}</h3>${section.done ? '' : `<p class="sty-ask">${escape(section.ask)}</p>`}</div><div class="sty-card-tools">${badge}${pencil}</div></div>
    ${section.done ? `<div class="sty-summary">${summaryHtml(id, state.story)}</div>` : `<p class="muted-note">${escape(section.hint)}</p>`}`;
}
const cardHtml = id => `<section class="job-card sty-card${editing(id) ? ' editing' : ''}" data-card="${id}" aria-label="${escape(sectionOf(id).title)}">${cardInner(id)}</section>`;
function drawCard(id, focus) {
  const card = state.root.querySelector(`[data-card="${id}"]`);
  card.className = `job-card sty-card${editing(id) ? ' editing' : ''}`;
  card.innerHTML = cardInner(id);
  if (focus) card.querySelector(focus)?.focus({ preventScroll: true });
  drawProgress();
  refreshPreview();
}

/** What job seekers will see: the saved story plus whatever is being edited right now. */
function mergedStory() {
  const merged = { ...state.story };
  for (const draft of state.edit.values()) Object.assign(merged, draft);
  return merged;
}
function previewHtml() {
  const story = mergedStory();
  const employer = { businessName: state.ctx.account.profile.businessName, location: state.ctx.account.profile.location, industry: state.ctx.account.profile.industry, website: state.ctx.account.profile.website };
  const ctx = { photoSrc: index => story.photos[index], pageHref: '#story', jobs: [], preview: true };
  const shown = { ...story, photoCount: story.photos.length };
  return `<h3>How job seekers see it${state.edit.size || state.pending ? ' <span class="sty-badge">not saved yet</span>' : ''}</h3>${hasStory(story) ? `<h4 class="st-empty">On a job</h4>${storyCard(shown, employer, ctx)}<h4 class="st-empty">Your page</h4>${storyPage(shown, employer, ctx)}` : '<p class="st-empty">Add a section and your page appears here.</p>'}<p class="sty-back"><button type="button" class="outline" data-show="edit">← Back to editing</button></p>`;
}
function refreshPreview() {
  const preview = $('#preview');
  if (!preview) return;
  const top = preview.scrollTop;
  preview.innerHTML = previewHtml();
  preview.scrollTop = top;
}

/** The one thing to do next, and how far along the story is. */
function progressHtml() {
  const sections = storySections(state.story);
  const done = sections.filter(section => section.done).length;
  const next = sections.find(section => !section.done);
  const bar = `<div class="sty-segments" role="img" aria-label="${done} of ${sections.length} sections added">${sections.map(section => `<i class="${section.done ? 'on' : ''}"></i>`).join('')}</div>`;
  if (state.pending) return `<div class="sty-status pending"><div><b>✨ Your draft is ready. It is not live yet.</b><p>Look through each section below and change anything with its pencil. When it feels right, save it so job seekers can see it.${state.note?.found?.length ? ` <small>The draft only uses what you told us (${escape(state.note.found.join(', '))}).</small>` : ''}${state.note?.siteNote ? ` <small>${escape(state.note.siteNote)}</small>` : ''}</p></div><div class="sty-status-actions"><button type="button" class="primary" data-publish>Save my story →</button><button type="button" class="text-button" data-discard>Discard draft</button></div></div>`;
  if (!hasStory(state.story)) return `<div class="sty-status"><div><b>Nothing is live yet.</b><p>Add your first section and save it. It goes live as soon as you save.</p>${bar}</div><div class="sty-status-actions"><button type="button" class="primary" data-edit="${next.id}">✎ ${escape(next.ask)}</button></div></div>`;
  if (!next) return `<div class="sty-status complete"><div><b>✓ Your story is complete and live.</b><p>Job seekers see it on every job you post and on your page. Edit any section with its pencil, any time.</p>${bar}</div><div class="sty-status-actions"><button type="button" class="outline sty-view-link" data-show="preview">See what job seekers see</button></div></div>`;
  return `<div class="sty-status live"><div><b>✓ Your story is live. ${done} of ${sections.length} sections added.</b><p>Next: <b>${escape(next.title)}</b>. ${escape(next.ask)}</p>${bar}</div><div class="sty-status-actions"><button type="button" class="primary" data-edit="${next.id}">✎ Add ${escape(next.title.toLowerCase())}</button></div></div>`;
}
function drawProgress() {
  const box = $('[data-slot="status"]');
  if (box) box.innerHTML = progressHtml();
}

function editHtml() {
  return `${head('Our <em>story.</em>', 'What job seekers read before they apply. Small places win people with a personal touch.')}
    <div class="sty-view chip-row" role="group" aria-label="Edit or preview"><button type="button" class="chip${state.view === 'edit' ? ' on' : ''}" data-show="edit" aria-pressed="${state.view === 'edit'}">Edit</button><button type="button" class="chip${state.view === 'preview' ? ' on' : ''}" data-show="preview" aria-pressed="${state.view === 'preview'}">Preview</button></div>
    <div class="sty-layout" data-view="${state.view}"><div class="sty-form">
      <div data-slot="status" aria-live="polite">${progressHtml()}</div>
      ${SECTIONS.map(section => cardHtml(section.id)).join('')}
      <p class="sty-again"><button type="button" class="text-button" id="rewrite">✨ Write my story again from a few lines</button></p></div>
      <aside class="sty-preview" id="preview" aria-label="Preview">${previewHtml()}</aside></div>`;
}

function bindEdit() {
  const { root } = state;
  root.onclick = async event => {
    const target = event.target;
    const open = target.closest('[data-edit]');
    if (open) { openSection(open.dataset.edit); return; }
    const cancel = target.closest('[data-cancel]');
    if (cancel) { closeSection(cancel.dataset.cancel, true); return; }
    const save = target.closest('[data-save]');
    if (save) { await saveSection(save.dataset.save); return; }
    if (target.closest('[data-publish]')) { await publish(); return; }
    if (target.closest('[data-discard]')) { state.story = structuredClone(state.saved); state.pending = false; state.note = null; state.edit.clear(); paint(); return; }
    const show = target.closest('[data-show]');
    if (show) { state.view = show.dataset.show; root.querySelector('.sty-layout').dataset.view = state.view; root.querySelectorAll('.sty-view [data-show]').forEach(button => { const on = button.dataset.show === state.view; button.classList.toggle('on', on); button.setAttribute('aria-pressed', String(on)); }); window.scrollTo({ top: 0 }); return; }
    const card = target.closest('[data-card]');
    const draft = card && state.edit.get(card.dataset.card);
    const pick = target.closest('[data-pick]');
    if (pick && draft) {
      const name = pick.dataset.pick, value = pick.dataset.value, max = LIMITS[name];
      const list = draft[name];
      if (!list.includes(value) && list.length >= max) return;
      draft[name] = list.includes(value) ? list.filter(item => item !== value) : [...list, value];
      redraw(name, () => chipsInner(name, ALL[name], draft[name], max), `[data-pick="${name}"][data-value="${CSS.escape(value)}"]`);
      return;
    }
    const reply = target.closest('[data-reply]');
    if (reply && draft) { draft.reply = reply.dataset.reply; redraw('reply', () => replyInner(draft), `[data-reply="${reply.dataset.reply}"]`); return; }
    const remove = target.closest('[data-remove-photo]');
    if (remove && draft) { draft.photos = draft.photos.filter((_, index) => index !== Number(remove.dataset.removePhoto)); redraw('photos', () => photosInner(draft), '.sty-add, .sty-photo button'); return; }
    if (target.closest('#add-perk') && draft) addPerk(draft);
    if (target.closest('#rewrite')) { state.mode = 'start'; state.error = ''; paint(); window.scrollTo(0, 0); }
  };
  // Typing only updates the working copy and the preview. Nothing is redrawn, so the cursor never moves.
  root.oninput = event => {
    const input = event.target.closest('[data-key]');
    const draft = input && state.edit.get(input.closest('[data-card]').dataset.card);
    if (!draft) return;
    draft[input.dataset.key] = input.value;
    const count = root.querySelector(`[data-card="${input.closest('[data-card]').dataset.card}"] [data-count="${input.dataset.key}"]`);
    if (count) count.textContent = `${input.value.length}/${input.maxLength}`;
    refreshPreview();
  };
  root.onkeydown = event => {
    if (event.key === 'Enter' && event.target.id === 'own-perk') { event.preventDefault(); addPerk(state.edit.get('work')); }
    if (event.key === 'Escape' && event.target.closest('.sty-card.editing')) closeSection(event.target.closest('[data-card]').dataset.card, true);
  };
  root.onchange = async event => {
    if (event.target.id !== 'photo') return;
    const draft = state.edit.get('photos');
    for (const file of [...event.target.files].slice(0, LIMITS.photos - draft.photos.length)) {
      try { draft.photos = [...draft.photos, await shrink(file)]; } catch { toast('That photo could not be used. Try a JPG or PNG.'); }
    }
    redraw('photos', () => photosInner(draft));
  };
}

function openSection(id) {
  if (editing(id)) return;
  const draft = {};
  for (const key of SECTIONS.find(section => section.id === id).keys) draft[key] = Array.isArray(state.story[key]) ? [...state.story[key]] : state.story[key];
  state.edit.set(id, draft);
  state.errors[id] = '';
  if (state.view === 'preview') { state.view = 'edit'; paint(); }
  drawCard(id, 'input, textarea, .chip');
  const card = state.root.querySelector(`[data-card="${id}"]`);
  card.scrollIntoView({ block: 'nearest', behavior: 'auto' });
}

function closeSection(id, restoreFocus) {
  state.edit.delete(id);
  state.errors[id] = '';
  drawCard(id, restoreFocus ? '.sty-pencil' : null);
}

async function saveSection(id) {
  const draft = state.edit.get(id);
  const next = { ...state.story, ...draft };
  state.errors[id] = '';
  if (state.pending) {
    // A draft that is not live yet: the section is updated here, and "Save my story" publishes everything.
    state.story = next;
    flashSaved(id, false);
    return;
  }
  state.saving = id;
  drawCard(id);
  try {
    const { story } = await api('PUT', '/api/story', { story: next });
    state.story = story;
    state.saved = structuredClone(story);
    state.ctx.onChange?.(story);
    state.saving = null;
    flashSaved(id, true);
  } catch (error) {
    state.saving = null;
    state.errors[id] = error.message;
    drawCard(id);
  }
}

// The card closes back to its saved summary and says so, and the page confirms it too.
function flashSaved(id, live) {
  state.edit.delete(id);
  state.flash = id;
  drawCard(id, '.sty-pencil');
  toast(live ? 'Saved. Job seekers can see it now.' : 'Updated. Press Save my story to make it live.');
  setTimeout(() => { if (state?.flash === id) { state.flash = null; if (state.root.isConnected && !editing(id)) drawCard(id); } }, 4000);
}

async function publish() {
  const button = $('[data-publish]');
  button.disabled = true;
  button.textContent = 'Saving…';
  try {
    const { story } = await api('PUT', '/api/story', { story: state.story });
    state.story = story;
    state.saved = structuredClone(story);
    state.pending = false;
    state.note = null;
    state.ctx.onChange?.(story);
    state.root.querySelectorAll('[data-card]').forEach(card => drawCard(card.dataset.card));
    toast('Your story is live. Job seekers can see it now.');
  } catch (error) { toast(error.message); button.disabled = false; button.textContent = 'Save my story →'; }
}

function addPerk(draft) {
  const input = $('#own-perk');
  const value = input.value.trim().replace(/\s+/g, ' ');
  if (!value) { input.focus(); return; }
  if (draft.perks.length >= LIMITS.perks) { toast(`You can pick up to ${LIMITS.perks}. Remove one to add another.`); return; }
  if (!draft.perks.includes(value)) draft.perks = [...draft.perks, value];
  input.value = '';
  redraw('perks', () => chipsInner('perks', PERKS, draft.perks, LIMITS.perks));
  input.focus();
}

// Redraws one small group (the perk chips, the photos...) and keeps keyboard focus on the same control.
function redraw(slot, html, focus) {
  const box = state.root.querySelector(`[data-slot="${slot}"]`);
  box.innerHTML = html();
  if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  refreshPreview();
}

/** Shrinks a photo in the browser to a JPEG that fits the server's limit, so phones can upload straight from the camera. */
async function shrink(file) {
  const bitmap = await createImageBitmap(file);
  let side = 1000;
  for (;;) {
    const scale = Math.min(1, side / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    for (const quality of [0.8, 0.65, 0.5]) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= LIMITS.photoChars) return url;
    }
    side = Math.round(side * 0.75);
    if (side < 300) throw new Error('too big');
  }
}
