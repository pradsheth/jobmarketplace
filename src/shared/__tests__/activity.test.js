import test from 'node:test';
import assert from 'node:assert/strict';
import { activityFeed } from '../activity.js';

const today = '2026-12-15';
const app = (change = {}) => ({ id: 'a1', listingId: 'l1', title: 'Closing host', employer: 'Diner', stage: 'applied', unread: 0, interview: null, ...change });

test('an empty account has an empty feed', () => {
  assert.deepEqual(activityFeed({ today }), []);
});

test('interviews come first, then messages, invitations and new matches', () => {
  const feed = activityFeed({
    today,
    applications: [app({ id: 'm', unread: 2 }), app({ id: 'i', interview: { slot: '2026-12-16T15:00' } }), app({ id: 'v', stage: 'invited', title: 'Cashier' })],
    matches: [{ job: { id: 'j1', datePosted: '2026-12-14' }, match: { tier: 'great' } }, { job: { id: 'j2', datePosted: '2026-12-01' }, match: { tier: 'great' } }]
  });
  assert.deepEqual(feed.map(item => item.id), ['interview:i', 'message:m', 'invite:v', 'new-matches']);
  assert.equal(feed[0].text, 'Interview for Closing host tomorrow at 3:00 PM');
  assert.equal(feed[1].text, 'Diner sent 2 messages about Closing host');
  assert.equal(feed[3].text, '1 new match since yesterday');
});

test('past or far-off interviews, finished applications and jobs already applied to are left out; the feed is capped', () => {
  const feed = activityFeed({
    today,
    applications: [app({ id: 'p', interview: { slot: '2026-12-10T09:00' } }), app({ id: 'f', interview: { slot: '2026-12-30T09:00' } }), app({ id: 'd', stage: 'declined', interview: { slot: '2026-12-16T09:00' } })],
    matches: [{ job: { id: 'l1', datePosted: '2026-12-15' }, match: { tier: 'great' } }]
  });
  assert.deepEqual(feed, []);
  const many = Array.from({ length: 8 }, (_, i) => app({ id: `x${i}`, unread: 1 }));
  assert.equal(activityFeed({ today, applications: many }).length, 4);
});
