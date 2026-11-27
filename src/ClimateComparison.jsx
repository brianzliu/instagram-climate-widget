import React, { useState } from 'react';
import { ArrowUpRight } from 'lucide-react';
import { climateFacts, comparisonTopic, MAX_TRIP_MILES, summarizeComparisons } from './climate-facts.js';

const formatPercent = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const format = value => `${formatPercent.format(value)}%`;

export function ComparisonFields({ topic, setTopic, miles, setMiles }) {
  return <>
    {setTopic && <label>Compare with (optional)
      <select value={topic} onChange={event => setTopic(event.target.value)}>
        <option value="">No comparison</option>
        {climateFacts.map(fact => <option key={fact.id} value={fact.id}>{fact.label}</option>)}
      </select>
    </label>}
    {topic === 'travel' && (
      <label>Miles (optional)
        <input type="number" step="any" min="0" max={MAX_TRIP_MILES} inputMode="decimal"
          placeholder="e.g. 2.5" value={miles} onChange={event => setMiles(event.target.value)} />
      </label>
    )}
  </>;
}

export function EditComparison({ action, onSave }) {
  const [topic, setTopic] = useState(() => comparisonTopic(action));
  const [miles, setMiles] = useState(action.tripMiles ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  return <form onSubmit={async event => {
    event.preventDefault();
    setSaving(true);
    setError('');
    try { await onSave(topic, miles === '' ? null : Number(miles)); }
    catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }}>
    <p>{action.title}</p>
    <ComparisonFields topic={topic} setTopic={setTopic} miles={miles} setMiles={setMiles} />
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary" disabled={saving}>Save comparison</button>
  </form>;
}

export function ClimateComparison({ actions, demo = false, onEditAction }) {
  const [selected, setSelected] = useState(null);
  const comparisons = summarizeComparisons(actions);
  if (!actions.length) return null;
  if (!comparisons.length) return <section className="section climate-comparison">
    <h2>In context</h2>
    <p className="fact-note">Edit an action to pick a climate comparison.</p>
  </section>;
  const fact = comparisons.find(item => item.id === selected) || comparisons[0];
  const firstTravel = fact.id === 'travel' && !fact.measured && onEditAction
    ? actions.find(action => comparisonTopic(action) === 'travel')
    : null;

  return <section className="section climate-comparison">
    <div className="section-heading">
      <h2>In context</h2>
      {comparisons.length > 1 && <div className="fact-options" role="group" aria-label="Climate comparisons">
        {comparisons.map(item => <button key={item.id} type="button" aria-pressed={item.id === fact.id}
          className="button secondary" onClick={() => setSelected(item.id)}>{item.label}</button>)}
      </div>}
    </div>
    <div key={fact.id} className="fact-panel">
      <p className="fact-count" aria-live="polite"><strong>{fact.count}</strong> {fact.action[fact.count === 1 ? 0 : 1]}{demo ? ' · Demo' : ''}</p>
      <h3>{fact.title}</h3>
      <ul className="fact-bars" aria-label={fact.title}>{fact.bars.map(([label, value], index) => {
        const personal = fact.id === 'travel' && fact.measured > 0 && index === 0;
        const barLabel = personal ? (demo ? 'Demo trips' : 'Your trips') : (fact.id === 'travel' ? 'All U.S. trips' : label);
        return <li key={label}>
          <div><span>{barLabel}</span><strong>{format(value)}</strong></div>
          <div className="fact-track" aria-hidden="true"><span className={personal ? 'personal-bar' : ''} style={{ width: `${value}%` }} /></div>
        </li>;
      })}</ul>
      {fact.id === 'travel' && (fact.measured
        ? <p className="fact-note">{fact.short} of {fact.measured} {fact.measured === 1 ? 'trip was' : 'trips were'} under 3 miles.</p>
        : <p className="fact-note">
            Add trip distances to compare.
            {firstTravel && <> <button type="button" className="text-button" onClick={() => onEditAction(firstTravel)}>Add distance</button></>}
          </p>)}
      <div className="fact-footer">
        {fact.note && <details className="fact-details"><summary>About this stat</summary><p>{fact.note}</p></details>}
        <a className="fact-source" href={fact.url} target="_blank" rel="noreferrer">{fact.source}<ArrowUpRight size={14} /></a>
      </div>
    </div>
  </section>;
}
