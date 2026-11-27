import { useMemo, useState } from 'react';
import { ArrowUpRight, ExternalLink, Heart, Instagram, Lightbulb, Pencil, Sprout, Trash2 } from 'lucide-react';
import ProfileAvatar from './ProfileAvatar.jsx';
import { CATEGORIES, classifyCaption } from './domain.js';
import { journalObservations } from './journal-observations.js';
import { getProfileComparisons, normalizeInstagramHandle, PROFILE_SIGNALS } from './profile-comparison.js';
import './profile-comparison.css';

const reactions = [
  { id: 'cheer', label: 'Cheer', icon: Heart },
  { id: 'inspired', label: 'Inspired', icon: Sprout },
  { id: 'useful', label: 'Useful idea', icon: Lightbulb },
];

function InstagramLink({ className }) {
  return <a className={className} href="https://www.instagram.com/" target="_blank" rel="noreferrer">Open Instagram<ArrowUpRight size={14} /></a>;
}

function ProfileHeading({ username, profile, avatar, mine, unloggedSelfCount = 0, onSetHandle, onDeleteProfile, onViewPosts, onReviewSelf }) {
  return <div className={`profile-column ${mine ? 'profile-column-mine' : 'profile-column-peer'}`}>
    <div className="profile-column-name">
      {username && <ProfileAvatar username={username} avatar={avatar ?? profile?.avatar} />}
      <div className="profile-column-identity">
        {mine && <small>My Instagram profile</small>}
        {username ? <strong>@{username}</strong> : mine ? null : <span>No other profiles scanned</span>}
      </div>
    </div>
    <div className="profile-column-tools">
      {mine && unloggedSelfCount > 0 && onReviewSelf && (
        <button type="button" className="text-button" onClick={onReviewSelf}>Review &amp; add ({unloggedSelfCount})</button>
      )}
      {mine && (username
        ? <button type="button" className="icon-button" onClick={onSetHandle} aria-label="Edit my Instagram handle" title="Edit handle"><Pencil size={15} /></button>
        : <button type="button" className="text-button" onClick={onSetHandle}>Add your handle</button>)}
      {!mine && username && onViewPosts && (
        <button type="button" className="text-button" onClick={() => onViewPosts(username)}>View posts</button>
      )}
      {!mine && username && (
        <a className="icon-button" href={`https://www.instagram.com/${username}/`} target="_blank" rel="noreferrer"
          aria-label={`Open @${username} on Instagram`} title="Open on Instagram"><ExternalLink size={15} /></a>
      )}
      {profile && onDeleteProfile && <button type="button" className="icon-button" onClick={() => onDeleteProfile(username)} aria-label={`Delete scan for @${username}`} title="Delete scan"><Trash2 size={16} /></button>}
      {!mine && !username && <InstagramLink className="text-button" />}
    </div>
    {mine && username && !profile && <small className="profile-scan-needed">Scan this profile to compare.</small>}
  </div>;
}

function FindingCount({ row, signal }) {
  if (!row) return <span className="profile-no-data" aria-label="No scan data">–</span>;
  const count = row.signals[signal];
  const percent = row.analyzed ? count / row.analyzed * 100 : 0;
  return <div className="profile-finding-count">
    <span className="profile-finding-track" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
    <strong>{count}</strong>
  </div>;
}

function streakLabel(row) {
  if (!row) return <span className="profile-no-data" aria-label="No scan data">–</span>;
  if (!row.datedCount) return <span className="profile-no-data">No dates</span>;
  return `${row.streak} ${row.streak === 1 ? 'day' : 'days'}`;
}

