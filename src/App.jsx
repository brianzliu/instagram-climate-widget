import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, BarChart3, CalendarDays, Check, ChevronLeft, ChevronRight, Download, HelpCircle, Images, Instagram, LayoutDashboard, List, LoaderCircle, Pencil, Plus, Settings2, Sparkles, Sprout, Trash2, Users, X } from 'lucide-react';
import { ACTIONS, createAction, dateKey, inRange, monthRange, periodRange } from './domain.js';
import { downloadFile, extensionAPI, getValue, setValue, JOURNAL_KEYS, loadJournal, changeJournal } from './storage.js';
import { isProfileAvatar, journalObservations } from './journal-observations.js';
import { inferObservationAction, unloggedProfileObservations } from './observation-actions.js';
import { observationText } from './observation-text.js';
import { normalizeInstagramHandle } from './profile-comparison.js';
import ProfileAvatar from './ProfileAvatar.jsx';
import ProfileComparison from './ProfileComparison.jsx';
import ProfileObservations from './ProfileObservations.jsx';
import ObservationReview from './ObservationReview.jsx';
import GalleryImport from './GalleryImport.jsx';
import { Overview, ClimateWrapped } from './DashboardViews.jsx';
import { recapSvg } from './dashboard-recap.js';
import { ActionPhotos, PhotoPicker } from './PhotoPicker.jsx';
import { ClimateComparison, ComparisonFields, EditComparison } from './ClimateComparison.jsx';
import { comparisonTopic } from './climate-facts.js';
import { NextSteps, PlanForm } from './NextSteps.jsx';

const nav = [{ id: 'overview', label: 'Overview', icon: LayoutDashboard }, { id: 'timeline', label: 'Journal', icon: List }, { id: 'wrapped', label: 'Climate Wrapped', icon: Sparkles }, { id: 'profiles', label: 'Community', icon: Users }];
const titles = {
  overview: 'Your overview',
  timeline: 'Journal',
  wrapped: 'Climate Wrapped',
  profiles: 'Community',
  research: 'About Touch Grass',
  settings: 'Settings',
};
const instagramHandleKey = 'touch-grass:instagram-handle';
const instagramAvatarKey = 'touch-grass:instagram-avatar';
const isCommunityRoute = () => ['#profiles', '#community'].includes(location.hash);
const isPersonalHash = () => ['#profiles', '#community', '#plans'].includes(location.hash.split('?')[0]) || new URLSearchParams(location.hash.split('?')[1] || '').get('review') === '1';

function Modal({ title, children, onClose }) {
  const ref = useRef();
  const closeTimer = useRef();
  const closingRef = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const [closing, setClosing] = useState(false);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      onCloseRef.current();
      return;
    }
    closingRef.current = true;
    setClosing(true);
    closeTimer.current = setTimeout(() => onCloseRef.current(), 160);
  }, []);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  useEffect(() => {
    const previous = document.activeElement;
    ref.current?.querySelector('input, select, button')?.focus();
    const onKey = e => {
      if (e.key === 'Escape') requestClose();
      if (e.key === 'Tab') {
        const items = [...ref.current.querySelectorAll('button, input, select, textarea, a[href]')].filter(el => !el.disabled);
        if (e.shiftKey && document.activeElement === items[0]) { e.preventDefault(); items.at(-1)?.focus(); }
        if (!e.shiftKey && document.activeElement === items.at(-1)) { e.preventDefault(); items[0]?.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); previous?.focus(); };
  }, [requestClose]);
  return <div className={`modal-backdrop${closing ? ' is-closing' : ''}`} onMouseDown={e => { if (e.target === e.currentTarget) requestClose(); }}><section className={`modal${closing ? ' is-closing' : ''}`} role="dialog" aria-modal="true" aria-label={title} ref={ref}><div className="modal-head"><h2>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={requestClose}><X size={20} /></button></div>{children}</section></div>;
}

function InstagramHandleForm({ handle, avatarFor, fetchingAvatar, onSave }) {
  const [value, setValue] = useState(handle);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const previewHandle = normalizeInstagramHandle(value) || handle;
  const previewAvatar = avatarFor(previewHandle);
  return <form onSubmit={async event => {
    event.preventDefault();
    const next = normalizeInstagramHandle(value);
    if (value.trim() && !next) {
      setError('Use up to 30 letters, numbers, periods, or underscores.');
      return;
    }
    setSaving(true);
    try { await onSave(next); }
    catch (err) { setError(err.message); setSaving(false); }
  }}>
    <div className="handle-preview">
      <ProfileAvatar username={previewHandle} avatar={previewAvatar} />
      <p className="form-note">{fetchingAvatar ? 'Checking Instagram photo…' : 'Your profile photo updates from Instagram when using the extension.'}</p>
    </div>
    <label>Instagram handle<input value={value} onChange={event => { setValue(event.target.value); setError(''); }} placeholder="@yourhandle" autoComplete="off" autoCapitalize="none" spellCheck={false} /></label>
    {error && <p className="error" role="alert">{error}</p>}
    <button className="button primary full" disabled={saving || (!handle && !value.trim())}>Save handle<Check size={16} /></button>
  </form>;
}

const ACTION_NOUNS = {
  bus: 'transit trip',
  bike: 'bike ride',
  walk: 'walk',
  plant: 'plant-based meal',
  leftovers: 'leftover meal',
  reuse: 'reuse moment',
  repair: 'repair',
  hike: 'hike',
  recycle: 'recycling action',
  volunteer: 'volunteer action',
  thrift: 'secondhand find',
};

