import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal } from '../src/domain.js';
import { editJournal } from '../src/journal-mutations.js';
import { communityFeedPosts, getProfileComparisons, longestDayStreak } from '../src/profile-comparison.js';

function scannedProfile(username, posts) {
  return {
    username,
    posts: posts.map(({ id, date }) => ({ url: `https://www.instagram.com/p/${id}/`, publishedDate: date })),
    analysis: { posts: posts.map(({ signal }, index) => ({ index: index + 1, signal })) },
  };
}

test('profile comparisons keep legacy scans, skip stale findings, and use only dated positives for streaks', () => {
  const journal = {
    observations: [scannedProfile('Reader', [
      { id: 'one', date: '2024-02-28', signal: 'supportive' },
      { id: 'two', date: '2024-02-29', signal: 'supportive' },
      { id: 'three', date: '2024-03-01', signal: 'uncertain' },
      { id: 'four', signal: 'supportive' },
      { id: 'five', date: '2024-03-02', signal: 'supportive' },
      { id: 'six', date: '2024-03-03', signal: 'notAnalyzed' },
    ])],
    observedPosts: [{ id: 'instagram:five', username: 'reader', stale: true, publishedDate: '2024-03-02', finding: { signal: 'supportive' } }],
  };
  const [profile] = getProfileComparisons(journal);
  assert.equal(profile.username, 'reader');
  assert.equal(profile.analyzed, 4);
  assert.equal(profile.supportive, 3);
  assert.equal(profile.datedCount, 2);
  assert.equal(profile.streak, 2);
  assert.equal(profile.signals.uncertain, 1);
  const [march] = getProfileComparisons(journal, { start: '2024-03-01', end: '2024-04-01' });
  assert.equal(march.analyzed, 1);
  assert.equal(march.streak, 0);
});

test('streaks count actual adjacent days across month and DST boundaries', () => {
  assert.equal(longestDayStreak(['2024-02-28', '2024-02-29', '2024-03-01', '2024-03-01', '2024-03-03', '2024-02-30']), 3);
  assert.equal(longestDayStreak(['2024-03-09', '2024-03-10', '2024-03-11']), 3);
  assert.equal(longestDayStreak([]), 0);
});

test('activity comparisons count explicit actions and skip scenery, stale posts, and uncompleted findings', () => {
  const observedPosts = [
    { finding: { signal: 'supportive', observation: 'Took a hike in a park.' } },
    { finding: { signal: 'supportive', observation: 'Shared a photo of a park trail.' } },
    { finding: { signal: 'supportive', observation: 'Palm trees frame the entrance.' } },
    { finding: { signal: 'supportive', activity: 'repair', observation: 'Made a torn jacket wearable again.' } },
    { finding: { signal: 'supportive', activity: 'walking' }, stale: true },
    { finding: { signal: 'notAnalyzed', activity: 'walking' } },
    { finding: { signal: 'supportive', activity: 'none', observation: 'Went for a walk.' } },
  ].map((post, i) => ({ ...post, id: `instagram:${i}`, username: 'example' }));
  assert.deepEqual(getProfileComparisons({ observedPosts })[0].activities, { walking: 1, repair: 1 });
});

test('profile reactions toggle independently and are removed with their profile', () => {
  const base = { ...blankJournal(), observations: [scannedProfile('Reader', []), scannedProfile('another', [])] };
  const toggle = (journal, reaction, username = '@Reader') => editJournal(journal, { type: 'toggleProfileReaction', username, reaction });
  const reacted = toggle(toggle(toggle(base, 'cheer'), 'useful'), 'inspired', 'another');
  assert.deepEqual(reacted.profileReactions, { reader: ['cheer', 'useful'], another: ['inspired'] });
  assert.deepEqual(toggle(reacted, 'cheer').profileReactions.reader, ['useful']);
  assert.throws(() => toggle(reacted, 'invalid'), /valid reaction/);
  assert.throws(() => toggle(reacted, 'cheer', 'missing'), /no longer/);
  const removed = editJournal(reacted, { type: 'removeProfile', username: 'reader' });
  assert.deepEqual(removed.profileReactions, { another: ['inspired'] });
  assert.deepEqual(removed.observations.map(profile => profile.username), ['another']);
});

test('communityFeedPosts builds a sorted feed with category badges and logged status', () => {
  const journal = {
    ...blankJournal(),
    actions: [{ id: 'a1', kind: 'bus', date: '2026-11-12', sourcePostId: 'instagram:mine-1' }],
    observedPosts: [
      {
        id: 'instagram:mine-1',
        username: 'RealMaleEpicFace',
        url: 'https://www.instagram.com/p/mine-1/',
        caption: 'Took the bus to campus.',
        publishedDate: '2026-11-10',
        finding: { signal: 'supportive', observation: 'Took the bus to campus.' },
      },
      {
        id: 'instagram:peer-1',
        username: 'bri_woodd',
        url: 'https://www.instagram.com/p/peer-1/',
        caption: 'Vegan lunch bowl',
        publishedDate: '2026-11-12',
        finding: { signal: 'supportive', observation: 'Made a vegan lunch bowl.' },
      },
      {
        id: 'instagram:stale-1',
        username: 'bri_woodd',
        stale: true,
        publishedDate: '2026-11-15',
        finding: { signal: 'supportive', observation: 'Old finding.' },
      },
    ],
  };

  const feed = communityFeedPosts(journal);
  assert.equal(feed.length, 2);
  assert.equal(feed[0].id, 'instagram:peer-1');
  assert.equal(feed[0].category.short, 'Food');
  assert.equal(feed[0].logged, false);
  assert.equal(feed[1].id, 'instagram:mine-1');
  assert.equal(feed[1].category.short, 'Transport');
  assert.equal(feed[1].logged, true);
});

test('photo themes count once per post and use saved tags when available', () => {
  const observedPosts = [
    { signal: 'supportive', activity: 'none', attributes: ['sunset', 'coastal', 'sunset', 'unknown'], evidence: 'A boat.' },
    { signal: 'supportive', activity: 'none', evidence: 'Boats in a coastal harbor at sunset.' },
    { signal: 'supportive', attributes: [], evidence: 'A mountain.' },
    { signal: 'uncertain', attributes: ['wildlife'] },
  ].map((finding, index) => ({ id: `instagram:${index}`, username: 'example', finding }));
  assert.deepEqual(getProfileComparisons({ observedPosts })[0].activities, { sunset: 2, coastal: 2, watercraft: 1 });
});