export default function ProfileComparison({ handle, myAvatar, journal, unloggedSelfCount = 0, onReviewSelf, onSetHandle, onReact, onDeleteProfile, onViewPosts, onPlanIdea }) {
  const profiles = useMemo(() => getProfileComparisons(journal), [journal]);
  const [selectedPeer, setSelectedPeer] = useState('');
  const username = normalizeInstagramHandle(handle);
  const self = profiles.find(profile => profile.username === username);
  const peers = profiles.filter(profile => profile.username !== username);
  const peer = peers.find(profile => profile.username === selectedPeer) ?? peers[0];
  const activeReactions = peer && Object.hasOwn(journal.profileReactions || {}, peer.username)
    ? journal.profileReactions[peer.username] : [];

  const { peerIdea, peerHighlights, sharedThemes } = useMemo(() => {
    if (!peer) return { peerIdea: '', peerHighlights: [], sharedThemes: [] };
    const allObservations = journalObservations(journal);
    const peerPosts = allObservations.filter(
      post => !post.stale && normalizeInstagramHandle(post.username) === peer.username && post.finding?.signal === 'supportive',
    );
    const inferCategory = post => {
      if (post.finding?.category && CATEGORIES[post.finding.category]) return post.finding.category;
      return classifyCaption(`${post.finding?.observation || ''} ${post.caption || ''}`)[0]?.category || null;
    };
    const myCategories = new Set([
      ...(journal.actions || []).map(a => a.category).filter(c => CATEGORIES[c]),
      ...allObservations
        .filter(post => !post.stale && username && normalizeInstagramHandle(post.username) === username && post.finding?.signal === 'supportive')
        .map(inferCategory)
        .filter(Boolean),
    ]);
    const peerCategories = new Set(peerPosts.map(inferCategory).filter(Boolean));
    const shared = [...peerCategories].filter(cat => myCategories.has(cat)).map(cat => CATEGORIES[cat].short);
    const highlights = peerPosts
      .filter(post => post.finding?.observation?.trim())
      .slice(0, 3)
      .map(post => ({
        id: post.id,
        text: post.finding.observation.trim(),
        category: inferCategory(post),
      }));
    return {
      peerIdea: highlights[0]?.text || '',
      peerHighlights: highlights,
      sharedThemes: shared,
    };
  }, [journal, peer, username]);

  if (!profiles.length) return <section className="profile-comparison-empty">
    <Instagram aria-hidden="true" size={28} />
    <h2>No profiles scanned yet</h2>
    <p className="profile-comparison-tip">Scan an Instagram profile with the extension to compare.</p>
    <div className="profile-comparison-empty-actions">
      <InstagramLink className="button secondary" />
      {onSetHandle && <button type="button" className="button secondary" onClick={onSetHandle}>Add your handle</button>}
    </div>
  </section>;

  return <section className="profile-comparison" aria-labelledby="profile-comparison-title">
    <header className="profile-comparison-header">
      <h2 id="profile-comparison-title">Compare profiles</h2>
      {peers.length > 0 && <label className="profile-selector">Compare with
        <select value={peer.username} onChange={event => setSelectedPeer(event.target.value)}>
          {peers.map(profile => <option key={profile.username} value={profile.username}>@{profile.username}</option>)}
        </select>
      </label>}
    </header>
    <table className="profile-comparison-table">
      <colgroup><col className="profile-metric-column" /><col /><col /></colgroup>
      <thead><tr>
        <td />
        <th scope="col"><ProfileHeading username={username} profile={self} avatar={self?.avatar || myAvatar} mine unloggedSelfCount={unloggedSelfCount} onSetHandle={onSetHandle} onDeleteProfile={onDeleteProfile} onReviewSelf={onReviewSelf} /></th>
        <th scope="col"><ProfileHeading username={peer?.username} profile={peer} onDeleteProfile={onDeleteProfile} onViewPosts={onViewPosts} /></th>
      </tr></thead>
      <tbody>
        <tr><th scope="row">Posts checked</th><td>{self?.analyzed ?? '–'}</td><td>{peer?.analyzed ?? '–'}</td></tr>
        {PROFILE_SIGNALS.map(({ id, label }) => <tr key={id}>
          <th scope="row">{label}</th>
          <td className="profile-findings-mine"><FindingCount row={self} signal={id} /></td>
          <td className="profile-findings-peer"><FindingCount row={peer} signal={id} /></td>
        </tr>)}
        <tr><th scope="row">Best streak</th><td>{streakLabel(self)}</td><td>{streakLabel(peer)}</td></tr>
      </tbody>
    </table>
    <p className="profile-comparison-note">Based on scanned posts &amp; Highlights.</p>
    {peer && (sharedThemes.length > 0 || peerHighlights.length > 0) && (
      <div className="profile-peer-insights">
        {sharedThemes.length > 0 && (
          <p className="profile-shared-themes">
            <strong>Shared themes:</strong> {sharedThemes.join(' · ')}
          </p>
        )}
        {peerHighlights.length > 0 && (
          <ul className="profile-peer-highlights" aria-label={`Highlights from @${peer.username}`}>
            {peerHighlights.map(item => (
              <li key={item.id}>
                <span>{item.text}</span>
                {onPlanIdea && (
                  <button type="button" className="text-button" onClick={() => onPlanIdea(item.text, peer.username)}>
                    Try this ↗
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    )}
    {peer && <div className="profile-reactions">
      <span>React to @{peer.username}’s scan</span>
      <div role="group" aria-label={`Local reactions to @${peer.username}’s scan`}>
        {reactions.map(({ id, label, icon: Icon }) => <button key={id} type="button" data-reaction={id} aria-pressed={activeReactions.includes(id)} onClick={() => onReact(peer.username, id)}>
          <Icon aria-hidden="true" size={16} />{label}
        </button>)}
      </div>
    </div>}
    {peer && activeReactions.includes('useful') && onPlanIdea && (
      <div className="profile-plan-prompt">
        <button type="button" className="text-button" onClick={() => onPlanIdea(peerIdea, peer.username)}>
          Save an idea to try ↗
        </button>
      </div>
    )}
  </section>;
}
