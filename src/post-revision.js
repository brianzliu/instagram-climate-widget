// Instagram CDN signatures rotate. Compare the media path without its query string.
export function mediaKey(src) {
  try { return new URL(src).pathname; }
  catch { return ''; }
}

export function gridRevision({ preview, alt, edited }) {
  return JSON.stringify([mediaKey(preview), alt, edited]);
}

export function matchesGridRevision(saved, tile) {
  if (!saved) return false;
  if (saved === gridRevision(tile)) return true;
  try {
    const [path, alt, edited] = JSON.parse(saved);
    // Responsive Instagram covers can use different crop paths for the same file.
    const file = typeof path === 'string' && path.split('/').at(-1);
    return /^\d+(?:_\d+)+_n\.(?:jpg|webp)$/.test(file)
      && file === mediaKey(tile.preview).split('/').at(-1)
      && alt === tile.alt && edited === tile.edited;
  } catch {
    return false;
  }
}

export async function postRevision(post) {
  if (!post.images.length || !['post heading', 'highlight viewer'].includes(post.captionSource)) return null;
  const media = post.images.map(photo => mediaKey(photo.url));
  if (media.some(path => !path)) return null;
  const input = new TextEncoder().encode(JSON.stringify([post.caption, media, post.isVideo, post.editedAt || null]));
  const bytes = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
}
