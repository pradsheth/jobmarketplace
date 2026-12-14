// One listing's hiring pipeline: counts, ranked candidates, interview times, messaging, hire or decline,
// and pausing or closing the listing. Ranking comes from the server (see hiring.js); this file only draws it.
import { WEIGHTS, EXPERIENCE, MINOR_HOURS_NOTE, shiftSummary } from '../../shared/hiring.js';
import { LEVELS, EDUCATION } from '../../shared/job-profile.js';
import { api, attempt, escape, nowSlot, seg, setRow, sheet, slotText, toast, toggle } from './employer-kit.js';

let root = null;
let ctx = null;
let listing = null;
let data = null;
let tab = 'best';
let showMisses = false;
let filters = { fresher: false, experienced: false, students: false };

const LEVEL_NAME = Object.fromEntries(LEVELS.map(([id, label]) => [id, label.replace(/^\p{Extended_Pictographic}\s*/u, '')]));
const EDU_NAME = Object.fromEntries(EDUCATION.map(([id, label]) => [id, label.replace(/^\p{Extended_Pictographic}\s*/u, '')]));
const PART_NAMES = { shifts: 'Shifts', distance: 'Distance', questions: 'Your questions', experience: 'Experience', readiness: 'Profile readiness' };
const STAGE_TAG = { interested: ['Interested', 'gray'], invited: ['Invited', 'gray'], applied: ['Applied', 'violet'], interview: ['Interview set', 'violet'], hired: ['Hired', ''], declined: ['Declined', 'gray'] };
const ACTIVE = ['interested', 'invited', 'applied', 'interview'];

/** Opens a listing's pipeline. ctx: { listing(), account, reload(), refreshSummary(), edit(listing) } */
export async function mountPipeline(element, context) {
  root = element;
  ctx = context;
  listing = ctx.listing();
  tab = 'best';
  showMisses = false;
  filters = { fresher: false, experienced: false, students: false };
  if (!root.dataset.bound) { root.dataset.bound = '1'; bind(); }
  if (!listing) { root.innerHTML = '<div class="empty-state"><h3>Listing not found</h3><p>It may have been deleted.</p><a class="outline button-link" href="#listings/open">Back to listings</a></div>'; return; }
  data = null;
  draw();
  await refresh();
}

async function refresh() {
  const result = await attempt(() => api('GET', `/api/listings/${listing.id}/pipeline`));
  if (!result) return;
  data = result;
  listing = ctx.listing() || listing;
  draw();
}

const fit = () => (data?.candidates || []).filter(c => c.fit);
const lists = () => {
  const c = fit();
  const active = c.filter(x => ACTIVE.includes(x.stage));
  return {
    best: active, interested: c.filter(x => ['interested', 'invited'].includes(x.stage)), applied: c.filter(x => ['applied', 'interview'].includes(x.stage)),
    ready: active.filter(x => x.ready), interviews: c.filter(x => x.stage === 'interview'), hired: (data?.candidates || []).filter(x => x.stage === 'hired')
  };
};

function reasonChips(c) {
  return c.reasons.filter(r => r.question || ['Shifts fit', 'Some shifts fit', 'Shifts do not overlap', 'Too far', 'No experience yet'].includes(r.text) || /mi/.test(r.text)).slice(0, 5)
    .map(r => `<span class="why ${r.ok === true ? 'y' : r.ok === false ? 'n' : 'm'}">${r.ok === true ? '✓' : r.ok === false ? '✕' : '~'} ${escape(r.text)}</span>`).join('');
}

