import React, { useId, useState } from 'react';
import { ArrowUpRight, CalendarDays, Download, Sparkles, Sprout } from 'lucide-react';
import { chartBuckets, periodRange } from './domain.js';
import { getProfileComparisons, longestDayStreak } from './profile-comparison.js';
import { ClimateComparison } from './ClimateComparison.jsx';
import { recapData } from './dashboard-recap.js';
import './dashboard-views.css';

const shortDate = date => new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const actionCount = total => `${total} ${total === 1 ? 'action' : 'actions'}`;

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
                <span aria-hidden="true" className="stack" style={{ height: `${bucket.total / max * 100}%` }}><span className="action-bar" /></span>
              </button>
            : <div className="bar-track" aria-hidden="true" />}
          <span className="bar-label" aria-hidden="true">{period !== 'month' || index === 0 || (index + 1) % 5 === 0 ? bucket.label : ''}</span>
        </div>)}
        {focusBucket && <div id={tooltipId} role="tooltip" className="chart-detail" style={{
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

export function Overview({ actions, journal, handle, anchor, period, demo, onOpenRecap, onOpenCommunity }) {
  const recent = [...actions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 3);
  const streak = longestDayStreak(actions.map(action => action.date));
  const peers = getProfileComparisons(journal, periodRange(anchor, period))
    .filter(peer => peer.username !== handle).slice(0, 3);
  const periodKey = periodRange(anchor, period).start;

  return <>
    <div className="stats-row overview-stats">
      <div>
        <span>Actions logged<Sprout size={22} aria-hidden="true" /></span>
        <strong>{actions.length}<small>{actions.length === 1 ? 'action' : 'actions'}</small></strong>
        {recent.length ? <ul className="overview-action-list">
          {recent.map(action => <li key={action.id}><span>{action.title}</span><time dateTime={action.date}>{shortDate(action.date)}</time></li>)}
        </ul> : <p className="overview-stat-note">No actions logged this period.</p>}
      </div>
      <div>
        <span>Day streak<CalendarDays size={22} aria-hidden="true" /></span>
        <strong>{streak}<small>{streak === 1 ? 'day' : 'days'}</small></strong>
        <p className="overview-stat-note">Your longest run this period</p>
        {peers.length ? <div className="overview-peer-streaks">
          <span>From dated findings in profile scans</span>
          <ul>{peers.map(peer => <li key={peer.username}>
            <span>@{peer.username}</span><span>{peer.datedCount ? `${peer.streak} ${peer.streak === 1 ? 'day' : 'days'}` : 'No dated findings'}</span>
          </li>)}</ul>
        </div> : <button className="text-button overview-peer-link" onClick={onOpenCommunity}>Compare in Community<ArrowUpRight size={14} /></button>}
      </div>
    </div>
    <div className="overview-feature-row">
      <section className="overview-trend" aria-labelledby="trend-heading">
        <h2 id="trend-heading">Your actions over time</h2>
        <TrendChart key={`${period}-${periodKey}`} actions={actions} anchor={anchor} period={period} />
      </section>
      <aside className="overview-recap-link">
        <Sparkles size={28} aria-hidden="true" />
        <h3>Climate Wrapped</h3>
        <button className="text-button" onClick={onOpenRecap}>Open recap<ArrowUpRight size={16} /></button>
      </aside>
    </div>
    <ClimateComparison actions={actions} demo={demo} />
  </>;
}

export function ClimateWrapped({ actions, anchor, period, dateLabel, demo, recapEnded, onLogAction, onDownload }) {
  const [selection, setSelection] = useState(null);
  const detailsId = useId();
  const hasRecap = recapEnded && actions.length > 0;
  const { days, offset, summary, changesTried, highlight } = recapData(hasRecap ? actions : [], anchor, period);
  const calendarKey = `${period}-${days[0].date}-${demo}`;
  const selectedDay = days.find(day => day.total && selection?.calendar === calendarKey && day.date === selection.date)
    || days.find(day => day.date === highlight?.date);
  return <>
    <section className="recap-ticket" aria-label={`Recap for ${dateLabel}`}>
      <div className="recap-ticket-body">
        <div className="recap-ticket-summary">
          <p>{dateLabel}{demo && <span className="recap-fictional">Fictional demo</span>}</p>
          {hasRecap ? <>
            <div className="recap-ticket-count"><strong>{summary.total}</strong><span>{summary.total === 1 ? 'Action' : 'Actions'} logged</span></div>
            <dl className="recap-ticket-facts">
              <div><dt>Days with an action</dt><dd>{summary.days}</dd></div>
              {changesTried > 0 && <div><dt>Changes tried</dt><dd>{changesTried}</dd></div>}
            </dl>
          </> : <div className="recap-ticket-message">
            <h2>{recapEnded ? 'No actions in this period' : 'This recap is still growing'}</h2>
            <p>{recapEnded ? 'Log an action for this period to see a recap.' : 'Your recap is ready after this period ends.'}</p>
          </div>}
        </div>
        <div className={`recap-calendar recap-calendar-${period}`} role={hasRecap ? 'group' : 'img'} aria-label={`Calendar for ${dateLabel}`}>
          {period !== 'day' && ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(day => <span className="recap-weekday" key={day} aria-hidden="true">{day}</span>)}
          {days.map((day, index) => {
            const style = index === 0 ? { gridColumnStart: offset + 1 } : undefined;
            const dayNumber = Number(day.date.slice(-2));
            return day.total > 0
              ? <button key={day.date} type="button" className="recap-day" data-activity={Math.min(day.total, 2)}
                  style={style} aria-label={`${shortDate(day.date)}, ${actionCount(day.total)}`}
                  aria-pressed={day.date === selectedDay?.date} aria-controls={detailsId}
                  onClick={() => setSelection({ calendar: calendarKey, date: day.date })}>
                  {dayNumber}<small>{day.total > 99 ? '99+' : day.total}</small>
                </button>
              : <span key={day.date} className="recap-day" style={style} aria-hidden="true">{dayNumber}</span>;
          })}
        </div>
      </div>
      <div className="recap-ticket-stub">
        {hasRecap ? <>
          <div id={detailsId} aria-live="polite" aria-atomic="true">
            {selectedDay && <div key={selectedDay.date} className="recap-day-details">
              <span>{shortDate(selectedDay.date)} · {actionCount(selectedDay.total)}</span>
              <ul>{selectedDay.entries.map(action => <li key={action.id}>{action.title}</li>)}</ul>
            </div>}
          </div>
          <button className="button secondary" onClick={onDownload}><Download size={16} />Save my recap</button>
        </> : <button className="button secondary" onClick={onLogAction}>Log an action</button>}
      </div>
    </section>
    {hasRecap && <ClimateComparison actions={actions} demo={demo} />}
  </>;
}
