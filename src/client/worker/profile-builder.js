// The worker's profile builder: a story-style progress bar, a score ring with levels, perks that
// unlock as sections are finished, and one section at a time. Answers are saved to the account
// (PUT /api/auth/job-profile) a moment after each change.
import { AGES, BLOCKS, EDUCATION, CERTS, DAYS, FAR_IF, FAR_MAX, FAR_MIN, HOURS, LEVELS, NEAR_MAX, NEAR_MIN, PAY_FLOORS, PERKS, ROLES, SECTIONS, TRANSPORT, emptyJobProfile, levelFor, nextSection, readyToApply, score, validateJobProfile } from '../../shared/job-profile.js';
import { escape, toast } from '../shared/ui.js';

let root;
let account;
let onSaved = () => {};
let draft = null;
let draftOwner = null;
let step = 0;
let saveTimer;
let saveState = 'idle';
let celebratedReady = false;
let celebratedTop = false;
let shownScore = 0;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const accountProfile = () => account?.profile || {};

export function mountProfileBuilder(element, user, saved) {
  root = element;
  account = user;
  onSaved = saved || onSaved;
  if (draftOwner !== user.id) {
    draft = { ...emptyJobProfile(), ...(user.jobProfile || {}) };
    draftOwner = user.id;
    celebratedReady = readyToApply(draft, accountProfile());
    celebratedTop = score(draft, accountProfile()) >= 85;
    const next = nextSection(draft, accountProfile());
    step = next ? SECTIONS.indexOf(next) : 0;
    shownScore = score(draft, accountProfile());
  }
  if (!root.dataset.bound) { root.dataset.bound = '1'; bind(); }
  draw();
}

const chips = (options, selected, field, multi) => `<div class="jp-chips" role="${multi ? 'group' : 'radiogroup'}">${options.map(([id, label]) => {
  const on = multi ? selected.includes(id) : selected === id;
  return `<button type="button" class="jp-chip${on ? ' on' : ''}" data-field="${field}" data-value="${id}" aria-pressed="${on}">${escape(label)}</button>`;
}).join('')}</div>`;

const percent = (value, min, max) => ((value - min) / (max - min)) * 100;
const nearValue = () => draft.near ?? 10;

