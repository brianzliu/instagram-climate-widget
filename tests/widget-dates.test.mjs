import { test } from 'node:test';
import assert from 'node:assert/strict';
import { datedActions } from '../src/widget-dates.js';

test('widget dates use local calendar weeks and put undated actions last', () => {
  const today = new Date(2026, 10, 19, 12);
  const sources = [{}, { publishedDate: '2026-08-25' }, { publishedDate: '2026-11-15' },
    { publishedDate: '2026-11-19' }, { publishedDate: '2026-11-16' }, { publishedDate: '2026-11-18' },
    { publishedDate: '2026-02-31' }];
  assert.deepEqual(datedActions(sources.map(source => ({ source })), today).map(action => action.label),
    ['Today', 'Yesterday', 'This week', 'Last week', 'Aug. 2026', 'Date unknown', 'Date unknown']);
});

test('publication timestamps are used when a date-only value is unavailable', () => {
  const publishedAt = new Date(2026, 7, 25, 12).toISOString();
  const now = new Date(2026, 10, 19, 12);
  const [action] = datedActions([{ source: { publishedAt, analyzedAt: now.toISOString() } }], now);
  assert.equal(action.label, 'Aug. 2026');
});
