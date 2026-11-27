import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal, classifyCaption, createAction, dateKey } from '../src/domain.js';
import { editJournal } from '../src/journal-mutations.js';

test('inspiredBy lifecycle in editJournal preserves attribution through add, complete, and removeAction', () => {
  const step = { id: 'step-1', title: 'Bring jars to bulk refill shop', inspiredBy: 'zerowaste_amy' };
  const added = editJournal(blankJournal(), { type: 'addStep', step });
  assert.equal(added.nextSteps.length, 1);
  assert.deepEqual(added.nextSteps[0], {
    id: 'step-1',
    title: 'Bring jars to bulk refill shop',
    inspiredBy: 'zerowaste_amy',
  });

  const action = createAction({
    kind: 'reuse',
    date: dateKey(),
    note: 'Completed inspired plan',
    source: 'next-step',
  });
  const completed = editJournal(added, { type: 'completeStep', id: 'step-1', action });
  assert.equal(completed.actions.length, 1);
  assert.equal(completed.actions[0].id, action.id);
  assert.equal(completed.nextSteps[0].actionId, action.id);
  assert.equal(completed.nextSteps[0].inspiredBy, 'zerowaste_amy');
  assert.equal(completed.nextSteps[0].title, 'Bring jars to bulk refill shop');

  const reverted = editJournal(completed, { type: 'removeAction', id: action.id });
  assert.equal(reverted.actions.length, 0);
  assert.equal(reverted.nextSteps.length, 1);
  assert.equal(reverted.nextSteps[0].actionId, undefined);
  assert.equal('actionId' in reverted.nextSteps[0], false);
  assert.deepEqual(reverted.nextSteps[0], {
    id: 'step-1',
    title: 'Bring jars to bulk refill shop',
    inspiredBy: 'zerowaste_amy',
  });
});

test('classifyCaption matches transport, food, and circular actions and flags uncertain captions', () => {
  const cases = [
    { caption: 'Took the bus across town today', kind: 'bus', category: 'transport', label: 'Took public transport' },
    { caption: 'Rode my bike to the morning market', kind: 'bike', category: 'transport', label: 'Rode my bike' },
    { caption: 'Walked instead of driving to campus', kind: 'walk', category: 'transport', label: 'Walked instead' },
    { caption: 'Cooked a plant-based dinner with friends', kind: 'plant', category: 'food', label: 'Chose a plant-based meal' },
    { caption: 'Ate up my leftovers for lunch', kind: 'leftovers', category: 'food', label: 'Used up leftovers' },
    { caption: 'Brought my reusable cup to the cafe', kind: 'reuse', category: 'circular', label: 'Chose to reuse' },
    { caption: 'Repaired my jacket zipper this evening', kind: 'repair', category: 'circular', label: 'Repaired something' },
    { caption: 'Found a thrifted wool sweater downtown', kind: 'thrift', category: 'circular', label: 'Bought secondhand' },
  ];

  for (const { caption, kind, category, label } of cases) {
    const matches = classifyCaption(caption);
    assert.equal(matches.length, 1, `Expected 1 match for "${caption}"`);
    assert.equal(matches[0].kind, kind);
    assert.equal(matches[0].category, category);
    assert.equal(matches[0].label, label);
    assert.equal(matches[0].confidence, 'Caption match');
  }

  const questionMatches = classifyCaption('Should I ride my bike commute tomorrow?');
  assert.equal(questionMatches.length, 1);
  assert.equal(questionMatches[0].kind, 'bike');
  assert.equal(questionMatches[0].confidence, 'Needs context');

  const uncertainMatches = classifyCaption('Going to try a vegan dinner tonight');
  assert.equal(uncertainMatches.length, 1);
  assert.equal(uncertainMatches[0].kind, 'plant');
  assert.equal(uncertainMatches[0].confidence, 'Needs context');
});

test('editJournal deduplicates actions logged from the same Instagram sourcePostId', () => {
  const firstAction = createAction({
    kind: 'bus',
    date: dateKey(),
    note: 'Logged from post spotlight',
    source: 'instagram',
    sourcePostId: 'instagram:abc123',
  });
  const journal = editJournal(blankJournal(), { type: 'addAction', action: firstAction });
  assert.equal(journal.actions.length, 1);
  assert.equal(journal.actions[0].source, 'instagram');
  assert.equal(journal.actions[0].sourcePostId, 'instagram:abc123');

  const duplicateAction = createAction({
    kind: 'bus',
    date: dateKey(),
    note: 'Duplicate submission from inline widget',
    source: 'instagram',
    sourcePostId: 'instagram:abc123',
  });
  assert.throws(
    () => editJournal(journal, { type: 'addAction', action: duplicateAction }),
    { message: 'This post already has an action in your journal.' },
  );
});