function ordinal(n) {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] || 'th'}`;
}

function savedActionMessage(actions, action) {
  const currentMonth = monthRange(new Date());
  if (action.date < currentMonth.start || action.date >= currentMonth.end) return 'Action saved.';
  const monthly = inRange(actions, currentMonth);
  if (action.kind && action.kind !== 'custom' && ACTION_NOUNS[action.kind]) {
    const kindCount = monthly.filter(item => item.kind === action.kind).length;
    if (kindCount >= 2) return `Saved! ${ordinal(kindCount)} ${ACTION_NOUNS[action.kind]} this month.`;
  }
  return monthly.length >= 2 ? `Saved! ${ordinal(monthly.length)} action this month.` : 'Action saved.';
}

function ActionForm({ onSave, onClose, plan, initial, allowPhotos = false }) {
  const initialKind = initial
    ? (ACTIONS.some(a => a.id === initial.kind) ? initial.kind : 'custom')
    : (plan ? 'custom' : 'bus');
  const [kind, setKind] = useState(initialKind);
  const [customTopic, setCustomTopic] = useState(initial?.comparisonTopic ?? '');
  const [miles, setMiles] = useState(initial?.tripMiles != null ? String(initial.tripMiles) : '');
  const topic = kind === 'custom' ? customTopic : comparisonTopic({ kind });
  const [title, setTitle] = useState(initial?.title ?? '');
  const [date, setDate] = useState(() => initial?.date || dateKey());
  const [note, setNote] = useState(initial?.note ?? '');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [photos, setPhotos] = useState(() => initial?.photos ? [...initial.photos] : []);
  const [preparing, setPreparing] = useState(false);
  return <form onSubmit={async e => {
    e.preventDefault();
    if (preparing) return;
    setSaving(true);
    setError('');
    try {
      const action = createAction({
        kind,
        title,
        date,
        note,
        source: initial?.source || (plan ? 'next-step' : 'manual'),
        sourcePostId: initial?.sourcePostId,
        comparisonTopic: kind === 'custom' ? customTopic : undefined,
        tripMiles: topic === 'travel' && miles !== '' ? Number(miles) : undefined,
      });
      await onSave(photos.length ? { ...action, photos } : action);
      onClose();
    } catch (e) { setError(e.message); }
    finally { setSaving(false); }
  }}>
    {initial?.reviewReason && <p className="form-note">{initial.reviewReason}</p>}
    {plan ? <p>What did you do when you tried this change?</p> : <label>What did you do?<select value={kind} onChange={e => { setKind(e.target.value); setMiles(''); }}>{ACTIONS.map(a => <option key={a.id} value={a.id}>{a.label}</option>)}<option value="custom">Write my own</option></select></label>}
    {kind === 'custom' && <label>Action<input required maxLength={600} value={title} onChange={e => setTitle(e.target.value)} /></label>}
    <label>When?<input type="date" required max={dateKey()} value={date} onChange={e => setDate(e.target.value)} /></label>
    <label>Notes <span className="muted">optional</span><textarea maxLength={600} rows={3} value={note} placeholder="What made this possible?" onChange={e => setNote(e.target.value)} /></label>
    <ComparisonFields topic={topic} setTopic={kind === 'custom' ? setCustomTopic : undefined} miles={miles} setMiles={setMiles} />
    {allowPhotos && <PhotoPicker images={photos} onChange={setPhotos} onBusy={setPreparing} />}
    {error && <p role="alert" className="error">{error}</p>}
    <button disabled={saving || preparing} className="button primary full">{saving ? 'Saving…' : 'Save action'}<Check size={16} /></button>
  </form>;
}

function ActivityList({ actions, onEdit, onDelete, onCompare, lastAddedId, hasFilter, onClearFilter }) {
  const sorted = [...actions].sort((a, b) => b.date.localeCompare(a.date));
  if (!sorted.length) {
    if (hasFilter) {
      return <div className="empty">
        <Sprout size={32} />
        <h3>No matches.</h3>
        <p>Try a different search or clear your filter.</p>
        {onClearFilter && <div className="empty-actions"><button type="button" className="button secondary" onClick={onClearFilter}>Clear search</button></div>}
      </div>;
    }
    return <div className="empty"><Sprout size={32} /><h3>Nothing logged yet.</h3><p>Log an action to get started.</p></div>;
  }
  return <div className="activity-list">{sorted.map((a, index) => {
    const sourceLabel = a.source === 'instagram' ? 'From Instagram' : a.source === 'gallery' ? 'From photos' : a.source === 'next-step' ? 'Tried idea' : null;
    return <div className={`activity${a.id === lastAddedId ? ' just-added' : ''}`} style={{ '--row-idx': Math.min(index, 12) }} data-action-id={a.id} key={a.id}><span className="category-icon transport"><Sprout size={19} /></span><div className="activity-main"><strong>{a.title}</strong>{a.note && <p>{a.note}</p>}<ActionPhotos images={a.photos} label="Journal photo" className="journal-photos" /></div><div className="activity-date"><span>{new Date(`${a.date}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>{sourceLabel && <small>{sourceLabel}</small>}</div>{onEdit && <button className="icon-button activity-edit" aria-label={`Edit ${a.title} on ${a.date}`} title="Edit action" onClick={() => onEdit(a)}><Pencil size={15} /></button>}{onCompare && <button className="icon-button activity-compare" aria-label={`Edit climate comparison for ${a.title}`} title="Edit climate comparison" onClick={() => onCompare(a)}><BarChart3 size={15} /></button>}<button className="icon-button delete-action" aria-label={`Delete ${a.title} on ${a.date}`} onClick={() => onDelete(a.id)}><Trash2 size={15} /></button></div>;
  })}</div>;
}

