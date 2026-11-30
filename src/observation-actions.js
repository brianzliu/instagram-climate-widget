import { ACTIONS, classifyCaption, createAction, dateKey, monthRange } from './domain.js';
import { journalObservations, observationDate } from './journal-observations.js';
import { normalizeInstagramHandle } from './profile-comparison.js';
import { observationText } from './observation-text.js';

export const INSTAGRAM_SOURCE_POST_ID_RE = /^instagram:[\w.-]{1,120}$/;

/** Returns a calendar-valid YYYY-MM-DD date up to today, or null. */
export function validObservationDate(value, today = dateKey()) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00`);
  if (Number.isNaN(parsed.getTime()) || dateKey(parsed) !== value || value > today) return null;
  return value;
}

/** Suggests an action category, title, and review date from a scanned Instagram post. */
export function inferObservationAction(post, now = new Date()) {
  const today = dateKey(now);
  const currentMonthStart = monthRange(now).start;
  const caption = post?.caption?.trim() || '';
  const summary = observationText(post?.finding);
  const match = classifyCaption(caption)[0] || classifyCaption(`${summary} ${caption}`)[0];
  const kind = match?.kind && ACTIONS.some(action => action.id === match.kind) ? match.kind : 'custom';
  const rawDate = post?.date || observationDate(post || {});
  const originalDate = validObservationDate(rawDate, today);
  const fallbackTitle = post?.highlightTitle ? `${post.highlightTitle} post` : 'Positive Instagram post';
  return {
    kind,
    title: summary || caption || fallbackTitle,
    originalDate,
    suggestedDate: originalDate || today,
    isBeforeCurrentMonth: Boolean(originalDate && originalDate < currentMonthStart),
    reviewReason: match?.reason || 'Confirm the details before saving this observation to your journal.',
  };
}

/** Lists unlogged positive Instagram observations for a profile handle, ready for human review. */
export function unloggedProfileObservations(journal, handle, now = new Date()) {
  const normalized = normalizeInstagramHandle(handle);
  if (!normalized || !journal) return [];
  const loggedIds = new Set((journal.actions || []).map(action => action?.sourcePostId).filter(Boolean));
  return journalObservations(journal)
    .filter(post => (
      !post.stale
      && normalizeInstagramHandle(post.username) === normalized
      && post.finding?.signal === 'supportive'
      && INSTAGRAM_SOURCE_POST_ID_RE.test(post.id || '')
      && !loggedIds.has(post.id)
    ))
    .map(post => ({
      post,
      postId: post.id,
      url: post.url || '',
      ...inferObservationAction(post, now),
    }));
}

/** Validates and builds reviewed Instagram journal action entries. */
export function buildObservationActions(items) {
  return (items || [])
    .filter(item => item?.selected !== false)
    .map(item => {
      if (!INSTAGRAM_SOURCE_POST_ID_RE.test(item?.postId || '')) {
        throw new Error('Choose valid Instagram observations to log.');
      }
      return createAction({
        kind: item.kind || 'custom',
        title: item.title,
        date: item.date,
        note: item.note || '',
        source: 'instagram',
        sourcePostId: item.postId,
      });
    });
}
