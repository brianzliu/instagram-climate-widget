import { useMemo, useState } from 'react';
import { ArrowUpRight, Heart, Instagram, Lightbulb, Pencil, Sprout, Trash2 } from 'lucide-react';
import ProfileAvatar from './ProfileAvatar.jsx';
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

function ProfileHeading({ username, profile, mine, onSetHandle, onDeleteProfile }) {
  return <div className={`profile-column ${mine ? 'profile-column-mine' : 'profile-column-peer'}`}>
    <div className="profile-column-name">
      {username && <ProfileAvatar username={username} avatar={profile?.avatar} />}
      <div className="profile-column-identity">
        {mine && <small>My Instagram profile</small>}
        {username ? <strong>@{username}</strong> : mine ? null : <span>No other profiles scanned</span>}
      </div>
    </div>
    <div className="profile-column-tools">
      {mine && (username
        ? <button className="icon-button" onClick={onSetHandle} aria-label="Edit my Instagram handle" title="Edit handle"><Pencil size={15} /></button>
        : <button className="text-button" onClick={onSetHandle}>Add your handle</button>)}
      {profile && onDeleteProfile && <button className="icon-button" onClick={() => onDeleteProfile(username)} aria-label={`Delete scan for @${username}`} title="Delete scan"><Trash2 size={16} /></button>}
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
  if (!row.datedCount) return <span className="profile-no-data">No dated findings</span>;
  return `${row.streak} ${row.streak === 1 ? 'day' : 'days'}`;
}

export default function ProfileComparison({ handle, journal, onSetHandle, onReact, onDeleteProfile }) {
  const profiles = useMemo(() => getProfileComparisons(journal), [journal]);
  const [selectedPeer, setSelectedPeer] = useState('');
  const username = normalizeInstagramHandle(handle);
  const self = profiles.find(profile => profile.username === username);
  const peers = profiles.filter(profile => profile.username !== username);
  const peer = peers.find(profile => profile.username === selectedPeer) ?? peers[0];
  const activeReactions = peer && Object.hasOwn(journal.profileReactions || {}, peer.username)
    ? journal.profileReactions[peer.username] : [];

  if (!profiles.length) return <section className="profile-comparison-empty">
    <Instagram aria-hidden="true" size={28} />
    <h2>Scan profiles to get started</h2>
    <InstagramLink className="button secondary" />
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
        <th scope="col"><ProfileHeading username={username} profile={self} mine onSetHandle={onSetHandle} onDeleteProfile={onDeleteProfile} /></th>
        <th scope="col"><ProfileHeading username={peer?.username} profile={peer} onDeleteProfile={onDeleteProfile} /></th>
      </tr></thead>
      <tbody>
        <tr><th scope="row">Items analyzed</th><td>{self?.analyzed ?? '–'}</td><td>{peer?.analyzed ?? '–'}</td></tr>
        {PROFILE_SIGNALS.map(({ id, label }) => <tr key={id}>
          <th scope="row">{label}</th>
          <td className="profile-findings-mine"><FindingCount row={self} signal={id} /></td>
          <td className="profile-findings-peer"><FindingCount row={peer} signal={id} /></td>
        </tr>)}
        <tr><th scope="row">Longest observed streak</th><td>{streakLabel(self)}</td><td>{streakLabel(peer)}</td></tr>
      </tbody>
    </table>
    <p className="profile-comparison-note">Findings cover sampled posts and Highlights. Streaks count consecutive publication dates with positive findings.</p>
    {peer && <div className="profile-reactions">
      <span>React to @{peer.username}’s scan</span>
      <div role="group" aria-label={`Local reactions to @${peer.username}’s scan`}>
        {reactions.map(({ id, label, icon: Icon }) => <button key={id} type="button" data-reaction={id} aria-pressed={activeReactions.includes(id)} onClick={() => onReact(peer.username, id)}>
          <Icon aria-hidden="true" size={16} />{label}
        </button>)}
      </div>
    </div>}
  </section>;
}
