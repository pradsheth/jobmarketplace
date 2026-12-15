// Our story: the employer tells job seekers who they are. Start from a few lines (typed or spoken), a short chat, or
// their website, get a draft written, then edit anything. A live preview shows exactly what job seekers see.
import { $, escape, toast } from '../shared/ui.js';
import { api } from './employer-kit.js';
import { bindTalk, canTalk } from '../shared/voice.js';
import { storyCard, storyPage } from '../shared/story-view.js';
import { CHAT_QUESTIONS, LIMITS, PERKS, REPLIES, VIBES, draftStory, emptyStory, hasStory, storySteps } from '../../shared/story.js';

const EXAMPLE = "We're a family-run place on Main Street. My parents opened it in 1987 and I took over. It's busy in the mornings, with a small team and friendly regulars. We give free staff meals and flexible shifts, and we train you.";
let state = null;

/** Mounts the page into `root`. ctx: { account, onChange(story) }. */
export async function mountStory(root, ctx) {
  state = { root, ctx, story: emptyStory(), saved: emptyStory(), mode: 'loading', way: 'talk', notes: '', chat: [], step: 0, website: ctx.account.profile.website || '', view: 'edit', editing: false, busy: false, error: '', note: null, stops: [] };
  paint();
  try {
    const { story } = await api('GET', '/api/story');
    state.story = structuredClone(story);
    state.saved = story;
    state.mode = hasStory(story) ? 'edit' : 'start';
  } catch (error) { toast(error.message); state.mode = 'start'; }
  paint();
}
export function unmountStory() { state?.stops.forEach(stop => stop()); state = null; }

const head = (title, sub) => `<div class="page-heading"><div class="eyebrow"><span class="sun" aria-hidden="true"></span>YOUR STORY</div><h1>${title}</h1><p>${sub}</p></div>`;
// A saved story shows read-only with an Edit button; the fields open only after Edit (or while writing a first story).
const isEditing = () => state.editing || !hasStory(state.saved);
const dirty = () => JSON.stringify(state.story) !== JSON.stringify(state.saved);

