import React from 'react';
import { ExternalLink, Instagram } from 'lucide-react';
import { normalizeInstagramHandle } from './profile-comparison.js';
import ProfileAvatar from './ProfileAvatar.jsx';

const formatDate = date => new Date(`${date}T12:00:00`)
  .toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });

function Observation({ post }) {
  const summary = post.finding?.observation?.trim();
  const caption = post.caption?.trim();
  const evidence = post.finding?.evidence?.trim();
  const showEvidence = evidence && evidence !== summary && evidence !== caption;

  return <li className="observation-entry">
    <div className="observation-meta">
      <time dateTime={post.date || undefined}>{post.date ? formatDate(post.date) : 'Published date unknown'}</time>
      <a href={post.url} target="_blank" rel="noreferrer">
        {post.sourceType === 'highlight' ? post.highlightTitle || 'Original Highlight' : 'Original post'}<ExternalLink size={13} />
      </a>
    </div>
    {post.stale && <small className="observation-status">Edited since last scan</small>}
    {summary && <p className="observation-summary">{summary}</p>}
    {(caption || showEvidence) && <dl className="observation-context">
      {caption && <div><dt>Caption</dt><dd>{caption}</dd></div>}
      {showEvidence && <div><dt>Evidence</dt><dd>{evidence}</dd></div>}
    </dl>}
    {!summary && !caption && !showEvidence && <p className="observation-status">No details captured.</p>}
  </li>;
}

export default function ProfileObservations({ posts, profiles }) {
  if (!posts.length) return <div className="empty"><Instagram size={28} /><h3>No Instagram observations here yet.</h3></div>;

  const avatars = new Map(profiles.map(profile => [normalizeInstagramHandle(profile.username), profile.avatar]));
  const groups = new Map();
  for (const post of posts) {
    const username = normalizeInstagramHandle(post.username);
    if (!groups.has(username)) groups.set(username, []);
    groups.get(username).push(post);
  }

  return <div className="observation-list">{[...groups].map(([username, entries]) =>
    <section className="observation-profile" key={username}>
      <header className="observation-heading">
        <ProfileAvatar username={username} avatar={avatars.get(username)} />
        <h3>{username ? <a href={`https://www.instagram.com/${username}/`} target="_blank" rel="noreferrer">@{username}<ExternalLink size={14} /></a> : 'Instagram profile'}</h3>
      </header>
      <ul>{entries.map(post => <Observation post={post} key={post.id} />)}</ul>
    </section>
  )}</div>;
}
