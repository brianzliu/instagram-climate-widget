import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal, dateKey } from '../src/domain.js';
import { journalObservations, mergeProfileIntoJournal, observationDate } from '../src/journal-observations.js';

function profile(ids, analyzedAt = '2026-11-12T19:00:00Z') {
  return { id: analyzedAt, username: 'example', analyzedAt, posts: ids.map(id => ({ url: `https://www.instagram.com/p/${id}/`, caption: `Caption ${id}`, publishedAt: '2024-02-29T18:00:00Z', dateSource: 'post permalink time', photoCount: 2 })), analysis: { posts: ids.map((_, i) => ({ index: i + 1, category: 'transport', signal: 'supportive', observation: 'Caption describes a bus trip.', confidence: 'medium', evidence: 'Self-reported in caption.' })) } };
}

test('publication dates are independent of analysis time and respect local calendar boundaries', () => {
  const local = new Date(2026, 0, 31, 23, 30);
  assert.equal(observationDate({ publishedAt: local.toISOString() }), '2026-01-31');
  assert.equal(observationDate({ publishedDate: '2024-02-29' }), '2024-02-29');
  assert.equal(observationDate({ publishedDate: '2025-02-30', analyzedAt: new Date().toISOString() }), null);
  assert.equal(observationDate({ analyzedAt: new Date().toISOString() }), null);
});

test('journal logging deduplicates posts, retains history, and leaves personal action counts unchanged', () => {
  const base = { ...blankJournal(), actions: [{ id: 'mine', date: dateKey() }] };
  const first = mergeProfileIntoJournal(base, profile(['first', 'second']));
  const secondProfile = profile(['second', 'third'], '2026-11-13T19:00:00Z');
  secondProfile.posts[0].publishedAt = null;
  const next = mergeProfileIntoJournal(first, secondProfile);
  assert.equal(next.observedPosts.length, 3); assert.equal(next.observations.length, 1);
  assert.deepEqual(next.actions, base.actions); assert.equal(base.observedPosts.length, 0);
  const repeated = next.observedPosts.find(p => p.id === 'instagram:second');
  assert.equal(repeated.publishedAt, '2024-02-29T18:00:00Z');
  assert.equal(repeated.firstObservedAt, '2026-11-12T19:00:00Z');
  assert.equal(repeated.analyzedAt, '2026-11-13T19:00:00Z');
  assert.equal(repeated.reviewStatus, 'unreviewed'); assert.equal(repeated.images, undefined);
  assert.equal(next.observations[0].savedToJournal, true);
});

test('existing saved profiles migrate into dated observations without inventing missing dates', () => {
  const old = profile(['old', 'undated']); delete old.posts[1].publishedAt;
  const entries = journalObservations({ observations: [old] });
  assert.equal(entries.length, 2); assert.ok(entries[0].date); assert.equal(entries[1].date, null);
  assert.equal(entries[1].caption, 'Caption undated');
  const corrected = profile(['old']); corrected.posts[0].publishedAt = null; corrected.posts[0].publishedDate = '2025-04-02';
  const next = mergeProfileIntoJournal({ observations: [old] }, corrected);
  assert.equal(journalObservations(next).find(p => p.id === 'instagram:old').date, '2025-04-02');
});

test('the journal keeps Highlights and grid posts separate when they have the same ID', () => {
  const grid = { id: 'grid-scan', username: 'sample', posts: [{ url: 'https://www.instagram.com/p/123/' }],
    analysis: { posts: [{ index: 1, signal: 'supportive' }] } };
  const highlight = { id: 'highlight-scan', username: 'sample', posts: [{ url: 'https://www.instagram.com/stories/highlights/123/', highlightTitle: 'Outdoors' }],
    analysis: { posts: [{ index: 1, signal: 'supportive' }] } };
  const journal = mergeProfileIntoJournal(mergeProfileIntoJournal(blankJournal(), grid), highlight);
  const observations = journalObservations(journal);
  assert.equal(observations.length, 2);
  assert.match(observations.find(post => post.sourceType === 'highlight').id, /^instagram:highlight-/);
  assert.equal(observations.find(post => post.sourceType === 'highlight').highlightTitle, 'Outdoors');
  assert.equal(journal.actions.length, 0);
});

test('profile avatars persist locally across scans and reject remote image URLs', () => {
  const avatar = 'data:image/jpeg;base64,abcd';
  const initial = mergeProfileIntoJournal(blankJournal(), { ...profile(['first']), avatar });
  const latest = mergeProfileIntoJournal(initial, { ...profile(['second']), username: 'Example', avatar: 'https://cdninstagram.com/avatar.jpg' });
  assert.equal(latest.observations.length, 1);
  assert.equal(latest.observations[0].avatar, avatar);
  assert.ok(latest.observedPosts.every(post => !('avatar' in post)));
  const other = mergeProfileIntoJournal(latest, { ...profile(['third']), username: 'different', avatar: 'data:image/jpeg;base64,' + 'a'.repeat(48001) });
  assert.equal(other.observations[0].avatar, undefined);
});

test('scan photos stay in local observation records and are replaced when a post revision changes', () => {
  const scan = profile(['photo']);
  scan.analysis.posts[0].signal = 'supportive';
  const preview = 'data:image/jpeg;base64,abcd';
  Object.assign(scan.posts[0], { revision: 'one', photoPreviews: [preview, 'https://cdninstagram.com/photo.jpg'] });
  const initial = mergeProfileIntoJournal(blankJournal(), scan);
  assert.deepEqual(initial.observedPosts[0].photoPreviews, [preview]);
  assert.equal(initial.observations[0].posts[0].photoPreviews, undefined);
  delete scan.posts[0].photoPreviews;
  const same = mergeProfileIntoJournal(initial, scan);
  assert.deepEqual(same.observedPosts[0].photoPreviews, [preview]);
  scan.posts[0].revision = 'two';
  const changed = mergeProfileIntoJournal(same, scan);
  assert.equal(changed.observedPosts[0].photoPreviews, undefined);
});
