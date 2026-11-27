import { blankJournal, createAction, dateKey } from './domain.js';
import { comparisonDetails } from './climate-facts.js';
import { isCompressedPhoto, photoLimit } from './action-photos.js';
import { GALLERY_LIMIT } from './gallery-analysis.js';
import { INSTAGRAM_SOURCE_POST_ID_RE } from './observation-actions.js';
import { normalizeInstagramHandle, PROFILE_REACTIONS } from './profile-comparison.js';

export function editJournal(journal, edit) {
  if (edit.type === 'clear') return blankJournal();
  if (edit.type === 'removeProfile') {
    const username = normalizeInstagramHandle(edit.username);
    if (!username) throw new Error('Choose an Instagram profile.');
    const profileReactions = { ...journal.profileReactions };
    delete profileReactions[username];
    return {
      ...journal,
      observations: journal.observations.filter(profile => normalizeInstagramHandle(profile.username) !== username),
      observedPosts: (journal.observedPosts || []).filter(post => normalizeInstagramHandle(post.username) !== username),
      profileReactions,
    };
  }
  if (edit.type === 'toggleProfileReaction') {
    const username = normalizeInstagramHandle(edit.username);
    if (!username || !PROFILE_REACTIONS.includes(edit.reaction)) throw new Error('Choose a valid reaction.');
    const exists = (journal.observations || []).some(profile => normalizeInstagramHandle(profile.username) === username)
      || (journal.observedPosts || []).some(post => normalizeInstagramHandle(post.username) === username);
    if (!exists) throw new Error('This profile is no longer in your journal.');
    const profileReactions = { ...journal.profileReactions };
    const reactions = new Set(Object.hasOwn(profileReactions, username) ? profileReactions[username] : []);
    if (reactions.has(edit.reaction)) reactions.delete(edit.reaction);
    else reactions.add(edit.reaction);
    if (reactions.size) profileReactions[username] = [...reactions];
    else delete profileReactions[username];
    return { ...journal, profileReactions };
  }
  const steps = journal.nextSteps || [];
  if (edit.type === 'addStep') {
    if (steps.length >= 100) throw new Error('Remove an old plan to add another.');
    return { ...journal, nextSteps: [...steps, edit.step] };
  }
  if (edit.type === 'removeStep') return { ...journal, nextSteps: steps.filter(step => step.id !== edit.id) };
  if (edit.type === 'completeStep') {
    const step = steps.find(item => item.id === edit.id);
    if (!step || step.actionId) throw new Error('This plan has already been completed or removed.');
    return { ...journal, actions: [...journal.actions, edit.action],
      nextSteps: steps.map(item => item === step ? { ...item, actionId: edit.action.id } : item) };
  }
  if (edit.type === 'removeAction') {
    return { ...journal, actions: journal.actions.filter(action => action.id !== edit.id),
      nextSteps: steps.map(step => step.actionId === edit.id
        ? { id: step.id, title: step.title, ...(step.inspiredBy ? { inspiredBy: step.inspiredBy } : {}) }
        : step) };
  }
  if (edit.type === 'editComparison') {
    if (!journal.actions.some(action => action.id === edit.id)) throw new Error('This action is no longer in your journal.');
    return { ...journal, actions: journal.actions.map(action => {
      if (action.id !== edit.id) return action;
      const { comparisonTopic, tripMiles, ...entry } = action;
      return { ...entry, ...comparisonDetails(entry, edit.topic, edit.miles, { strict: true }) };
    }) };
  }
  if (edit.type === 'addAction') {
    const action = edit.action;
    if (action.sourcePostId && journal.actions.some(saved => saved.sourcePostId === action.sourcePostId)) {
      throw new Error('This post already has an action in your journal.');
    }
    return { ...journal, actions: [...journal.actions, action] };
  }
  if (edit.type === 'updateAction') {
    const existing = journal.actions.find(action => action.id === edit.id);
    if (!existing) throw new Error('This action is no longer in your journal.');
    let photos;
    if (edit.photos !== undefined) {
      if (edit.photos !== null && (!Array.isArray(edit.photos) || edit.photos.length > photoLimit || !edit.photos.every(isCompressedPhoto))) {
        throw new Error('Choose valid photos for your journal.');
      }
      photos = edit.photos?.length ? edit.photos : undefined;
    } else if (existing.photos?.length) {
      photos = existing.photos;
    }
    const updated = {
      ...createAction({
        kind: edit.kind,
        title: edit.title,
        date: edit.date,
        note: typeof edit.note === 'string' ? edit.note : '',
        source: existing.source,
        sourcePostId: existing.sourcePostId,
        comparisonTopic: edit.comparisonTopic,
        tripMiles: edit.tripMiles,
      }),
      id: existing.id,
      ...(photos ? { photos } : {}),
    };
    return { ...journal, actions: journal.actions.map(action => (action.id === edit.id ? updated : action)) };
  }
  if (edit.type === 'addGalleryActions') {
    const { actions } = edit;
    if (!Array.isArray(actions) || !actions.length || actions.length > GALLERY_LIMIT || actions.some(action =>
      action?.source !== 'gallery' || typeof action.id !== 'string' || (action.photos && (!Array.isArray(action.photos)
        || action.photos.length > photoLimit || !action.photos.every(isCompressedPhoto))))) {
      throw new Error('Choose valid photo actions for your journal.');
    }
    const ids = new Set(journal.actions.map(action => action.id));
    const additions = actions.filter(action => {
      if (ids.has(action.id)) return false;
      ids.add(action.id);
      return true;
    });
    return additions.length ? { ...journal, actions: [...journal.actions, ...additions] } : journal;
  }
  if (edit.type === 'addInstagramActions') {
    const { actions } = edit;
    if (!Array.isArray(actions) || !actions.length || actions.length > 50) {
      throw new Error('Choose valid Instagram actions for your journal.');
    }
    const ids = new Set(journal.actions.map(action => action.id));
    const posts = new Set(journal.actions.map(action => action.sourcePostId).filter(Boolean));
    const additions = [];
    for (const raw of actions) {
      if (!raw || raw.source !== 'instagram' || !INSTAGRAM_SOURCE_POST_ID_RE.test(raw.sourcePostId || '')) {
        throw new Error('Choose valid Instagram actions for your journal.');
      }
      const created = createAction({
        kind: raw.kind,
        title: raw.title,
        date: raw.date,
        note: typeof raw.note === 'string' ? raw.note : '',
        source: 'instagram',
        sourcePostId: raw.sourcePostId,
        comparisonTopic: raw.comparisonTopic,
        tripMiles: raw.tripMiles,
      });
      const id = typeof raw.id === 'string' && /^[a-f\d-]{36}$/i.test(raw.id) ? raw.id : created.id;
      if (ids.has(id) || posts.has(created.sourcePostId)) continue;
      ids.add(id);
      posts.add(created.sourcePostId);
      additions.push({ ...created, id });
    }
    return additions.length ? { ...journal, actions: [...journal.actions, ...additions] } : journal;
  }
  if (edit.type === 'importActions') {
    if (edit.data?.mode !== 'personal' || !Array.isArray(edit.data.actions) || edit.data.actions.length > 20000) {
      throw new Error('Choose a personal Touch Grass journal export.');
    }
    const ids = new Set(journal.actions.map(action => action.id));
    const posts = new Set(journal.actions.map(action => action.sourcePostId).filter(Boolean));
    const actions = edit.data.actions.flatMap(action => {
      if (!action || typeof action.id !== 'string' || !/^[a-f\d-]{36}$/i.test(action.id)
        || typeof action.title !== 'string' || !action.title.trim()
        || typeof action.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(action.date)
        || dateKey(new Date(`${action.date}T12:00:00`)) !== action.date || action.date > dateKey()) return [];
      const sourcePostId = INSTAGRAM_SOURCE_POST_ID_RE.test(action.sourcePostId || '') ? action.sourcePostId : null;
      if (ids.has(action.id) || (sourcePostId && posts.has(sourcePostId))) return [];
      ids.add(action.id);
      if (sourcePostId) posts.add(sourcePostId);
      return [{ id: action.id, ...(typeof action.kind === 'string' ? { kind: action.kind.slice(0, 40) } : {}), title: action.title.trim().slice(0, 600), date: action.date,
        note: typeof action.note === 'string' ? action.note.slice(0, 600) : '',
        source: ['instagram', 'next-step', 'gallery'].includes(action.source) ? action.source : 'manual',
        ...(sourcePostId ? { sourcePostId } : {}),
        ...comparisonDetails(action, action.comparisonTopic, action.tripMiles),
        ...(Array.isArray(action.photos) ? { photos: action.photos.slice(0, photoLimit).filter(isCompressedPhoto) } : {}) }];
    });
    return { ...journal, actions: [...journal.actions, ...actions] };
  }
  throw new Error('Unsupported journal change.');
}
