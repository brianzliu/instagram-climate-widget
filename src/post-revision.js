// Instagram CDN signatures rotate. Compare the media path without its query string.
export function mediaKey(src) {
  try { return new URL(src).pathname; }
  catch { return ''; }
}

function sameCdnFilename(savedPath, currentPreview) {
  // Responsive Instagram covers can use different crop paths and encodings for the same media.
  const mediaId = path => /(?:^|\/)(\d+(?:_\d+)+_n)\.(?:jpe?g|webp|avif|png)$/i.exec(path)?.[1];
  const savedId = mediaId(savedPath);
  return Boolean(savedId) && savedId === mediaId(mediaKey(currentPreview));
}

export function gridRevision({ preview, alt, edited }) {
  return JSON.stringify([mediaKey(preview), alt, edited]);
}

export function matchesGridRevision(saved, tile) {
  if (!saved) return false;
  if (saved === gridRevision(tile)) return true;
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.length !== 3) return false;
    const [path, alt, edited] = parsed;
    return sameCdnFilename(path, tile.preview) && alt === tile.alt && edited === tile.edited;
  } catch {
    return false;
  }
}

export function highlightTrayRevision({ preview, title }) {
  return JSON.stringify([mediaKey(preview), title || '']);
}

export function matchesHighlightTrayRevision(saved, tile) {
  if (!saved || !tile) return false;
  if (saved === highlightTrayRevision(tile)) return true;
  try {
    const parsed = JSON.parse(saved);
    if (!Array.isArray(parsed) || parsed.length !== 2) return false;
    const [path, title] = parsed;
    return sameCdnFilename(path, tile.preview) && title === (tile.title || '');
  } catch {
    return false;
  }
}

export async function postRevision(post) {
  if (!post.images.length || !['post heading', 'highlight viewer', 'story viewer'].includes(post.captionSource)) return null;
  const media = post.images.map(photo => photo?.mediaKey || mediaKey(photo?.url));
  if (media.some(path => !path)) return null;
  const input = new TextEncoder().encode(JSON.stringify([post.caption, media, post.isVideo, post.editedAt || null]));
  const bytes = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