function candidateRow(c) {
  const [label, tone] = STAGE_TAG[c.stage];
  const done = ['hired', 'declined'].includes(c.stage);
  const schooling = c.profile.education && c.profile.education !== 'other' ? `<span class="tag gray">${EDU_NAME[c.profile.education]}${c.profile.age === '16-17' ? ' · 16-17' : ''}</span>` : '';
  return `<div class="cand" data-act="open" data-id="${escape(c.id)}" tabindex="0" role="button" aria-label="Open ${escape(c.name)}"><div class="ring" style="--s:${c.score}"><span>${c.score}</span></div>
    <div class="cand-main"><b>${escape(c.name)}</b>${c.unread ? '<span class="tag orange">New message</span>' : ''}<small>${c.profile.level === 'first-job' ? 'First job' : `${escape(LEVEL_NAME[c.profile.level] || 'Experience not set')} experience`}${c.miles != null ? ` · ${c.miles} mi` : ''}</small>
    <div><span class="tag ${tone}">${label}</span>${c.ready ? '<span class="tag">Ready now</span>' : ''}${c.profile.level === 'first-job' ? '<span class="tag orange">Fresher</span>' : ''}${schooling}${c.travels ? '<span class="tag orange">✈ Will travel</span>' : ''}</div><div class="whys">${reasonChips(c)}</div></div>
    <div class="cand-actions" data-stop>${done ? '' : `<button class="outline" data-act="open" data-id="${escape(c.id)}" data-focus="message">Message</button>${c.stage === 'interested' ? `<button class="small-primary" data-act="invite" data-id="${escape(c.id)}">Invite</button>` : `<button class="small-primary" data-act="decide" data-id="${escape(c.id)}" data-action="hire">Hire</button>`}`}</div></div>`;
}

function slotsCard() {
  const slots = listing.slots || [];
  const booked = new Set(data?.bookedSlots || []);
  return `<div class="card"><h3>Interview times</h3><p>Add times you can talk. Workers pick one, or you schedule it for them.</p>
    ${slots.length ? `<ul class="slot-list">${slots.map(slot => `<li class="${slot < nowSlot() ? 'past' : ''}"><span>${escape(slotText(slot))}</span>${booked.has(slot) ? '<span class="tag violet">Booked</span>' : `<button class="x" data-act="removeSlot" data-slot="${escape(slot)}" aria-label="Remove ${escape(slotText(slot))}">×</button>`}</li>`).join('')}</ul>` : '<p class="reminder">No times yet. Add a few so candidates can book without back-and-forth.</p>'}
    <div class="row-actions"><input type="datetime-local" id="new-slot" min="${nowSlot()}"><button class="outline" data-act="addSlot">Add time</button></div></div>`;
}

function prefsCard() {
  const h = listing.hiring;
  return `<div class="card"><h3>Ranking is based on you</h3><p>Change a preference and the list re-ranks.</p>
    <label class="field-label">Experience</label>${seg('pref', 'experience', EXPERIENCE, h.experience)}
    ${setRow('High school students', '', toggle('prefflip', 'highSchool', h.highSchool, 'High school students'))}
    ${h.highSchool ? `<p class="hint">${escape(MINOR_HOURS_NOTE)}</p>` : ''}
    ${setRow('College students and grads', '', toggle('prefflip', 'college', h.college, 'College students and grads'))}
    ${setRow('Include travelers', `Beyond ${h.radius} mi if they said yes`, toggle('prefflip', 'travelers', h.travelers, 'Include travelers'))}
    <p class="small-note"><b>Must have:</b> ${escape(h.questions.filter(q => q.must).map(q => q.text.replace(/\?$/, '')).join(', ') || 'none')}</p>
    <p class="small-note"><button class="text-button" data-act="edit">Change questions and shifts →</button></p></div>`;
}

