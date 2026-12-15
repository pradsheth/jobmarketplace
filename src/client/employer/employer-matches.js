// "Matching candidates" for one listing: job seekers whose profiles fit it, ranked by match %, including people
// who have not applied or shown interest yet. One tap invites them to apply through the app's messaging.
// Ranking and privacy rules live on the server (src/server/matching); this file only draws the result.
import { canInvite } from '../../shared/hiring.js';
import { LEVELS, EDUCATION } from '../../shared/job-profile.js';
import { api, attempt, escape, sheet, toast } from './employer-kit.js';

const strip = label => label.replace(/^\p{Extended_Pictographic}\s*/u, '');
const EDU_NAME = Object.fromEntries(EDUCATION.map(([id, label]) => [id, strip(label)]));
const LEVEL_NAME = Object.fromEntries(LEVELS.map(([id, label]) => [id, strip(label)]));
const STAGE_TAG = { interested: ['Interested', 'gray'], invited: ['Invited', 'gray'], applied: ['Applied', 'violet'], interview: ['Interview set', 'violet'] };
const FILTERS = [['fresher', 'Fresher'], ['experienced', 'Experienced'], ['students', 'Students'], ['travel', 'Will travel']];

let root = null;
let ctx = null;
let data = null;
let filters = {};
let showLower = false;

/** Opens a listing's matching candidates. ctx: { listing(), refreshSummary() } */
export async function mountMatches(element, context) {
  root = element;
  ctx = context;
  data = null;
  filters = {};
  showLower = false;
  if (!root.dataset.bound) { root.dataset.bound = '1'; root.addEventListener('click', handle); document.querySelector('#sheet').addEventListener('click', handle); }
  draw();
  const result = await attempt(() => api('GET', `/api/listings/${ctx.listing().id}/matches`));
  if (!result) return;
  data = result;
  draw();
}

const passes = c => (!filters.fresher || c.profile.level === 'first-job') && (!filters.experienced || c.profile.level !== 'first-job')
  && (!filters.students || ['high-school', 'college'].includes(c.profile.education)) && (!filters.travel || c.travels);

function chips(c) {
  return c.reasons.map(r => `<span class="why ${r.ok === true ? 'y' : r.ok === false ? 'n' : 'm'}">${r.ok === true ? '✓' : r.ok === false ? '✕' : '~'} ${escape(r.text)}</span>`).join('');
}

function row(c, lower = false) {
  const tag = STAGE_TAG[c.stage];
  const schooling = c.profile.education && c.profile.education !== 'other' ? `<span class="tag gray">${escape(EDU_NAME[c.profile.education])}${c.profile.age === '16-17' ? ' · 16-17' : ''}</span>` : '';
  const action = canInvite(c) && data.canInvite
    ? `<button class="${lower ? 'outline' : 'small-primary'}" data-act="invite" data-id="${escape(c.candidateId)}">Invite to apply</button><button class="text-button" data-act="editInvite" data-id="${escape(c.candidateId)}">Edit message</button>`
    : c.applicationId ? `<a class="outline button-link" href="#listing/${escape(ctx.listing().id)}/${escape(c.applicationId)}">${c.stage === 'invited' ? 'Message' : 'Open'}</a>` : '';
  return `<div class="cand match" data-id="${escape(c.candidateId)}"><div class="ring" style="--s:${c.score}" role="img" aria-label="${c.score} percent match"><span>${c.score}</span></div>
    <div class="cand-main"><b>${escape(c.name)}</b><span class="match-pct">${c.score}% match</span><small>${c.profile.level === 'first-job' ? 'First job' : `${escape(LEVEL_NAME[c.profile.level] || 'Experience not set')} experience`}${c.miles != null ? ` · ${c.miles} mi away` : ' · Distance unknown'}</small>
    <div>${tag ? `<span class="tag ${tag[1]}">${tag[0]}</span>` : '<span class="tag orange">Hasn\'t applied</span>'}${c.openNow ? '<span class="tag">🟢 Open this week</span>' : ''}${c.ready ? '<span class="tag">Ready now</span>' : ''}${c.profile.level === 'first-job' ? '<span class="tag orange">Fresher</span>' : ''}${schooling}${c.travels ? '<span class="tag orange">✈ Will travel</span>' : ''}</div>
    <div class="whys">${chips(c)}</div></div><div class="cand-actions">${action}</div></div>`;
}