function stepBody(section) {
  const p = draft;
  switch (section.id) {
    case 'basics': {
      const a = accountProfile();
      return `<ul class="jp-checks"><li class="${a.fullName ? 'ok' : ''}">Name: ${escape(a.fullName || 'not added yet')}</li><li class="${a.phone ? 'ok' : ''}">Phone: ${escape(a.phone || 'not added yet')}</li></ul><p class="jp-hint">These come from <a href="#your-details" data-jump="your-details">Your details</a> below. Update them there.</p>`;
    }
    case 'location':
      return `<p class="jp-hint">Home area: <strong>${escape(accountProfile().location || 'not set')}</strong>. Change it in <a href="#your-details" data-jump="your-details">Your details</a>.</p>
        <label class="jp-label" for="jp-near">Everyday distance</label>
        <div class="jp-slider"><output class="jp-bubble" id="jp-near-out" style="left:${percent(nearValue(), NEAR_MIN, NEAR_MAX)}%">${nearValue()} mi</output><input id="jp-near" data-range="near" type="range" min="${NEAR_MIN}" max="${NEAR_MAX}" value="${nearValue()}" style="--v:${percent(nearValue(), NEAR_MIN, NEAR_MAX)}%"></div>
        <div class="jp-ticks"><span>1</span><span>10</span><span>25 mi</span></div>
        <button type="button" class="jp-switch" data-toggle="farOn" role="switch" aria-checked="${p.farOn}"><span><b>Open to going farther? ✈️</b><small>Past 25 miles for the right job</small></span><i class="jp-tog${p.farOn ? ' on' : ''}"></i></button>
        <div class="jp-reveal${p.farOn ? ' open' : ''}">
          <label class="jp-label" for="jp-max">Most you will travel</label>
          <div class="jp-slider"><output class="jp-bubble" id="jp-max-out" style="left:${p.anyDistance ? 100 : percent(p.maxMiles, FAR_MIN, FAR_MAX)}%">${p.anyDistance ? 'Anywhere' : `${p.maxMiles} mi`}</output><input id="jp-max" data-range="maxMiles" type="range" min="${FAR_MIN}" max="${FAR_MAX}" step="5" value="${p.maxMiles}" ${p.anyDistance ? 'disabled' : ''} style="--v:${p.anyDistance ? 100 : percent(p.maxMiles, FAR_MIN, FAR_MAX)}%"></div>
          <div class="jp-ticks"><span>25</span><span>60</span><span>100 mi</span></div>
          <div class="jp-chips"><button type="button" class="jp-chip${p.anyDistance ? ' on' : ''}" data-toggle="anyDistance" aria-pressed="${p.anyDistance}">Any distance 🌎</button></div>
          <label class="jp-label">I will go farther if…</label>${chips(FAR_IF, p.farIf, 'farIf', true)}
          <p class="jp-hint">Employers see your everyday distance, your most, and these conditions. They never see your home address, only the distance.</p>
        </div>`;
    case 'availability':
      return `<div class="jp-quick">${[['week', 'Weekdays'], ['weekend', 'Weekends'], ['evening', 'Evenings'], ['all', 'Open all week'], ['clear', 'Clear']].map(([id, label]) => `<button type="button" class="jp-chip" data-quick="${id}">${label}</button>`).join('')}</div>
        <div class="jp-grid" role="group" aria-label="Weekly availability"><span></span>${BLOCKS.map(([, short]) => `<span class="jp-col">${short}</span>`).join('')}${DAYS.map(day => `<span class="jp-day">${day}</span>${BLOCKS.map(([block, short]) => {
          const on = p.availability.includes(`${day}.${block}`);
          return `<button type="button" class="jp-cell${on ? ' on' : ''}" data-cell="${day}.${block}" aria-pressed="${on}" aria-label="${day} ${block}"></button>`;
        }).join('')}`).join('')}</div>
        <label class="jp-label">Hours a week</label>${chips(HOURS, p.hoursPerWeek, 'hoursPerWeek')}<p class="jp-hint">Tap cells or use a shortcut. Pick at least 3.</p>`;
    case 'eligibility':
      return `<label class="jp-label">Age</label>${chips(AGES, p.age, 'age')}<label class="jp-label">In school?</label>${chips(EDUCATION, p.education, 'education')}<label class="jp-label">Allowed to work in the U.S.?</label>${chips([['yes', 'Yes'], ['no', 'No']], p.workAuth, 'workAuth')}<p class="jp-hint">Age is only used to match legal minimums and hour limits. We never ask for your SSN or ID here. Employers ask after an offer.</p>`;
    case 'roles': return chips(ROLES, p.roles, 'roles', true);
    case 'experience': return chips(LEVELS, p.level, 'level');
    case 'start': return `<label class="jp-label" for="jp-start">Earliest start date</label><input id="jp-start" class="jp-input" type="date" data-input="startDate" value="${escape(p.startDate)}"><label class="jp-label">Lowest hourly pay</label>${chips(PAY_FLOORS, p.payFloor, 'payFloor')}`;
    case 'certs': return chips(CERTS, p.certs, 'certs', true);
    case 'ride': return chips(TRANSPORT, p.transport, 'transport');
    case 'reference': return `<label class="jp-label" for="jp-ref">Past manager or reference</label><input id="jp-ref" class="jp-input" type="text" maxlength="160" data-input="reference" placeholder="Name and phone. Shared only after you apply." value="${escape(p.reference)}">`;
    default: return '';
  }
}