function paint() {
  if (!state) return;
  state.stops.forEach(stop => stop());
  state.stops = [];
  const { root, mode } = state;
  if (mode === 'loading') root.innerHTML = head('Our <em>story.</em>', 'Loading…');
  else if (mode === 'start') { root.innerHTML = startHtml(); bindStart(); }
  else if (isEditing()) { root.innerHTML = editHtml(); bindEdit(); }
  else { root.innerHTML = readHtml(); $('#edit-story').addEventListener('click', () => { state.editing = true; paint(); window.scrollTo(0, 0); }); }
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
      state.mode = 'edit';
      state.editing = true;
    } catch (error) {
      // The server is unreachable: the same plain-rules writer runs in the browser, so the owner is never stuck.
      if (/Failed to fetch|NetworkError/i.test(error.message)) {
        const draft = draftStory(notes, state.ctx.account.profile);
        const { found, ...story } = draft;
        state.story = { ...emptyStory(), ...story, photos: state.story.photos };
        state.note = { found, ai: false, siteNote: '' };
        state.mode = 'edit';
        state.editing = true;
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

/* ---------- edit ---------- */
const field = (key, label, { rows = 0, max, hint = '', placeholder = '' } = {}) => `<label class="sty-field"><b>${escape(label)} <span data-count="${key}">${(state.story[key] || '').length}/${max}</span></b>${rows
  ? `<textarea data-key="${key}" rows="${rows}" maxlength="${max}" placeholder="${escape(placeholder)}">${escape(state.story[key])}</textarea>` : `<input data-key="${key}" maxlength="${max}" placeholder="${escape(placeholder)}" value="${escape(state.story[key])}">`}${hint ? `<small>${escape(hint)}</small>` : ''}</label>`;
const chipPicker = (name, options, picked, max) => `<div class="chip-row" role="group" data-slot="${name}">${chipsInner(name, options, picked, max)}</div>`;
const chipsInner = (name, options, picked, max) => `${[...new Set([...options, ...picked])].map(option => {
  const on = picked.includes(option);
  return `<button type="button" class="chip${on ? ' on' : ''}" data-pick="${name}" data-value="${escape(option)}" aria-pressed="${on}"${!on && picked.length >= max ? ' disabled' : ''}>${on ? '✓ ' : ''}${escape(option)}</button>`;
}).join('')}`;
const ALL = { vibes: VIBES, perks: PERKS };
const replyInner = story => `${REPLIES.map(([id, label]) => `<button type="button" class="chip${story.reply === id ? ' on' : ''}" data-reply="${id}" aria-pressed="${story.reply === id}">${story.reply === id ? '✓ ' : ''}${label}</button>`).join('')}<button type="button" class="chip${story.reply ? '' : ' on'}" data-reply="" aria-pressed="${!story.reply}">Not yet</button>`;
const photosInner = story => `${story.photos.map((photo, index) => `<div class="sty-photo"><img src="${escape(photo)}" alt="Photo ${index + 1}"><button type="button" data-remove-photo="${index}" aria-label="Remove photo ${index + 1}">×</button></div>`).join('')}${story.photos.length < LIMITS.photos ? '<label class="sty-add">+ Add photo<input type="file" id="photo" accept="image/*" multiple hidden></label>' : ''}`;
const progressInner = story => storySteps(story).map(step => `<span class="${step.done ? 'done' : ''}">${step.done ? '✓ ' : ''}${escape(step.label)}</span>`).join('');
const doneCount = story => storySteps(story).filter(step => step.done).length;

function previewHtml() {
  const employer = { businessName: state.ctx.account.profile.businessName, location: state.ctx.account.profile.location, industry: state.ctx.account.profile.industry, website: state.ctx.account.profile.website };
  const ctx = { photoSrc: index => state.story.photos[index], pageHref: '#story', jobs: [], preview: true };
  const empty = !hasStory(state.story);
  return `<h3>How job seekers see it</h3>${empty ? '<p class="st-empty">Start writing and your page appears here.</p>' : `<h4 class="st-empty">On a job</h4>${storyCard({ ...state.story, photoCount: state.story.photos.length }, employer, ctx)}<h4 class="st-empty">Your page</h4>${storyPage({ ...state.story, photoCount: state.story.photos.length }, employer, ctx)}`}`;
}

function readHtml() {
  return `${head('Our <em>story.</em>', 'What job seekers read before they apply. Small places win people with a personal touch.')}
    <div class="sty-bar sty-read-bar"><span id="save-state" aria-live="polite">✓ Saved. Job seekers can see it.</span><button type="button" class="outline edit-button" id="edit-story" aria-label="Edit your story"><span aria-hidden="true">✎</span> Edit</button></div>
    <div class="sty-readonly"><aside class="sty-preview" id="preview" aria-label="How job seekers see your story">${previewHtml()}</aside></div>`;
}

function editHtml() {
  const { story, note, view } = state;
  const steps = storySteps(story);
  const done = steps.filter(step => step.done).length;
  const noteHtml = note ? `<div class="sty-draft-note"><span aria-hidden="true">✨</span><div><b>${note.ai ? 'Your draft, written with AI.' : 'Here is your draft.'}</b><small>It only uses what you told us${note.found?.length ? ` (${escape(note.found.join(', '))})` : ''}. Change anything, add a photo, then save.${note.siteNote ? ` ${escape(note.siteNote)}` : ''}</small></div></div>` : '';
  return `${head('Our <em>story.</em>', 'What job seekers read before they apply. Small places win people with a personal touch.')}
    <div class="sty-view chip-row" role="group" aria-label="Edit or preview"><button type="button" class="chip${view === 'edit' ? ' on' : ''}" data-show="edit" aria-pressed="${view === 'edit'}">Edit</button><button type="button" class="chip${view === 'preview' ? ' on' : ''}" data-show="preview" aria-pressed="${view === 'preview'}">Preview</button></div>
    <div class="sty-layout" data-view="${view}"><div class="sty-form">${noteHtml}
      <div class="job-card"><div class="content-heading compact"><div><div class="eyebrow muted" data-slot="done">${done} OF ${steps.length} DONE</div><h2>Your story</h2></div><button type="button" class="outline" id="rewrite">✨ Write it for me</button></div><div class="sty-progress" data-slot="progress">${progressInner(story)}</div></div>
      <div class="job-card"><h3>The headline and the place</h3>
        ${field('tagline', 'One-line headline', { max: LIMITS.tagline, placeholder: 'Family-run bagel shop, serving the neighborhood since 1987' })}
        ${field('about', 'About us', { rows: 5, max: LIMITS.about, placeholder: 'Who you are, what you make or sell, and who comes in.' })}
        <b class="field-name">The feel (pick up to ${LIMITS.vibes})</b>${chipPicker('vibes', VIBES, story.vibes, LIMITS.vibes)}</div>
      <div class="job-card"><h3>A note from you</h3><p class="muted-note">In a small place, the owner is the draw. A few honest lines beat a polished paragraph.</p>
        <div class="form-grid">${field('ownerName', 'Your name', { max: LIMITS.ownerName, placeholder: 'Dana' })}${field('ownerRole', 'Your role', { max: LIMITS.ownerRole, placeholder: 'Owner' })}</div>
        ${field('ownerNote', 'Your note to job seekers', { rows: 4, max: LIMITS.ownerNote, placeholder: 'I started this place to… If you show up and care about people, you will fit right in.' })}</div>
      <div class="job-card"><h3>Working here</h3>
        ${field('workLike', 'What it is like to work here', { rows: 4, max: LIMITS.workLike, placeholder: 'A typical shift, who they will work with, what the busy hour feels like.' })}
        <b class="field-name">What you offer (pick up to ${LIMITS.perks}, or add your own)</b>${chipPicker('perks', PERKS, story.perks, LIMITS.perks)}
        <div class="sty-row"><input id="own-perk" class="own-input" maxlength="${LIMITS.perk}" placeholder="Something else you offer" aria-label="Add your own perk"><button type="button" class="outline" id="add-perk">Add</button></div>
        <b class="field-name">Our promise: nobody gets ghosted</b><div class="chip-row" role="group" aria-label="How fast you reply" data-slot="reply">${replyInner(story)}</div></div>
      <div class="job-card"><h3>Photos <span class="muted-note">(up to ${LIMITS.photos})</span></h3><p class="muted-note">Your storefront, your team, your counter. Real photos beat stock ones.</p>
        <div class="sty-photos" data-slot="photos">${photosInner(story)}</div></div>
      <div class="sty-bar"><span id="save-state" aria-live="polite">${dirty() ? 'You have unsaved changes' : hasStory(state.saved) ? '✓ Saved. Job seekers can see it.' : 'Not saved yet'}</span><div class="sty-actions"><button type="button" class="outline" id="cancel-edit">Cancel</button><button type="button" class="primary" id="save"${dirty() ? '' : ' disabled'}>${hasStory(state.saved) ? 'Save changes' : 'Save my story'}</button></div></div></div>
      <aside class="sty-preview" id="preview" aria-label="Preview">${previewHtml()}</aside></div>`;
}

function bindEdit() {
  const { root } = state;
  root.querySelectorAll('[data-key]').forEach(input => input.addEventListener('input', () => {
    state.story[input.dataset.key] = input.value;
    const count = root.querySelector(`[data-count="${input.dataset.key}"]`);
    if (count) count.textContent = `${input.value.length}/${input.maxLength}`;
    refresh();
  }));
  root.querySelectorAll('[data-show]').forEach(button => button.addEventListener('click', () => { state.view = button.dataset.show; paint(); window.scrollTo(0, 0); }));
  // Taps change only the small group they belong to. The page is never redrawn, so scroll, focus and typing are kept.
  root.onclick = event => {
    const pick = event.target.closest('[data-pick]');
    if (pick) {
      const name = pick.dataset.pick, value = pick.dataset.value, max = LIMITS[name];
      const list = state.story[name];
      if (!list.includes(value) && list.length >= max) return;
      state.story[name] = list.includes(value) ? list.filter(item => item !== value) : [...list, value];
      redraw(name, () => chipsInner(name, ALL[name], state.story[name], max), `[data-pick="${name}"][data-value="${CSS.escape(value)}"]`);
      return;
    }
    const reply = event.target.closest('[data-reply]');
    if (reply) { state.story.reply = reply.dataset.reply; redraw('reply', () => replyInner(state.story), `[data-reply="${reply.dataset.reply}"]`); return; }
    const remove = event.target.closest('[data-remove-photo]');
    if (remove) { state.story.photos = state.story.photos.filter((_, index) => index !== Number(remove.dataset.removePhoto)); redraw('photos', () => photosInner(state.story), '.sty-add, .sty-photo button'); }
  };
  const addPerk = () => {
    const input = $('#own-perk');
    const value = input.value.trim().replace(/\s+/g, ' ');
    if (!value) { input.focus(); return; }
    if (state.story.perks.length >= LIMITS.perks) { toast(`You can pick up to ${LIMITS.perks}. Remove one to add another.`); return; }
    if (!state.story.perks.includes(value)) state.story.perks = [...state.story.perks, value];
    input.value = '';
    redraw('perks', () => chipsInner('perks', PERKS, state.story.perks, LIMITS.perks));
    input.focus();
  };
  $('#add-perk').addEventListener('click', addPerk);
  $('#own-perk').addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); addPerk(); } });
  root.onchange = async event => {
    if (event.target.id !== 'photo') return;
    for (const file of [...event.target.files].slice(0, LIMITS.photos - state.story.photos.length)) {
      try { state.story.photos = [...state.story.photos, await shrink(file)]; } catch { toast('That photo could not be used. Try a JPG or PNG.'); }
    }
    redraw('photos', () => photosInner(state.story));
  };
  $('#rewrite').addEventListener('click', () => { state.mode = 'start'; state.error = ''; paint(); window.scrollTo(0, 0); });
  $('#save').addEventListener('click', save);
  $('#cancel-edit').addEventListener('click', () => {
    if (dirty() && !confirm('Discard your changes?')) return;
    state.story = structuredClone(state.saved);
    state.note = null;
    state.editing = false;
    if (!hasStory(state.saved)) state.mode = 'start';
    paint();
    window.scrollTo(0, 0);
  });
}

