const HIGHLIGHT_PATH = /^\/stories\/highlights\/(\d{1,30})\/?$/;

export function instagramHighlightId(value) {
  try {
    const url = new URL(value, 'https://www.instagram.com');
    if (url.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(url.host)) return null;
    return HIGHLIGHT_PATH.exec(url.pathname)?.[1] || null;
  } catch {
    return null;
  }
}
