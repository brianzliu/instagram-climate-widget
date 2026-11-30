import React, { useState } from 'react';
import { Check, ExternalLink, Instagram } from 'lucide-react';
import { ACTIONS, dateKey, monthRange } from './domain.js';
import { buildObservationActions } from './observation-actions.js';
import { observationText } from './observation-text.js';
import './gallery-import.css';

const formatShortDate = date => new Date(`${date}T12:00:00`)
  .toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

export default function ObservationReview({ items, handle, onSave, onClose }) {
  const today = dateKey();
  const currentMonthStart = monthRange(new Date()).start;
  const [drafts, setDrafts] = useState(() => items.map(item => ({
    postId: item.postId,
    url: item.url,
    sourceType: item.post.sourceType,
    highlightTitle: item.post.highlightTitle,
    summary: observationText(item.post.finding) || item.post.caption?.trim() || item.title,
    selected: true,
    kind: item.kind,
    title: item.title,
    originalDate: item.originalDate,
    date: item.suggestedDate,
    note: '',
  })));
  const [useTodayForOlder, setUseTodayForOlder] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const selected = drafts.filter(item => item.selected);
  const olderCount = drafts.filter(item => item.originalDate && item.originalDate < currentMonthStart).length;
  const thisMonthSelectedCount = selected.filter(item => item.date >= currentMonthStart && item.date <= today).length;

  function update(index, patch) {
    setError('');
    setDrafts(current => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  }

  function toggleUseToday(checked) {
    setUseTodayForOlder(checked);
    setError('');
    setDrafts(current => current.map(item => {
      if (!item.originalDate || item.originalDate >= currentMonthStart) return item;
      return { ...item, date: checked ? today : item.originalDate };
    }));
  }

  function setAllSelected(nextSelected) {
    setError('');
    setDrafts(current => current.map(item => ({ ...item, selected: nextSelected })));
  }

  async function submit(event) {
    event.preventDefault();
    if (!selected.length || saving) return;
    setSaving(true);
    setError('');
    try {
      const actions = buildObservationActions(drafts);
      await onSave(actions);
      onClose();
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  if (!items.length) {
    return <div className="gallery-import">
      <p className="muted">All positive findings from {handle ? `@${handle}` : 'this profile'} are already in your journal.</p>
    </div>;
  }

  return <form className="gallery-import" onSubmit={submit}>
    <p className="form-note">
      Confirm which scanned posts from {handle ? `@${handle}` : 'your profile'} should be added as personal journal actions.
    </p>
    {olderCount > 0 && (
      <label className="gallery-import-check observation-review-older-toggle">
        <input
          type="checkbox"
          checked={useTodayForOlder}
          disabled={saving}
          onChange={event => toggleUseToday(event.target.checked)}
        />
        <span>
          Log {olderCount} older {olderCount === 1 ? 'post' : 'posts'} with today’s date ({formatShortDate(today)}) so {olderCount === 1 ? 'it counts' : 'they count'} this month
        </span>
      </label>
    )}
    <div className="gallery-import-toolbar">
      <span className="muted">{selected.length} of {drafts.length} selected</span>
      <div className="gallery-import-toolbar-actions">
        <button type="button" className="text-button" disabled={saving || selected.length === drafts.length} onClick={() => setAllSelected(true)}>Select all</button>
        <button type="button" className="text-button" disabled={saving || selected.length === 0} onClick={() => setAllSelected(false)}>Clear selection</button>
      </div>
    </div>
    {error && <p role="alert" className="error">{error}</p>}
    <div className="gallery-import-list">
      {drafts.map((item, index) => (
        <fieldset key={item.postId} className="gallery-import-item" disabled={saving}>
          <legend className="gallery-import-sr">Instagram observation {index + 1}</legend>
          <div className="observation-review-head">
            <div className="observation-review-summary">
              <strong>{item.summary}</strong>
              <small className="muted">
                {item.originalDate ? formatShortDate(item.originalDate) : 'No Instagram date (using today)'}
                {item.highlightTitle ? ` · ${item.highlightTitle}` : ''}
                {item.url && (
                  <>
                    {' · '}
                    <a href={item.url} target="_blank" rel="noreferrer" className="observation-review-link">
                      View <ExternalLink size={12} />
                    </a>
                  </>
                )}
              </small>
            </div>
            <label className="gallery-import-check">
              <input
                type="checkbox"
                checked={item.selected}
                aria-label={`Include ${item.summary}`}
                onChange={event => update(index, { selected: event.target.checked })}
              />
              Include
            </label>
          </div>
          {item.selected && (
            <div className="gallery-import-fields">
              <label>Action
                <select value={item.kind} onChange={event => update(index, { kind: event.target.value })}>
                  {ACTIONS.map(action => <option key={action.id} value={action.id}>{action.label}</option>)}
                  <option value="custom">Write my own</option>
                </select>
              </label>
              {item.kind === 'custom' && (
                <label>Description
                  <input
                    required
                    maxLength={600}
                    value={item.title}
                    onChange={event => update(index, { title: event.target.value })}
                  />
                </label>
              )}
              <label>Date
                <input
                  type="date"
                  required
                  max={today}
                  value={item.date}
                  onChange={event => update(index, { date: event.target.value })}
                />
                {item.date < currentMonthStart && (
                  <small className="muted">Before this month — switch period or use today’s date to count this month.</small>
                )}
              </label>
            </div>
          )}
        </fieldset>
      ))}
    </div>
    {selected.length > 0 && thisMonthSelectedCount < selected.length && (
      <p className="muted observation-review-month-note" role="status">
        {thisMonthSelectedCount} of {selected.length} selected {selected.length === 1 ? 'action is' : 'actions are'} dated in this month.
      </p>
    )}
    <button className="button primary full" disabled={!selected.length || saving}>
      <Instagram size={16} />
      {saving
        ? 'Saving…'
        : selected.length
          ? `Add ${selected.length} ${selected.length === 1 ? 'action' : 'actions'}`
          : 'Add actions'}
      <Check size={16} />
    </button>
  </form>;
}
