// How well a listing fits the signed-in job seeker, for the Jobs page: a score, a plain-language tier and the reasons.
// It reuses rank() from hiring.js, the same ranking employers see, so "92% match" means the same thing on both sides.
// Only a job seeker whose required profile sections are done gets a match (the same test employers use to find them).
import { MIN_MATCH_SCORE, rank } from './hiring.js';
import { readyToApply, score } from './job-profile.js';

/** Scores at or above this, for a job seeker who meets every must-have, read as a great match. */
export const GREAT_MATCH = 75;

export const TIER_LABELS = { great: 'Great match', good: 'Good match', possible: 'Possible match', nofit: 'Not a fit' };

/** The tier for a ranking: great, good, possible (fits the must-haves but scores low) or nofit. */
export const tierFor = ranking => !ranking.fit ? 'nofit' : ranking.score >= GREAT_MATCH ? 'great' : ranking.score > MIN_MATCH_SCORE ? 'good' : 'possible';

/**
 * { score, tier, label, reasons, failed } for one job, or null when it cannot be worked out: the profile is not
 * match-ready yet, or the job has no hiring settings. `job.distanceMiles` (when known) feeds the distance part.
 */
export function matchFor(job, user, today) {
  const profile = user?.jobProfile;
  if (!profile || !job?.hiring || !readyToApply(profile, user.profile || {})) return null;
  const ranking = rank({ jobProfile: profile, hiring: job.hiring, miles: job.distanceMiles ?? null, readiness: score(profile, user.profile || {}), today });
  const tier = tierFor(ranking);
  return { score: ranking.score, tier, label: TIER_LABELS[tier], reasons: ranking.reasons, failed: ranking.failed, tooYoung: ranking.tooYoung, minAge: ranking.minAge };
}

/** The best fits first: only jobs that meet every must-have and score above the match cut-off, highest score first. */
export const topMatches = (entries, limit = 3) => entries
  .filter(entry => entry.match && (entry.match.tier === 'great' || entry.match.tier === 'good'))
  .sort((a, b) => b.match.score - a.match.score)
  .slice(0, limit);
