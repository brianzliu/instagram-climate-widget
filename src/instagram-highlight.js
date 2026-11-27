const HIGHLIGHT_PATH = /^\/stories\/highlights\/(\d{1,30})\/?$/;
const STORY_PATH = /^\/stories\/([a-zA-Z0-9._]{1,30})(?:\/\d{1,30})?\/?$/;
const RESERVED_STORY_SEGMENTS = new Set(['highlights', 'archive', 'settings', 'create', 'direct', 'explore', 'accounts', 'reel', 'reels', 'p', 'tv']);

export function instagramHighlightId(value) {
  try {
    const url = new URL(value, 'https://www.instagram.com');
    if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.host)) return null;
    return HIGHLIGHT_PATH.exec(url.pathname)?.[1] || null;
  } catch {
    return null;
  }
}

export function instagramStoryTarget(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value, 'https://www.instagram.com');
    if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.host)) return null;
    const highlightId = HIGHLIGHT_PATH.exec(url.pathname)?.[1];
    if (highlightId) {
      return {
        kind: 'highlight',
        id: highlightId,
        canonicalUrl: `https://www.instagram.com/stories/highlights/${highlightId}/`,
      };
    }
    const username = STORY_PATH.exec(url.pathname)?.[1];
    if (!username) return null;
    const lower = username.toLowerCase();
    if (/^\.+$/.test(lower) || RESERVED_STORY_SEGMENTS.has(lower)) return null;
    return {
      kind: 'story',
      username: lower,
      canonicalUrl: `https://www.instagram.com/stories/${lower}/`,
    };
  } catch {
    return null;
  }
}
