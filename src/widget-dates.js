import { dateKey, periodRange } from './domain.js';
import { observationDate } from './journal-observations.js';

const monthYear = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });

function daysBefore(today, days) {
  const date = new Date(today);
  date.setDate(date.getDate() - days);
  return dateKey(date);
}

export function datedActions(actions, now = new Date()) {
  const today = dateKey(now);
  const yesterday = daysBefore(now, 1);
  const thisWeek = periodRange(now, 'week').start;
  const lastWeek = daysBefore(new Date(`${thisWeek}T12:00:00`), 7);
  return actions
    .map(action => ({ ...action, date: observationDate(action.source || {}) }))
    .sort((left, right) => (right.date || '').localeCompare(left.date || ''))
    .map(action => {
      const { date } = action;
      let label = 'Date unknown';
      if (date === today) label = 'Today';
      else if (date === yesterday) label = 'Yesterday';
      else if (date >= thisWeek && date < today) label = 'This week';
      else if (date >= lastWeek && date < thisWeek) label = 'Last week';
      else if (date) {
        const [month, year] = monthYear.format(new Date(`${date}T12:00:00`)).split(' ');
        label = `${month === 'May' ? month : `${month}.`} ${year}`;
      }
      return { ...action, label };
    });
}