function draw() {
  const a = accountProfile();
  const points = score(draft, a);
  const { level, name } = levelFor(points);
  const next = nextSection(draft, a);
  const section = SECTIONS[step];
  root.innerHTML = `<div class="jp">
    <div class="jp-card jp-hero"><div class="jp-hero-row">
      <div class="jp-ring" id="jp-ring" style="--p:${shownScore}" role="img" aria-label="Profile strength ${points} out of 100"><div><span id="jp-score">${shownScore}</span><small>/100</small></div></div>
      <div><div class="jp-level">${level}</div><div class="jp-title">${name}</div><div class="jp-next">${next ? `Next: ${escape(next.label)} +${next.weight}. ${escape(next.tip)}` : 'Maxed out. Employers see you first.'}</div></div></div>
      <div class="jp-perks">${PERKS.map(perk => { const on = perk.unlocked(draft, a); return `<span class="jp-perk${on ? ' on' : ''}">${on ? '' : '🔒 '}${perk.label}</span>`; }).join('')}</div>
      <div class="jp-save" aria-live="polite">${{ idle: '', saving: 'Saving…', saved: 'Saved to your account', error: 'Could not save. Check your connection.' }[saveState]}</div>
    </div>
    <div class="jp-main">
      <div class="jp-story" role="tablist" aria-label="Profile sections">${SECTIONS.map((s, i) => `<button type="button" role="tab" aria-selected="${i === step}" aria-label="${escape(s.label)}${s.done(draft, a) ? ', done' : ''}" class="${s.done(draft, a) ? 'done' : ''}${i === step ? ' cur' : ''}" data-step="${i}"></button>`).join('')}</div>
      <div class="jp-card jp-panel"><div class="jp-emoji" aria-hidden="true">${section.emoji}</div><h2>${escape(section.title)} <span class="jp-weight">${section.weight} pts${section.required ? '' : ', optional'}</span></h2><p class="jp-tip">${escape(section.tip)}</p>${stepBody(section)}
        <div class="jp-actions"><button type="button" class="outline" data-nav="back" ${step === 0 ? 'disabled' : ''}>Back</button><button type="button" class="primary" data-nav="next">${step === SECTIONS.length - 1 ? 'Find jobs' : 'Continue'}</button></div></div>
    </div></div>`;
  animateScore(points);
  celebrate(points);
}

