import { instagramHighlightId } from '../src/instagram-highlight.js';
import { MAX_PROFILE_POSTS } from '../src/analysis-limits.js';

function cleanHighlightTitle(link, img) {
  const text = link.textContent?.replace(/\s+/g, ' ').trim();
  if (text) return text;
  const rawAria = (
    link.getAttribute('aria-label')
    || link.querySelector('[aria-label]')?.getAttribute('aria-label')
    || ''
  ).replace(/\s+/g, ' ').trim();
  if (rawAria) {
    const cleaned = rawAria
      .replace(/^(?:view|open|watch)\s+(.+?)\s+(?:story\s+)?highlight$/i, '$1')
      .replace(/^highlight[:\s-]+(.+)$/i, '$1')
      .replace(/^(.+?)\s+(?:story\s+)?highlight$/i, '$1')
      .trim();
    if (cleaned && !/^(?:highlight|story highlight|view highlight)$/i.test(cleaned)) return cleaned;
  }
  const rawAlt = (img?.alt || '').replace(/\s+/g, ' ').trim();
  if (rawAlt && !/^(?:profile picture|avatar|highlight|story highlight)$/i.test(rawAlt)) {
    const cleanedAlt = rawAlt
      .replace(/^(?:highlight(?:\s+cover)?(?:\s+for)?[:\s-]+)/i, '')
      .replace(/\s+(?:highlight|cover)$/i, '')
      .trim();
    if (cleanedAlt) return cleanedAlt;
  }
  return 'Highlight';
}

export function profileHighlights(doc) {
  const highlights = new Map();
  for (const link of doc.querySelectorAll('main a[href*="/stories/highlights/"]')) {
    const id = instagramHighlightId(link.href || link.getAttribute('href'));
    if (!id || highlights.has(id) || !link.getClientRects().length || link.closest('[aria-hidden="true"]')) continue;
    const img = link.querySelector('img');
    const title = cleanHighlightTitle(link, img);
    highlights.set(id, {
      url: `https://www.instagram.com/stories/highlights/${id}/`,
      title: title.slice(0, 100) || 'Highlight',
      preview: img?.currentSrc || img?.src || '',
      alt: img?.alt || '',
    });
    if (highlights.size >= MAX_PROFILE_POSTS) break;
  }
  return [...highlights.values()];
}

export async function discoverProfileHighlights(doc, shouldContinue = () => true) {
  const found = new Map();
  const collect = () => {
    for (const item of profileHighlights(doc)) {
      if (!found.has(item.url)) found.set(item.url, item);
      if (found.size >= MAX_PROFILE_POSTS) break;
    }
  };
  collect();
  if (found.size >= MAX_PROFILE_POSTS || !shouldContinue()) return [...found.values()];

  const firstLink = [...doc.querySelectorAll('main a[href*="/stories/highlights/"]')]
    .find(link => link.getClientRects().length && !link.closest('[aria-hidden="true"]'));
  if (!firstLink) return [...found.values()];

  let container = null;
  for (let el = firstLink.parentElement; el && el !== doc.body && el !== doc.documentElement; el = el.parentElement) {
    if (el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 4) {
      container = el;
      break;
    }
    if (el.tagName === 'MAIN') break;
  }
  if (!container) return [...found.values()];

  const initialScrollLeft = container.scrollLeft;
  const nextPattern = /^(next|scroll right|next highlight|siguiente|suivant|weiter|avanti|próximo|下一步|次へ)$/i;
  const findTrayNext = () => {
    const scope = container.parentElement || container;
    return [...scope.querySelectorAll('button, [role="button"]')].find(btn => {
      const label = (
        btn.getAttribute('aria-label')
        || btn.querySelector('svg')?.getAttribute('aria-label')
        || btn.querySelector('svg title')?.textContent
        || btn.title
        || ''
      ).trim();
      const rect = btn.getBoundingClientRect();
      return nextPattern.test(label) && !btn.disabled && btn.getAttribute('aria-disabled') !== 'true'
        && rect.width > 0 && rect.height > 0 && !btn.closest('[aria-hidden="true"]');
    });
  };

  try {
    for (let step = 0; step < 4 && found.size < MAX_PROFILE_POSTS && shouldContinue(); step++) {
      const beforeScroll = container.scrollLeft;
      const beforeSize = found.size;
      const nextBtn = findTrayNext();
      if (nextBtn) {
        nextBtn.click();
      } else if (container.scrollLeft + container.clientWidth < container.scrollWidth - 2) {
        const delta = Math.max(120, Math.round(container.clientWidth * 0.8));
        if (typeof container.scrollBy === 'function') container.scrollBy({ left: delta, behavior: 'instant' });
        else container.scrollLeft += delta;
      } else {
        break;
      }
      await new Promise(resolve => setTimeout(resolve, 220));
      if (!shouldContinue()) break;
      collect();
      if (container.scrollLeft === beforeScroll && found.size === beforeSize) break;
    }
  } finally {
    container.scrollLeft = initialScrollLeft;
  }
  return [...found.values()].slice(0, MAX_PROFILE_POSTS);
}

