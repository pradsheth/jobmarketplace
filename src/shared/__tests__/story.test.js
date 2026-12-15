import test from 'node:test';
import assert from 'node:assert/strict';
import { LIMITS, draftStory, replyLabel, replySentence, emptyStory, hasStory, storySections, validateStory } from '../story.js';

const business = { businessName: 'Main Street Bagels', industry: 'Restaurants and cafes', location: 'Downtown San Jose, CA', contactName: 'Dana Lee' };
const NOTES = "We're a family-run bagel shop. My parents opened it in 1987 and I took over. It's busy in the mornings, with a small team and friendly regulars. We give free staff meals and flexible shifts, and we train you.";

test('the draft only restates what the owner said', () => {
  const draft = draftStory(NOTES, business);
  assert.equal(draft.tagline, 'Family-run bagel shop in San Jose, serving the neighborhood since 1987');
  assert.deepEqual(draft.perks.sort(), ['Flexible shifts', 'Free staff meals', 'We train you']);
  assert.deepEqual(draft.vibes.sort(), ['Family-run', 'Fast-paced', 'Friendly regulars', 'Small close team']);
  assert.match(draft.about, /^We're a family-run bagel shop\./, 'the owner’s own introduction is kept, not repeated');
  assert.equal(draftStory('Our bagels are hand-rolled.', business).about, 'Our bagels are hand-rolled.', 'the owner’s words are used as written');
  assert.match(draftStory('My parents opened it in 1987.', business).about, /^Main Street Bagels is a .*bagel shop in San Jose/, 'an introduction is added only when the owner wrote no about text');
  assert.match(draft.ownerNote, /My parents opened it in 1987 and I took over\./);
  assert.doesNotMatch(draft.about, /My parents/, 'first-person lines go to the owner note, not the about text');
  assert.equal(draft.ownerName, 'Dana Lee');
  assert.equal(draft.reply, '', 'the reply promise is always the owner’s own choice');
});

test('a draft never invents perks, years or a headline from nothing', () => {
  const draft = draftStory('We sell hardware and paint.', { businessName: 'Ace Corner', location: 'Austin, TX' });
  assert.deepEqual([draft.perks, draft.vibes, draft.ownerNote, draft.workLike], [[], [], '', '']);
  assert.doesNotMatch(draft.tagline, /\d{4}|years/);
  assert.equal(draftStory('', {}).tagline, '');
});

test('text from a website is used when the owner wrote little', () => {
  const draft = draftStory('', business, 'Fresh bagels baked every morning since 1992. Come say hi.');
  assert.match(draft.tagline, /since 1992/);
  assert.match(draft.about, /Fresh bagels baked every morning/);
});

test('validateStory trims, limits and drops unknown things', () => {
  const { story } = validateStory({ tagline: `  ${'x'.repeat(200)} `, perks: ['Tips', 'Tips', '', 'Free coffee'], vibes: ['Family-run', 'Made up'], reply: 'never', extra: 1 });
  assert.equal(story.tagline.length, LIMITS.tagline);
  assert.deepEqual(story.perks, ['Tips', 'Free coffee']);
  assert.deepEqual(story.vibes, ['Family-run']);
  assert.equal(story.reply, '');
  assert.equal('extra' in story, false);
  assert.ok(validateStory({ photos: [1] }).error);
  assert.ok(validateStory({ photos: ['data:image/svg+xml;base64,AAAA'] }).error, 'only JPEG photos are kept');
  assert.ok(validateStory({ photos: Array(4).fill('data:image/jpeg;base64,AAAA') }).error);
  assert.equal(validateStory({ photos: ['data:image/jpeg;base64,/9j/AAAA'] }).story.photos.length, 1);
});

test('story steps and hasStory', () => {
  assert.equal(hasStory(emptyStory()), false);
  assert.equal(storySections().every(section => !section.done), true);
  const story = { ...emptyStory(), tagline: 'Hi', perks: ['Tips'], photoCount: 2 };
  assert.equal(hasStory(story), true);
  assert.deepEqual(storySections(story).filter(section => section.done).map(section => section.id), ['headline', 'work', 'photos']);
});

test('the about text never says the same thing twice', () => {
  const inputs = [NOTES, "Main Street Bagels is a family-run bagel shop. We bake daily.", "We run a family diner on Lincoln Ave. My dad opened it in 1990.", 'Family bakery since 1975. We train you.'];
  for (const input of inputs) {
    const sentences = draftStory(input, business).about.split(/(?<=[.!?])\s+/).map(item => item.toLowerCase());
    assert.equal(new Set(sentences).size, sentences.length, input);
    assert.equal(draftStory(input, business).about.split(/family-run bagel shop/i).length <= 2, true, `intro repeated for: ${input}`);
  }
});

test('the reply promise reads as a commitment, and the old Same day choice becomes Within 1 day', () => {
  assert.equal(replySentence('one-day'), 'We reply to every applicant within 1 day.');
  assert.equal(replySentence('week'), 'We reply to every applicant within a week.');
  assert.equal(replySentence(''), '');
  assert.equal(replyLabel('same-day'), 'Within 1 day');
  assert.equal(validateStory({ reply: 'same-day' }).story.reply, 'one-day');
  assert.equal(validateStory({ reply: 'whenever' }).story.reply, '');
});
