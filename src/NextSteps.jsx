import React, { useState } from 'react';
import { ArrowRight, Check, Sprout } from 'lucide-react';

const STARTER_IDEAS = [
  'Take transit instead of driving for one errand',
  'Pack a reusable cup or bottle this week',
  'Cook one plant-based meal with pantry staples',
  'Drop off old electronics at an e-waste site',
];

export function NextSteps({ steps, onPlan, onComplete, onRemove, onViewAction }) {
  const completed = steps.filter(step => step.actionId).length;
  return <div className="next-steps">
    <div className="section-heading">
      <div><h2>One change to try</h2><p>Pick a practical alternative for next time. Try it, then log what worked.</p></div>
      <button type="button" className="button secondary" onClick={() => onPlan(null)}>Make a plan</button>
    </div>
    {completed > 0 && <p className="steps-milestone"><Sprout size={18} />{completed} {completed === 1 ? 'change tried' : 'changes tried'}</p>}
    {steps.length === 0 ? (
      <div className="empty bordered" style={{ padding: '28px 18px', textAlign: 'left' }}>
        <p style={{ marginBottom: 12 }}>Start small with an optional idea, or write your own plan:</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {STARTER_IDEAS.map(idea => (
            <button key={idea} type="button" className="button secondary" style={{ fontSize: '.9rem', minHeight: 38, padding: '7px 14px' }}
              onClick={() => onPlan(idea)}>
              {idea}
            </button>
          ))}
        </div>
      </div>
    ) : (
      <ul className="steps-list">{steps.map(step => <li key={step.id}>
        <div><strong>{step.title}</strong>{step.actionId && <p><Check size={15} /> Tried it</p>}</div>
        <div className="inline-actions">
          {!step.actionId ? (
            <button type="button" className="button secondary" onClick={() => onComplete(step)}>I tried it<ArrowRight size={14} /></button>
          ) : (
            <>
              <button type="button" className="button secondary" onClick={() => onPlan(step.title)}>Try again</button>
              {onViewAction && <button type="button" className="text-button" onClick={() => onViewAction(step.actionId)}>View in journal</button>}
            </>
          )}
          <button type="button" className="text-button" aria-label={`Remove plan: ${step.title}`} onClick={() => onRemove(step.id)}>Remove plan</button>
        </div>
      </li>)}</ul>
    )}
  </div>;
}

export function PlanForm({ idea, onSave }) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  return <form onSubmit={async event => {
    event.preventDefault();
    const title = new FormData(event.currentTarget).get('title').trim();
    if (!title) { setError('Write one thing you can try.'); return; }
    setBusy(true);
    try { await onSave({ id: crypto.randomUUID(), title }); }
    catch (e) { setError(e.message); }
    finally { setBusy(false); }
  }}>
    {idea && <p className="plan-idea">Starting idea — adjust it below so it fits your week.</p>}
    <label>What could you do differently next time?
      <textarea key={idea || 'blank'} name="title" rows={3} required maxLength={300}
        defaultValue={idea || ''}
        placeholder="Take old electronics to a drop-off instead of throwing them out." />
    </label>
    <p className="form-note">Your plan stays in this browser. It counts in Climate Wrapped after you log what you did.</p>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary" disabled={busy}>Save private plan</button>
  </form>;
}
