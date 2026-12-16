// Quick match: a stack of the best-fitting jobs, one card at a time. Save or skip with one tap (or drag the card
// right to save, left to skip; arrow keys work too), and apply in one tap. Saving and applying go through the same
// data-hire buttons as everywhere else (worker-hiring.js), so nothing here talks to the server itself.
// Skipped jobs are remembered per account in the browser. "See all matches" is the list view (worker.js).
import { escape } from '../shared/ui.js';
import { matchPill } from './job-views.js';

const key = account => `nexthour.skipped.${account?.id || account?.username || 'me'}`;
export const skippedIds = account => { try { return new Set(JSON.parse(localStorage.getItem(key(account))) || []); } catch { return new Set(); } };
const remember = (account, ids) => { try { localStorage.setItem(key(account), JSON.stringify([...ids])); } catch { /* Skips last until the page reloads. */ } };
export const skip = (account, id) => remember(account, new Set([...skippedIds(account), id]));
export const resetSkipped = account => remember(account, new Set());

/** The jobs worth a card: a fit you have not saved, applied to or skipped, best match first. */
export const quickQueue = (entries, account, hasApplication) => {
  const skipped = skippedIds(account);
  return entries.filter(entry => entry.job && entry.match && entry.match.tier !== 'nofit' && !skipped.has(entry.id) && !hasApplication(entry.id)).sort((a, b) => b.match.score - a.match.score);
};

const cardHtml = (entry, ctx) => {
  const { job, match } = entry;
  const id = escape(job.id);
  return `<article class="qm-card" tabindex="0" aria-label="${escape(job.title)} at ${escape(job.employer)}, ${match.score}% match">
    <span class="qm-stamp save" aria-hidden="true">SAVE</span><span class="qm-stamp skip" aria-hidden="true">SKIP</span>
    <div class="qm-top">${matchPill(match, false)}<span class="qm-pay">${escape(job.details || 'Pay not listed')}</span></div>
    <div class="qm-logo" aria-hidden="true">${escape(job.employer.slice(0, 1).toUpperCase())}</div>
    <h3>${escape(job.title)}</h3><p class="qm-employer">${escape(job.employer)}</p>${ctx.taglineOf?.(job) ? `<p class="qm-tagline">${escape(ctx.taglineOf(job))}</p>` : ''}
    <p class="qm-where">⌖ ${escape(job.location)}${job.distanceMiles != null ? ` · ${escape(ctx.formatMiles(job.distanceMiles))} away` : ''}</p>
    <ul class="qm-why">${match.reasons.filter(reason => reason.ok !== false).slice(0, 4).map(reason => `<li><span aria-hidden="true">${reason.ok ? '✓' : '•'}</span> ${escape(reason.text)}</li>`).join('')}</ul>
    <div class="qm-actions"><button type="button" class="qm-skip" data-quick="skip" data-id="${id}"><span aria-hidden="true">✕</span> Skip</button><button type="button" class="qm-save" data-hire="interest" data-id="${id}"><span aria-hidden="true">♥</span> Save</button><button type="button" class="qm-apply" data-hire="apply" data-id="${id}">Apply ⚡</button></div></article>`;
};

/** The stack for the top of the queue. `onChange` redraws the page after a skip. */
export function quickHtml(queue, ctx) {
  if (!queue.length) return `<div class="qm-done"><div class="empty-icon" aria-hidden="true">🎯</div><h3>You are all caught up</h3><p>No more matches to look at right now. New jobs show up here as employers post them.${ctx.tooYoung ? ` ${ctx.tooYoung} job${ctx.tooYoung === 1 ? ' is' : 's are'} for older ages, so we skipped ${ctx.tooYoung === 1 ? 'it' : 'them'}. Tap See all matches to read why.` : ''} ${ctx.skipped ? 'Changed your mind about a skip?' : ''}</p>${ctx.skipped ? '<button type="button" class="outline" data-quick="reset">Show skipped jobs again</button>' : ''} <button type="button" class="outline" data-mode="list">See all matches</button></div>`;
  return `<div class="qm-stack"><div class="qm-peek two" aria-hidden="true"></div><div class="qm-peek one" aria-hidden="true"></div>${cardHtml(queue[0], ctx)}</div>
    <p class="qm-hint">${queue.length} ${queue.length === 1 ? 'match' : 'matches'} to go. Drag the card right to save and left to skip, or use the buttons.</p>`;
}

/** Drag to swipe. `act` is called with 'save' or 'skip'. Pointer events cover mouse, touch and pen. */
export function bindSwipe(root, act) {
  let start = null;
  const card = () => root.querySelector('.qm-card');
  const move = dx => {
    const el = card(); if (!el) return;
    el.style.transform = dx ? `translateX(${dx}px) rotate(${dx / 24}deg)` : '';
    el.style.setProperty('--save', Math.max(0, Math.min(1, dx / 110)));
    el.style.setProperty('--skip', Math.max(0, Math.min(1, -dx / 110)));
  };
  root.addEventListener('pointerdown', event => {
    if (event.button || !event.target.closest('.qm-card') || event.target.closest('button')) return;
    start = { x: event.clientX, id: event.pointerId };
    card().setPointerCapture(event.pointerId); card().classList.add('dragging');
  });
  root.addEventListener('pointermove', event => { if (start && event.pointerId === start.id) move(event.clientX - start.x); });
  const end = event => {
    if (!start || event.pointerId !== start.id) return;
    const dx = event.clientX - start.x; start = null;
    card()?.classList.remove('dragging');
    if (Math.abs(dx) > 110) { const el = card(); el.style.transform = `translateX(${dx > 0 ? 600 : -600}px) rotate(${dx / 12}deg)`; el.style.opacity = '0'; setTimeout(() => act(dx > 0 ? 'save' : 'skip'), 180); } else move(0);
  };
  root.addEventListener('pointerup', end); root.addEventListener('pointercancel', end);
  root.addEventListener('keydown', event => {
    if (!event.target.closest('.qm-card')) return;
    if (event.key === 'ArrowRight') { event.preventDefault(); act('save'); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); act('skip'); }
  });
}