export default function App() {
  const [page, setPage] = useState(() => isCommunityRoute() ? 'profiles' : 'overview'); const [mode, setMode] = useState(() => extensionAPI || isPersonalHash() ? 'personal' : 'demo'); const [journal, setJournal] = useState(null); const [anchor, setAnchor] = useState(new Date()); const [period, setPeriod] = useState('month'); const [modal, setModal] = useState(null); const [toast, setToast] = useState(''); const [toastLeaving, setToastLeaving] = useState(false); const [error, setError] = useState(''); const [query, setQuery] = useState(''); const [health, setHealth] = useState(null);
  const toastTimer = useRef();
  const toastLeaveTimer = useRef();
  const lastAddedTimer = useRef();
  const savedPeriodRef = useRef(null);
  const [compareAction, setCompareAction] = useState(null);
  const [editingAction, setEditingAction] = useState(null);
  const [prefillAction, setPrefillAction] = useState(null);
  const [reviewProfile, setReviewProfile] = useState(null);
  const [lastAddedId, setLastAddedId] = useState(null);
  const [celebrateKey, setCelebrateKey] = useState(0);
  const [highlightActionId, setHighlightActionId] = useState(null);
  const [planIdea, setPlanIdea] = useState('');
  const [planInspiredBy, setPlanInspiredBy] = useState('');
  const [instagramHandle, setInstagramHandle] = useState('');
  const [instagramAvatar, setInstagramAvatar] = useState(null);
  const [fetchingAvatar, setFetchingAvatar] = useState(false);
  const [completeStep, setCompleteStep] = useState(null);
  const [journalView, setJournalView] = useState('actions'); const [observedPeriod, setObservedPeriod] = useState('all');
  useEffect(() => () => {
    clearTimeout(toastTimer.current);
    clearTimeout(toastLeaveTimer.current);
    clearTimeout(lastAddedTimer.current);
  }, []);
  useEffect(() => { let canceled = false; setJournal(null); loadJournal(mode).then(data => { if (!canceled) setJournal(data); }).catch(e => setError(e.message)); return () => { canceled = true; }; }, [mode]);
  useEffect(() => {
    getValue(instagramHandleKey, '').then(value => setInstagramHandle(normalizeInstagramHandle(value))).catch(e => setError(e.message));
    getValue(instagramAvatarKey, null).then(value => {
      if (value && typeof value.username === 'string' && isProfileAvatar(value.avatar)) {
        setInstagramAvatar({ username: normalizeInstagramHandle(value.username), avatar: value.avatar });
      }
    }).catch(() => {});
  }, []);
  useEffect(() => {
    const changed = (changes, area) => { if (area === 'local' && changes[JOURNAL_KEYS[mode]]?.newValue) setJournal(changes[JOURNAL_KEYS[mode]].newValue); };
    const webChanged = e => { if (e.key === JOURNAL_KEYS[mode] && e.newValue) { try { setJournal(JSON.parse(e.newValue)); } catch {} } };
    extensionAPI?.storage.onChanged.addListener(changed); window.addEventListener('storage', webChanged);
    return () => { extensionAPI?.storage.onChanged.removeListener(changed); window.removeEventListener('storage', webChanged); };
  }, [mode]);
  const pendingReviewFromHash = useRef(false);
  useEffect(() => {
    const [hashPath, hashQuery = ''] = location.hash.split('?');
    if (hashPath === '#settings') setPage('settings');
    if (hashPath === '#journal') {
      setPage('timeline');
      setJournalView('instagram');
      if (new URLSearchParams(hashQuery).get('review') === '1') {
        pendingReviewFromHash.current = true;
      }
    }
    if (hashPath === '#plans') {
      setPage('timeline');
      setJournalView('plans');
      const params = new URLSearchParams(hashQuery);
      const idea = params.get('idea');
      const inspiredBy = params.get('inspiredBy') || '';
      if (idea) makePlan(idea, inspiredBy);
    }
  }, []);
  useEffect(() => {
    if (!pendingReviewFromHash.current || mode !== 'personal' || !journal) return;
    if (instagramHandle) {
      pendingReviewFromHash.current = false;
      setReviewProfile(instagramHandle);
    }
  }, [journal, mode, instagramHandle]);
  useEffect(() => {
    if (page === 'settings' && (extensionAPI || import.meta.env.DEV) && !health) checkHealth();
  }, [page, health]);
  useEffect(() => {
    if (!highlightActionId || page !== 'timeline' || journalView !== 'actions') return;
    const frame = requestAnimationFrame(() => {
      const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      document.querySelector(`[data-action-id="${CSS.escape(highlightActionId)}"]`)?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'nearest' });
    });
    const timer = setTimeout(() => setHighlightActionId(null), 1000);
    return () => { cancelAnimationFrame(frame); clearTimeout(timer); };
  }, [highlightActionId, page, journalView]);
  const notify = message => {
    clearTimeout(toastTimer.current);
    clearTimeout(toastLeaveTimer.current);
    setToastLeaving(false);
    setToast(message);
    toastLeaveTimer.current = setTimeout(() => setToastLeaving(true), 4250);
    toastTimer.current = setTimeout(() => { setToast(''); setToastLeaving(false); }, 4500);
  };
  const flashAction = id => {
    clearTimeout(lastAddedTimer.current);
    setLastAddedId(id);
    lastAddedTimer.current = setTimeout(() => setLastAddedId(null), 1000);
  };
  const applyEdit = async edit => {
    const updated = await changeJournal(mode, edit);
    setJournal(updated);
    return updated;
  };
  const addAction = async action => {
    let updated;
    try {
      updated = await applyEdit(completeStep ? { type: 'completeStep', id: completeStep.id, action } : { type: 'addAction', action });
    } catch (e) {
      if (action.photos?.length && /quota|exceeded|too large/i.test(e.message)) throw new Error('This browser is low on journal storage. Remove a photo or export and clear old entries.');
      throw e;
    }
    flashAction(action.id);
    setCelebrateKey(k => k + 1);
    notify(completeStep ? 'Change logged for your next Climate Wrapped.' : savedActionMessage(updated.actions || [], action));
  };
  const quickLog = async kind => {
    try {
      await addAction(createAction({ kind, date: dateKey() }));
    } catch (e) { setError(e.message); }
  };
  const openObservationAction = post => {
    const suggested = inferObservationAction(post);
    setPrefillAction({
      kind: suggested.kind,
      title: suggested.title,
      date: suggested.suggestedDate,
      note: '',
      source: 'instagram',
      sourcePostId: post.id,
      reviewReason: suggested.reviewReason,
    });
  };
  const openObservationReview = username => {
    const target = normalizeInstagramHandle(username || instagramHandle);
    if (target) setReviewProfile(target);
  };
  const addObservationActions = async newActions => {
    const updated = await applyEdit({ type: 'addInstagramActions', actions: newActions });
    const added = newActions.filter(item => updated.actions?.some(saved => saved.id === item.id));
    const latest = added[added.length - 1] || newActions[newActions.length - 1];
    if (latest?.id) flashAction(latest.id);
    setCelebrateKey(k => k + 1);
    const count = added.length || newActions.length;
    notify(count === 1 && latest ? savedActionMessage(updated.actions || [], latest) : `Saved ${count} actions to your journal.`);
  };
  const makePlan = (idea, inspiredBy = '') => {
    setPlanIdea(idea || '');
    setPlanInspiredBy(normalizeInstagramHandle(inspiredBy));
    setModal('plan');
  };
  const removePlan = async id => {
    try { await applyEdit({ type: 'removeStep', id }); }
    catch (e) { setError(e.message); }
  };
  const deleteAction = async id => {
    try { await applyEdit({ type: 'removeAction', id }); notify('Action removed.'); }
    catch (e) { setError(e.message); }
  };
  async function importActions(event) {
    const file = event.target.files[0];
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > 20 * 1024 * 1024) throw new Error('Choose a journal export under 20 MB.');
      await applyEdit({ type: 'importActions', data: JSON.parse(await file.text()) });
      notify('Journal actions imported.');
    } catch (e) { setError(e instanceof SyntaxError ? 'Choose a Touch Grass JSON export.' : e.message); }
  }
  const changePage = id => {
    if (id === 'profiles' && mode === 'demo') {
      setJournal(null);
      setMode('personal');
    }
    setPage(id);
    setQuery('');
    if (id === 'wrapped' && page !== 'wrapped') {
      savedPeriodRef.current = { period, anchor };
      setPeriod('month');
      const now = new Date();
      setAnchor(new Date(now.getFullYear(), now.getMonth() - 1, 1));
    } else if (id !== 'wrapped' && page === 'wrapped') {
      if (savedPeriodRef.current) {
        setPeriod(savedPeriodRef.current.period);
        setAnchor(savedPeriodRef.current.anchor);
        savedPeriodRef.current = null;
      } else {
        setPeriod('month');
        setAnchor(new Date());
      }
    }
  };
  const range = periodRange(anchor, period); const actions = journal ? inRange(journal.actions, range) : [];
  const viewAction = actionId => {
    const target = journal?.actions?.find(action => action.id === actionId);
    if (target && !inRange([target], range).length) {
      setAnchor(new Date(`${target.date}T12:00:00`));
    }
    setJournalView('actions');
    setQuery('');
    setHighlightActionId(actionId);
  };
  const monthName = anchor.toLocaleDateString('en-US', { month: 'long' });
  const dateLabel = period === 'day' ? anchor.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : period === 'year' ? String(anchor.getFullYear()) : period === 'week' ? `Week of ${new Date(`${range.start}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : `${monthName} ${anchor.getFullYear()}`;
  const moveDate = delta => { const next = new Date(anchor); if (period === 'year') next.setFullYear(next.getFullYear() + delta); else if (period === 'month') { next.setDate(1); next.setMonth(next.getMonth() + delta); } else next.setDate(next.getDate() + (period === 'day' ? 1 : 7) * delta); setAnchor(next); };
  const exportJournal = () => { downloadFile(`touch-grass-${mode}-${dateKey()}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), mode, ...journal }, null, 2)); notify('Journal exported.'); };
  const checkHealth = async () => { setHealth({ checking: true }); try { const response = extensionAPI ? await extensionAPI.runtime.sendMessage({ type: 'HEALTH' }) : await fetch('http://127.0.0.1:8787/health').then(r => r.json()); if (response.error) throw new Error(response.error); setHealth(response); } catch { setHealth({ error: 'Backend not running. Start it with npm run api.' }); } };
  const observedPosts = journal ? journalObservations(journal) : [];
  const unloggedOwnObservations = mode === 'personal' && journal && instagramHandle
    ? unloggedProfileObservations(journal, instagramHandle)
    : [];
  const reviewItems = mode === 'personal' && journal && reviewProfile
    ? unloggedProfileObservations(journal, reviewProfile)
    : [];
  const visibleObservations = observedPosts.filter(post =>
    (observedPeriod === 'all' || (observedPeriod === 'unknown' ? !post.date : post.date && post.date >= range.start && post.date < range.end)) &&
    `${post.username} ${post.caption} ${observationText(post.finding)} ${post.finding?.evidence || ''}`.toLowerCase().includes(query.toLowerCase()));
  const deleteProfile = username => setModal({ type: 'delete-profile', username });
  const reactToProfile = async (username, reaction) => {
    try { await applyEdit({ type: 'toggleProfileReaction', username, reaction }); }
    catch (e) { setError(e.message); }
  };
  const visibleActions = actions.filter(action => `${action.title} ${action.note}`.toLowerCase().includes(query.toLowerCase()));
  const recapEnded = range.end <= dateKey();
  const avatarFor = username => {
    const normalized = normalizeInstagramHandle(username);
    if (!normalized) return null;
    if (instagramAvatar?.username === normalized && isProfileAvatar(instagramAvatar.avatar)) {
      return instagramAvatar.avatar;
    }
    return journal?.observations?.find(p => normalizeInstagramHandle(p.username) === normalized && isProfileAvatar(p.avatar))?.avatar || null;
  };
  const matchedObservationAvatar = instagramHandle
    ? journal?.observations?.find(p => normalizeInstagramHandle(p.username) === instagramHandle && isProfileAvatar(p.avatar))?.avatar
    : null;
  const myAvatar = (instagramAvatar?.username === instagramHandle && isProfileAvatar(instagramAvatar.avatar) ? instagramAvatar.avatar : null) || matchedObservationAvatar || null;

  function selectPeriod(nextPeriod) {
    setPeriod(nextPeriod);
    if (page !== 'wrapped') return;
    const start = periodRange(new Date(), nextPeriod).start;
    const previous = new Date(`${start}T12:00:00`);
    previous.setDate(previous.getDate() - 1);
    setAnchor(previous);
  }

  function downloadRecap() {
    const svg = recapSvg({ actions, anchor, period, dateLabel, demo: mode === 'demo' });
    downloadFile('touch-grass-wrapped.svg', svg, 'image/svg+xml');
    notify('Recap saved.');
  }

  return <div className="app-shell">
    <aside className="sidebar"><a href="#" className="brand" aria-label="Touch Grass home" onClick={e => { e.preventDefault(); changePage('overview'); }}><img className="brand-mascot" src="./touch-grass-logo.png" alt="" /><span className="brand-name">Touch Grass</span></a><nav aria-label="Main navigation">{nav.map(item => <button key={item.id} className={`nav-item ${page === item.id ? 'active' : ''}`} aria-current={page === item.id ? 'page' : undefined} aria-label={item.label} onClick={() => changePage(item.id)}><item.icon size={18} strokeWidth={1.6} />{item.label}</button>)}</nav>
      <div className="sidebar-bottom"><button className={`nav-item ${page === 'research' ? 'active' : ''}`} onClick={() => changePage('research')}><HelpCircle size={18} />About</button><button className={`nav-item ${page === 'settings' ? 'active' : ''}`} onClick={() => changePage('settings')}><Settings2 size={18} />Settings</button>
        {mode === 'personal' && <button className="sidebar-profile" aria-label={instagramHandle ? `My Instagram profile @${instagramHandle}` : 'My Instagram profile'} onClick={() => setModal('instagram-handle')}>
          {instagramHandle
            ? <ProfileAvatar username={instagramHandle} avatar={myAvatar} />
            : <span className="sidebar-profile-icon"><Instagram size={16} /></span>}
          <span><strong>{instagramHandle ? `@${instagramHandle}` : 'Set your handle'}</strong>{fetchingAvatar && <small className="sidebar-profile-status">Checking Instagram photo…</small>}</span>
        </button>}
      </div>
    </aside>
    <div className="main-shell">{page !== 'profiles' && <header className="topbar"><div className="topbar-right"><button className="mode-toggle" onClick={() => { if (mode === 'personal' && journalView === 'plans') setJournalView('actions'); setMode(mode === 'demo' ? 'personal' : 'demo'); }}>{mode === 'demo' ? 'Demo mode' : 'Personal mode'}<span className={mode === 'demo' ? 'toggle on' : 'toggle'} /></button></div></header>}
      <main><div className="page-heading"><h1>{titles[page]}</h1>{['overview', 'timeline'].includes(page) && <div className="page-heading-actions">
        {page === 'timeline' && mode === 'personal' && <button className="button secondary" onClick={() => setModal('gallery')} disabled={!journal}><Images size={16} />Scan photo gallery</button>}
        <button className="button primary" onClick={() => setModal('action')} disabled={!journal}><Plus size={16} />Log an action</button>
      </div>}</div>
        {mode === 'demo' && page !== 'profiles' && <div className="demo-banner"><span><span className="demo-tag">DEMO</span>Sample journal — fictional actions.</span><button onClick={() => setMode('personal')}>Start my journal<ArrowRight size={14} /></button></div>}
        {error && <div className="error" role="alert">{error}<button onClick={() => setError('')} aria-label="Dismiss error"><X size={16} /></button></div>}
        {!journal ? <div className="loading"><LoaderCircle className="spin" />Loading your journal…</div> : <div className="page-content" key={page}>
          {['overview', 'timeline', 'wrapped'].includes(page) && (page !== 'timeline' || journalView === 'actions' || (journalView === 'instagram' && observedPeriod === 'period')) && <div className="period-toolbar"><div className="date-controls"><button className="icon-button" aria-label="Previous period" onClick={() => moveDate(-1)}><ChevronLeft size={16} /></button><span><CalendarDays size={15} />{dateLabel}</span><button className="icon-button" aria-label="Next period" disabled={page === 'wrapped' && range.start >= periodRange(new Date(), period).start} onClick={() => moveDate(1)}><ChevronRight size={16} /></button><button className="text-button today" onClick={() => setAnchor(new Date())}>Today</button></div><div className="segmented" aria-label="Time period">{(page === 'wrapped' ? ['day', 'week', 'month'] : ['week', 'month', 'year']).map(p => <button aria-pressed={period === p} className={period === p ? 'selected' : ''} key={p} onClick={() => selectPeriod(p)}>{p[0].toUpperCase() + p.slice(1)}</button>)}</div></div>}
          {page === 'overview' && <Overview actions={actions} journal={journal} handle={mode === 'personal' ? instagramHandle : ''} anchor={anchor} period={period} demo={mode === 'demo'} celebrateKey={celebrateKey} lastAddedId={lastAddedId} unloggedObservations={unloggedOwnObservations} onReviewObservations={() => openObservationReview(instagramHandle)} onOpenRecap={() => changePage('wrapped')} onOpenCommunity={() => changePage('profiles')} onQuickLog={quickLog} onLogAction={() => setModal('action')} />}
          {page === 'timeline' && <section className="section timeline-section">
            <div className="journal-view-tabs" role="tablist" aria-label="Journal entries">
              <button role="tab" aria-selected={journalView === 'actions'} onClick={() => { setJournalView('actions'); setQuery(''); }}>Actions</button>
              <button role="tab" aria-selected={journalView === 'instagram'} onClick={() => { setJournalView('instagram'); setQuery(''); }}>Instagram ({observedPosts.length})</button>
              {mode === 'personal' && <button role="tab" aria-selected={journalView === 'plans'} onClick={() => setJournalView('plans')}>Ideas to try</button>}
            </div>
            <div className="tab-panel" key={journalView}>
              {journalView === 'plans'
                ? mode === 'personal' && <NextSteps steps={journal.nextSteps || []} onPlan={makePlan} onComplete={setCompleteStep} onRemove={removePlan} onViewAction={viewAction} />
                : <><div className="journal-filters">
                    <input type="search" aria-label={journalView === 'actions' ? 'Search actions' : 'Search Instagram observations'} placeholder={journalView === 'actions' ? 'Search actions…' : 'Search profiles or posts…'} value={query} onChange={e => setQuery(e.target.value)} />
                    {journalView === 'instagram' && <select aria-label="Observation dates" value={observedPeriod} onChange={e => setObservedPeriod(e.target.value)}>
                      <option value="all">All dates</option><option value="period">This period</option><option value="unknown">No date</option>
                    </select>}
                  </div>
                  {journalView === 'actions'
                    ? <ActivityList actions={visibleActions} onEdit={setEditingAction} onDelete={deleteAction} onCompare={mode === 'personal' ? setCompareAction : undefined} lastAddedId={highlightActionId || lastAddedId} hasFilter={Boolean(query)} onClearFilter={() => setQuery('')} />
                    : <ProfileObservations posts={visibleObservations} profiles={journal.observations || []} handle={instagramHandle} journalActions={journal.actions || []} onAddAction={mode === 'personal' ? openObservationAction : undefined} onBatchAdd={mode === 'personal' ? openObservationReview : undefined} onPlanIdea={mode === 'personal' ? makePlan : undefined} onCompare={() => changePage('profiles')} onDeleteProfile={deleteProfile} hasFilter={Boolean(query || observedPeriod !== 'all')} onClearFilter={() => { setQuery(''); setObservedPeriod('all'); }} />}</>}
            </div>
          </section>}
          {page === 'timeline' && journalView === 'actions' && <ClimateComparison actions={actions} demo={mode === 'demo'} onEditAction={mode === 'personal' ? setCompareAction : undefined} />}
          {page === 'wrapped' && <ClimateWrapped actions={actions} anchor={anchor} period={period} dateLabel={dateLabel} demo={mode === 'demo'} recapEnded={recapEnded} onLogAction={() => setModal('action')} onDownload={downloadRecap} onJumpToCurrent={() => { setAnchor(new Date()); }} />}
          {page === 'profiles' && <ProfileComparison handle={instagramHandle} myAvatar={myAvatar} journal={journal} unloggedSelfCount={unloggedOwnObservations.length} onReviewSelf={instagramHandle ? () => openObservationReview(instagramHandle) : undefined} onAddAction={mode === 'personal' ? openObservationAction : undefined} onSetHandle={() => setModal('instagram-handle')} onDeleteProfile={deleteProfile} onReact={reactToProfile} onViewPosts={username => { setPage('timeline'); setJournalView('instagram'); setObservedPeriod('all'); setQuery(username); }} onPlanIdea={makePlan} />}
          {page === 'research' && <div className="reading-layout">
            <section>
              <span className="eyebrow">A SYNTHESIS PROJECT</span>
              <h2>What changes when<br />climate actions become visible?</h2>
              <p>Touch Grass is a research prototype exploring how noticing everyday climate-friendly actions shapes motivation and social perception. Everything stays local in your browser unless you choose to export or share.</p>
              <ul className="about-highlights">
                <li>Tracks personal climate wins privately alongside optional context.</li>
                <li>Treats Instagram posts as uncertain observations, never moral scores or carbon proof.</li>
              </ul>
              <details className="info-disclosure">
                <summary>Research &amp; citations</summary>
                <h3>What the profile widget can tell you</h3>
                <p>An image-capable model reads the first 10 accessible grid posts and their captions. It suggests encouraging feedback on visible climate-friendly actions. Pinned posts may come first. Images are resized before analysis, and individual post findings remain available for review.</p>
                <h3>What it cannot tell you</h3>
                <p>Posts are curated. A photograph cannot reveal an entire lifestyle, the reason for a trip, access to transport, or someone's values. Model findings are uncertain observations, not verified emissions estimates. No ranking of people or moral score is assigned.</p>
                <h3>Why a positive action journal?</h3>
                <p>Research on goal monitoring, changing social norms, and anticipated emotions informs the design. It does not establish that this extension changes real behavior. That question needs a participant study.</p>
                <ul className="source-list"><li><a href="https://doi.org/10.1037/bul0000025" target="_blank" rel="noreferrer">Harkin et al., 2016<ArrowUpRight size={14} /></a><span>A meta-analysis of progress monitoring and goal attainment.</span></li><li><a href="https://doi.org/10.1177/0956797617719950" target="_blank" rel="noreferrer">Sparkman &amp; Walton, 2017<ArrowUpRight size={14} /></a><span>Dynamic norms and sustainable behavior.</span></li><li><a href="https://doi.org/10.1371/journal.pone.0188781" target="_blank" rel="noreferrer">Schneider et al., 2017<ArrowUpRight size={14} /></a><span>Anticipated pride and guilt in environmental decisions.</span></li></ul>
              </details>
            </section>
            <aside className="context-note"><Sprout size={25} /><h3>Built for reflection.</h3><p>Positive actions are worth noticing. So are the circumstances that make them possible.</p><p>The journal records actions without converting them into a person's worth.</p><span className="tiny-label">UC SAN DIEGO · SYNTHESIS</span></aside>
          </div>}
          {page === 'settings' && <div className="settings-layout">
            {(extensionAPI || import.meta.env.DEV) && <section className="section">
              <h2>OpenRouter connection</h2>
              <div className="connection-row"><span className={`connection-dot ${health?.configured ? 'connected' : ''}`} /><span>{health?.checking ? 'Checking connection…' : health?.error || (health ? health.configured ? `Connected · ${health.model}` : 'Backend online. Set OPENROUTER_API_KEY in .env.' : 'Connection not checked')}</span><button className="button secondary" onClick={checkHealth} disabled={health?.checking}>Test connection</button></div>
              {extensionAPI && health?.publisher && <div className="settings-row"><div><strong>Community posts for @{health.publisher}</strong><p>Remove this profile and its photos from the shared site.</p></div><button className="button danger" onClick={() => setModal('unshare')}>Remove shared posts</button></div>}
            </section>}
            <section className="section">
              <h2>Your data</h2>
              <p>{mode === 'demo' ? 'Demo data is fictional and stored separately.' : 'Actions and observations stay local in this browser.'}</p>
              <div className="settings-row"><div><strong>Export journal</strong><p>Download actions, notes, and observations as JSON.</p></div><button className="button secondary" onClick={exportJournal}><Download size={16} />Export JSON</button></div>
              {mode === 'personal' && <div className="settings-row"><div><strong>Import personal actions</strong><p>Load actions from a Touch Grass JSON export.</p></div><input type="file" aria-label="Import personal actions" accept=".json,application/json" onChange={importActions} /></div>}
              <div className="settings-row"><div><strong>Clear {mode === 'demo' ? 'demo' : 'personal'} data</strong><p>Delete all {mode} records from this browser.</p></div><button className="button danger" onClick={() => setModal('clear')}><Trash2 size={16} />Clear data</button></div>
            </section>
            <section className="section">
              <h2>Pie chart generator</h2>
              <div className="settings-row"><div><p>Turn counts or percentages into a PNG.</p></div><a className="button secondary" href="./pie-chart.html">Open generator</a></div>
            </section>
            <details className="info-disclosure">
              <summary>Setup &amp; permissions</summary>
              {(extensionAPI || import.meta.env.DEV) && <>
                <p>The local backend holds your API key. The extension never stores or displays it.</p>
                <div className="code-block">OPENROUTER_API_KEY=your_key<br />OPENROUTER_MODEL=google/gemini-2.5-flash</div>
                <p>Add these to <code>.env</code> in the project folder, then run <code>npm run api</code>. Choose an image-capable model available to your OpenRouter account.</p>
                <p className="form-note">Scanning sends new post photos and captions to OpenRouter. Publishing to the community requires a separate review.</p>
              </>}
              <h3>Instagram permissions</h3>
              <p>The widget runs only on Instagram. Collection starts when you click Scan. It opens one temporary background tab at a time to read posts, then closes it. It does not read DMs, post, like, follow, or change your account.</p>
              <p>In Zen, allow this extension to access Instagram through the browser's extension permissions if the widget does not appear. Instagram layout changes and access restrictions can interrupt collection.</p>
            </details>
          </div>}
        </div>}

      </main>
    </div>
    {toast && <div className={`toast${toastLeaving ? ' toast-leaving' : ''}`} role="status"><Check size={17} />{toast}</div>}
    {modal === 'instagram-handle' && <Modal title="My Instagram profile" onClose={() => setModal(null)}>
      <InstagramHandleForm handle={instagramHandle} avatarFor={avatarFor} fetchingAvatar={fetchingAvatar} onSave={async handle => {
        await setValue(instagramHandleKey, handle);
        setInstagramHandle(handle);
        setModal(null);
        if (handle && !avatarFor(handle) && extensionAPI) {
          setFetchingAvatar(true);
          extensionAPI.runtime.sendMessage({ type: 'FETCH_PROFILE_AVATAR', username: handle })
            .then(async response => {
              if (response?.avatar && isProfileAvatar(response.avatar)) {
                const entry = { username: handle, avatar: response.avatar };
                await setValue(instagramAvatarKey, entry);
                setInstagramAvatar(entry);
              }
            })
            .catch(() => {})
            .finally(() => setFetchingAvatar(false));
        }
      }} />
    </Modal>}
    {modal === 'gallery' && mode === 'personal' && <Modal title="Scan photo gallery" onClose={() => setModal(null)}>
      <GalleryImport onSave={async actions => {
        await applyEdit({ type: 'addGalleryActions', actions });
        setJournalView('actions');
        setQuery('');
        notify(actions.length === 1 ? 'Action saved.' : 'Actions saved.');
      }} onClose={() => setModal(null)} />
    </Modal>}
    {modal?.type === 'delete-profile' && <Modal title={`Delete scan for @${modal.username}?`} onClose={() => setModal(null)}>
      <p>This removes the profile’s scanned observations and reactions from your comparison.</p>
      <div className="inline-actions"><button className="button secondary" onClick={() => setModal(null)}>Keep scan</button><button className="button danger" onClick={async () => {
        try { await applyEdit({ type: 'removeProfile', username: modal.username }); setModal(null); }
        catch (e) { setError(e.message); }
      }}>Delete scan</button></div>
    </Modal>}
    {modal === 'action' && <Modal title="Log a small win" onClose={() => setModal(null)}><ActionForm allowPhotos={mode === 'personal'} onSave={addAction} onClose={() => setModal(null)} /></Modal>}
    {editingAction && <Modal title="Edit action" onClose={() => setEditingAction(null)}>
      <ActionForm
        key={editingAction.id}
        initial={editingAction}
        allowPhotos={mode === 'personal'}
        onSave={async updated => {
          await applyEdit({
            type: 'updateAction',
            id: editingAction.id,
            kind: updated.kind,
            title: updated.title,
            date: updated.date,
            note: updated.note,
            comparisonTopic: updated.comparisonTopic,
            tripMiles: updated.tripMiles,
            photos: updated.photos ?? [],
          });
          flashAction(editingAction.id);
          notify('Action updated.');
        }}
        onClose={() => setEditingAction(null)}
      />
    </Modal>}
    {prefillAction && <Modal title="Add action from Instagram" onClose={() => setPrefillAction(null)}>
      <ActionForm
        key={prefillAction.sourcePostId || 'prefill'}
        initial={prefillAction}
        allowPhotos={false}
        onSave={addAction}
        onClose={() => setPrefillAction(null)}
      />
    </Modal>}
    {reviewProfile !== null && mode === 'personal' && journal && <Modal title="Add scanned posts to journal" onClose={() => setReviewProfile(null)}>
      <ObservationReview
        key={reviewProfile}
        items={reviewItems}
        handle={reviewProfile}
        onSave={addObservationActions}
        onClose={() => setReviewProfile(null)}
      />
    </Modal>}
    {compareAction && <Modal title="Edit climate comparison" onClose={() => setCompareAction(null)}>
      <EditComparison action={compareAction} onSave={async (topic, miles) => {
        await applyEdit({ type: 'editComparison', id: compareAction.id, topic, miles });
        setCompareAction(null);
        notify('Comparison updated.');
      }} />
    </Modal>}
    {modal === 'plan' && <Modal title="Plan a change" onClose={() => setModal(null)}><PlanForm idea={planIdea} inspiredBy={planInspiredBy} onSave={async step => {
      await applyEdit({ type: 'addStep', step });
      setModal(null);
      setJournalView('plans');
      changePage('timeline');
      notify('Plan saved privately.');
    }} /></Modal>}
    {completeStep && <Modal title="Log a change you tried" onClose={() => setCompleteStep(null)}>
      <ActionForm plan={completeStep} allowPhotos onSave={addAction} onClose={() => setCompleteStep(null)} />
    </Modal>}
    {modal === 'unshare' && <Modal title="Remove all shared posts?" onClose={() => setModal(null)}>
      <p>This removes the community profile and photos. Copies already saved by others may still exist.</p>
      <button className="button danger" disabled={health.removing} onClick={async () => {
        setHealth({ ...health, removing: true });
        try {
          const response = await extensionAPI.runtime.sendMessage({ type: 'COMMUNITY_REQUEST', path: `/community/${health.publisher}`, method: 'DELETE' });
          if (response?.error) throw new Error(response.error);
          setModal(null);
          notify('Shared posts removed.');
        }
        catch (e) { setError(e.message); setModal(null); }
        finally { setHealth({ ...health, removing: false }); }
      }}>Remove shared posts</button>
    </Modal>}
    {modal === 'clear' && <Modal title="Clear this journal?" onClose={() => setModal(null)}><p>All {mode} actions and profile analyses will be deleted from this browser. Export a copy first if you want to keep them.</p><div className="inline-actions"><button className="button secondary" onClick={() => setModal(null)}>Keep my data</button><button className="button danger" onClick={async () => { try { await applyEdit({ type: 'clear' }); setModal(null); notify('Journal cleared.'); } catch (e) { setError(e.message); } }}>Delete all {mode} data</button></div></Modal>}
  </div>;
}
