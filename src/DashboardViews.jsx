import React, { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, CalendarDays, Download, Instagram, Sparkles, Sprout } from 'lucide-react';
import { CATEGORIES, chartBuckets, dateKey, periodRange } from './domain.js';
import { longestDayStreak } from './profile-comparison.js';
import { ClimateComparison } from './ClimateComparison.jsx';
import { recapData } from './dashboard-recap.js';
import './dashboard-views.css';

const shortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const actionCount = total => `${total} ${total === 1 ? 'action' : 'actions'}`;

const QUICK_LOGS = [
  ['bus', 'Took transit'],
  ['plant', 'Plant-based meal'],
  ['reuse', 'Reused item'],
];

function rollingActiveDays(actions = []) {
  if (!actions.length) return 0;
  const today = dateKey();
  const start = new Date();
  start.setDate(start.getDate() - 29);
  const minDate = dateKey(start);
  return new Set(actions.filter(action => action.date >= minDate && action.date <= today).map(action => action.date)).size;
}

function useCountUp(target, resetKey) {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const [value, setValue] = useState(target);

  useEffect(() => {
    if (reduced || !target) {
      setValue(target);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const duration = 380;
    const tick = now => {
      const progress = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(Math.round(target * eased));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, resetKey, reduced]);

  return reduced ? target : value;
}

function TrendChart({ actions, anchor, period }) {
  const [active, setActive] = useState(null);
  const tooltipId = useId();
  const buckets = chartBuckets(actions, anchor, period);
  const max = Math.ceil(Math.max(2, ...buckets.map(bucket => bucket.total)) / 2) * 2;
  const describe = bucket => period === 'year' ? bucket.label : shortDate(bucket.date);
  const focusBucket = buckets.find(bucket => bucket.date === active && bucket.total);

  return <div className="chart-wrap overview-chart">
    <div className="chart-axis" aria-hidden="true"><span>{max}</span><span>{max / 2}</span><span>0</span></div>
    <div className="chart">
      <div className="chart-grid" role="img" aria-label={`${period} action chart. ${buckets.map(bucket => `${describe(bucket)}, ${actionCount(bucket.total)}`).join(', ')}`}>
        <i /><i /><i />
      </div>
      <div className="chart-bars" onPointerLeave={event => {
        if (!event.currentTarget.contains(document.activeElement)) setActive(null);
      }} onKeyDown={event => {
        if (event.key === 'Escape') setActive(null);
      }}>
        {buckets.map((bucket, index) => <div className="bar-column" key={bucket.date}>
          {bucket.total > 0
            ? <button type="button" className="bar-track" aria-label={`${describe(bucket)}, ${actionCount(bucket.total)}`}
                aria-describedby={active === bucket.date ? tooltipId : undefined}
                onFocus={() => setActive(bucket.date)} onBlur={() => setActive(null)}
                onPointerEnter={event => { if (event.pointerType === 'mouse') setActive(bucket.date); }}
                onClick={() => setActive(bucket.date)}>
                <span key={`${bucket.date}-${bucket.total}`} aria-hidden="true" className="stack" style={{ height: `${bucket.total / max * 100}%`, '--i': Math.min(index, 16) }}><span className="action-bar" /></span>
              </button>
            : <div className="bar-track" aria-hidden="true" />}
          <span className="bar-label" aria-hidden="true">{period !== 'month' || index === 0 || (index + 1) % 5 === 0 ? bucket.label : ''}</span>
        </div>)}
        {focusBucket && <div key={focusBucket.date} id={tooltipId} role="tooltip" className="chart-detail" style={{
          '--position': `${(buckets.indexOf(focusBucket) + .5) / buckets.length * 100}%`,
          '--height': focusBucket.total / max,
        }}>
          <strong>{describe(focusBucket)} <span>{actionCount(focusBucket.total)}</span></strong>
          <ul>{focusBucket.entries.slice(0, 4).map(action => <li key={action.id}>{action.title}</li>)}</ul>
          {focusBucket.total > 4 && <p>+{focusBucket.total - 4} more</p>}
        </div>}
      </div>
    </div>
  </div>;
}

export function Overview({
  actions,
  journal,
  handle = '',
  anchor,
  period,
  demo,
  celebrateKey,
  lastAddedId,
  unloggedObservations = [],
  onReviewObservations,
  onOpenRecap,
  onOpenCommunity,
  onQuickLog,
  onLogAction,
}) {
  const [quickBusy, setQuickBusy] = useState('');
  const [justLogged, setJustLogged] = useState('');
  const [celebrating, setCelebrating] = useState(false);
  const justLoggedTimer = useRef(null);
  const celebrateTimer = useRef(null);
  const prevCelebrateKey = useRef(celebrateKey);
  const recent = [...actions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const streak = longestDayStreak(actions.map(action => action.date));
  const active30 = rollingActiveDays(journal?.actions || []);
  const periodKey = periodRange(anchor, period).start;
  const displayCount = useCountUp(actions.length, periodKey);
  const displayStreak = useCountUp(streak, periodKey);

  useEffect(() => () => {
    clearTimeout(justLoggedTimer.current);
    clearTimeout(celebrateTimer.current);
  }, []);

  useEffect(() => {
    if (celebrateKey && celebrateKey !== prevCelebrateKey.current) {
      prevCelebrateKey.current = celebrateKey;
      setCelebrating(true);
      clearTimeout(celebrateTimer.current);
      celebrateTimer.current = setTimeout(() => setCelebrating(false), 700);
    } else {
      prevCelebrateKey.current = celebrateKey;
    }
  }, [celebrateKey]);

  async function handleQuickLog(kind) {
    if (!onQuickLog || quickBusy) return;
    setQuickBusy(kind);
    try {
      await onQuickLog(kind);
      setJustLogged(kind);
      clearTimeout(justLoggedTimer.current);
      justLoggedTimer.current = setTimeout(() => setJustLogged(''), 900);
      if (celebrateKey === undefined) {
        setCelebrating(true);
        clearTimeout(celebrateTimer.current);
        celebrateTimer.current = setTimeout(() => setCelebrating(false), 700);
      }
    } finally {
      setQuickBusy('');
    }
  }

  return <>
    <div className="stats-row overview-stats">
      <div className={celebrating ? 'is-celebrating' : undefined}>
        <span>Actions logged<Sprout size={22} aria-hidden="true" /></span>
        <strong>{displayCount}<small>{actions.length === 1 ? 'action' : 'actions'}</small></strong>
        {recent.length ? <ul className="overview-action-list">
          {recent.map(action => (
            <li key={action.id} className={action.id === lastAddedId ? 'just-added' : undefined}>
              <span>{action.title}</span><time dateTime={action.date}>{shortDate(action.date)}</time>
            </li>
          ))}
        </ul> : <p className="overview-stat-note">
          Nothing logged yet.
          {onLogAction && <> <button type="button" className="text-button" onClick={onLogAction}>Log one</button></>}
        </p>}
      </div>
      <div>
        <span>Day streak<CalendarDays size={22} aria-hidden="true" /></span>
        <strong>{displayStreak}<small>{streak === 1 ? 'day' : 'days'}</small></strong>
        <p className="overview-stat-note">{active30 > 0 ? `${active30} of the last 30 days` : 'Log a few days to build a streak'}</p>
        <button type="button" className="overview-peer-link" onClick={onOpenCommunity}>Compare in Community<ArrowUpRight size={14} /></button>
      </div>
    </div>
    {onQuickLog && <div className="quick-log-bar" role="group" aria-label="Quick log action">
      <span>Quick log</span>
      <div className="overview-quick-log">
        {QUICK_LOGS.map(([kind, label]) => (
          <button
            key={kind}
            type="button"
            className={`overview-quick-chip${justLogged === kind ? ' just-logged' : ''}`}
            disabled={Boolean(quickBusy)}
            onClick={() => handleQuickLog(kind)}
          >
            {label}
          </button>
        ))}
      </div>
    </div>}
    {!demo && unloggedObservations.length > 0 && onReviewObservations && (
      <div className="overview-review-bar">
        <div className="overview-review-copy">
          <Instagram size={17} aria-hidden="true" />
          <span>
            <strong>{unloggedObservations.length} scanned {unloggedObservations.length === 1 ? 'post' : 'posts'}</strong>
            {handle ? ` from @${handle}` : ''} ready to review &amp; add
          </span>
        </div>
        <button type="button" className="button secondary" onClick={onReviewObservations}>
          Review &amp; add ({unloggedObservations.length})
        </button>
      </div>
    )}
    <div className="overview-feature-row">
      <section className="overview-trend" aria-labelledby="trend-heading">
        <h2 id="trend-heading">Over time</h2>
        <TrendChart key={`${period}-${periodKey}`} actions={actions} anchor={anchor} period={period} />
      </section>
      <aside className="overview-recap-link">
        <Sparkles size={28} aria-hidden="true" />
        <h3>Climate Wrapped</h3>
        <p className="overview-recap-teaser">{actions.length ? `${actions.length} logged` : 'Monthly recap'}</p>
        <button type="button" className="text-button" onClick={onOpenRecap}>Open recap<ArrowUpRight size={16} /></button>
      </aside>
    </div>
    <ClimateComparison actions={actions} demo={demo} />
  </>;
}

export function ClimateWrapped({ actions, anchor, period, dateLabel, demo, recapEnded, onLogAction, onDownload, onJumpToCurrent }) {
  const [selection, setSelection] = useState(null);
  const detailsId = useId();
  const hasRecap = recapEnded && actions.length > 0;
  const hasPreview = !hasRecap && actions.length > 0;
  const showTicket = hasRecap || hasPreview;
  const { days, offset, summary, changesTried, highlight } = recapData(showTicket ? actions : [], anchor, period);
  const calendarKey = `${period}-${days[0].date}-${demo}`;
  const displayTotal = useCountUp(summary.total, `${calendarKey}-${summary.total}`);
  const selectedDay = days.find(day => day.total && selection?.calendar === calendarKey && day.date === selection.date)
    || days.find(day => day.date === highlight?.date);
  let activeCounter = 0;

  return <>
    <section className="recap-ticket" aria-label={`Recap for ${dateLabel}`}>
      <div className="recap-ticket-body">
        <div className="recap-ticket-summary">
          <p>
            {dateLabel}
            {demo && <span className="recap-fictional">Fictional demo</span>}
            {hasPreview && <span className="recap-preview-pill">Preview</span>}
          </p>
          {showTicket ? <>
            <div className="recap-ticket-count"><strong>{displayTotal}</strong><span>{summary.total === 1 ? 'Action' : 'Actions'} logged</span></div>
            <dl className="recap-ticket-facts">
              <div><dt>Active days</dt><dd>{summary.days}</dd></div>
              {changesTried > 0 && <div><dt>Changes tried</dt><dd>{changesTried}</dd></div>}
              {Object.entries(CATEGORIES).map(([id, category]) => summary.categories[id] > 0 && (
                <div key={id}><dt>{category.short}</dt><dd>{summary.categories[id]}</dd></div>
              ))}
            </dl>
          </> : <div className="recap-ticket-message">
            <h2>{recapEnded ? 'Nothing logged yet' : 'Still growing'}</h2>
            <p>{recapEnded ? 'Log an action to see your recap.' : 'Ready after this period ends.'}</p>
          </div>}
        </div>
        <div className={`recap-calendar recap-calendar-${period}`} role={showTicket ? 'group' : 'img'} aria-label={`Calendar for ${dateLabel}`}>
          {period !== 'day' && ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span className="recap-weekday" key={day} aria-hidden="true">{day}</span>)}
          {days.map((day, index) => {
            const firstOffset = index === 0 ? { gridColumnStart: offset + 1 } : undefined;
            const tileIndex = Math.min(index, 30);
            const dayNumber = Number(day.date.slice(-2));
            if (day.total > 0) {
              const activeIndex = activeCounter++;
              return <button key={day.date} type="button" className="recap-day" data-activity={Math.min(day.total, 2)}
                style={{ ...firstOffset, '--day-idx': activeIndex, '--tile-idx': tileIndex }} aria-label={`${shortDate(day.date)}, ${actionCount(day.total)}`}
                aria-pressed={day.date === selectedDay?.date} aria-controls={detailsId}
                onClick={() => setSelection({ calendar: calendarKey, date: day.date })}>
                {dayNumber}<small>{day.total > 99 ? '99+' : day.total}</small>
              </button>;
            }
            return <span key={day.date} className="recap-day" style={{ ...firstOffset, '--tile-idx': tileIndex }} aria-hidden="true">{dayNumber}</span>;
          })}
        </div>
      </div>
      <div className="recap-ticket-stub">
        {showTicket ? <>
          <div id={detailsId} aria-live="polite" aria-atomic="true">
            {selectedDay && <div key={selectedDay.date} className="recap-day-details">
              <span>{shortDate(selectedDay.date)} · {actionCount(selectedDay.total)}</span>
              <ul>{selectedDay.entries.map(action => <li key={action.id}>{action.title}</li>)}</ul>
            </div>}
          </div>
          <button type="button" className="button secondary" onClick={onDownload}><Download size={16} />Save recap</button>
        </> : <div className="recap-stub-actions">
          {recapEnded && onJumpToCurrent && (
            <button type="button" className="button secondary" onClick={onJumpToCurrent}>Preview this month</button>
          )}
          <button type="button" className="button secondary" onClick={onLogAction}>Log an action</button>
        </div>}
      </div>
    </section>
    {showTicket && <ClimateComparison actions={actions} demo={demo} />}
  </>;
}
