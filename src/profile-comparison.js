import { dateKey } from './domain.js';
import { journalObservations, observationDate } from './journal-observations.js';

export const PROFILE_SIGNALS = [
  { id: 'supportive', label: 'Positive findings' },
  { id: 'uncertain', label: 'Unclear findings' },
  { id: 'higherImpact', label: 'Follow-up suggested' },
  { id: 'notRelevant', label: 'No climate connection' },
];

export const PROFILE_REACTIONS = ['cheer', 'inspired', 'useful'];

export function normalizeInstagramHandle(value) {
  const handle = typeof value === 'string' ? value.trim().replace(/^@/, '').toLowerCase() : '';
  return /^[a-z0-9._]{1,30}$/.test(handle) ? handle : '';
}

export function longestDayStreak(dates) {
  const days = [...new Set(dates.filter(date => observationDate({ publishedDate: date })))].sort();
  let previous, longest = 0, current = 0;
  for (const day of days) {
    const date = new Date(`${day}T12:00:00`);
    date.setDate(date.getDate() - 1);
    current = previous === dateKey(date) ? current + 1 : 1;
    longest = Math.max(longest, current);
    previous = day;
  }
  return longest;
}

export function getProfileComparisons(journal, range) {
  const profiles = new Map();
  const rowFor = username => {
    const handle = normalizeInstagramHandle(username);
    if (!handle) return null;
    if (!profiles.has(handle)) profiles.set(handle, {
      username: handle,
      analyzed: 0,
      signals: Object.fromEntries(PROFILE_SIGNALS.map(({ id }) => [id, 0])),
      dates: new Set(),
    });
    return profiles.get(handle);
  };

  // Preserve profiles whose scans have no usable findings or known publication dates.
  for (const profile of journal.observations || []) {
    const row = rowFor(profile.username);
    if (row && !row.avatar && profile.avatar) row.avatar = profile.avatar;
  }
  for (const post of journalObservations(journal)) {
    const row = rowFor(post.username);
    const signal = post.finding?.signal;
    if (!row || post.stale || !Object.hasOwn(row.signals, signal)) continue;
    if (range && (!post.date || post.date < range.start || post.date >= range.end)) continue;
    row.analyzed++;
    row.signals[signal]++;
    if (signal === 'supportive' && post.date) row.dates.add(post.date);
  }

  return [...profiles.values()].map(({ dates, ...row }) => ({
    ...row,
    supportive: row.signals.supportive,
    datedCount: dates.size,
    streak: longestDayStreak([...dates]),
  }));
}
