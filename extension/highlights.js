import { instagramHighlightId } from '../src/instagram-highlight.js';
import { MAX_PROFILE_POSTS } from '../src/analysis-limits.js';

export function profileHighlights(doc) {
  const highlights = new Map();
  for (const link of doc.querySelectorAll('main a[href*="/stories/highlights/"]')) {
    const id = instagramHighlightId(link.href);
    if (!id || highlights.has(id) || !link.getClientRects().length || link.closest('[aria-hidden="true"]')) continue;
    const title = link.textContent.trim() || link.getAttribute('aria-label')?.replace(/^View (.+) highlight$/i, '$1').trim();
    highlights.set(id, { url: `https://www.instagram.com/stories/highlights/${id}/`, title: title?.slice(0, 100) || 'Highlight' });
    if (highlights.size >= MAX_PROFILE_POSTS) break;
  }
  return [...highlights.values()];
}

// Serialized by scripting.executeScript. Keep all helpers inside this function.
export async function readHighlightPage({ id, maxPhotos }) {
  const start = `/stories/highlights/${id}`;
  const onHighlight = () => location.pathname.replace(/\/$/, '') === start;
  const wait = () => new Promise(resolve => setTimeout(resolve, 200));
  const images = new Map();
  let isVideo = false;
  const warnings = [];
  function mediaURL(value) {
    if (!value) return null;
    try {
      const url = new URL(value);
      return url.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname) ? url : null;
    } catch { return null; }
  }
  function activeFrame() {
    if (!onHighlight()) return null;
    const candidates = [];
    for (const element of document.querySelectorAll('video, img')) {
      const rect = element.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 160 || rect.right <= 0 || rect.left >= innerWidth
        || rect.bottom <= 0 || rect.top >= innerHeight || element.closest('[aria-hidden="true"]')
        || element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
        || /profile picture|avatar/i.test(element.alt || '')) continue;

      // Side previews can be mounted alongside the story. Prefer the centered viewer.
      const distance = Math.abs(rect.left + rect.width / 2 - innerWidth / 2);
      const video = element.tagName === 'VIDEO';
      const source = video ? element.poster : element.currentSrc || element.src;
      const url = mediaURL(source);
      const videoSource = element.currentSrc || element.src;
      const key = video && videoSource ? `${videoSource}|${url?.pathname || ''}` : url?.pathname;
      if (key) candidates.push({ key, video, url, distance, area: rect.width * rect.height });
    }
    candidates.sort((a, b) => a.distance - b.distance || b.area - a.area || Number(b.video) - Number(a.video));
    return candidates[0] || null;
  }
  function control(labelPattern) {
    return [...document.querySelectorAll('button, [role="button"]')].find(element => {
      const label = element.getAttribute('aria-label') || element.querySelector('svg')?.getAttribute('aria-label') || element.title;
      const rect = element.getBoundingClientRect();
      return labelPattern.test(label?.trim() || '') && !element.disabled && element.getAttribute('aria-disabled') !== 'true'
        && rect.width > 0 && rect.height > 0 && rect.right > 0 && rect.left < innerWidth && !element.closest('[aria-hidden="true"]');
    });
  }
  async function frameAfter(previous, attempts) {
    for (let i = 0; i < attempts && onHighlight(); i++) {
      const frame = activeFrame();
      if (frame && frame.key !== previous) return frame;
      await wait();
    }
    return null;
  }
  let frame = await frameAfter(null, 45);
  if (frame) control(/^(pause|pause story)$/i)?.click();
  const seen = new Set();
  // Bound navigation even when there are many video slides with no available poster.
  while (frame && onHighlight() && !seen.has(frame.key) && seen.size < maxPhotos) {
    seen.add(frame.key);
    isVideo ||= frame.video;
    if (frame.url) images.set(frame.url.pathname, { url: frame.url.href });
    if (seen.size >= maxPhotos) break;
    const next = control(/^(next|next story|next photo|siguiente|suivant|weiter|avanti|próximo|下一步|下一张|次へ)$/i);
    if (!next) break;
    next.click();
    frame = await frameAfter(frame.key, 10);
  }
  if (!images.size) warnings.push('No readable images in this Highlight.');
  if (isVideo) warnings.push('Video thumbnails only. Playback and audio were not analyzed.');
  return { images: [...images.values()], warnings, isVideo, caption: '', captionSource: 'highlight viewer' };
}
