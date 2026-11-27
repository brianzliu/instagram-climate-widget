import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal, createAction, dateKey, monthRange } from '../src/domain.js';
import { editJournal } from '../src/journal-mutations.js';
import { buildObservationActions, inferObservationAction, unloggedProfileObservations } from '../src/observation-actions.js';

test('unloggedProfileObservations filters positive unlogged posts for the handle and flags older months', () => {
  const now = new Date();
  const today = dateKey(now);
  const prevMonth = new Date(now.getFullYear(), now.getMonth() - 1, 10);
  const prevDate = dateKey(prevMonth);

  const journal = {
    ...blankJournal(),
    actions: [
      createAction({ kind: 'reuse', date: today, source: 'instagram', sourcePostId: 'instagram:already' }),
    ],
    observedPosts: [
      {
        id: 'instagram:already',
        username: 'My.Profile',
        url: 'https://www.instagram.com/p/already/',
        caption: 'Brought my reusable cup.',
        publishedDate: today,
        finding: { signal: 'supportive', observation: 'Brought a reusable cup.' },
      },
      {
        id: 'instagram:peer1',
        username: 'other_user',
        url: 'https://www.instagram.com/p/peer1/',
        caption: 'Took the bus.',
        publishedDate: today,
        finding: { signal: 'supportive', observation: 'Took the bus.' },
      },
      {
        id: 'instagram:stale1',
        username: 'my.profile',
        url: 'https://www.instagram.com/p/stale1/',
        caption: 'Walked instead of driving.',
        publishedDate: today,
        stale: true,
        finding: { signal: 'supportive', observation: 'Walked to campus.' },
      },
      {
        id: 'instagram:post1',
        username: 'my.profile',
        url: 'https://www.instagram.com/p/post1/',
        caption: 'Took the bus to campus today.',
        publishedDate: today,
        finding: { signal: 'supportive', observation: 'Took the bus to campus.' },
      },
      {
        id: 'instagram:post2',
        username: 'my.profile',
        url: 'https://www.instagram.com/p/post2/',
        caption: 'Old thrifted sweater.',
        publishedDate: prevDate,
        finding: { signal: 'supportive', observation: 'Bought a secondhand sweater.' },
      },
      {
        id: 'instagram:story-my.profile-current',
        username: 'my.profile',
        url: 'https://www.instagram.com/stories/my.profile/',
        sourceType: 'story',
        caption: '',
        publishedDate: null,
        finding: { signal: 'supportive', observation: 'Cooked a plant-based dinner tonight.' },
      },
      {
        id: 'instagram:uncertain1',
        username: 'my.profile',
        url: 'https://www.instagram.com/p/uncertain1/',
        caption: 'Nice sunset.',
        publishedDate: today,
        finding: { signal: 'uncertain', observation: 'Enjoying the outdoors.' },
      },
    ],
  };

  const pending = unloggedProfileObservations(journal, '@my.profile', now);
  assert.deepEqual(pending.map(item => item.postId), ['instagram:post1', 'instagram:post2', 'instagram:story-my.profile-current']);

  const first = pending.find(item => item.postId === 'instagram:post1');
  assert.equal(first.kind, 'bus');
  assert.equal(first.originalDate, today);
  assert.equal(first.isBeforeCurrentMonth, false);

  const older = pending.find(item => item.postId === 'instagram:post2');
  assert.equal(older.kind, 'thrift');
  assert.equal(older.originalDate, prevDate);
  assert.equal(older.isBeforeCurrentMonth, true);

  const story = pending.find(item => item.postId === 'instagram:story-my.profile-current');
  assert.equal(story.kind, 'plant');
  assert.equal(story.originalDate, null);
  assert.equal(story.suggestedDate, today);
  assert.equal(story.isBeforeCurrentMonth, false);

  const inferred = inferObservationAction({
    caption: 'Biking to class',
    publishedDate: monthRange(now).start,
    finding: { observation: 'Biked to campus.' },
  }, now);
  assert.equal(inferred.kind, 'bike');
  assert.equal(inferred.isBeforeCurrentMonth, false);
});

test('addInstagramActions batch mutation validates, logs multiple entries, and deduplicates by sourcePostId', () => {
  const today = dateKey();
  const base = editJournal(blankJournal(), {
    type: 'addAction',
    action: createAction({ kind: 'reuse', date: today, source: 'instagram', sourcePostId: 'instagram:existing' }),
  });

  const actions = buildObservationActions([
    { postId: 'instagram:existing', selected: true, kind: 'reuse', title: 'Reused bottle', date: today },
    { postId: 'instagram:post-1', selected: true, kind: 'bus', title: 'Took bus', date: today },
    { postId: 'instagram:highlight-42', selected: true, kind: 'plant', title: 'Vegan tacos', date: today },
    { postId: 'instagram:story-my.profile-2026-11-27', selected: true, kind: 'custom', title: 'Fixed bicycle brake', date: today },
    { postId: 'instagram:skipped', selected: false, kind: 'walk', title: 'Walked', date: today },
  ]);

  assert.equal(actions.length, 4);

  const updated = editJournal(base, { type: 'addInstagramActions', actions });
  assert.equal(updated.actions.length, 4);
  assert.deepEqual(
    updated.actions.map(action => action.sourcePostId),
    ['instagram:existing', 'instagram:post-1', 'instagram:highlight-42', 'instagram:story-my.profile-2026-11-27'],
  );

  assert.throws(
    () => editJournal(base, { type: 'addInstagramActions', actions: [{ kind: 'bus', title: 'Bad', date: today, source: 'manual', sourcePostId: 'instagram:post-2' }] }),
    { message: 'Choose valid Instagram actions for your journal.' },
  );
  assert.throws(
    () => editJournal(base, { type: 'addInstagramActions', actions: [{ kind: 'bus', title: 'Bad', date: today, source: 'instagram', sourcePostId: 'bad-id' }] }),
    { message: 'Choose valid Instagram actions for your journal.' },
  );
});
