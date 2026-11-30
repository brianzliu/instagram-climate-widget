import { useMemo, useState } from 'react';
import { ArrowUpRight, ExternalLink, Heart, Instagram, Lightbulb, Pencil, Sprout, Trash2 } from 'lucide-react';
import ProfileAvatar from './ProfileAvatar.jsx';
import { journalObservations } from './journal-observations.js';
import { POST_ACTIVITIES, postActivity } from './post-activities.js';
import { communityFeedPosts, getProfileComparisons, normalizeInstagramHandle } from './profile-comparison.js';
import './profile-comparison.css';

const shortFeedDate = date => (date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Recent');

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

export default function ProfileComparison({ handle, myAvatar, journal, unloggedSelfCount = 0, onReviewSelf, onAddAction, onSetHandle, onReact, onDeleteProfile, onViewPosts, onPlanIdea }) {
  const profiles = useMemo(() => getProfileComparisons(journal), [journal]);
  const feedItems = useMemo(() => communityFeedPosts(journal), [journal]);
  const [selectedPeer, setSelectedPeer] = useState('');
  const [feedAuthor, setFeedAuthor] = useState('all');
  const [showAllFeed, setShowAllFeed] = useState(false);
  const username = normalizeInstagramHandle(handle);
  const self = profiles.find(profile => profile.username === username);
  const peers = profiles.filter(profile => profile.username !== username);
  const peer = peers.find(profile => profile.username === selectedPeer) ?? peers[0];
  const activeReactions = peer && Object.hasOwn(journal.profileReactions || {}, peer.username)
    ? journal.profileReactions[peer.username] : [];
  const filteredFeed = feedAuthor === 'all'
    ? feedItems
    : feedItems.filter(item => item.username === feedAuthor);
  const visibleFeed = showAllFeed || feedAuthor !== 'all' ? filteredFeed : filteredFeed.slice(0, 8);

  const activityRows = Object.entries(POST_ACTIVITIES)
    .filter(([id]) => self?.activities[id] || peer?.activities[id]);
  const peerHighlights = useMemo(() => {
    if (!peer) return [];
    return journalObservations(journal)
      .filter(post => !post.stale && normalizeInstagramHandle(post.username) === peer.username
        && postActivity(post.finding) && post.finding.observation?.trim())
      .slice(0, 3)
      .map(post => ({ id: post.id, text: post.finding.observation.trim() }));
  }, [journal, peer]);

  if (!profiles.length) return <section className="profile-comparison-empty">
    <Instagram aria-hidden="true" size={28} />
    <h2>No profiles scanned yet</h2>
    <p className="profile-comparison-tip">Scan an Instagram profile with the extension to compare.</p>
    <div className="profile-comparison-empty-actions">
      <InstagramLink className="button secondary" />
      {onSetHandle && <button type="button" className="button secondary" onClick={onSetHandle}>Add your handle</button>}
    </div>
  </section>;

  return <>
    {feedItems.length > 0 && (
      <section className="community-feed-section" aria-labelledby="community-feed-title">
        <div className="community-feed-top">
          <h2 id="community-feed-title" className="community-feed-title">Community feed</h2>
          {unloggedSelfCount > 0 && onReviewSelf && (
            <button type="button" className="button secondary" onClick={onReviewSelf}>
              Review &amp; add my posts ({unloggedSelfCount})
            </button>
          )}
        </div>
        <div className="community-filter-strip" role="group" aria-label="Filter community feed by profile">
          <button
            type="button"
            className="community-filter-chip"
            aria-pressed={feedAuthor === 'all'}
            onClick={() => setFeedAuthor('all')}
          >
            All ({feedItems.length})
          </button>
          {profiles.map(profile => (
            <button
              key={profile.username}
              type="button"
              className="community-filter-chip"
              aria-pressed={feedAuthor === profile.username}
              onClick={() => setFeedAuthor(profile.username)}
            >
              <ProfileAvatar
                username={profile.username}
                avatar={profile.username === username ? (profile.avatar || myAvatar) : profile.avatar}
              />
              <span>@{profile.username}{profile.username === username ? ' · You' : ''}</span>
            </button>
          ))}
        </div>
        <ul className="community-feed">
          {visibleFeed.map(item => {
            const isMine = Boolean(username && item.username === username);
            const itemReactions = Object.hasOwn(journal.profileReactions || {}, item.username)
              ? journal.profileReactions[item.username]
              : [];
            return (
              <li key={item.id} className={`community-feed-card${isMine ? ' community-feed-card-mine' : ''}`}>
                <div className="community-feed-head">
                  <div className="community-feed-author">
                    <ProfileAvatar
                      username={item.username}
                      avatar={isMine ? (item.avatar || myAvatar) : item.avatar}
                    />
                    <div>
                      <strong>@{item.username}</strong>
                      <div>
                        {isMine && <span className="community-feed-you">You</span>}{' '}
                        <time dateTime={item.date || undefined}>{shortFeedDate(item.date)}</time>
                        {item.highlightTitle ? ` · ${item.highlightTitle}` : ''}
                      </div>
                    </div>
                  </div>
                  {item.category && (
                    <span className="community-feed-cat">
                      <i aria-hidden="true" style={{ background: item.category.color }} />
                      {item.category.short}
                    </span>
                  )}
                </div>
                <p className="community-feed-summary">{item.summary}</p>
                {item.caption && item.caption !== item.summary && (
                  <p className="community-feed-caption">“{item.caption}”</p>
                )}
                <div className="community-feed-foot">
                  <div className="community-feed-actions">
                    {isMine ? (
                      item.logged
                        ? <span className="community-feed-logged">✓ In your journal</span>
                        : onAddAction && (
                          <button type="button" className="text-button" onClick={() => onAddAction(item.post)}>
                            Log to journal
                          </button>
                        )
                    ) : (
                      <>
                        {reactions.map(({ id, label, icon: Icon }) => (
                          <button
                            key={id}
                            type="button"
                            className="community-feed-react"
                            aria-label={`${label} @${item.username}`}
                            aria-pressed={itemReactions.includes(id)}
                            onClick={() => onReact(item.username, id)}
                          >
                            <Icon aria-hidden="true" size={14} />
                            <span aria-hidden="true">{label}</span>
                          </button>
                        ))}
                        {onPlanIdea && (
                          <button type="button" className="text-button" onClick={() => onPlanIdea(item.summary, item.username)}>
                            Save idea ↗
                          </button>
                        )}
                      </>
                    )}
                  </div>
                  {item.url && (
                    <a className="community-feed-ext" href={item.url} target="_blank" rel="noreferrer">
                      Post<ExternalLink size={12} />
                    </a>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
        {!showAllFeed && filteredFeed.length > visibleFeed.length && (
          <button type="button" className="button secondary" onClick={() => setShowAllFeed(true)}>
            Show all {filteredFeed.length} moments
          </button>
        )}
      </section>
    )}
    <section className="profile-comparison" aria-labelledby="profile-comparison-title">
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
        {activityRows.map(([id, label]) => <tr key={id}>
          <th scope="row">{label}</th>
          <td>{self?.analyzed ? self.activities[id] ?? 0 : '–'}</td>
          <td>{peer?.analyzed ? peer.activities[id] ?? 0 : '–'}</td>
        </tr>)}
      </tbody>
    </table>
    <p className="profile-comparison-note">{activityRows.length
      ? 'Activity counts show how many scanned posts or Highlights mention or depict each activity.'
      : 'No specific activities identified in the scans for these profiles.'}</p>
    {peerHighlights.length > 0 && (
      <div className="profile-peer-insights">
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
    {peerHighlights.length > 0 && activeReactions.includes('useful') && onPlanIdea && (
      <div className="profile-plan-prompt">
        <button type="button" className="text-button" onClick={() => onPlanIdea(peerHighlights[0].text, peer.username)}>
          Save an idea to try ↗
        </button>
      </div>
    )}
  </section>
  </>;
}
