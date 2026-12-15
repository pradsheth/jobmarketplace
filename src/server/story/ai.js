// Optional AI writer for the employer story. Turns the owner's few lines (and text from their website) into a
// story with Claude, when ANTHROPIC_API_KEY is set. With no key, or if the call fails, the caller falls back to the
// plain-rules writer in src/shared/story.js, so the editor works the same either way.
import { LIMITS, PERKS, VIBES, validateStory } from '../../shared/story.js';

const API = 'https://api.anthropic.com/v1/messages';
const SYSTEM = `You write the "our story" profile for a small hourly employer (a diner, bagel shop, store, warehouse) on NextHour, a job board. Job seekers read it to decide whether to apply.
Rules: use ONLY facts in the notes. Never invent years, perks, pay, names or claims. Warm, plain, first person plural ("we"). No hype, no buzzwords, no emojis. Short sentences.
If the notes say nothing for a field, return an empty string or empty list for it.
Reply with one JSON object and nothing else, with these keys:
tagline (max ${LIMITS.tagline} chars), about (max ${LIMITS.about}), ownerNote (first person "I", from the owner, max ${LIMITS.ownerNote}), workLike (what a shift is like, max ${LIMITS.workLike}),
perks (array, pick from ${JSON.stringify(PERKS)} or short own phrases), vibes (array, only from ${JSON.stringify(VIBES)}).`;

/** Returns a cleaned story-shaped draft, or null when no key is set. Throws when the service answers badly. */
export async function writeWithAi({ notes, site, business }, { env = process.env, fetchImpl = fetch } = {}) {
  const key = env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const user = `Business: ${business.businessName || ''}\nType: ${business.industry || ''}\nWhere: ${business.location || ''}\nOwner: ${business.contactName || ''}\n\nOwner's notes:\n${notes || '(none)'}\n${site ? `\nText from their website:\n${site}\n` : ''}`;
  const response = await fetchImpl(API, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: env.ANTHROPIC_MODEL || 'claude-haiku-5-5', max_tokens: 1000, system: SYSTEM, messages: [{ role: 'user', content: user }] }),
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) throw new Error(`The AI service answered ${response.status}.`);
  const reply = (await response.json()).content?.find(part => part.type === 'text')?.text || '';
  const json = reply.slice(reply.indexOf('{'), reply.lastIndexOf('}') + 1);
  const { story } = validateStory({ ...JSON.parse(json), ownerName: business.contactName, photos: [] });
  if (!story) throw new Error('The AI answer could not be used.');
  return story;
}
