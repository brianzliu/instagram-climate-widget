import { instagramStoryTarget } from './instagram-highlight.js';
import { dateKey } from './domain.js';
import { isCompressedPhoto } from './action-photos.js';
import { scanPhotoPreviews } from './scan-photos.js';

const MAX_JOURNAL_PREVIEW_LENGTH = 2_000_000;

export const isProfileAvatar = value => typeof value === 'string' && value.length <= 48000 && isCompressedPhoto(value);

function validDay(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && dateKey(new Date(`${value}T12:00:00`)) === value;
}

export function observationDate(post) {
  if (validDay(post.publishedDate)) return post.publishedDate;
  if (typeof post.publishedAt !== 'string' || !/^\d{4}-\d{2}-\d{2}T/.test(post.publishedAt)) return null;
  const date = new Date(post.publishedAt);
  return Number.isNaN(date.getTime()) ? null : dateKey(date);
}

function entriesForProfile(profile) {
  return (profile.posts || []).map((post, i) => {
    const match = /^https:\/\/(?:www\.)?instagram\.com\/(?:[\w.]+\/)?(?:p|reel)\/([\w-]+)\/?$/.exec(post.url || '');
    const target = instagramStoryTarget(post.url);
    if (!match && !target) return null;
    const storyDay = target?.kind === 'story'
      ? (validDay(post.publishedDate) ? post.publishedDate : (post.analyzedAt || profile.analyzedAt || '').slice(0, 10) || 'current')
      : null;
    const id = target?.kind === 'highlight'
      ? `instagram:highlight-${target.id}`
      : target?.kind === 'story'
        ? `instagram:story-${target.username}-${storyDay}`
        : `instagram:${match[1]}`;
    const photoPreviews = scanPhotoPreviews(post.photoPreviews);
    return {
      id,
      username: profile.username, url: post.url,
      ...(target?.kind === 'highlight' ? { sourceType: 'highlight', highlightTitle: post.highlightTitle || 'Highlight' } : {}),
      ...(target?.kind === 'story' ? { sourceType: 'story' } : {}),
      ...(typeof post.slideCount === 'number' ? { slideCount: post.slideCount } : {}),
      ...(post.firstSlideKey ? { firstSlideKey: post.firstSlideKey } : {}),
      ...(post.coverKey ? { coverKey: post.coverKey } : {}),
      revision: post.revision || null, gridRevision: post.gridRevision || null,
      caption: post.caption || '', photoCount: post.photoCount || 0,
      publishedAt: typeof post.publishedAt === 'string' && !Number.isNaN(Date.parse(post.publishedAt)) ? post.publishedAt : null,
      publishedDate: validDay(post.publishedDate) ? post.publishedDate : null,
      dateSource: post.dateSource || 'unknown', analyzedAt: profile.analyzedAt,
      firstObservedAt: profile.analyzedAt, reviewStatus: 'unreviewed',
      finding: profile.analysis?.posts?.find(p => p.index === i + 1) || null,
      ...(photoPreviews.length ? { photoPreviews } : {}),
    };
  }).filter(Boolean);
}

export function journalObservations(journal) {
  const entries = new Map((journal.observedPosts || []).map(post => [post.id, post]));
  for (const profile of journal.observations || []) {
    for (const post of entriesForProfile(profile)) if (!entries.has(post.id)) entries.set(post.id, post);
  }
  return [...entries.values()].map(post => ({ ...post, date: observationDate(post) }))
    .sort((a, b) => (b.date || '').localeCompare(a.date || '') || (b.analyzedAt || '').localeCompare(a.analyzedAt || ''));
}

export function mergeProfileIntoJournal(journal, profile) {
  const { avatar, ...scan } = profile;
  const savedProfiles = journal.observations || [];
  const sameHandle = saved => saved.username?.toLowerCase() === profile.username.toLowerCase();
  const savedAvatar = isProfileAvatar(avatar) ? avatar : savedProfiles.find(saved => sameHandle(saved) && isProfileAvatar(saved.avatar))?.avatar;
  const existing = journalObservations(journal);
  const entries = new Map(existing.map(({ date, ...entry }) => [entry.id, entry]));
  for (const post of entriesForProfile(profile)) {
    const previous = entries.get(post.id);
    const previousPreviews = post.revision && previous?.revision === post.revision ? previous.photoPreviews : undefined;
    entries.set(post.id, { ...post,
      publishedAt: post.publishedAt || post.publishedDate ? post.publishedAt : previous?.publishedAt || null,
      publishedDate: post.publishedAt || post.publishedDate ? post.publishedDate : previous?.publishedDate || null,
      dateSource: post.dateSource !== 'unknown' ? post.dateSource : previous?.dateSource || 'unknown',
      firstObservedAt: previous?.firstObservedAt || post.firstObservedAt,
      ...(post.finding?.signal === 'supportive' && previousPreviews && !post.photoPreviews ? { photoPreviews: previousPreviews } : {}),
    });
  }
  let remaining = MAX_JOURNAL_PREVIEW_LENGTH;
  const observedPosts = [...entries.values()].sort((a, b) => (b.analyzedAt || '').localeCompare(a.analyzedAt || ''))
    .map(({ photoPreviews, ...post }) => {
      const previews = [];
      if (!post.stale) for (const preview of scanPhotoPreviews(photoPreviews)) {
        if (preview.length > remaining) continue;
        previews.push(preview);
        remaining -= preview.length;
      }
      return previews.length ? { ...post, photoPreviews: previews } : post;
    });
  const scanPosts = (scan.posts || []).map(({ photoPreviews, ...post }) => post);
  return { ...journal, observedPosts,
    observations: [{ ...scan, posts: scanPosts, ...(savedAvatar ? { avatar: savedAvatar } : {}), savedToJournal: true },
      ...savedProfiles.filter(saved => !sameHandle(saved))] };
}
