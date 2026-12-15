// How an employer's story looks to a job seeker. The same pieces draw the card on a job, the employer's page, and the
// live preview in the employer's editor, so what the owner sees is what job seekers get.
import { escape, initial } from './ui.js';
import { replyLabel, replySentence } from '../../shared/story.js';
import { safeUrl } from '../../shared/core.js';

const paragraphs = value => String(value || '').split(/\n{2,}/).map(part => `<p>${escape(part).replace(/\n/g, '<br>')}</p>`).join('');
const firstName = name => String(name || '').trim().split(/\s+/)[0];
const photoAt = (ctx, index) => ctx.photoSrc(index);

/** Perks and the reply pledge as chips. */
const chips = (story, limit = 99) => [
  ...(story.reply ? [`<span class="st-chip pledge">✉ Replies ${escape(replyLabel(story.reply).toLowerCase())}</span>`] : []),
  ...story.perks.slice(0, limit).map(perk => `<span class="st-chip">✓ ${escape(perk)}</span>`)
].join('');

/** The short card on a job: headline, a few lines, the owner's note, perks, and a way into the full page. */
export function storyCard(story, employer, ctx) {
  const who = firstName(story.ownerName);
  const count = story.photoCount ?? story.photos?.length ?? 0;
  return `<section class="st-card" aria-label="About ${escape(employer.businessName)}">
    <div class="st-card-head"><span class="jr-logo" aria-hidden="true">${initial(employer.businessName)}</span><div><b>About ${escape(employer.businessName)}</b>${story.tagline ? `<small>${escape(story.tagline)}</small>` : ''}</div></div>
    ${count ? `<img class="st-card-photo" src="${escape(photoAt(ctx, 0))}" alt="${escape(employer.businessName)}" loading="lazy">` : ''}
    ${story.about ? `<p class="st-clamp">${escape(story.about)}</p>` : ''}
    ${story.ownerNote ? `<blockquote class="st-quote st-clamp">“${escape(story.ownerNote)}”<cite>${who ? `${escape(who)}${story.ownerRole ? `, ${escape(story.ownerRole)}` : ''}` : 'From the owner'}</cite></blockquote>` : ''}
    <div class="st-chips">${chips(story, 4)}</div>
    <a class="text-link" href="${escape(ctx.pageHref)}">${who ? `Meet ${escape(who)} and see our full story` : 'See our full story'} →</a></section>`;
}

/** The employer's page: photos, headline, about, the owner's note, what it's like to work there, perks, and open jobs. */
export function storyPage(story, employer, ctx) {
  const who = firstName(story.ownerName);
  const count = story.photoCount ?? story.photos?.length ?? 0;
  const gallery = count ? `<div class="st-gallery n${count}">${Array.from({ length: count }, (_, index) => `<img src="${escape(photoAt(ctx, index))}" alt="${escape(employer.businessName)}, photo ${index + 1}" loading="lazy">`).join('')}</div>` : '';
  const website = safeUrl(employer.website);
  const jobs = ctx.jobs || [];
  return `<article class="st-page">
    ${gallery || '<div class="st-banner" aria-hidden="true"></div>'}
    <header class="st-hero"><span class="jr-logo lg" aria-hidden="true">${initial(employer.businessName)}</span><div>
      <h1>${escape(employer.businessName)}</h1>
      ${story.tagline ? `<p class="st-tagline">${escape(story.tagline)}</p>` : ''}
      <p class="st-meta">${escape([employer.location, employer.industry].filter(Boolean).join(' · '))}${website ? ` · <a class="text-link" href="${escape(website)}" target="_blank" rel="noopener noreferrer">Website ↗</a>` : ''}</p>
      ${story.vibes.length ? `<div class="st-chips">${story.vibes.map(vibe => `<span class="st-chip vibe">${escape(vibe)}</span>`).join('')}</div>` : ''}
    </div></header>
    ${story.about ? `<section><h2>About us</h2>${paragraphs(story.about)}</section>` : ''}
    ${story.ownerNote ? `<section class="st-note"><span class="st-avatar" aria-hidden="true">${initial(story.ownerName || employer.businessName)}</span><div><h2>A note from ${who ? escape(who) : 'the owner'}</h2><blockquote class="st-quote">${paragraphs(story.ownerNote)}<cite>${story.ownerName ? `${escape(story.ownerName)}${story.ownerRole ? `, ${escape(story.ownerRole)}` : ''}` : ''}</cite></blockquote></div></section>` : ''}
    ${story.workLike ? `<section><h2>What it’s like to work here</h2>${paragraphs(story.workLike)}</section>` : ''}
    ${story.reply ? `<section class="st-promise"><span aria-hidden="true">✉</span><div><h2>Our promise to you</h2><p>${escape(replySentence(story.reply))} Nobody gets left waiting.</p></div></section>` : ''}
    ${story.perks.length ? `<section><h2>What you get</h2><div class="st-chips big">${chips({ ...story, reply: '' })}</div></section>` : ''}
    ${ctx.preview ? '' : `<section><h2>Open jobs${jobs.length ? ` (${jobs.length})` : ''}</h2>${jobs.length ? `<div class="st-jobs">${jobs.map(job => `<button type="button" class="st-job" data-open-job="${escape(job.id)}"><b>${escape(job.title)}</b><small>${escape([job.details, job.location].filter(Boolean).join(' · '))}</small><span aria-hidden="true">→</span></button>`).join('')}</div>` : '<p class="st-empty">No open jobs right now. Check back soon.</p>'}</section>`}
  </article>`;
}