function animateScore(points) {
  const from = shownScore;
  shownScore = points;
  if (reducedMotion() || from === points) { setScore(points); return; }
  const start = performance.now();
  const tick = now => {
    const k = Math.min(1, (now - start) / 600);
    setScore(Math.round(from + (points - from) * k));
    if (k < 1) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
function setScore(value) {
  const ring = root.querySelector('#jp-ring');
  if (!ring) return;
  ring.style.setProperty('--p', value);
  root.querySelector('#jp-score').textContent = value;
}

function celebrate(points) {
  const a = accountProfile();
  if (!celebratedReady && readyToApply(draft, a)) { celebratedReady = true; confetti(); toast('Ready to apply in one tap 🎉'); }
  if (!celebratedTop && points >= 85) { celebratedTop = true; confetti(); toast('Level 4: Hire-ready ⚡'); }
}

function confetti() {
  if (reducedMotion()) return;
  const canvas = document.createElement('canvas');
  canvas.className = 'jp-confetti';
  canvas.width = innerWidth; canvas.height = innerHeight;
  document.body.append(canvas);
  const context = canvas.getContext('2d');
  const colors = ['#FF6B4A', '#C6F432', '#8B7CFF', '#FFB199', '#0E3B43'];
  const pieces = Array.from({ length: 120 }, () => ({ x: innerWidth / 2, y: innerHeight * 0.35, vx: (Math.random() - 0.5) * 14, vy: Math.random() * -12 - 3, size: Math.random() * 7 + 4, color: colors[Math.floor(Math.random() * colors.length)], spin: Math.random() * 6 }));
  let frames = 0;
  const tick = () => {
    context.clearRect(0, 0, canvas.width, canvas.height);
    for (const piece of pieces) {
      piece.vy += 0.35; piece.x += piece.vx; piece.y += piece.vy; piece.spin += 0.2;
      context.save(); context.translate(piece.x, piece.y); context.rotate(piece.spin); context.fillStyle = piece.color; context.fillRect(-piece.size / 2, -piece.size / 4, piece.size, piece.size / 2); context.restore();
    }
    if (++frames < 110) requestAnimationFrame(tick); else canvas.remove();
  };
  tick();
}

function change(mutator) {
  mutator(draft);
  schedule();
}

function schedule() {
  saveState = 'saving';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 500);
}

async function save() {
  const { jobProfile, error } = validateJobProfile(draft);
  if (error) { saveState = 'error'; toast(error); refreshSaveLine(); return; }
  try {
    const response = await fetch('/api/auth/job-profile', { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ jobProfile }) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Could not save your profile.');
    saveState = 'saved';
    account = { ...account, jobProfile: data.user.jobProfile };
    onSaved(data.user.jobProfile);
  } catch (error_) {
    saveState = 'error';
    toast(error_.message);
  }
  refreshSaveLine();
}

function refreshSaveLine() {
  const line = root?.querySelector('.jp-save');
  if (line) line.textContent = { idle: '', saving: 'Saving…', saved: 'Saved to your account', error: 'Could not save. Check your connection.' }[saveState];
}

const toggleIn = (list, value) => (list.includes(value) ? list.filter(item => item !== value) : [...list, value]);

function bind() {
  root.addEventListener('click', event => {
    const target = event.target.closest('button, a[data-jump]');
    if (!target) return;
    if (target.dataset.jump) { event.preventDefault(); document.getElementById(target.dataset.jump)?.scrollIntoView({ behavior: 'smooth' }); return; }
    if (target.dataset.step != null) { step = Number(target.dataset.step); draw(); return; }
    if (target.dataset.nav === 'back') { step = Math.max(0, step - 1); draw(); return; }
    if (target.dataset.nav === 'next') {
      if (step === SECTIONS.length - 1) { location.hash = 'discover'; return; }
      step += 1; draw(); return;
    }
    if (target.dataset.cell) { change(p => { p.availability = toggleIn(p.availability, target.dataset.cell); }); draw(); return; }
    if (target.dataset.quick) {
      const quick = target.dataset.quick;
      change(p => {
        if (quick === 'clear') { p.availability = []; return; }
        const picked = new Set(p.availability);
        DAYS.forEach((day, index) => BLOCKS.forEach(([block]) => {
          const match = quick === 'all' || (quick === 'week' && index < 5 && block !== 'overnight') || (quick === 'weekend' && index >= 5 && block !== 'overnight') || (quick === 'evening' && block === 'evening');
          if (match) picked.add(`${day}.${block}`);
        }));
        p.availability = [...picked];
      });
      draw(); return;
    }
    if (target.dataset.toggle) { change(p => { p[target.dataset.toggle] = !p[target.dataset.toggle]; if (target.dataset.toggle === 'farOn' && p.farOn && p.near == null) p.near = 10; }); draw(); return; }
    if (target.dataset.field) {
      const { field, value } = target.dataset;
      change(p => { p[field] = Array.isArray(p[field]) ? toggleIn(p[field], value) : (p[field] === value ? '' : value); });
      draw();
    }
  });
  root.addEventListener('input', event => {
    const input = event.target;
    if (input.dataset.range) {
      const field = input.dataset.range;
      const value = Number(input.value);
      const isNear = field === 'near';
      const [min, max] = isNear ? [NEAR_MIN, NEAR_MAX] : [FAR_MIN, FAR_MAX];
      const share = percent(value, min, max);
      input.style.setProperty('--v', `${share}%`);
      const bubble = root.querySelector(isNear ? '#jp-near-out' : '#jp-max-out');
      bubble.style.left = `${share}%`;
      bubble.textContent = `${value} mi`;
      change(p => { p[field] = value; });
      refreshMeterOnly();
      return;
    }
    if (input.dataset.input) { change(p => { p[input.dataset.input] = input.value; }); refreshMeterOnly(); }
  });
}

// Updates the score without redrawing, so a slider or text box keeps focus while it changes.
function refreshMeterOnly() {
  const points = score(draft, accountProfile());
  animateScore(points);
  const { level, name } = levelFor(points);
  root.querySelector('.jp-level').textContent = level;
  root.querySelector('.jp-title').textContent = name;
  const next = nextSection(draft, accountProfile());
  root.querySelector('.jp-next').textContent = next ? `Next: ${next.label} +${next.weight}. ${next.tip}` : 'Maxed out. Employers see you first.';
  root.querySelectorAll('.jp-story button').forEach((button, index) => button.classList.toggle('done', SECTIONS[index].done(draft, accountProfile())));
  root.querySelectorAll('.jp-perk').forEach((element, index) => {
    const on = PERKS[index].unlocked(draft, accountProfile());
    element.classList.toggle('on', on);
    element.textContent = `${on ? '' : '🔒 '}${PERKS[index].label}`;
  });
  refreshSaveLine();
  celebrate(points);
}