export function profileStories(doc, username) {
  const cleanUser = String(username || '').replace(/^@/, '').trim().toLowerCase();
  if (!cleanUser) return [];
  const escaped = cleanUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const storyPath = new RegExp(`^/stories/${escaped}(?:/(\\d{1,30}))?/?$`, 'i');
  const stories = new Map();
  for (const link of doc.querySelectorAll('main header a[href*="/stories/"]')) {
    if (!link.getClientRects().length || link.closest('[aria-hidden="true"]')) continue;
    let parsed;
    try {
      parsed = new URL(link.href || link.getAttribute('href'), 'https://www.instagram.com');
    } catch {
      continue;
    }
    if (parsed.protocol !== 'https:' || !['instagram.com', 'www.instagram.com'].includes(parsed.hostname)) continue;
    if (/^\/stories\/highlights\//i.test(parsed.pathname)) continue;
    const match = storyPath.exec(parsed.pathname);
    if (!match) continue;
    const url = `https://www.instagram.com/stories/${cleanUser}/${match[1] ? `${match[1]}/` : ''}`;
    if (stories.has(url)) continue;
    const img = link.querySelector('img');
    stories.set(url, {
      url,
      title: 'Active story',
      sourceType: 'story',
      preview: img?.currentSrc || img?.src || '',
    });
  }
  return [...stories.values()];
}

// Serialized by scripting.executeScript. Keep all helpers inside this function.
export async function readHighlightPage({
  id = '',
  kind = 'highlight',
  username = '',
  maxPhotos = 5,
  title = '',
  expectedSlideCount = null,
  expectedFirstSlideKey = null,
} = {}) {
  const captionSource = kind === 'story' ? 'story viewer' : 'highlight viewer';
  const dateSourceLabel = kind === 'story' ? 'story slide time' : 'highlight slide time';
  const photoLimit = Number.isInteger(maxPhotos) && maxPhotos > 0 ? Math.min(30, maxPhotos) : 5;
  const cleanUser = String(username || '').replace(/^@/, '').trim();
  const escapedUser = cleanUser.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const highlightStart = `/stories/highlights/${id}`;
  const storyPathRe = new RegExp(`^/stories/${escapedUser}(?:/\\d+)?/?$`, 'i');
  const HIGHLIGHT_ID_RE = /^\/stories\/highlights\/(\d{1,30})\/?$/;
  const RESERVED_USERS = new Set(['accounts', 'direct', 'explore', 'reels', 'stories', 'p', 'reel', 'about', 'legal', 'privacy', 'developer', 'web', 'tv', 'archive', 'settings', 'create']);
  const PAUSE_RE = /^(pause|pause story|pause video|pausar|anhalten|pausa|일시정지|一時停止|暂停|暫停)$/i;
  const MUTE_RE = /^(mute|mute audio|turn off sound|silenciar|couper le son|stummschalten|disattiva audio|음소거|ミュート|静音|靜音)$/i;
  const NEXT_RE = /^(next|next story|next photo|siguiente|suivant|weiter|avanti|próximo|下一步|下一张|次へ)$/i;
  const GATE_RE = /^(view story|view highlight|watch story|see photo|see video|show photo|continue|ver historia|voir la story|story ansehen)$/i;
  const UNAVAILABLE_RE = /\b(this story is unavailable|this highlight is unavailable|sorry, this page isn't available|the link you followed may be broken|this account is private|log in to continue|log into instagram)\b/i;

  function mediaURL(value) {
    if (!value) return null;
    try {
      const url = new URL(value, location.href);
      return url.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/.test(url.hostname) ? url : null;
    } catch {
      return null;
    }
  }

  function largestSource(img) {
    const candidates = (img.getAttribute('srcset') || '').split(',').map(entry => {
      const match = /^\s*(\S+)\s+(\d+(?:\.\d+)?)(w|x)\s*$/.exec(entry);
      return match ? { url: mediaURL(match[1]), size: Number(match[2]) } : null;
    }).filter(candidate => candidate?.url && candidate.size > 0);
    candidates.sort((a, b) => b.size - a.size);
    return candidates[0]?.url || mediaURL(img.currentSrc || img.src);
  }

  function isUnavailable() {
    if (/\/accounts\/login/.test(location.pathname)) return true;
    const text = document.body?.innerText || '';
    if (!UNAVAILABLE_RE.test(text)) return false;
    return !document.querySelector('video') && ![...document.querySelectorAll('img')].some(img => {
      const rect = img.getBoundingClientRect();
      return rect.width >= 120 && rect.height >= 160 && mediaURL(img.currentSrc || img.src);
    });
  }

  function onTarget() {
    if (/\/accounts\/login/.test(location.pathname)) return false;
    if (kind === 'story') {
      if (!cleanUser || !storyPathRe.test(location.pathname)) return false;
      const headerLinks = [...document.querySelectorAll('header a[href^="/"], main a[href^="/"]')];
      for (const link of headerLinks) {
        const rect = link.getBoundingClientRect();
        if (!rect.width || !rect.height || rect.top > 160 || link.closest('[aria-hidden="true"]')) continue;
        let path = '';
        try { path = new URL(link.href, location.href).pathname; } catch { continue; }
        const match = /^\/([A-Za-z0-9_.]{1,30})\/?$/.exec(path);
        if (!match) continue;
        const candidateUser = match[1].toLowerCase();
        if (RESERVED_USERS.has(candidateUser)) continue;
        if (candidateUser !== cleanUser.toLowerCase()) return false;
      }
      return true;
    }
    return location.pathname.replace(/\/$/, '') === highlightStart;
  }

  function control(labelPattern) {
    return [...document.querySelectorAll('button, [role="button"]')].find(element => {
      const rect = element.getBoundingClientRect();
      if (element.disabled || element.getAttribute('aria-disabled') === 'true'
        || rect.width <= 0 || rect.height <= 0 || rect.right <= 0 || rect.left >= innerWidth
        || element.closest('[aria-hidden="true"]')) return false;
      const ownText = !element.querySelector('img, video') ? element.textContent : '';
      const labels = [
        element.getAttribute('aria-label'),
        element.querySelector('svg')?.getAttribute('aria-label'),
        element.querySelector('svg title')?.textContent,
        element.title,
        ownText,
      ];
      return labels.some(value => labelPattern.test(value?.replace(/\s+/g, ' ').trim() || ''));
    });
  }

  function activeFrame() {
    if (!onTarget()) return null;
    const candidates = [];
    for (const element of document.querySelectorAll('video, img')) {
      const rect = element.getBoundingClientRect();
      if (rect.width < 120 || rect.height < 160 || rect.right <= 0 || rect.left >= innerWidth
        || rect.bottom <= 0 || rect.top >= innerHeight || element.closest('[aria-hidden="true"]')
        || element.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false
        || /profile picture|avatar/i.test(element.alt || '')) continue;

      const distance = Math.abs(rect.left + rect.width / 2 - innerWidth / 2);
      const video = element.tagName === 'VIDEO';
      if (video) {
        const posterUrl = mediaURL(element.poster);
        const videoSrc = element.currentSrc || element.src || element.querySelector('source')?.src || '';
        const hasCapture = element.readyState >= 2 && element.videoWidth > 0 && element.videoHeight > 0;
        const hasMedia = Boolean(posterUrl || hasCapture);
        const ready = Boolean(posterUrl || hasCapture);
        const key = videoSrc ? `${videoSrc}|${posterUrl?.pathname || ''}` : (posterUrl?.pathname || '');
        if (key) {
          candidates.push({
            element,
            key,
            video: true,
            url: posterUrl,
            videoSrc,
            hasMedia,
            ready,
            distance,
            area: rect.width * rect.height,
            rect,
          });
        }
      } else {
        const url = largestSource(element);
        if (!url) continue;
        const broken = element.complete && element.naturalWidth === 0;
        const ready = element.complete && element.naturalWidth > 0;
        candidates.push({
          element,
          key: url.pathname,
          video: false,
          url,
          videoSrc: '',
          hasMedia: !broken,
          ready,
          distance,
          area: rect.width * rect.height,
          rect,
        });
      }
    }
    candidates.sort((a, b) =>
      Boolean(b.hasMedia) - Boolean(a.hasMedia)
      || a.distance - b.distance
      || b.area - a.area
      || Number(b.video) - Number(a.video));
    return candidates[0] || null;
  }

  const clickedGates = new WeakSet();
  function dismissInterstitial() {
    const gate = control(GATE_RE);
    if (gate && !clickedGates.has(gate)) {
      clickedGates.add(gate);
      gate.click();
      return true;
    }
    return false;
  }

  function waitForFrame(previousKey, timeoutMs) {
    return new Promise(resolve => {
      let settled = false;
      let observer = null;
      let timer = null;
      let fallbackTimer = null;

      const finish = outcome => {
        if (settled) return;
        settled = true;
        if (observer) observer.disconnect();
        document.removeEventListener('load', onMediaEvent, true);
        document.removeEventListener('loadeddata', onMediaEvent, true);
        document.removeEventListener('canplay', onMediaEvent, true);
        clearTimeout(timer);
        clearInterval(fallbackTimer);
        resolve(outcome);
      };

      const inspect = (atDeadline = false) => {
        if (settled) return;
        if (!onTarget()) { finish({ status: 'left' }); return; }
        if (isUnavailable()) { finish({ status: 'unavailable' }); return; }
        dismissInterstitial();
        const frame = activeFrame();
        if (frame && frame.key !== previousKey) {
          if (frame.ready || (atDeadline && frame.hasMedia)) {
            finish({ status: 'ready', frame });
            return;
          }
        }
        if (atDeadline) finish({ status: 'timeout', frame: frame && frame.key !== previousKey && frame.hasMedia ? frame : null });
      };

      const onMediaEvent = () => inspect(false);

      inspect(false);
      if (settled) return;

      document.addEventListener('load', onMediaEvent, true);
      document.addEventListener('loadeddata', onMediaEvent, true);
      document.addEventListener('canplay', onMediaEvent, true);
      if (typeof MutationObserver === 'function' && (document.body || document.documentElement)) {
        observer = new MutationObserver(() => inspect(false));
        observer.observe(document.body || document.documentElement, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ['src', 'srcset', 'poster', 'style', 'class', 'aria-hidden'],
        });
      }
      fallbackTimer = setInterval(() => inspect(false), 150);
      timer = setTimeout(() => inspect(true), timeoutMs);
    });
  }

  function countProgressSegments(cardRect) {
    const leftBound = cardRect.left - 30;
    const rightBound = cardRect.right + 30;
    const topBound = Math.max(0, cardRect.top - 120);
    const bottomBound = cardRect.top + 120;
    const progressBars = [...document.querySelectorAll('[role="progressbar"]')].filter(el => {
      const r = el.getBoundingClientRect();
      return r.width >= 4 && r.height > 0 && r.height <= 12 && r.top >= topBound && r.bottom <= bottomBound
        && r.left >= leftBound && r.right <= rightBound && !el.closest('[aria-hidden="true"]');
    });
    if (progressBars.length >= 1) return Math.min(40, progressBars.length);

    let bestCount = 0;
    for (const container of document.querySelectorAll('div, ul, ol')) {
      const cr = container.getBoundingClientRect();
      if (cr.top < topBound || cr.top > bottomBound || cr.height > 20 || cr.width < cardRect.width * 0.4) continue;
      if (cr.left < leftBound || cr.right > rightBound || container.closest('[aria-hidden="true"]')) continue;
      const children = [...container.children];
      if (children.length < 1 || children.length > 40) continue;
      const rects = children.map(ch => ch.getBoundingClientRect());
      const firstTop = rects[0].top;
      const allBars = rects.every(r => r.width >= 4 && r.height > 0 && r.height <= 8 && Math.abs(r.top - firstTop) <= 6);
      if (allBars) bestCount = Math.max(bestCount, children.length);
    }
    return Math.min(40, bestCount);
  }

  function findCardRoot(frame) {
    const frameRect = frame.rect;
    let current = frame.element;
    while (current.parentElement && current.parentElement !== document.body && current.parentElement !== document.documentElement) {
      const parent = current.parentElement;
      if (parent.tagName === 'MAIN') break;
      const pr = parent.getBoundingClientRect();
      if (pr.width > frameRect.width + 80 || pr.height > frameRect.height + 160) break;
      current = parent;
    }
    return current;
  }

  function extractSlideDate(cardRoot, cardRect) {
    let best = null;
    const scope = cardRoot === document.body ? document : cardRoot;
    for (const time of scope.querySelectorAll('time[datetime]')) {
      const rect = time.getBoundingClientRect();
      if (!rect.width || !rect.height || time.closest('[aria-hidden="true"]')) continue;
      if (rect.right < cardRect.left - 30 || rect.left > cardRect.right + 30) continue;
      const raw = (time.getAttribute('datetime') || '').trim();
      if (!/^\d{4}-\d{2}-\d{2}(T.*)?$/.test(raw) || Number.isNaN(Date.parse(raw))) continue;
      if (raw.length === 10 && new Date(`${raw}T12:00:00Z`).toISOString().slice(0, 10) === raw) {
        const ts = Date.parse(`${raw}T12:00:00Z`);
        if (!best || ts > best.ts) best = { ts, publishedAt: null, publishedDate: raw };
      } else if (raw.includes('T')) {
        const iso = new Date(raw).toISOString();
        const ts = Date.parse(iso);
        if (!best || ts > best.ts) best = { ts, publishedAt: iso, publishedDate: null };
      }
    }
    return best;
  }

  function extractSlideText(cardRoot, frame) {
    const cardRect = frame.rect;
    const seen = new Set();
    const lines = [];
    const addLine = value => {
      const clean = (value || '').replace(/\s+/g, ' ').trim();
      if (!clean || clean.length > 500) return;
      if (/^(?:pause|play|mute|unmute|next|previous|close|send message|reply|sponsored|highlights?|story|see more|more options)$/i.test(clean)) return;
      if (!seen.has(clean)) {
        seen.add(clean);
        lines.push(clean);
      }
    };
    const inCardBounds = rect =>
      rect.width > 0 && rect.height > 0
      && rect.right >= cardRect.left - 30 && rect.left <= cardRect.right + 30
      && rect.bottom >= cardRect.top - 60 && rect.top <= cardRect.bottom + 80;

    const isChrome = el => {
      if (!el) return false;
      if (el.closest('header, [role="progressbar"], [aria-hidden="true"], script, style, noscript, svg, time, input, textarea')) return true;
      const btn = el.closest('button, [role="button"]');
      if (btn && !btn.querySelector('img, video')) {
        const lbl = (
          btn.getAttribute('aria-label')
          || btn.querySelector('svg')?.getAttribute('aria-label')
          || btn.title
          || btn.textContent
          || ''
        ).trim();
        if (PAUSE_RE.test(lbl) || MUTE_RE.test(lbl) || NEXT_RE.test(lbl) || GATE_RE.test(lbl)
          || /^(play|unmute|previous|back|close|more|menu|share|like|send|reply)$/i.test(lbl)) {
          return true;
        }
      }
      return false;
    };

    for (const anchor of cardRoot.querySelectorAll('a[href]')) {
      const rect = anchor.getBoundingClientRect();
      if (!inCardBounds(rect) || isChrome(anchor)) continue;
      let href = anchor.getAttribute('href') || anchor.href || '';
      try {
        const parsed = new URL(href, location.href);
        if (parsed.hostname === 'l.instagram.com' && parsed.searchParams.get('u')) {
          href = decodeURIComponent(parsed.searchParams.get('u'));
        } else {
          href = parsed.href;
        }
        const path = parsed.pathname;
        if (/^\/stories\//i.test(path)) continue;
        const label = anchor.textContent?.replace(/\s+/g, ' ').trim() || '';
        if (/^\/explore\/tags\//.test(path)) {
          addLine(label.startsWith('#') ? label : `#${label}`);
        } else if (/^\/explore\/locations\//.test(path)) {
          if (label) addLine(`Location: ${label}`);
        } else if (/^https?:\/\//.test(href) && !/^https?:\/\/(?:www\.)?instagram\.com\//i.test(href)) {
          addLine(label ? `${label} (${href})` : href);
        } else if (label) {
          addLine(label);
        }
      } catch {
        const label = anchor.textContent?.replace(/\s+/g, ' ').trim();
        if (label) addLine(label);
      }
    }

    const walker = document.createTreeWalker(cardRoot, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || isChrome(parent) || parent.closest('a[href]')) continue;
      const rect = parent.getBoundingClientRect();
      if (!inCardBounds(rect)) continue;
      if (parent.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) === false) continue;
      addLine(node.nodeValue);
    }

    for (const img of [frame.element, ...cardRoot.querySelectorAll('img')]) {
      if (!img || img.tagName !== 'IMG') continue;
      const rect = img.getBoundingClientRect();
      if (!inCardBounds(rect) || img.closest('[aria-hidden="true"]')) continue;
      const alt = (img.alt || '').replace(/\s+/g, ' ').trim();
      if (!alt || /^(?:profile picture|avatar|no photo description available\.?|instagram|story|highlight|emoji)$/i.test(alt)) continue;
      addLine(alt);
    }

    return lines;
  }

  async function captureVideoFrame(video, slideIndex) {
    if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) {
      await new Promise(resolve => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          video.removeEventListener('loadeddata', finish);
          video.removeEventListener('canplay', finish);
          clearTimeout(timer);
          resolve();
        };
        video.addEventListener('loadeddata', finish, { once: true });
        video.addEventListener('canplay', finish, { once: true });
        const timer = setTimeout(finish, 800);
      });
    }
    if (video.readyState < 2 || video.videoWidth <= 0 || video.videoHeight <= 0) return null;

    const maxEdge = video.videoHeight > video.videoWidth * 1.3 ? 640 : 448;
    const scale = Math.min(1, maxEdge / Math.max(video.videoWidth, video.videoHeight));
    const width = Math.max(1, Math.round(video.videoWidth * scale));
    const height = Math.max(1, Math.round(video.videoHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;

    const isNearUniformBlack = () => {
      const probe = document.createElement('canvas');
      probe.width = 8;
      probe.height = 8;
      const pctx = probe.getContext('2d', { willReadFrequently: true });
      if (!pctx) return false;
      pctx.drawImage(video, 0, 0, 8, 8);
      const { data } = pctx.getImageData(0, 0, 8, 8);
      let min = 255;
      let max = 0;
      for (let i = 0; i < data.length; i += 4) {
        const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        if (lum < min) min = lum;
        if (lum > max) max = lum;
      }
      return max < 14 && (max - min) < 10;
    };

    try {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(video, 0, 0, width, height);
      if (isNearUniformBlack() && Number.isFinite(video.duration) && video.duration > 0.35 && video.currentTime < 0.25) {
        const targetTime = Math.min(0.3, Math.max(0.1, video.duration * 0.2));
        await new Promise(resolve => {
          let done = false;
          const finish = () => {
            if (done) return;
            done = true;
            video.removeEventListener('seeked', finish);
            clearTimeout(timer);
            resolve();
          };
          video.addEventListener('seeked', finish, { once: true });
          const timer = setTimeout(finish, 600);
          try { video.currentTime = targetTime; } catch { finish(); }
        });
        ctx.drawImage(video, 0, 0, width, height);
      }
      let dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      if (dataUrl.length > 200000) dataUrl = canvas.toDataURL('image/jpeg', 0.55);
      if (dataUrl.length > 200000) dataUrl = canvas.toDataURL('image/jpeg', 0.38);
      if (dataUrl.length > 200000) return null;
      const parsedVideo = mediaURL(video.currentSrc || video.src);
      const mediaKey = parsedVideo
        ? parsedVideo.pathname
        : `/stories/${kind === 'story' ? (cleanUser || 'story') : `highlights/${id || '0'}`}/slide-${slideIndex}-video`;
      return {
        url: parsedVideo ? parsedVideo.href : '',
        dataUrl,
        mediaKey,
      };
    } catch {
      return null;
    }
  }

  function sampleEvenly(items, limit) {
    if (items.length <= limit) return items;
    if (limit <= 1) return [items[0]];
    const picked = [];
    const indices = new Set();
    for (let i = 0; i < limit; i++) {
      const idx = Math.round((i * (items.length - 1)) / (limit - 1));
      if (!indices.has(idx)) {
        indices.add(idx);
        picked.push(items[idx]);
      }
    }
    return picked;
  }

  if (!onTarget() || isUnavailable()) {
    return {
      images: [],
      warnings: ['Highlight not accessible. It may require login or be unavailable.'],
      isVideo: false,
      caption: '',
      captionSource,
      publishedAt: null,
      publishedDate: null,
      dateSource: 'unknown',
      slideCount: 0,
      firstSlideKey: null,
      nextHighlightId: null,
      cachedMatch: false,
    };
  }

  const initial = await waitForFrame(null, 8000);
  if (initial.status === 'unavailable') {
    return {
      images: [],
      warnings: ['Highlight not accessible. It may require login or be unavailable.'],
      isVideo: false,
      caption: '',
      captionSource,
      publishedAt: null,
      publishedDate: null,
      dateSource: 'unknown',
      slideCount: 0,
      firstSlideKey: null,
      nextHighlightId: null,
      cachedMatch: false,
    };
  }

  let frame = initial.frame || null;
  let detectedSlideCount = frame ? countProgressSegments(frame.rect) : 0;
  const firstSlideKey = frame?.key || null;

  if (frame && expectedSlideCount && expectedFirstSlideKey
    && detectedSlideCount === expectedSlideCount && frame.key === expectedFirstSlideKey) {
    return {
      cachedMatch: true,
      slideCount: detectedSlideCount,
      firstSlideKey,
      images: [],
      warnings: [],
      isVideo: frame.video,
      caption: '',
      captionSource,
      publishedAt: null,
      publishedDate: null,
      dateSource: 'unknown',
      nextHighlightId: null,
    };
  }

  const maxTraverse = Math.min(detectedSlideCount || photoLimit, 30);
  const seenKeys = new Set();
  const capturedSlides = [];
  const slideBlocks = [];
  let isVideo = false;
  let newestDate = null;
  let visitedSlides = 0;
  let nextHighlightId = null;

  while (frame && onTarget() && !seenKeys.has(frame.key) && visitedSlides < maxTraverse) {
    seenKeys.add(frame.key);
    visitedSlides++;
    control(PAUSE_RE)?.click();
    control(MUTE_RE)?.click();

    isVideo ||= frame.video;
    const cardRoot = findCardRoot(frame);
    if (!detectedSlideCount) detectedSlideCount = countProgressSegments(frame.rect);

    const slideDate = extractSlideDate(cardRoot, frame.rect);
    if (slideDate && (!newestDate || slideDate.ts > newestDate.ts)) newestDate = slideDate;

    const lines = extractSlideText(cardRoot, frame);
    if (lines.length) slideBlocks.push({ index: visitedSlides, lines });

    let mediaEntry = null;
    if (frame.video) {
      if (frame.url) {
        mediaEntry = { url: frame.url.href, mediaKey: frame.url.pathname };
      } else {
        const captured = await captureVideoFrame(frame.element, visitedSlides);
        if (captured) mediaEntry = captured;
      }
    } else if (frame.url) {
      const broken = frame.element.complete && frame.element.naturalWidth === 0;
      if (!broken) {
        mediaEntry = { url: frame.url.href, mediaKey: frame.url.pathname };
      }
    }
    if (mediaEntry) capturedSlides.push(mediaEntry);

    if (visitedSlides >= maxTraverse) break;
    if (detectedSlideCount && visitedSlides >= detectedSlideCount) break;

    const nextBtn = control(NEXT_RE);
    if (nextBtn) {
      nextBtn.click();
    } else if (detectedSlideCount > visitedSlides) {
      const targetEl = document.activeElement || document.body;
      targetEl?.dispatchEvent(new KeyboardEvent('keydown', {
        key: 'ArrowRight',
        code: 'ArrowRight',
        keyCode: 39,
        which: 39,
        bubbles: true,
        cancelable: true,
      }));
    } else {
      break;
    }

    const nextResult = await waitForFrame(frame.key, 2500);
    if (nextResult.status === 'left') {
      const nextMatch = HIGHLIGHT_ID_RE.exec(location.pathname);
      if (nextMatch && nextMatch[1] !== id) nextHighlightId = nextMatch[1];
      break;
    }
    frame = nextResult.frame || null;
  }

  if (!onTarget() && !nextHighlightId) {
    const nextMatch = HIGHLIGHT_ID_RE.exec(location.pathname);
    if (nextMatch && nextMatch[1] !== id) nextHighlightId = nextMatch[1];
  }

  const dedupedImages = [];
  const seenMedia = new Set();
  for (const item of capturedSlides) {
    const dedupeKey = item.mediaKey || item.url || item.dataUrl;
    if (!dedupeKey || seenMedia.has(dedupeKey)) continue;
    seenMedia.add(dedupeKey);
    dedupedImages.push(item);
  }
  const sampledImages = sampleEvenly(dedupedImages, photoLimit);

  const totalSlideLabel = detectedSlideCount || visitedSlides || sampledImages.length || 1;
  const formattedSlides = slideBlocks.map(
    block => `[Slide ${block.index}/${totalSlideLabel}]\n${block.lines.join('\n')}`,
  );
  let caption = '';
  if (formattedSlides.length) {
    const prefix = title ? `${kind === 'story' ? 'Story' : 'Highlight'}: ${title}\n\n` : '';
    caption = `${prefix}${formattedSlides.join('\n\n')}`.slice(0, 10000);
  }

  const warnings = [];
  if (!sampledImages.length) {
    warnings.push(kind === 'story' ? 'No readable images in this Story.' : 'No readable images in this Highlight.');
  }
  if (isVideo) warnings.push('Video thumbnails only. Playback and audio were not analyzed.');

  return {
    images: sampledImages,
    warnings,
    isVideo,
    caption,
    captionSource,
    publishedAt: newestDate?.publishedAt || null,
    publishedDate: newestDate?.publishedDate || null,
    dateSource: newestDate ? dateSourceLabel : 'unknown',
    slideCount: detectedSlideCount || visitedSlides,
    firstSlideKey,
    nextHighlightId,
    cachedMatch: false,
  };
}
