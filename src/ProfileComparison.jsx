import { useMemo, useState } from 'react';
import {
  ArrowUpRight, Bike, Binoculars, Bus, Camera, ExternalLink, Footprints, Heart,
  Instagram, Lightbulb, Mountain, Pencil, Recycle, Sailboat, Shirt, Sprout,
  Sunset, Trash2, Trees, Utensils, Waves, Wrench,
} from 'lucide-react';
import ProfileAvatar from './ProfileAvatar.jsx';
import ScanPhotoGallery from './ScanPhotoGallery.jsx';
import { journalObservations } from './journal-observations.js';
import { PHOTO_ATTRIBUTES, POST_ACTIVITIES, postActivity } from './post-activities.js';
import { observationText } from './observation-text.js';
import { communityFeedPosts, getProfileComparisons, normalizeInstagramHandle } from './profile-comparison.js';
import './profile-comparison.css';

const shortFeedDate = date => (date ? new Date(`${date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : 'Recent');

const reactions = [
  { id: 'cheer', label: 'Cheer', icon: Heart },
  { id: 'inspired', label: 'Inspired', icon: Sprout },
  { id: 'useful', label: 'Useful idea', icon: Lightbulb },
];

const metricIcons = {
  transit: Bus, cycling: Bike, walking: Footprints, plantForward: Sprout, reuse: Recycle,
  repair: Wrench, secondhand: Shirt, foodWaste: Utensils, gardening: Sprout, cleanup: Trash2,
  coastal: Waves, sunset: Sunset, greenery: Trees, watercraft: Sailboat,
  mountains: Mountain, wildlife: Binoculars, outdoorWalking: Footprints,
};

function ComparisonRow({ label, icon: Icon, columns, scale, rowIndex, activity }) {
  return <tr style={{ '--row-index': Math.min(rowIndex, 7) }}>
    <th scope="row">
      <span className="profile-metric-label">
        <Icon aria-hidden="true" size={19} />
        <span>{label}</span>
      </span>
    </th>
    {columns.map((profile, i) => {
      const count = activity
        ? (profile?.analyzed ? profile.activities[activity] ?? 0 : null)
        : profile?.analyzed;
      return <td key={profile?.username ?? i}>
        <span className="profile-metric-value">
          <span className="profile-metric-count">{count ?? '–'}</span>
          {count != null && <span className="profile-metric-track" aria-hidden="true">
            {count > 0 && <span className="profile-metric-fill" style={{ width: `${count / scale * 100}%` }} />}
          </span>}
        </span>
      </td>;
    })}
  </tr>;
}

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
  const [selectedSecondPeer, setSelectedSecondPeer] = useState('');
  const [feedAuthor, setFeedAuthor] = useState('all');
  const [showAllFeed, setShowAllFeed] = useState(false);
  const username = normalizeInstagramHandle(handle);
  const self = profiles.find(profile => profile.username === username);
  const peers = profiles.filter(profile => profile.username !== username);
  const peer = peers.find(profile => profile.username === selectedPeer)
    ?? peers.find(profile => profile.username !== selectedSecondPeer)
    ?? peers[0];
  const secondPeer = peers.find(profile => profile.username === selectedSecondPeer && profile !== peer);
  const comparedPeers = [peer, secondPeer].filter(Boolean);
  const columns = [self, peer, ...(secondPeer ? [secondPeer] : [])];
  const comparisonScale = Math.max(1, ...columns.map(profile => profile?.analyzed ?? 0));
  const filteredFeed = feedAuthor === 'all'
    ? feedItems
    : feedItems.filter(item => item.username === feedAuthor);
  const visibleFeed = showAllFeed || feedAuthor !== 'all' ? filteredFeed : filteredFeed.slice(0, 8);

  const activityRows = Object.entries({ ...POST_ACTIVITIES, ...PHOTO_ATTRIBUTES })
    .filter(([id]) => columns.some(profile => profile?.activities[id]));
  const peerHighlights = useMemo(() => {
    const highlights = new Map();
    for (const post of journalObservations(journal)) {
      if (post.stale || !postActivity(post.finding)) continue;
      const text = observationText(post.finding);
      if (!text) continue;
      const handle = normalizeInstagramHandle(post.username);
      if (!highlights.has(handle)) highlights.set(handle, []);
      const items = highlights.get(handle);
      if (items.length < 3) items.push({ id: post.id, text });
    }
    return highlights;
  }, [journal]);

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
    <section className="profile-comparison" aria-labelledby="profile-comparison-title">
    <header className="profile-comparison-header">
      <h2 id="profile-comparison-title">Compare profiles</h2>
      {peer && <label className="profile-selector">Compare with
        <select value={peer.username} onChange={event => setSelectedPeer(event.target.value)}>
          {peers.filter(profile => profile !== secondPeer).map(profile => <option key={profile.username} value={profile.username}>@{profile.username}</option>)}
        </select>
      </label>}
      {peers.length > 1 && <label className="profile-selector">Second profile
        <select value={secondPeer?.username ?? ''} onChange={event => setSelectedSecondPeer(event.target.value)}>
          <option value="">Add a profile</option>
          {peers.filter(profile => profile !== peer).map(profile => <option key={profile.username} value={profile.username}>@{profile.username}</option>)}
        </select>
      </label>}
    </header>
    <div className="profile-table-wrap" role={secondPeer ? 'region' : undefined} aria-label={secondPeer ? 'Three-profile comparison' : undefined} tabIndex={secondPeer ? 0 : undefined}>
      <table className={`profile-comparison-table${secondPeer ? ' profile-comparison-table-three' : ''}`}>
        <colgroup><col className="profile-metric-column" />{columns.map((profile, i) => <col key={profile?.username ?? i} />)}</colgroup>
        <thead><tr>
          <td />
          <th scope="col"><ProfileHeading username={username} profile={self} avatar={self?.avatar || myAvatar} mine unloggedSelfCount={unloggedSelfCount} onSetHandle={onSetHandle} onDeleteProfile={onDeleteProfile} onReviewSelf={onReviewSelf} /></th>
          <th scope="col"><ProfileHeading username={peer?.username} profile={peer} onDeleteProfile={onDeleteProfile} onViewPosts={onViewPosts} /></th>
          {secondPeer && <th scope="col"><ProfileHeading username={secondPeer.username} profile={secondPeer} onDeleteProfile={onDeleteProfile} onViewPosts={onViewPosts} /></th>}
        </tr></thead>
        <tbody>
          <ComparisonRow label="Posts checked" icon={Camera} columns={columns} scale={comparisonScale} rowIndex={0} />
          {activityRows.map(([id, label], index) => (
            <ComparisonRow key={id} label={label} icon={metricIcons[id]} columns={columns}
              scale={comparisonScale} rowIndex={index + 1} activity={id} />
          ))}
        </tbody>
      </table>
    </div>
    <p className="profile-comparison-note">{activityRows.length
      ? 'Counts show how many scanned posts or Highlights mention or depict each activity or photo theme.'
      : 'No activities or photo themes identified in these scans.'}</p>
    {comparedPeers.map(profile => {
      const handle = profile.username;
      const highlights = peerHighlights.get(handle) ?? [];
      const activeReactions = Object.hasOwn(journal.profileReactions || {}, handle) ? journal.profileReactions[handle] : [];
      return <div key={handle}>
        {highlights.length > 0 && (
          <div className="profile-peer-insights">
              <ul className="profile-peer-highlights" aria-label={`Highlights from @${handle}`}>
                {highlights.map(item => (
                  <li key={item.id}>
                    <span>{item.text}</span>
                    {onPlanIdea && (
                      <button type="button" className="text-button" onClick={() => onPlanIdea(item.text, handle)}>
                        Try this ↗
                      </button>
                    )}
                  </li>
                ))}
              </ul>
          </div>
        )}
        <div className="profile-reactions">
          <span>React to @{handle}’s scan</span>
          <div role="group" aria-label={`Local reactions to @${handle}’s scan`}>
            {reactions.map(({ id, label, icon: Icon }) => <button key={id} type="button" data-reaction={id} aria-pressed={activeReactions.includes(id)} onClick={() => onReact(handle, id)}>
              <Icon aria-hidden="true" size={16} />{label}
            </button>)}
          </div>
        </div>
        {highlights.length > 0 && activeReactions.includes('useful') && onPlanIdea && (
          <div className="profile-plan-prompt">
            <button type="button" className="text-button" onClick={() => onPlanIdea(highlights[0].text, handle)}>
              Save an idea to try ↗
            </button>
          </div>
        )}
      </div>;
    })}
  </section>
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
                <div className="community-feed-body">
                  <div className="community-feed-copy">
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
                  </div>
                  <ScanPhotoGallery post={item.post} />
                </div>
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
  </>;
}
