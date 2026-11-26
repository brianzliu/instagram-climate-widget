import { test } from 'node:test';
import assert from 'node:assert/strict';
import { recapData, recapSvg } from '../src/dashboard-recap.js';

test('recap calendar uses the selected day or the dates in its week and month', () => {
  const anchor = new Date(2024, 1, 29);
  const actions = [
    { date: '2024-02-29', title: 'Rode my bike', source: 'next-step' },
    { date: '2024-02-29', title: 'Used up leftovers' },
  ];
  const daily = recapData(actions, anchor, 'day');
  assert.deepEqual(daily.days.map(day => [day.date, day.total]), [['2024-02-29', 2]]);
  assert.equal(daily.summary.days, 1);
  assert.equal(daily.changesTried, 1);
  const weekly = recapData(actions, anchor, 'week');
  assert.equal(weekly.days.length, 7);
  assert.equal(weekly.days[0].date, '2024-02-26');
  const monthly = recapData(actions, anchor, 'month');
  assert.equal(monthly.offset, 3);
  assert.equal(monthly.days.length, 29);
  assert.equal(monthly.days.at(-1).total, 2);
});

test('recap export escapes a journal title and identifies demo data', () => {
  const svg = recapSvg({
    actions: [{ date: '2024-02-29', title: 'Bus <ride> & coffee' }],
    anchor: new Date(2024, 1, 29),
    period: 'day',
    dateLabel: 'Feb 29, 2024',
    demo: true,
  });
  assert.match(svg, /Fictional demo/);
  assert.match(svg, /Bus &lt;ride&gt; &amp; coffee/);
  assert.doesNotMatch(svg, /<ride>/);
});