// Keeps the preview and the save line current while typing, without redrawing the form (which would lose the cursor).
function refresh() {
  const preview = $('#preview');
  const top = preview.scrollTop;
  preview.innerHTML = previewHtml();
  preview.scrollTop = top;
  const saveButton = $('#save');
  if (saveButton) saveButton.disabled = !dirty();
  $('#save-state').textContent = dirty() ? 'You have unsaved changes' : hasStory(state.saved) ? '✓ Saved. Job seekers can see it.' : 'Not saved yet';
  const progress = $('[data-slot=progress]');
  if (progress) { progress.innerHTML = progressInner(state.story); $('[data-slot=done]').textContent = `${doneCount(state.story)} OF ${storySteps().length} DONE`; }
}

// Redraws one small group (the perk chips, the photos...) and keeps keyboard focus on the same control.
function redraw(slot, html, focus) {
  const box = state.root.querySelector(`[data-slot="${slot}"]`);
  box.innerHTML = html();
  if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
  refresh();
}

async function save() {
  const button = $('#save');
  button.disabled = true;
  try {
    const { story } = await api('PUT', '/api/story', { story: state.story });
    state.story = structuredClone(story);
    state.saved = story;
    state.note = null;
    $('.sty-draft-note')?.remove();
    state.ctx.onChange?.(story);
    state.editing = false;
    paint();
    window.scrollTo(0, 0);
    toast('Story saved. Job seekers can see it now.');
    return;
  } catch (error) { toast(error.message); }
  button.disabled = false;
  refresh();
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
