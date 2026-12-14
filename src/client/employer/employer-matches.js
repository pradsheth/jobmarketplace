// "Matching candidates" for one listing: job seekers whose profiles fit it, ranked by match %, including people
// who have not applied or shown interest yet. One tap invites them to apply through the app's messaging.
// Ranking and privacy rules live on the server (src/server/matching); this file only draws the result.
import { canInvite } from '../../shared/hiring.js';
import { LEVELS, EDUCATION } from '../../shared/job-profile.js';
import { api, attempt, escape, toast } from './employer-kit.js';

const strip = label => label.replace(/^\p{Extended_Pictographic}\s*/u, '');
const EDU_NAME = Object.fromEntries(EDUCATION.map(([id, label]) => [id, strip(label)]));
const LEVEL_NAME = Object.fromEntries(LEVELS.map(([id, label]) => [id, strip(label)]));
const STAGE_TAG = { interested: ['Interested', 'gray'], invited: ['Invited', 'gray'], applied: ['Applied', 'violet'], interview: ['Interview set', 'violet'] };
const FILTERS = [['fresher', 'Fresher'], ['experienced', 'Experienced'], ['students', 'Students'], ['travel', 'Will travel']];
const TOP_INVITES = 5;

let root = null;
let ctx = null;
let data = null;
let filters = {};

/** Opens a listing's matching candidates. ctx: { listing(), refreshSummary() } */
export async function mountMatches(element, context) {
  root = element;
  ctx = context;
  data = null;
  filters = {};
  if (!root.dataset.bound) { root.dataset.bound = '1'; root.addEventListener('click', handle); }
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

function row(c) {
  const tag = STAGE_TAG[c.stage];
  const schooling = c.profile.education && c.profile.education !== 'other' ? `<span class="tag gray">${escape(EDU_NAME[c.profile.education])}${c.profile.age === '16-17' ? ' · 16-17' : ''}</span>` : '';
  const action = canInvite(c) && data.canInvite
    ? `<button class="small-primary" data-act="invite" data-id="${escape(c.candidateId)}">Invite to apply</button>`
    : c.applicationId ? `<a class="outline button-link" href="#listing/${escape(ctx.listing().id)}/${escape(c.applicationId)}">${c.stage === 'invited' ? 'Message' : 'Open'}</a>` : '';
  return `<div class="cand match" data-id="${escape(c.candidateId)}"><div class="ring" style="--s:${c.score}" role="img" aria-label="${c.score} percent match"><span>${c.score}</span></div>
    <div class="cand-main"><b>${escape(c.name)}</b><span class="match-pct">${c.score}% match</span><small>${c.profile.level === 'first-job' ? 'First job' : `${escape(LEVEL_NAME[c.profile.level] || 'Experience not set')} experience`}${c.miles != null ? ` · ${c.miles} mi away` : ' · Distance unknown'}</small>
    <div>${tag ? `<span class="tag ${tag[1]}">${tag[0]}</span>` : '<span class="tag orange">Hasn\'t applied</span>'}${c.ready ? '<span class="tag">Ready now</span>' : ''}${c.profile.level === 'first-job' ? '<span class="tag orange">Fresher</span>' : ''}${schooling}${c.travels ? '<span class="tag orange">✈ Will travel</span>' : ''}</div>
    <div class="whys">${chips(c)}</div></div><div class="cand-actions">${action}</div></div>`;
}

function draw() {
  const listing = ctx.listing();
  const all = data?.matches || [];
  const rows = all.filter(passes);
  const fresh = rows.filter(canInvite).filter(c => c.stage == null);
  root.innerHTML = `<div class="back-row"><a class="text-button" href="#listing/${escape(listing.id)}">← ${escape(listing.title)} pipeline</a></div>
    <div class="pipe-head"><div><span class="source-tag posted">Matching candidates</span><h1>${escape(listing.title)}</h1><p>Job seekers whose profiles fit this listing, best match first. They only see your invite, and you only see first name, last initial and distance.</p></div>
    <div class="pipe-actions">${data?.canInvite && fresh.length ? `<button class="small-primary" data-act="inviteTop">Invite top ${Math.min(TOP_INVITES, fresh.length)}</button>` : ''}</div></div>
    ${data && !data.canInvite ? '<div class="banner">This listing is not live, so you cannot invite anyone. Resume or reopen it first.</div>' : ''}
    <div class="card"><div class="list-head"><h3>${data ? `${data.counts.new} new · ${data.counts.reached} already in your pipeline` : 'Looking for matches…'}</h3><div class="chip-row">${FILTERS.map(([id, label]) => `<button class="chip${filters[id] ? ' on' : ''}" data-act="filter" data-id="${id}" aria-pressed="${Boolean(filters[id])}">${label}</button>`).join('')}</div></div>
    ${data ? (rows.map(row).join('') || `<div class="empty-state compact-empty"><h3>${all.length ? 'No one fits those filters' : 'No matches yet'}</h3><p>${all.length ? 'Clear a filter to see everyone.' : 'Matches show up as job seekers finish their profiles. Widening the shifts, distance or experience on the listing finds more people.'}</p></div>`) : '<div class="empty-state compact-empty"><h3>Loading…</h3></div>'}</div>`;
}

async function invite(id) {
  const result = await attempt(() => api('POST', `/api/listings/${ctx.listing().id}/invite`, { candidateId: id }));
  if (!result) return false;
  data.matches = data.matches.map(c => c.candidateId === id ? result.match : c);
  data.counts = { ...data.counts, new: data.counts.new - 1, reached: data.counts.reached + 1 };
  return true;
}

async function handle(event) {
  const button = event.target.closest('[data-act]');
  if (!button || !root.contains(button)) return;
  const { act, id } = button.dataset;
  if (act === 'filter') { filters[id] = !filters[id]; draw(); }
  else if (act === 'invite') {
    button.disabled = true;
    if (await invite(id)) { toast('Invite sent. They can apply in one tap.'); ctx.refreshSummary(); }
    draw();
  } else if (act === 'inviteTop') {
    button.disabled = true;
    let sent = 0;
    for (const c of data.matches.filter(item => item.stage == null && passes(item)).slice(0, TOP_INVITES)) if (await invite(c.candidateId)) sent++;
    toast(`Invites sent to ${sent} job seeker${sent === 1 ? '' : 's'}.`);
    ctx.refreshSummary();
    draw();
  }
}
