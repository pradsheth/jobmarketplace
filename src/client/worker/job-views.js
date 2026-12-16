// HTML for the job seeker Jobs page: compact rows, the detail panel, and the Top matches row.
// Each entry is { id, job, app, match }: `job` is a listing on the board, `app` an application whose listing has
// closed (so there is no board listing), and `match` comes from shared/job-match.js (null until the profile is ready).
import { escape } from '../shared/ui.js';
import { safeUrl } from '../../shared/core.js';
import { minAgeLabel, tooYoungMessage } from '../../shared/age-rules.js';

const initial = name => escape(String(name || '?').slice(0, 1).toUpperCase());
const ICON = { true: '✓', null: '•', false: '✕' };

/** "92% Great match": the number and the word, so the tier never depends on color alone. */
export const matchPill = (match, short = true) => match
  ? `<span class="match m-${match.tier}" title="${escape(match.label)}"><b>${match.score}%</b> ${escape(short ? match.label.replace(' match', '') : match.label)}</span>` : '';

/** One compact row in the list. `ctx` supplies stageLabel, isSaved and formatMiles. */
export function jobRow(entry, selected, ctx) {
  const { job, app, match } = entry;
  const title = job?.title ?? app.title;
  const employer = job?.employer ?? app.employer;
  const sub = [employer, job?.distanceMiles != null ? `${ctx.formatMiles(job.distanceMiles)} away` : ''].filter(Boolean).join(' · ');
  const status = app ? `<span class="status-tag">${escape(ctx.stageLabel(app.stage))}</span>` : ctx.isSaved(job.id) ? '<span class="saved-dot" title="Saved">♥ Saved</span>' : '';
  return `<button type="button" class="job-row${selected ? ' selected' : ''}${match?.tier === 'nofit' ? ' dim' : ''}" data-select="${escape(entry.id)}" aria-pressed="${selected}">
    <span class="jr-logo" aria-hidden="true">${initial(employer)}</span>
    <span class="jr-body"><b class="jr-title">${escape(title)}</b><small>${escape(sub)}</small><span class="jr-meta">${escape([job?.details, job?.location].filter(Boolean).join(' · ') || (app?.listingStatus === 'live' ? 'Listing is open' : 'Listing is no longer open'))}</span></span>
    <span class="jr-side">${matchPill(match)}${status}</span></button>`;
}

/** The detail view for one entry: what it is, why it matches, and the actions. `ctx` adds cardActions and stretchBadge. */
export function jobDetail(entry, ctx) {
  const { job, app, match } = entry;
  if (!job) {
    return `<div class="jd"><div class="jd-head"><span class="jr-logo lg" aria-hidden="true">${initial(app.employer)}</span><div><div class="company-name">${escape(app.employer)}</div><h2>${escape(app.title)}</h2></div></div>
      <div class="jd-tags"><span class="status-tag">${escape(ctx.stageLabel(app.stage))}</span><span>${app.listingStatus === 'live' ? 'Listing is open' : 'Listing is no longer open'}</span></div>
      <div class="jd-actions"><button class="small-primary" data-hire="open" data-app="${escape(app.id)}">View${app.unread ? ` (${app.unread} new)` : ''} →</button></div></div>`;
  }
  const url = safeUrl(job.url);
  const why = match?.tooYoung
    ? `<div class="jd-why nudge" role="note"><b>This one is for ${escape(minAgeLabel(match.minAge))}</b><p>${escape(tooYoungMessage(match.minAge))}</p></div>`
    : match
    ? `<div class="jd-why"><div class="jd-why-head">${matchPill(match, false)}<div class="progress" role="img" aria-label="Match ${match.score} out of 100"><i style="width:${match.score}%"></i></div></div>
        <ul>${match.reasons.map(reason => `<li class="r-${reason.ok}"><span aria-hidden="true">${ICON[reason.ok]}</span> ${escape(reason.text)}</li>`).join('')}</ul>
        ${match.failed.length ? `<p class="jd-note">Employer must-haves you miss: ${escape(match.failed.join(', '))}.</p>` : ''}</div>`
    : '<div class="jd-why nudge"><b>See how well you match</b><p>Finish your profile and every job here shows a match score and why.</p><a class="outline button-link" href="#profile">Finish my profile →</a></div>';
  return `<div class="jd"><div class="jd-head"><span class="jr-logo lg" aria-hidden="true">${initial(job.employer)}</span><div><div class="company-name">${escape(job.employer)} <span>•</span> Posted on NextHour</div><h2>${escape(job.title)}</h2></div></div>
    <div class="jd-tags"><span>⌖ ${escape(job.location)}</span>${job.distanceMiles != null ? `<span>◎ ${escape(ctx.formatMiles(job.distanceMiles))} away</span>` : ''}${job.details ? `<span>◷ ${escape(job.details)}</span>` : ''}${job.hiring?.minAge ? `<span>Ages ${escape(minAgeLabel(job.hiring.minAge))}</span>` : ''}${ctx.stretchBadge(job)}</div>
    ${why}
    ${ctx.storyCard ? ctx.storyCard(job) : ''}
    <div class="jd-actions">${url ? `<a class="text-link" href="${escape(url)}" target="_blank" rel="noopener noreferrer">Job link ↗</a>` : ''}${ctx.cardActions(job)}</div></div>`;
}

/** The highlighted row of the best fits. */
export function topMatchesRow(entries) {
  if (!entries.length) return '';
  return `<section class="top-matches" aria-labelledby="tm-title"><div class="tm-head"><h2 id="tm-title">⚡ Top matches for you</h2><span>Best fit first, based on your shifts, distance and experience</span></div>
    <div class="tm-row">${entries.map(entry => `<button type="button" class="tm-card m-${entry.match.tier}" data-select="${escape(entry.id)}">${matchPill(entry.match, false)}<b>${escape(entry.job.title)}</b><small>${escape(entry.job.employer)}${entry.job.distanceMiles != null ? ` · ${escape(Number(entry.job.distanceMiles).toFixed(1))} mi` : ''}</small></button>`).join('')}</div></section>`;
}