function draw() {
  const listing = ctx.listing();
  const all = data?.matches || [];
  const rows = all.filter(passes);
  root.innerHTML = `<div class="back-row"><a class="text-button" href="#listing/${escape(listing.id)}">← ${escape(listing.title)} pipeline</a></div>
    <div class="pipe-head"><div><span class="source-tag posted">Matching candidates</span><h1>${escape(listing.title)}</h1><p>Job seekers whose profiles fit this listing, best match first. Nobody is contacted until you tap Invite. They only see your invite, and you only see first name, last initial and distance.</p></div>
    </div>
    ${data && !data.canInvite ? '<div class="banner">This listing is not live, so you cannot invite anyone. Resume or reopen it first.</div>' : ''}
    <div class="card"><div class="list-head"><h3>${data ? `${data.counts.new} new · ${data.counts.reached} already in your pipeline` : 'Looking for matches…'}</h3><div class="chip-row">${FILTERS.map(([id, label]) => `<button class="chip${filters[id] ? ' on' : ''}" data-act="filter" data-id="${id}" aria-pressed="${Boolean(filters[id])}">${label}</button>`).join('')}</div></div>
    ${data ? (rows.map(c => row(c)).join('') || `<div class="empty-state compact-empty"><h3>${all.length ? 'No one fits those filters' : 'No matches yet'}</h3><p>${all.length ? 'Clear a filter to see everyone.' : 'Matches show up as job seekers finish their profiles. Widening the shifts, distance or experience on the listing finds more people.'}</p></div>`) : '<div class="empty-state compact-empty"><h3>Loading…</h3></div>'}</div>
    ${lowerSection()}`;
}

function lowerSection() {
  const lower = (data?.lower || []).filter(passes);
  if (!lower.length) return '';
  return `<div class="card"><button class="misses-toggle" data-act="lower"><b>Lower matches, 50% or less (${lower.length})</b><small>${showLower ? 'Hide' : 'Show'}</small></button>${showLower ? `<p class="hint">They meet your must-haves but fit less well. You can still invite them.</p>${lower.map(c => row(c, true)).join('')}` : ''}</div>`;
}

function editInvite(id) {
  const c = [...data.matches, ...data.lower].find(item => item.candidateId === id);
  const first = c.name.split(' ')[0];
  sheet.open(`<div class="sheet-head"><div><h2>Invite ${escape(first)}</h2><p>${c.score}% match. Edit the message if you like, then send.</p></div><button class="close" data-act="closeSheet" aria-label="Close">×</button></div>
    <label class="field-label" for="invite-text">Message to ${escape(first)}</label><textarea id="invite-text" rows="5" maxlength="1000">Hi ${escape(first)}, ${escape(data.defaultInvite.replace(/^Hi, /, ''))}</textarea>
    <div class="sheet-actions"><button class="outline" data-act="closeSheet">Cancel</button><button class="small-primary" data-act="sendInvite" data-id="${escape(id)}">Send invite</button></div>`);
}

async function invite(id, message) {
  const result = await attempt(() => api('POST', `/api/listings/${ctx.listing().id}/invite`, { candidateId: id, ...(message ? { message } : {}) }));
  if (!result) return false;
  const strong = data.matches.some(c => c.candidateId === id);
  data.matches = data.matches.map(c => c.candidateId === id ? result.match : c);
  data.lower = data.lower.map(c => c.candidateId === id ? result.match : c);
  if (strong) data.counts = { ...data.counts, new: data.counts.new - 1, reached: data.counts.reached + 1 };
  return true;
}

async function handle(event) {
  const button = event.target.closest('[data-act]');
  if (!button || !(root.contains(button) || document.querySelector('#sheet').contains(button)) || !data) return;
  if (document.querySelector('#sheet').contains(button) && !['closeSheet', 'sendInvite'].includes(button.dataset.act)) return;
  const { act, id } = button.dataset;
  if (act === 'filter') { filters[id] = !filters[id]; draw(); }
  else if (act === 'lower') { showLower = !showLower; draw(); }
  else if (act === 'editInvite') editInvite(id);
  else if (act === 'closeSheet') sheet.close();
  else if (act === 'sendInvite') {
    const ok = await invite(id, document.querySelector('#invite-text').value.trim());
    if (ok) { sheet.close(); toast('Invite sent. They can apply in one tap.'); ctx.refreshSummary(); draw(); }
  }
  else if (act === 'invite') {
    button.disabled = true;
    if (await invite(id)) { toast('Invite sent. They can apply in one tap.'); ctx.refreshSummary(); }
    draw();
  }
}
