import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal, chartBuckets, classifyCaption, createAction, dateKey, demoJournal, inRange, monthRange, periodRange, stats } from '../src/domain.js';
import { editJournal } from '../src/journal-mutations.js';

test('ranges cross year and leap-day boundaries without dropping dates', () => {
  assert.deepEqual(periodRange(new Date(2024, 1, 29), 'day'), { start: '2024-02-29', end: '2024-03-01' });
  assert.deepEqual(monthRange(new Date(2024, 1, 15)), { start: '2024-02-01', end: '2024-03-01' });
  assert.deepEqual(periodRange(new Date(2026, 0, 1), 'week'), { start: '2025-12-29', end: '2026-01-05' });
  assert.equal(chartBuckets([], new Date(2024, 1, 15), 'month').length, 29);
  assert.deepEqual(inRange([{ date: '2024-02-29' }, { date: '2024-03-01' }], monthRange(new Date(2024, 1, 15))), [{ date: '2024-02-29' }]);
});
test('actions validate real dates and avoid invented emissions fields', () => {
  const a = createAction({ kind: 'bus', date: dateKey(), note: '  Campus bus  ' });
  assert.equal(a.note, 'Campus bus'); assert.equal(a.title, 'Took public transport'); assert.equal(a.emissions, undefined);
  assert.throws(() => createAction({ kind: 'bus', date: '2025-02-30' }));
  assert.throws(() => createAction({ kind: 'invalid', date: dateKey() }));
  assert.throws(() => createAction({ kind: 'bus', date: '2099-01-01' }));
});
test('sample actions are bounded by today and never seed the personal journal', () => {
  const today = new Date(2026, 0, 1); const demo = demoJournal(today);
  assert.equal(inRange(demo.actions, monthRange(today)).length, 28);
  assert.ok(demo.actions.every(a => a.date <= '2026-01-01'));
  assert.equal(blankJournal().actions.length, 0);
  const summary = stats(demo.actions);
  assert.equal(Object.values(summary.categories).reduce((a,b) => a+b), summary.total);
});
test('ambiguous or negated caption matches require context', () => {
  assert.equal(classifyCaption('I took the bus to campus')[0].kind, 'bus');
  assert.equal(classifyCaption("I didn't take the bus")[0].confidence, 'Needs context');
  assert.equal(classifyCaption('Would you try a vegan meal?')[0].confidence, 'Needs context');
  assert.deepEqual(classifyCaption('My favorite blue sky'), []);
});
test('updateAction validates fields and preserves id, source, and sourcePostId', () => {
  const original = createAction({
    kind: 'bus',
    date: '2026-01-10',
    note: 'Morning commute',
    source: 'instagram',
    sourcePostId: 'instagram:abc123',
    tripMiles: 2.5,
  });
  const photo = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
  const journal = editJournal(blankJournal(), { type: 'addAction', action: { ...original, photos: [photo] } });

  const updatedJournal = editJournal(journal, {
    type: 'updateAction',
    id: original.id,
    kind: 'custom',
    title: '  Bike-share across town  ',
    date: '2026-01-11',
    note: '  Sunny afternoon  ',
    comparisonTopic: 'travel',
    tripMiles: 4.2,
  });
  assert.equal(updatedJournal.actions.length, 1);
  const updated = updatedJournal.actions[0];
  assert.equal(updated.id, original.id);
  assert.equal(updated.source, 'instagram');
  assert.equal(updated.sourcePostId, 'instagram:abc123');
  assert.equal(updated.kind, 'custom');
  assert.equal(updated.title, 'Bike-share across town');
  assert.equal(updated.date, '2026-01-11');
  assert.equal(updated.note, 'Sunny afternoon');
  assert.equal(updated.comparisonTopic, 'travel');
  assert.equal(updated.tripMiles, 4.2);
  assert.deepEqual(updated.photos, [photo]);

  const clearedPhotos = editJournal(updatedJournal, {
    type: 'updateAction',
    id: original.id,
    kind: 'bike',
    date: '2026-01-11',
    note: '',
    photos: [],
  });
  assert.equal(clearedPhotos.actions[0].photos, undefined);
  assert.equal(clearedPhotos.actions[0].title, 'Rode my bike');

  assert.throws(
    () => editJournal(journal, { type: 'updateAction', id: 'missing-id', kind: 'bus', date: '2026-01-10' }),
    /no longer in your journal/
  );
  assert.throws(
    () => editJournal(journal, { type: 'updateAction', id: original.id, kind: 'bus', date: '2099-01-01' }),
    /valid date/
  );
  assert.throws(
    () => editJournal(journal, { type: 'updateAction', id: original.id, kind: 'bus', date: '2026-01-10', tripMiles: 0 }),
    /above 0/
  );
  assert.throws(
    () => editJournal(journal, { type: 'updateAction', id: original.id, kind: 'bus', date: '2026-01-10', tripMiles: 26000 }),
    /25,000 miles/
  );
  assert.throws(
    () => editJournal(journal, { type: 'updateAction', id: original.id, kind: 'bus', date: '2026-01-10', photos: ['not-a-jpeg'] }),
    /valid photos/
  );
});
