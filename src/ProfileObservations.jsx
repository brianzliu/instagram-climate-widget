import React, { useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Instagram } from 'lucide-react';
import { normalizeInstagramHandle } from './profile-comparison.js';
import ProfileAvatar from './ProfileAvatar.jsx';

const formatDate = date => new Date(`${date}T12:00:00`)
  .toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

function Observation({ post, logged, onAddAction, onPlanIdea }) {
  const summary = post.finding?.observation?.trim();
  const caption = post.caption?.trim();
  const evidence = post.finding?.evidence?.trim();
  const showEvidence = evidence && evidence !== summary && evidence !== caption;
  const ideaText = summary || caption;

  return <li className="observation-entry">
    <div className="observation-meta">
      <time dateTime={post.date || undefined}>{post.date ? formatDate(post.date) : 'No date'}</time>
      <a href={post.url} target="_blank" rel="noreferrer">
        {post.sourceType === 'highlight' ? post.highlightTitle || 'Original Highlight' : post.sourceType === 'story' ? 'Original story' : 'Original post'}<ExternalLink size={13} />
      </a>
    </div>
    {post.stale && <small className="observation-status">Edited</small>}
    {summary && <p className="observation-summary">{summary}</p>}
    {(caption || showEvidence) && <details className="observation-details">
      <summary>Post details</summary>
      <dl className="observation-context">
        {caption && <div><dt>Caption</dt><dd>{caption}</dd></div>}
        {showEvidence && <div><dt>Evidence</dt><dd>{evidence}</dd></div>}
      </dl>
    </details>}
    {!summary && !caption && !showEvidence && <p className="observation-status">No details</p>}
    {(onAddAction || (onPlanIdea && ideaText)) && (
      <div style={{ marginTop: 10, display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'center' }}>
        {onAddAction && (logged
          ? <span className="observation-logged muted" style={{ fontSize: '.875rem' }}>Saved</span>
          : <button type="button" className="text-button observation-log-btn" onClick={() => onAddAction(post)}>Add to journal</button>)}
        {onPlanIdea && ideaText && (
          <button type="button" className="text-button observation-plan-btn" onClick={() => onPlanIdea(ideaText, post.username)}>Save idea to try</button>
        )}
      </div>
    )}
  </li>;
}

export default function ProfileObservations({
  posts,
  profiles,
  handle,
  journalActions = [],
  onAddAction,
  onBatchAdd,
  onPlanIdea,
  onCompare,
  onDeleteProfile,
  hasFilter = false,
  onClearFilter,
}) {
  const [collapsed, setCollapsed] = useState(() => new Set());
  const normalizedHandle = normalizeInstagramHandle(handle);

  if (!posts.length) {
    return <div className="empty">
      <Instagram size={28} />
      <h3>{hasFilter ? 'No matches.' : 'No scanned posts yet.'}</h3>
      {hasFilter && onClearFilter && (
        <button type="button" className="button secondary" style={{ marginTop: 14 }} onClick={onClearFilter}>Clear filters</button>
      )}
    </div>;
  }

  const avatars = new Map(profiles.map(profile => [normalizeInstagramHandle(profile.username), profile.avatar]));
  const groups = new Map();
  for (const post of posts) {
    const username = normalizeInstagramHandle(post.username);
    if (!groups.has(username)) groups.set(username, []);
    groups.get(username).push(post);
  }

  const loggedPostIds = new Set(journalActions.map(action => action.sourcePostId).filter(Boolean));
  const toggleProfile = username => setCollapsed(current => {
    const next = new Set(current);
    if (next.has(username)) next.delete(username);
    else next.add(username);
    return next;
  });

  return <div className="observation-list">{[...groups].map(([username, entries], index) => {
    const isCollapsed = collapsed.has(username);
    const isMine = Boolean(normalizedHandle && username === normalizedHandle);
    const pendingCount = isMine
      ? entries.filter(post => !post.stale && post.finding?.signal === 'supportive' && !loggedPostIds.has(post.id)).length
      : 0;
    return <section className="observation-profile" key={username} style={{ '--stagger': index }}>
      <header className="observation-heading" style={{ flexWrap: 'wrap' }}>
        <ProfileAvatar username={username} avatar={avatars.get(username)} />
        <div>
          <h3>{username ? <a href={`https://www.instagram.com/${username}/`} target="_blank" rel="noreferrer">@{username}<ExternalLink size={14} /></a> : 'Instagram profile'}</h3>
          <span className="muted" style={{ fontSize: '.875rem' }}>
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            {isMine ? ' · Your profile' : ''}
          </span>
        </div>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          {pendingCount > 0 && onBatchAdd && (
            <button type="button" className="text-button" onClick={() => onBatchAdd(username)}>Review &amp; add ({pendingCount})</button>
          )}
          {username && onCompare && (
            <button type="button" className="text-button" onClick={() => onCompare(username)}>Compare</button>
          )}
          {username && onDeleteProfile && (
            <button type="button" className="text-button" onClick={() => onDeleteProfile(username)}>Delete scan</button>
          )}
          <button type="button" className="icon-button" aria-expanded={!isCollapsed}
            aria-label={`${isCollapsed ? 'Expand' : 'Collapse'} observations for ${username ? `@${username}` : 'profile'}`}
            onClick={() => toggleProfile(username)}>
            {isCollapsed ? <ChevronDown size={18} /> : <ChevronUp size={18} />}
          </button>
        </div>
      </header>
      {!isCollapsed && <ul>{entries.map(post => (
        <Observation key={post.id} post={post} logged={loggedPostIds.has(post.id)} onAddAction={onAddAction} onPlanIdea={onPlanIdea} />
      ))}</ul>}
    </section>;
  })}</div>;
}