function draw() {
  const l = listing;
  const counts = data?.counts || { interested: 0, applied: 0, ready: 0, interviews: 0, hired: 0, doesNotFit: 0, waiting: 0 };
  const lis = lists();
  let rows = lis[tab] || lis.best;
  if (filters.fresher) rows = rows.filter(c => c.profile.level === 'first-job');
  if (filters.experienced) rows = rows.filter(c => c.profile.level !== 'first-job');
  if (filters.students) rows = rows.filter(c => ['high-school', 'college'].includes(c.profile.education));
  const misses = (data?.candidates || []).filter(c => !c.fit && ACTIVE.includes(c.stage));
  const hiredCount = (data?.candidates || []).filter(c => c.stage === 'hired').length;
  const uninvited = lis.interested.filter(c => c.stage === 'interested').slice(0, 5);
  const heard = (data?.candidates || []).filter(c => ['applied', 'interview', 'hired', 'declined'].includes(c.stage) || (c.stage === 'invited'));
  const answered = heard.filter(c => ['interview', 'hired', 'declined'].includes(c.stage)).length;
  const tile = (id, count, label, hot) => `<button class="funnel-tile${tab === id ? ' on' : ''}${hot ? ' hot' : ''}" data-act="tab" data-id="${id}"><b>${count}</b><small>${label}</small></button>`;
  const titles = { best: 'Best matches', interested: 'Interested', applied: 'Applied', ready: 'Ready to start now', interviews: 'Interviews', hired: 'Hired' };
  const open = l.status === 'live';
  const matchCount = ctx.matchCount?.() || 0;
  root.innerHTML = `<div class="back-row"><a class="text-button" href="#listings/open">← Listings</a></div>
    <div class="pipe-head"><div><span class="source-tag ${l.status === 'live' ? 'posted' : l.status === 'paused' ? 'web' : 'saved'}">${{ live: 'Live', paused: 'Paused', closed: 'Closed', draft: 'Draft' }[l.status]}</span><h1>${escape(l.title)}</h1><p>${escape(l.details || 'No pay listed')} · ${l.openings} opening${l.openings === 1 ? '' : 's'} · hired ${hiredCount} of ${l.openings}</p></div>
    <div class="pipe-actions">${l.status === 'live' ? '<button class="outline" data-act="pause">Pause</button><button class="outline" data-act="close">Close</button>' : l.status === 'paused' ? '<button class="small-primary" data-act="resume">Resume</button><button class="outline" data-act="close">Close</button>' : '<button class="small-primary" data-act="resume">Reopen</button>'}<button class="outline" data-act="edit">Edit</button></div></div>
    ${l.status === 'paused' ? '<div class="banner">⏸ Paused. Workers cannot see or apply to this listing. Your pipeline and messages stay as they are.</div>' : ''}
    ${l.status === 'closed' ? '<div class="banner">🔒 Closed. This listing is off the job board and stays here for your records. You can still message candidates.</div>' : ''}
    ${open ? `<div class="banner accent"><span>🔎</span><div><b>Matching candidates</b><small>See job seekers who fit this listing, even if they have not applied.</small></div><a class="small-primary" href="#matches/${escape(l.id)}">${matchCount ? `View ${matchCount} to invite` : 'View matches'}</a></div>` : ''}
    ${uninvited.length && open ? `<div class="banner accent"><span>⚡</span><div><b>${uninvited.length} strong match${uninvited.length === 1 ? '' : 'es'} haven't applied</b><small>Invite them to apply with one tap.</small></div><button class="small-primary" data-act="inviteTop">Invite top ${uninvited.length}</button></div>` : ''}
    <div class="funnel">${tile('interested', counts.interested, 'Interested')}${tile('applied', counts.applied, 'Applied')}${tile('ready', counts.ready, 'Ready to start now', true)}${tile('interviews', counts.interviews, 'Interviews')}${tile('hired', `${hiredCount}/${l.openings}`, 'Hired')}</div>
    <div class="pipe-layout"><aside>${prefsCard()}${slotsCard()}<div class="card"><h3>Closing the loop</h3><p>${answered} of ${heard.length} candidates have an answer.</p><div class="progress"><i style="width:${heard.length ? Math.round(answered / heard.length * 100) : 0}%"></i></div></div></aside>
    <div><div class="card"><div class="list-head"><h3>${titles[tab]}</h3><div class="chip-row">${[['fresher', 'Fresher'], ['experienced', 'Experienced'], ['students', 'Students']].map(([id, label]) => `<button class="chip${filters[id] ? ' on' : ''}" data-act="filter" data-id="${id}" aria-pressed="${filters[id]}">${label}</button>`).join('')}${tab !== 'best' ? '<button class="chip" data-act="tab" data-id="best">All</button>' : ''}</div></div>
    ${data ? (rows.map(candidateRow).join('') || `<div class="empty-state compact-empty"><h3>Nobody here yet</h3><p>${l.status === 'live' ? 'Workers who like this listing show up here as soon as they tap Interested or Apply.' : 'Resume the listing to get new candidates.'}</p></div>`) : '<div class="empty-state compact-empty"><h3>Loading…</h3></div>'}</div>
    ${misses.length && tab === 'best' ? `<div class="card"><button class="misses-toggle" data-act="misses"><b>Doesn't meet a must-have (${misses.length})</b><small>${showMisses ? 'Hide' : 'Show'}</small></button>${showMisses ? misses.map(c => `<div class="cand dim" data-act="open" data-id="${escape(c.id)}" tabindex="0" role="button"><div class="ring" style="--s:${c.score}"><span>${c.score}</span></div><div class="cand-main"><b>${escape(c.name)}</b><small>${escape(c.failed.join(', '))}</small></div></div>`).join('') : ''}</div>` : ''}</div></div>`;
}

/* ---------- candidate sheet ---------- */
export async function openCandidate(id, focus) {
  const result = await attempt(() => api('GET', `/api/applications/${id}`));
  if (!result) return;
  const c = result.application;
  const done = ['hired', 'declined'].includes(c.stage);
  const p = c.profile;
  const answers = listing.hiring.questions.map(q => {
    const reason = c.reasons.find(r => r.question === q.key);
    return `<div class="answer"><span>${escape(q.text)}${q.must ? ' <span class="tag orange">Must</span>' : ''}</span><b class="${reason ? (reason.ok ? 'y' : 'n') : 'm'}">${reason ? (reason.ok ? 'Yes' : 'No') : 'Not asked yet'}</b></div>`;
  }).join('');
  const parts = Object.entries(WEIGHTS).map(([key, max]) => `<div class="part"><span>${PART_NAMES[key]}</span><div class="progress"><i style="width:${Math.round(c.parts[key] / max * 100)}%"></i></div><b>${Math.round(c.parts[key])}/${max}</b></div>`).join('');
  const times = (c.openSlots || []).filter(slot => slot !== c.interview?.slot);
  sheet.open(`<div class="sheet-head"><div class="avatar big">${escape(c.name[0])}</div><div><h2>${escape(c.name)}</h2><small>${p.level === 'first-job' ? 'First job' : `${escape(LEVEL_NAME[p.level] || '')} experience`} · ${escape(EDU_NAME[p.education] || 'School not set')}${p.age ? ` · ${escape(p.age.replace('-plus', '+'))}` : ''}</small></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    ${p.age === '16-17' ? `<p class="hint">${escape(MINOR_HOURS_NOTE)}</p>` : ''}
    <div class="card flat"><div class="score-line"><div class="ring" style="--s:${c.score}"><span>${c.score}</span></div><div><b>${c.fit ? 'Fits your must-haves' : `Misses: ${escape(c.failed.join(', '))}`}</b><small>Profile readiness ${c.readiness}/100</small></div></div>${parts}</div>
    <div class="card flat"><h3>Their answers</h3>${answers || '<p>You are not asking any questions.</p>'}</div>
    <div class="card flat"><h3>Profile</h3><p class="profile-lines">📍 ${c.miles != null ? `${c.miles} mi away. ` : ''}Everyday radius ${p.near ?? '?'} mi${p.farOn ? `, open to ${p.anyDistance ? 'any distance' : `${p.maxMiles} mi`}` : ''}.<br>🗓️ ${escape(shiftSummary(p.availability || []))}<br>⚡ ${p.startDate ? `Can start ${escape(p.startDate)}` : 'No start date set'}${c.ready ? ' (ready now)' : ''}<br>🏅 ${escape((p.certs || []).join(', ').replace(/-/g, ' ') || 'No certificates listed')}</p></div>
    <div class="card flat" id="thread"><h3>Messages</h3>${thread(c)}<textarea id="reply" rows="2" maxlength="1000" placeholder="Write a message" data-id="${escape(c.id)}"></textarea>
      <div class="chip-row"><button class="chip" data-act="quick" data-text="Are you still interested in this role?">Still interested?</button><button class="chip" data-act="quick" data-text="What day could you start?">When can you start?</button><button class="chip" data-act="quick" data-text="The role pays ${escape(listing.details || 'a fair hourly wage')}. Does that work for you?">Pay check</button></div>
      <div class="row-actions"><button class="small-primary" data-act="send" data-id="${escape(c.id)}">Send</button></div></div>
    ${done ? `<p class="tag ${c.stage === 'hired' ? '' : 'gray'}">${c.stage === 'hired' ? 'Hired' : 'Declined'}</p>` : `
      ${['invited', 'applied', 'interview'].includes(c.stage) ? `<div class="card flat"><h3>${c.interview ? `Interview: ${escape(slotText(c.interview.slot))}` : 'Schedule an interview'}</h3>${times.length ? `<div class="chip-row">${times.map(slot => `<button class="chip" data-act="schedule" data-id="${escape(c.id)}" data-slot="${escape(slot)}">${escape(slotText(slot))}</button>`).join('')}</div>` : '<p class="reminder">No open times. Add some on the listing, then come back.</p>'}</div>` : ''}
      <div class="sheet-actions">${c.stage === 'interested' ? `<button class="small-primary" data-act="invite" data-id="${escape(c.id)}">Invite to apply</button>` : `<button class="small-primary" data-act="decide" data-id="${escape(c.id)}" data-action="hire">Hire</button>`}<button class="outline danger" data-act="decide" data-id="${escape(c.id)}" data-action="decline">Decline</button></div>`}`);
  if (focus === 'message') document.querySelector('#reply')?.focus();
  ctx.refreshSummary();
}

const thread = c => c.messages.length
  ? `<div class="thread">${c.messages.map(m => `<div class="msg ${m.from === 'employer' ? 'me' : ''}">${escape(m.text)}<small>${new Date(m.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</small></div>`).join('')}</div>`
  : '<p class="reminder">No messages yet. Messages stay in NextHour, so nobody shares a phone number.</p>';

/* ---------- decisions ---------- */
async function decideSheet(id, action) {
  const c = (data.candidates.find(x => x.id === id));
  const first = c.name.split(' ')[0];
  const hire = action === 'hire';
  const reasons = [
    ['Not the right fit this time', `Hi ${first}, thank you for applying and for your time. We have decided to move forward with another candidate for this role. We will keep your profile in mind for future openings.`],
    ['Position filled', `Hi ${first}, thanks so much for your interest. This position has been filled. We would love to see you apply to our next opening.`],
    ['Schedule did not match', `Hi ${first}, thanks for applying. The shifts we need do not match your availability right now. We will reach out if that changes.`]
  ];
  const text = hire ? `Hi ${first}, great news. We would love to have you for the ${listing.title} role${listing.details ? ` at ${listing.details}` : ''}. Reply here to confirm your first shift.` : reasons[0][1];
  sheet.open(`<div class="sheet-head"><div><h2>${hire ? 'Hire' : 'Decline'} ${escape(c.name)}</h2><p>${hire ? 'They get your offer message, and it counts as one filled opening.' : 'A kind, clear no beats silence. They are told right away.'}</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    ${hire ? '' : `<div class="chip-row">${reasons.map(([label, body], i) => `<button class="chip${i === 0 ? ' on' : ''}" data-act="reason" data-text="${escape(body)}">${label}</button>`).join('')}</div>`}
    <label class="field-label" for="decision-text">Message to ${escape(first)}</label><textarea id="decision-text" rows="5" maxlength="1000">${escape(text)}</textarea>
    <div class="sheet-actions"><button class="outline" data-act="closeSheet">Cancel</button><button class="${hire ? 'small-primary' : 'primary danger-fill'}" data-act="confirm" data-id="${escape(id)}" data-action="${action}">${hire ? 'Send offer' : 'Send and close'}</button></div>`);
}

async function confirmDecision(id, action) {
  const message = document.querySelector('#decision-text').value.trim();
  const result = await attempt(() => api('PUT', `/api/applications/${id}`, { action, message }));
  if (!result) return;
  sheet.close();
  await ctx.reload();
  listing = ctx.listing();
  await refresh();
  ctx.refreshSummary();
  if (result.listingClosed) {
    toast('All openings filled. The listing is closed and no longer shown to workers.');
    waitingSheet(true);
  } else toast(action === 'hire' ? 'Offer sent.' : 'They have been told. Loop closed.');
}

function waitingSheet(afterFilled) {
  const waiting = (data.candidates || []).filter(c => ['invited', 'applied', 'interview'].includes(c.stage));
  if (!waiting.length && afterFilled) return;
  const text = `Thanks for applying to ${listing.title}. We have filled the role, but we really appreciate your interest. Keep your profile up to date and we will reach out about future openings.`;
  sheet.open(`<div class="sheet-head"><div><h2>${afterFilled ? 'Position filled. Listing closed.' : 'Tell everyone still waiting?'}</h2><p>${afterFilled ? 'It is off the job board and stays on your dashboard.' : ''} ${waiting.length} candidate${waiting.length === 1 ? ' is' : 's are'} still waiting: ${escape(waiting.map(c => c.name.split(' ')[0]).join(', ') || 'no one')}.</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    <label class="field-label" for="notify-text">Thank-you message</label><textarea id="notify-text" rows="4" maxlength="1000">${escape(text)}</textarea>
    <div class="sheet-actions"><button class="outline" data-act="closeSheet">Skip</button><button class="small-primary" data-act="notify" ${waiting.length ? '' : 'disabled'}>Send thank-you</button></div>`);
}

function closeSheet() {
  const waiting = (data?.candidates || []).filter(c => ['invited', 'applied', 'interview'].includes(c.stage));
  sheet.open(`<div class="sheet-head"><div><h2>Close this listing?</h2><p>It comes off the job board and stays on your dashboard. You decide what happens to people still waiting.</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    ${setRow(`Send a thank-you to ${waiting.length} waiting candidate${waiting.length === 1 ? '' : 's'}`, waiting.map(c => c.name.split(' ')[0]).join(', ') || 'No one is waiting', toggle('closeNotify', 'notify', waiting.length > 0, 'Notify waiting candidates'))}
    <textarea id="notify-text" rows="4" maxlength="1000" ${waiting.length ? '' : 'hidden'}>Thanks for applying to ${escape(listing.title)}. We are no longer hiring for this role, but we really appreciate your interest. Keep your profile up to date and we will reach out about future openings.</textarea>
    <div class="sheet-actions"><button class="outline" data-act="closeSheet">Cancel</button><button class="primary danger-fill" data-act="confirmClose">Close listing</button></div>`);
}

async function setStatus(status) {
  const result = await attempt(() => api('PUT', `/api/listings/${listing.id}`, { status }));
  if (!result) return false;
  await ctx.reload();
  listing = ctx.listing();
  return true;
}

function bind() {
  root.addEventListener('keydown', event => {
    if ((event.key === 'Enter' || event.key === ' ') && event.target.matches('.cand[role=button]')) { event.preventDefault(); event.target.click(); }
  });
  root.addEventListener('click', event => handle(event));
  document.querySelector('#sheet').addEventListener('click', event => {
    if (event.target.id === 'sheet') { sheet.close(); return; }
    handle(event);
  });
}

async function handle(event) {
  if (event.target.closest('[data-stop]') && !event.target.closest('[data-act]')) return;
  const button = event.target.closest('[data-act]');
  if (!button || !listing) return;
  if (!root.contains(button) && !document.querySelector('#sheet').contains(button)) return;
  const { act, id, action, slot, text, name, value } = button.dataset;
  event.stopPropagation();
  switch (act) {
    case 'tab': tab = id; draw(); break;
    case 'filter': filters[id] = !filters[id]; draw(); break;
    case 'misses': showMisses = !showMisses; draw(); break;
    case 'open': await openCandidate(id, button.dataset.focus); break;
    case 'closeSheet': sheet.close(); break;
    case 'edit': ctx.edit(listing); break;
    case 'invite': {
      const result = await attempt(() => api('PUT', `/api/applications/${id}`, { action: 'invite' }));
      if (result) { toast('Invite sent.'); if (sheet.isOpen) await openCandidate(id); await refresh(); ctx.refreshSummary(); }
      break;
    }
    case 'inviteTop': {
      const targets = lists().interested.filter(c => c.stage === 'interested').slice(0, 5);
      let sent = 0;
      for (const c of targets) if (await attempt(() => api('PUT', `/api/applications/${c.id}`, { action: 'invite' }))) sent++;
      toast(`Invites sent to ${sent} candidate${sent === 1 ? '' : 's'}.`);
      await refresh();
      break;
    }
    case 'quick': { const box = document.querySelector('#reply'); box.value = text; box.focus(); break; }
    case 'send': {
      const box = document.querySelector('#reply');
      if (!box.value.trim()) { toast('Write a message first.'); break; }
      if (await attempt(() => api('POST', `/api/applications/${id}/messages`, { message: box.value }))) await openCandidate(id, 'message');
      break;
    }
    case 'schedule': {
      const result = await attempt(() => api('PUT', `/api/applications/${id}`, { action: 'schedule', slot }));
      if (result) { toast(`Interview set for ${slotText(slot)}.`); await openCandidate(id); await refresh(); ctx.refreshSummary(); }
      break;
    }
    case 'decide': await decideSheet(id, action); break;
    case 'reason': {
      document.querySelector('#decision-text').value = text;
      button.parentElement.querySelectorAll('.chip').forEach(chip => chip.classList.toggle('on', chip === button));
      break;
    }
    case 'confirm': await confirmDecision(id, action); break;
    case 'addSlot': {
      const input = document.querySelector('#new-slot');
      if (!input.value) { toast('Pick a date and time first.'); break; }
      if (await attempt(() => api('PUT', `/api/listings/${listing.id}`, { slots: [...(listing.slots || []), input.value] }))) { await ctx.reload(); listing = ctx.listing(); draw(); }
      break;
    }
    case 'removeSlot':
      if (await attempt(() => api('PUT', `/api/listings/${listing.id}`, { slots: (listing.slots || []).filter(item => item !== slot) }))) { await ctx.reload(); listing = ctx.listing(); draw(); }
      break;
    case 'pref':
    case 'prefflip': {
      const hiring = { ...listing.hiring, [name]: act === 'pref' ? value : !listing.hiring[name] };
      if (await attempt(() => api('PUT', `/api/listings/${listing.id}`, { hiring }))) { await ctx.reload(); listing = ctx.listing(); await refresh(); ctx.refreshSummary(); }
      break;
    }
    case 'pause':
      sheet.open(`<div class="sheet-head"><div><h2>Pause this listing?</h2><p>Workers cannot see or apply while it is paused. Your pipeline, messages and interviews stay put. Good for a busy week.</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div><div class="sheet-actions"><button class="outline" data-act="closeSheet">Cancel</button><button class="primary" data-act="confirmPause">Pause listing</button></div>`);
      break;
    case 'confirmPause': if (await setStatus('paused')) { sheet.close(); toast('Listing paused. Your pipeline is kept.'); draw(); ctx.refreshSummary(); } break;
    case 'resume': if (await setStatus('live')) { toast('Listing is live again.'); draw(); ctx.refreshSummary(); } break;
    case 'close': closeSheet(); break;
    case 'closeNotify': {
      const on = button.classList.toggle('on');
      button.setAttribute('aria-checked', on);
      const box = document.querySelector('#notify-text');
      if (box) box.hidden = !on;
      break;
    }
    case 'confirmClose': {
      const notify = document.querySelector('.tog[data-act="closeNotify"]')?.classList.contains('on');
      const message = document.querySelector('#notify-text')?.value;
      if (!await setStatus('closed')) break;
      let count = 0;
      if (notify) count = (await attempt(() => api('POST', `/api/listings/${listing.id}/notify-waiting`, { message })))?.notified || 0;
      sheet.close();
      toast(count ? `Closed. ${count} candidate${count === 1 ? '' : 's'} told.` : 'Listing closed.');
      await refresh();
      ctx.refreshSummary();
      break;
    }
    case 'notify': {
      const count = (await attempt(() => api('POST', `/api/listings/${listing.id}/notify-waiting`, { message: document.querySelector('#notify-text').value })))?.notified || 0;
      sheet.close();
      toast(`${count} candidate${count === 1 ? '' : 's'} told.`);
      await refresh();
      ctx.refreshSummary();
      break;
    }
    default: break;
  }
}
