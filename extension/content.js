import { profileFromDocument, gridPosts } from './collector.js';
import { discoverProfileHighlights, profileHighlights, profileStories } from './highlights.js';
import { compressImage } from './compress.js';
import { datedActions } from '../src/widget-dates.js';
import { gridRevision, highlightTrayRevision, matchesGridRevision, postRevision } from '../src/post-revision.js';
import styles from './widget.css';
import grassLogo from '../public/touch-grass-logo.png';
import { MAX_ANALYSIS_PHOTOS, MAX_PHOTOS_PER_POST, MAX_PROFILE_POSTS } from '../src/analysis-limits.js';
import { ACTIONS, createAction, dateKey, monthRange } from '../src/domain.js';
import { inferObservationAction } from '../src/observation-actions.js';
import { observationText } from '../src/observation-text.js';
import { scanPhotoPreviews } from '../src/scan-photos.js';
import { normalizeInstagramHandle } from '../src/profile-comparison.js';
import {
  bindInlineLogForm,
  createBadgePopoverController,
  createPostSpotlightController,
  inferPostCategory,
  postIdFromUrl,
  renderInlineLogForm,
  renderReactionBar,
  scanCategoryCounts,
  sharedThemesForScan,
} from './engagement-ui.js';

const api = globalThis.browser || chrome;
let host, shadow, profile, currentUsername, busy = false, canceled = false, result = null, collapsed = false;
let showScanOptions = false;
let sharedProfile, shareEnabled, shareCandidates = [], scanContext = 0;
let personalJournal = null, ownHandle = '', selectedTheme = null, activeLogPostId = null;
const loggedPostIds = new Set();
const markers = new Map();
let markerLayer, markerFrame;
const changedPosts = new Set();
let historical = new Map();
let hoverOpened = false, hoverTimer, hoverPhoto, avatarEvents, cancelWait = null;
const escape = text => String(text ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
async function message(data) { const response = await api.runtime.sendMessage(data); if (response?.error) throw new Error(response.error); return response; }

const badgePopover = createBadgePopoverController({
  api,
  message,
  styles,
  getContext: () => ({
    loggedPostIds,
    onLogged: () => {
      updateMarkers();
      if (result && !showScanOptions) showResults(result);
    },
  }),
});
const postSpotlight = createPostSpotlightController({ api, message, styles, grassLogo });

function shell(body, footer = '', { showBack = false } = {}) {
  const preview = collapsed ? actionList(sharedActions().slice(0, 3)) : '';
  const back = showBack
    ? '<button class="header-back" id="back-to-scan" type="button" aria-label="Back" title="Back to scan options">←</button>'
    : '';
  const panel = collapsed
    ? `<button class="collapsed" id="expand" aria-label="Open Touch Grass"${preview ? ' aria-describedby="shared-tooltip"' : ''}><img class="grass-logo" src="${grassLogo}" alt="">Touch Grass</button>${preview ? `<div id="shared-tooltip" class="profile-tooltip" role="tooltip">${preview}</div>` : ''}`
    : `<div class="widget"><div class="widget-header">${back}<img class="grass-logo" src="${grassLogo}" alt=""><span class="wordmark">Touch Grass</span><button class="close" id="collapse" aria-label="Collapse climate widget">×</button></div><div class="body">${body}</div>${footer}</div>`;
  shadow.innerHTML = `<style>${styles}</style>${panel}`;
  shadow.getElementById('back-to-scan')?.addEventListener('click', backToScanOptions);
  shadow.getElementById('collapse')?.addEventListener('click', event => {
    keepWidgetOpen();
    collapsed = true;
    render();
    if (event.detail === 0) shadow.getElementById('expand')?.focus();
  });
  shadow.getElementById('expand')?.addEventListener('click', event => {
    collapsed = false;
    render();
    if (event.detail === 0) shadow.getElementById('collapse')?.focus();
  });
  queueMicrotask(() => {
    positionWidget();
    scheduleMarkerLayout();
  });
}

function keepWidgetOpen() {
  clearTimeout(hoverTimer);
  hoverOpened = false;
  host?.removeAttribute('data-reveal');
  host?.removeAttribute('data-closing');
}

function scheduleClose() {
  clearTimeout(hoverTimer);
  if (!hoverOpened) return;
  hoverTimer = setTimeout(() => {
    if (!hoverOpened || shadow.activeElement) return;
    const finish = () => {
      if (!hoverOpened || shadow.activeElement) return;
      keepWidgetOpen();
      collapsed = true;
      render();
    };
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      finish();
      return;
    }
    host.dataset.closing = 'true';
    hoverTimer = setTimeout(finish, 140);
  }, 320);
}

function observeAvatar(photo) {
  if (hoverPhoto === photo) return;
  avatarEvents?.abort();
  hoverPhoto = photo;
  if (!photo) return;

  avatarEvents = new AbortController();
  const options = { signal: avatarEvents.signal };
  photo.addEventListener('pointerenter', event => {
    if (event.pointerType === 'touch' || host?.dataset.placement !== 'left') return;
    clearTimeout(hoverTimer);
    host?.removeAttribute('data-closing');
    if (!collapsed) return;
    collapsed = false;
    hoverOpened = true;
    host.dataset.reveal = 'hover';
    render();
  }, options);
  photo.addEventListener('pointerleave', scheduleClose, options);
}

function sharedActions() {
  return datedActions((sharedProfile?.posts || []).map(post => ({ text: post.action, source: post })));
}

function actionList(actions, { isOwnProfile = false } = {}) {
  if (!actions.length) return '';
  return `<ul class="action-list">${actions.map(({ label, text, nudge, source, finding, category, postId }, i) => {
    const isLogged = Boolean(postId && loggedPostIds.has(postId));
    const isLogging = Boolean(postId && activeLogPostId === postId && !isLogged);
    const postUrlAttr = source?.url ? ` data-post-url="${escape(source.url)}"` : '';
    const catAttr = category ? ` data-category="${escape(category)}"` : '';
    const ownControl = isOwnProfile && postId
      ? (isLogged
        ? '<span class="item-logged-badge">✓ In journal</span>'
        : !isLogging
          ? `<button class="text-link item-log-btn" type="button" data-log-post-id="${escape(postId)}">Log to journal</button>`
          : '')
      : '';
    const inlineForm = isLogging ? renderInlineLogForm({ post: source, finding, escape }) : '';
    return `<li${nudge ? ' class="nudge"' : ''}${postUrlAttr}${catAttr} style="--item-idx:${i}">
    <strong>${escape(label)}</strong>: ${escape(text)}${nudge ? `<button class="text-link plan-nudge" type="button" data-idea="${escape(text)}">Save idea ↗</button>` : ''}${ownControl}${inlineForm}
  </li>`;
  }).join('')}</ul>`;
}

const JOURNAL_FOOTER = '<div class="result-actions"><button class="journal-button" id="journal" type="button">Open journal <span aria-hidden="true">↗</span></button></div>';

function bindJournalButton() {
  shadow.getElementById('journal')?.addEventListener('click', event => {
    event.preventDefault();
    message({ type: 'OPEN_JOURNAL' }).catch(showError);
  });
}

function render() {
  if (!shadow) return;
  if (result && !showScanOptions) return showResults(result);
  const shared = actionList(sharedActions());
  const stories = currentUsername ? profileStories(document, currentUsername) : [];
  shell(`${shared ? `<div class="action-scroll">${shared}</div>` : ''}
    <button class="primary" id="analyze" ${busy ? 'disabled' : ''}>${busy ? '<span class="spinner"></span>Scanning…' : 'Scan posts'}</button>
    <button class="secondary highlight-scan" id="highlights" ${busy ? 'disabled' : ''}>Scan highlights</button>
    ${stories.length ? `<button class="secondary highlight-scan" id="scan-story" ${busy ? 'disabled' : ''}>Scan active story</button>` : ''}`, JOURNAL_FOOTER);
  shadow.getElementById('analyze')?.addEventListener('click', () => analyze());
  shadow.getElementById('highlights')?.addEventListener('click', () => analyze(true));
  shadow.getElementById('scan-story')?.addEventListener('click', () => analyze(true, {
    includeStories: true,
    selectedUrls: stories.map(story => story.url),
  }));
  bindJournalButton();
}

function backToScanOptions(event) {
  keepWidgetOpen();
  showScanOptions = true;
  render();
  if (event.detail === 0) shadow.getElementById('analyze')?.focus();
}

function savedGridFindings() {
  const saved = new Map(historical);
  for (const [i, post] of (result?.posts || []).entries()) {
    saved.set(post.url, { post, finding: result.analysis.posts.find(finding => finding.index === i + 1) });
  }
  return saved;
}

function missingBadgeReason(tile, record) {
  if (changedPosts.has(tile.url) || record?.post.stale) return 'Post changed since its last scan.';
  if (!record) return 'No saved scan for this post.';
  if (!record.finding || record.finding.signal === 'notAnalyzed') return 'The scan did not finish for this post.';
  if (!record.post.gridRevision) return 'This scan has no saved grid cover.';
  if (!matchesGridRevision(record.post.gridRevision, tile)) return 'The current grid cover or its description differs from the saved scan.';
  return '';
}

function showBadgeDetails(disclosure, highlight) {
  const saved = savedGridFindings();
  const tiles = gridPosts(document, Infinity);
  const details = tiles.map((tile, index) => {
    const record = saved.get(tile.url);
    const state = missingBadgeReason(tile, record) || (
      record.finding.signal === 'supportive' ? 'Green checkmark.' :
        record.finding.signal === 'higherImpact' ? 'Follow-up badge.' : 'Neutral scan badge.'
    );
    return `<li><a href="${escape(tile.url)}">Post ${index + 1}</a> · ${escape(state)}</li>`;
  });
  disclosure.querySelector('p').textContent = highlight
    ? `This scan contains Highlights or Stories. Grid posts detected: ${tiles.length}.`
    : `Grid posts detected: ${tiles.length}.`;
  disclosure.querySelector('ul').innerHTML = details.join('');
}

function scheduleMarkerLayout() {
  if (markerFrame || !markers.size) return;
  markerFrame = requestAnimationFrame(() => {
    markerFrame = null;
    const width = document.documentElement.clientWidth;
    const height = document.documentElement.clientHeight;
    for (const [link, { element, image }] of markers) {
      const rect = image.getBoundingClientRect();
      const left = rect.right - 32;
      const top = rect.top + 8;
      // The tile must occupy the marker point, even when Instagram layers a control over it.
      const fits = image.isConnected && rect.width >= 40 && rect.height >= 40
        && left >= 0 && top >= 0 && left + 24 <= width && top + 24 <= height;
      const onTile = fits && document.elementsFromPoint(left + 12, top + 12).some(node => link.contains(node));
      element.style.display = onTile ? 'block' : 'none';
      element.style.left = `${left}px`;
      element.style.top = `${top}px`;
    }
  });
}

function updateMarkers() {
  const saved = savedGridFindings();
  const active = new Set();
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let newCount = 0;
  if (profile) for (const tile of gridPosts(document, Infinity)) {
    const record = saved.get(tile.url);
    if (missingBadgeReason(tile, record)) continue;
    active.add(tile.link);
    const label = `Last scan: ${observationText(record.finding)}`;
    const catId = inferPostCategory(record.finding, record.post);
    const postId = postIdFromUrl(tile.url);
    const isLogged = Boolean(postId && loggedPostIds.has(postId));
    const isHighlighted = Boolean(selectedTheme && catId === selectedTheme);
    const signal = record.finding.signal;
    const bg = signal === 'higherImpact' ? '#ffe5bd' : signal === 'supportive' ? '#d9f5a9' : '#e6ebe0';
    const fg = signal === 'higherImpact' ? '#5f3b09' : '#163c28';
    const symbol = signal === 'higherImpact' ? '↗' : '✓';
    const ring = isHighlighted
      ? '0 0 0 3px #294b35, 0 2px 8px #0004'
      : isLogged
        ? '0 0 0 2px #294b35, 0 1px 4px #0003'
        : '0 1px 4px #0003';

    let marker = markers.get(tile.link);
    const isNew = !marker;
    if (isNew) {
      const element = document.createElement('touch-grass-scanned');
      element.style.cssText = 'all:initial;position:absolute;display:none;cursor:pointer;pointer-events:auto;';
      element.setAttribute('tabindex', '0');
      element.dataset.postUrl = tile.url;
      marker = { element, image: tile.image, record, postId };
      element.addEventListener('click', event => {
        event.preventDefault();
        event.stopPropagation();
        const current = markers.get(tile.link);
        if (!current?.record?.finding) return;
        badgePopover.open({
          anchor: element,
          post: current.record.post,
          finding: current.record.finding,
          username: currentUsername,
          postId: current.postId,
        });
      });
      element.addEventListener('keydown', event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          element.click();
        }
      });
      markers.set(tile.link, marker);
    }
    marker.image = tile.image;
    marker.record = record;
    marker.postId = postId;
    marker.element.dataset.signal = signal;
    if (catId) marker.element.dataset.category = catId;
    else delete marker.element.dataset.category;
    if (isLogged) marker.element.dataset.logged = 'true';
    else delete marker.element.dataset.logged;
    if (isHighlighted) marker.element.dataset.highlighted = 'true';
    else delete marker.element.dataset.highlighted;
    marker.element.innerHTML = `<span style="display:grid;place-items:center;background:${bg};color:${fg};width:24px;height:24px;border-radius:50%;font:bold 15px system-ui;box-shadow:${ring};transition:transform .16s,box-shadow .16s">${symbol}</span>`;
    if (marker.element.getAttribute('aria-label') !== label) marker.element.setAttribute('aria-label', label);
    if (marker.element.title !== label) marker.element.title = label;
    if (!marker.element.hasAttribute('role')) marker.element.setAttribute('role', 'img');
    if (!markerLayer?.isConnected) {
      markerLayer ||= document.createElement('touch-grass-marker-layer');
      markerLayer.style.cssText = 'all:initial;display:block;position:fixed;inset:0;pointer-events:none;z-index:2147482998;';
      document.documentElement.append(markerLayer);
    }
    if (marker.element.parentNode !== markerLayer) {
      markerLayer.append(marker.element);
      if (isNew && !reducedMotion && marker.element.animate) {
        marker.element.animate(
          [{ opacity: 0, transform: 'scale(0.65)' }, { opacity: 1, transform: 'scale(1)' }],
          { duration: 220, delay: Math.min(newCount * 35, 280), easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' },
        );
        newCount++;
      }
    }
  }
  for (const [link, { element }] of markers) {
    if (active.has(link)) continue;
    element.remove();
    markers.delete(link);
  }
  if (!markers.size) markerLayer?.remove();
  scheduleMarkerLayout();
}

function showProgress(label, completed, total = 10, indeterminate = false) {
  if (collapsed) return render();
  const width = `${Math.min(100, completed / total * 100)}%`;
  const cancelText = indeterminate ? 'Stop' : 'Cancel';
  const existing = shadow.querySelector('[data-view="progress"]');
  if (existing) {
    const labelEl = existing.querySelector('[data-progress-label]');
    if (labelEl) labelEl.textContent = label;
    const bar = existing.querySelector('.progress');
    if (bar) bar.classList.toggle('indeterminate', indeterminate);
    const fill = bar?.querySelector('i');
    if (fill) fill.style.width = width;
    const cancel = existing.querySelector('#cancel');
    if (cancel) cancel.textContent = cancelText;
    return;
  }
  shell(`<div data-view="progress"><p aria-live="polite"><span class="spinner"></span><span data-progress-label>${escape(label)}</span></p><div class="progress${indeterminate ? ' indeterminate' : ''}"><i style="width:${width}"></i></div><button class="secondary" id="cancel" type="button">${cancelText}</button></div>`);
  shadow.getElementById('cancel')?.addEventListener('click', event => {
    canceled = true;
    event.currentTarget.disabled = true;
    message({ type: 'CANCEL_CAPTURE' }).catch(() => {});
    cancelWait?.();
  });
}
function showError(error, highlight = false) {
  if (!shadow) return;
  const raw = String(error?.message || error || 'Something went wrong.');
  const needsSettings = /OPENROUTER_API_KEY|npm run api|backend/i.test(raw);
  const text = /OPENROUTER_API_KEY/i.test(raw) ? "AI scanning isn't set up yet. Open Settings to connect." : raw;
  shell(`<p class="error" role="alert">${escape(text)}</p><button class="primary" id="retry">Try again</button>${needsSettings ? '<button class="secondary highlight-scan" id="open-settings" type="button">Open settings <span aria-hidden="true">↗</span></button>' : ''}`, JOURNAL_FOOTER, { showBack: true });
  shadow.getElementById('retry')?.addEventListener('click', () => analyze(highlight));
  shadow.getElementById('open-settings')?.addEventListener('click', () => message({ type: 'OPEN_JOURNAL', view: 'settings' }).catch(showError));
  bindJournalButton();
}

async function captureProfileAvatar(photo) {
  for (const url of new Set([photo?.currentSrc, photo?.getAttribute('src')])) {
    if (!url) continue;
    try {
      const { avatar } = await message({ type: 'CAPTURE_PROFILE_AVATAR', url });
      if (avatar) return avatar;
    } catch {
      // Instagram may expose a second source when the selected image is unavailable.
    }
  }
  return null;
}

async function fetchPostImages(items, portraitAware, stillHere, previewOnly = false) {
  if (!items.length) return { images: [], previews: [], originalBytes: 0, compressedBytes: 0, warnings: [] };
  try {
    const batch = await message({
      type: 'FETCH_AND_COMPRESS_IMAGES',
      items: items.map(photo => ({ url: photo.url, dataUrl: photo.dataUrl, mediaKey: photo.mediaKey, portraitAware, previewOnly })),
    });
    stillHere();
    if (Array.isArray(batch?.images)) {
      let originalBytes = 0, compressedBytes = 0;
      const images = [];
      const warnings = [];
      for (const [j, entry] of batch.images.entries()) {
        if (entry?.error) { warnings.push(`Photo ${j + 1}: ${entry.error}`); continue; }
        if (entry?.dataUrl) {
          images.push(entry.dataUrl);
          originalBytes += entry.originalBytes || 0;
          compressedBytes += entry.compressedBytes || Math.round(entry.dataUrl.length * .75);
        }
      }
      return { images, previews: scanPhotoPreviews(batch.images.map(image => image?.preview)), originalBytes, compressedBytes, warnings };
    }
  } catch (e) {
    stillHere();
    if (!/Unknown Touch Grass request/i.test(e?.message || '')) throw e;
  }
  const images = [];
  const previews = [];
  const warnings = [];
  let originalBytes = 0, compressedBytes = 0;
  for (const [j, photo] of items.entries()) {
    stillHere();
    try {
      const raw = photo.dataUrl ? { dataUrl: photo.dataUrl } : await message({ type: 'FETCH_IMAGE', url: photo.url });
      stillHere();
      if (!previewOnly) {
        const compressed = await compressImage(raw.dataUrl);
        originalBytes += raw.originalBytes || 0;
        compressedBytes += Math.round(compressed.length * .75);
        images.push(compressed);
      }
      const preview = await compressImage(raw.dataUrl, { edge: 240, quality: 0.55 }).catch(() => null);
      if (preview) previews.push(preview);
    } catch (e) { stillHere(); warnings.push(`Photo ${j + 1}: ${e.message}`); }
  }
  return { images, previews: scanPhotoPreviews(previews), originalBytes, compressedBytes, warnings };
}

async function analyze(highlight = false, options = {}) {
  if (busy) return;
  keepWidgetOpen();
  busy = true;
  canceled = false;
  const context = scanContext;
  const username = currentUsername;
  const previous = result;
  const sessionId = highlight ? crypto.randomUUID() : null;
  const stillHere = () => {
    if (canceled || scanContext !== context || !host?.isConnected
      || location.pathname.replace(/\/$/, '').toLowerCase() !== `/${username.toLowerCase()}`) {
      throw new Error('Scan canceled.');
    }
  };
  try {
    showProgress('Starting…', 0);
    const health = await message({ type: 'HEALTH' });
    stillHere();
    const olderPhotoLimit = (Number.isInteger(health.photoLimit) && health.photoLimit < MAX_ANALYSIS_PHOTOS)
      || (Number.isInteger(health.photosPerPost) && health.photosPerPost < MAX_PHOTOS_PER_POST);
    if (health.configured && olderPhotoLimit) {
      throw new Error('The local API is using an older photo limit. Stop and restart it with npm run api, then scan again.');
    }
    shareEnabled = !highlight && health.publisher === username.toLowerCase();
    if (health.community) {
      const shared = await message({ type: 'COMMUNITY_PROFILE', username }).catch(() => null);
      stillHere();
      if (shared) sharedProfile = shared.profile;
    }
    if (!health.configured && !sharedProfile?.posts?.length && !previous?.posts?.some(post => post.revision)) {
      throw new Error('Add OPENROUTER_API_KEY to .env, then restart npm run api.');
    }
    let posts, profileAvatar;
    if (highlight) {
      posts = await discoverProfileHighlights(document, () => { stillHere(); return true; });
      if (options.includeStories) {
        const stories = profileStories(document, username);
        const seenUrls = new Set(posts.map(post => post.url));
        posts = [...stories.filter(story => !seenUrls.has(story.url)), ...posts].slice(0, MAX_PROFILE_POSTS);
      }
      if (Array.isArray(options.selectedUrls) && options.selectedUrls.length) {
        const allowed = new Set(options.selectedUrls);
        posts = posts.filter(post => allowed.has(post.url));
      }
      if (posts.length) profileAvatar = captureProfileAvatar(profileFromDocument(document, location.pathname)?.photo);
    } else {
      const profileScroll = window.scrollY;
      window.scrollTo({ top: 0, behavior: 'instant' });
      await new Promise(resolve => setTimeout(resolve, 350));
      stillHere();
      posts = gridPosts(document);
      profileAvatar = captureProfileAvatar(profileFromDocument(document, location.pathname)?.photo);
      for (let i = 0; posts.length < MAX_PROFILE_POSTS && i < 4; i++) {
        showProgress(`Finding posts (${posts.length})…`, 0);
        window.scrollBy({ top: 700, behavior: 'instant' });
        await new Promise(resolve => setTimeout(resolve, 1000));
        stillHere();
        const seen = new Set(posts.map(post => post.url));
        posts = [...posts, ...gridPosts(document).filter(post => !seen.has(post.url))].slice(0, MAX_PROFILE_POSTS);
      }
      window.scrollTo({ top: profileScroll, behavior: 'instant' });
    }
    if (!posts.length) throw new Error(highlight
      ? 'No accessible Highlight links found on this profile.'
      : 'No accessible posts found on this profile.');
    const local = new Map(historical);
    for (const [i, post] of (previous?.posts || []).entries()) {
      local.set(post.url, { post, finding: previous.analysis.posts.find(finding => finding.index === i + 1) });
    }
    const shared = new Map((sharedProfile?.posts || []).map(post => [post.url, post]));
    const collected = [], findings = [], pending = [], imageTasks = [];
    let originalBytes = 0, compressedBytes = 0, photosCollected = 0, photosReserved = 0, reused = 0;
    for (const [i, tile] of posts.entries()) {
      stillHere();
      const itemSourceType = highlight ? (tile.sourceType || 'highlight') : 'post';
      const itemLabel = itemSourceType === 'story' ? 'Story' : highlight ? 'Highlight' : 'Post';
      showProgress(`${itemLabel} ${i + 1} of ${posts.length}…`, i, posts.length);
      const saved = local.get(tile.url);
      const published = shared.get(tile.url);
      const key = highlight ? highlightTrayRevision(tile) : gridRevision(tile);
      const cachedFinding = saved?.finding;
      const currentPolicy = cachedFinding?.analysisPolicyVersion === health.analysisPolicyVersion;
      const canReuseBase = Boolean(saved?.post.revision && cachedFinding && cachedFinding.signal !== 'notAnalyzed'
        && !saved.post.stale && (currentPolicy || !health.configured || cachedFinding.fromCommunity));
      const photoBudget = Math.min(MAX_PHOTOS_PER_POST, Math.max(0, MAX_ANALYSIS_PHOTOS - photosReserved));
      let data;
      if (photoBudget <= 0 && !canReuseBase) {
        data = { caption: '', captionSource: 'missing', images: [], warnings: ['Photo limit reached.'], isVideo: false };
      } else {
        try {
          if (highlight) {
            data = await message({
              type: 'COLLECT_HIGHLIGHT',
              url: tile.url,
              maxPhotos: photoBudget,
              ...(posts.length > 1 ? { sessionId } : {}),
              ...(tile.title && tile.title !== 'Highlight' ? { title: tile.title } : {}),
              ...(canReuseBase && (cachedFinding.signal !== 'supportive' || saved.post.photoPreviews?.length)
                && saved.post.slideCount && saved.post.firstSlideKey && !options.forceRefresh
                ? { expectedSlideCount: saved.post.slideCount, expectedFirstSlideKey: saved.post.firstSlideKey }
                : {}),
            });
          } else {
            data = await message({ type: 'COLLECT_POST', url: tile.url, maxPhotos: photoBudget });
          }
        } catch (e) {
          stillHere();
          data = { caption: '', captionSource: 'missing', images: [], warnings: [e.message], isVideo: false };
        }
      }
      stillHere();
      if (data?.cachedMatch && canReuseBase) {
        findings[i] = { ...cachedFinding, index: i + 1 };
        reused++;
        collected.push({
          ...saved.post,
          ...(highlight ? { sourceType: itemSourceType, highlightTitle: tile.title || saved.post.highlightTitle } : {}),
          gridRevision: key,
          images: [],
          warnings: data.warnings || [],
        });
        continue;
      }
      const selectedPhotos = (data.images || []).slice(0, photoBudget);
      const revision = await postRevision({ ...data, images: selectedPhotos });
      stillHere();
      let finding;
      if (revision && saved?.post.revision === revision && canReuseBase) {
        finding = cachedFinding;
      } else if (revision && published?.revision === revision) {
        finding = { observation: published.action, signal: 'supportive', evidence: 'Reviewed and shared by this profile owner.', confidence: 'high', fromCommunity: true };
      }
      if (revision && saved?.post.revision && saved.post.revision !== revision) {
        changedPosts.add(tile.url);
        updateMarkers();
      }
      if (finding) {
        findings[i] = { ...finding, index: i + 1 };
        reused++;
      }
      const entry = {
        ...(highlight ? {
          sourceType: itemSourceType,
          highlightTitle: tile.title,
          ...(data.slideCount ? { slideCount: data.slideCount } : {}),
          ...(data.firstSlideKey ? { firstSlideKey: data.firstSlideKey } : {}),
        } : {}),
        url: tile.url,
        revision,
        gridRevision: key,
        caption: data.caption || '',
        captionSource: data.captionSource || 'missing',
        publishedAt: null,
        publishedDate: null,
        dateSource: 'unknown',
        images: [],
        photoPreviews: revision && saved?.post.revision === revision ? scanPhotoPreviews(saved.post.photoPreviews) : [],
        warnings: [...(data.warnings || [])],
        isVideo: Boolean(data.isVideo),
      };
      const publication = [data, saved?.post, published].find(post => post?.publishedAt || post?.publishedDate) || data;
      entry.publishedAt = publication.publishedAt || null;
      entry.publishedDate = publication.publishedDate || null;
      entry.dateSource = publication.dateSource || (publication === published ? 'shared post' : 'unknown');
      collected.push(entry);

      const needsImages = !finding || (shareEnabled && finding.signal === 'supportive' && published?.revision !== revision && !shareCandidates.some(post => post.revision === revision));
      if (needsImages) {
        if (!data.images.length && /^https:\/\//.test(tile.preview) && photoBudget > 0) {
          data.images.push({ url: tile.preview });
          entry.warnings.push('Used the grid cover because the post media was unavailable.');
        }
        if (data.images.length > photoBudget) entry.warnings.push(`Only the first ${photoBudget} photos were included.`);
        const queuedPhotos = data.images.slice(0, photoBudget);
        photosReserved += queuedPhotos.length;
        imageTasks.push((async () => {
          const batch = await fetchPostImages(queuedPhotos, highlight, stillHere);
          entry.images = batch.images;
          if (batch.previews.length) entry.photoPreviews = batch.previews;
          entry.warnings.push(...batch.warnings);
          originalBytes += batch.originalBytes;
          compressedBytes += batch.compressedBytes;
          photosCollected += batch.images.length;
          const uploadedRevision = batch.images.length > 0 && batch.images.length < queuedPhotos.length
            ? await postRevision({ ...data, images: queuedPhotos.slice(0, batch.images.length) })
            : revision;
          entry.revision = finding || batch.images.length > 0 || (entry.caption && ['post heading', 'highlight viewer', 'story viewer'].includes(entry.captionSource))
            ? uploadedRevision
            : null;
          if (!finding && (entry.images.length || (entry.caption && ['post heading', 'highlight viewer', 'story viewer'].includes(entry.captionSource)))) {
            pending.push(i);
          }
        })());
      } else {
        entry.revision = finding ? revision : null;
        if (finding?.signal === 'supportive' && !entry.photoPreviews.length) {
          imageTasks.push((async () => {
            const photos = data.images.length ? data.images.slice(0, MAX_PHOTOS_PER_POST)
              : /^https:\/\//.test(tile.preview) ? [{ url: tile.preview }] : [];
            const batch = await fetchPostImages(photos, highlight, stillHere, true).catch(() => null);
            if (batch?.previews.length) entry.photoPreviews = batch.previews;
          })());
        }
      }
    }
    await Promise.all(imageTasks);
    pending.sort((a, b) => a - b);
    stillHere();
    if (!pending.length && !reused) throw new Error(highlight ? 'No readable images found in these Highlights.' : 'No photos or captions could be read. Check Instagram permissions.');
    let response;
    if (pending.length && health.configured) {
      const uploads = pending.map(i => {
        const { photoPreviews, ...upload } = collected[i];
        return upload;
      });
      showProgress(`Checking ${uploads.length} posts…`, posts.length, posts.length, true);
      const job = await message({ type: 'START_ANALYSIS', posts: uploads });
      for (let i = 0; i < 100; i++) {
        stillHere();
        const status = await message({ type: 'ANALYSIS_STATUS', id: job.id });
        if (status.state === 'done') { response = status.result; break; }
        if (status.state === 'error') throw new Error(status.error);
        await new Promise(resolve => {
          const timer = setTimeout(() => { cancelWait = null; resolve(); }, 2000);
          cancelWait = () => { clearTimeout(timer); cancelWait = null; resolve(); };
        });
      }
      stillHere();
      if (!response) throw new Error('Analysis took too long. OpenRouter may still finish the request.');
      for (const finding of response.analysis.posts) {
        const index = pending[finding.index - 1];
        findings[index] = { ...finding, index: index + 1, analysisPolicyVersion: response.analysisPolicyVersion };
      }
    }
    const combined = collected.map((_, i) => findings[i] || {
      index: i + 1, signal: 'notAnalyzed', confidence: 'low', observation: 'No finding for this post.',
      evidence: health.configured ? 'The post could not be read.' : 'Set up OpenRouter to scan new or edited posts.',
    });
    const missingIndices = combined.filter(finding => finding.signal === 'notAnalyzed').map(finding => finding.index);
    const positive = combined.filter(finding => finding.signal === 'supportive');
    const analysis = {
      summary: !reused && response?.analysis.summary ? response.analysis.summary
        : positive.length ? positive[0].observation : 'No clear positive actions in the posts reviewed.',
      limitations: response?.analysis.limitations || 'These findings describe a limited sample of posts. Review the original posts for context.',
      posts: combined,
      coverage: { analyzedPosts: posts.length - missingIndices.length, expectedPosts: posts.length, missingIndices },
    };
    const coverage = {
      postsRequested: MAX_PROFILE_POSTS, postsRead: collected.filter(p => p.images.length || p.caption).length,
      postsFound: posts.length, photos: photosCollected, captions: collected.filter(p => p.caption).length,
      originalBytes, compressedBytes, reused,
      warnings: collected.flatMap((p, i) => p.warnings.map(w => `Post ${i + 1}: ${w}`)),
    };
    const next = {
      id: crypto.randomUUID(), username, sourceType: highlight ? 'highlight' : 'post', analyzedAt: new Date().toISOString(), analysis,
      model: response?.model || previous?.model || null, coverage,
      posts: collected.map(({ images, photoPreviews, ...post }, i) => ({
        ...post, photoCount: images.length,
        ...(combined[i].signal === 'supportive' && photoPreviews?.length ? { photoPreviews } : {}),
      })),
    };
    const avatar = await profileAvatar;
    stillHere();
    if (avatar) next.avatar = avatar;
    try {
      await message({ type: 'SAVE_PROFILE', profile: next });
      next.savedToJournal = true;
    } catch {
      next.savedToJournal = false;
      next.coverage.warnings.push('The local journal could not be saved. You can retry below.');
    }
    stillHere();
    // Retain fresh photos only for an explicit, reviewed export on this page.
    const candidates = new Map(shareCandidates.map(post => [post.id, post]));
    shareCandidates = shareEnabled && !highlight ? positive.flatMap(finding => {
      const post = collected[finding.index - 1];
      const [, kind, id] = /\/(p|reel)\/([\w-]+)\/$/.exec(post.url);
      if (!post.revision || shared.get(post.url)?.revision === post.revision) return [];
      const images = post.images.length ? post.images : candidates.get(id)?.revision === post.revision ? candidates.get(id).images : [];
      return images.length ? [{ id, revision: post.revision, action: finding.observation.slice(0, 600), isReel: kind === 'reel', publishedDate: post.publishedDate || post.publishedAt?.slice(0, 10) || null, images }] : [];
    }) : [];
    for (const [i, post] of next.posts.entries()) historical.set(post.url, { post, finding: combined[i] });
    result = next;
    showScanOptions = false;
    changedPosts.clear();
    updateMarkers();
    showResults(result);
  } catch (e) {
    if (scanContext === context) {
      if (canceled) { busy = false; render(); }
      else showError(e, highlight);
    }
  } finally {
    if (sessionId) message({ type: 'END_COLLECT_SESSION', sessionId }).catch(() => {});
    cancelWait = null;
    busy = false;
    if (scanContext !== context && host) render();
  }
}

function showResults(data) {
  const highlight = data.sourceType === 'highlight';
  const postFindings = data.analysis.posts || [];
  const isOwnProfile = Boolean(ownHandle && normalizeInstagramHandle(currentUsername) === ownHandle);
  const findings = postFindings.flatMap(finding => {
    const source = data.posts[finding.index - 1];
    const summary = observationText(finding);
    if (!source || source.stale || !['supportive', 'higherImpact'].includes(finding.signal) || !summary) return [];
    const category = inferPostCategory(finding, source);
    const postId = postIdFromUrl(source.url, { ...source, analyzedAt: source.analyzedAt || data.analyzedAt });
    return [{
      text: source.highlightTitle ? `${source.highlightTitle} · ${summary}` : summary,
      source,
      finding,
      category,
      postId,
      nudge: finding.signal === 'higherImpact',
    }];
  });
  const dated = datedActions(findings);
  const firstNudge = dated.find(action => action.nudge);
  const allDisplayActions = dated.filter(action => !action.nudge || action === firstNudge);
  const categoryCounts = scanCategoryCounts(data);
  if (selectedTheme && !categoryCounts.some(c => c.id === selectedTheme)) selectedTheme = null;
  const filteredActions = selectedTheme
    ? allDisplayActions.filter(action => action.category === selectedTheme)
    : allDisplayActions;
  const actions = actionList(filteredActions, { isOwnProfile });
  const unloggedOwnItems = isOwnProfile
    ? allDisplayActions.filter(item => !item.nudge && item.postId && !loggedPostIds.has(item.postId))
    : [];
  const batchLogCta = unloggedOwnItems.length > 0
    ? `<button class="primary batch-log-cta" id="review-all-log" type="button">Review &amp; log (${unloggedOwnItems.length})</button>`
    : '';
  const sharedThemes = !isOwnProfile ? sharedThemesForScan(data, personalJournal) : [];
  const sharedThemesLabel = sharedThemes.length
    ? `<p class="shared-themes-label">Shared themes: ${escape(sharedThemes.join(' · '))}</p>`
    : '';
  const themeChips = categoryCounts.length >= 2
    ? `<div class="theme-chips" role="group" aria-label="Filter by theme">
      <button type="button" class="theme-chip" data-theme="" aria-pressed="${!selectedTheme}">All</button>
      ${categoryCounts.map(c => `<button type="button" class="theme-chip" data-theme="${escape(c.id)}" aria-pressed="${selectedTheme === c.id}"><span class="theme-chip-dot" style="background:${escape(c.color)}"></span>${escape(c.label)}</button>`).join('')}
    </div>`
    : '';
  const reactionBar = !isOwnProfile && ownHandle
    ? renderReactionBar({ username: currentUsername, journal: personalJournal, escape })
    : '';
  const missing = postFindings.filter(finding => finding.signal === 'notAnalyzed').length;
  const badgeDetails = '<details class="scan-badge-details" id="scan-badge-details"><summary>Checkmark status</summary><p></p><ul></ul></details>';
  const item = highlight ? 'Highlight' : 'post';
  const journalUrl = api.runtime.getURL?.('index.html#journal') || '#journal';
  const footer = `<div class="result-actions">
    <button class="refresh-button" id="again" aria-label="Scan for changes" title="Scan for changes">↻</button>
    ${data.savedToJournal
      ? `<a class="saved-state" id="journal" href="${escape(journalUrl)}"><span aria-hidden="true">✓ </span>Saved to journal <span aria-hidden="true">↗</span></a>`
      : '<button class="text-link" id="save">Retry saving to journal</button>'}
  </div>`;
  shell(`${badgeDetails}${sharedThemesLabel}${batchLogCta}${themeChips}${actions ? `<div class="action-scroll">${actions}</div>` : '<p class="empty-result">No climate actions spotted.</p>'}${reactionBar}
    ${missing ? `<p role="status">${missing} ${item}${missing === 1 ? '' : 's'} couldn't be checked. Tap ↻ to retry.</p>` : ''}
    ${shareCandidates.length ? '<button class="secondary" id="review-share">Share photos</button>' : ''}`, footer, { showBack: true });

  bindJournalButton();
  const badgeDisclosure = shadow.getElementById('scan-badge-details');
  badgeDisclosure?.addEventListener('toggle', () => {
    if (badgeDisclosure.open) showBadgeDetails(badgeDisclosure, highlight);
  });
  shadow.getElementById('review-all-log')?.addEventListener('click', () => reviewBatchLog(data, unloggedOwnItems));
  shadow.getElementById('save')?.addEventListener('click', async event => {
    const button = event.currentTarget;
    button.disabled = true;
    try {
      await message({ type: 'SAVE_PROFILE', profile: data });
      data.savedToJournal = true;
      if (data === result && button.isConnected) render();
    } catch {
      button.disabled = false;
      button.textContent = 'Save failed. Try again.';
    }
  });
  for (const button of shadow.querySelectorAll('.plan-nudge')) {
    button.addEventListener('click', () => message({
      type: 'OPEN_JOURNAL',
      view: 'plans',
      idea: button.dataset.idea || '',
      ...(currentUsername ? { inspiredBy: currentUsername } : {}),
    }).catch(showError));
  }
  for (const chip of shadow.querySelectorAll('.theme-chip')) {
    chip.addEventListener('click', () => {
      const keepFocus = shadow.activeElement === chip;
      const nextTheme = chip.dataset.theme || null;
      selectedTheme = selectedTheme === nextTheme ? null : nextTheme;
      updateMarkers();
      showResults(data);
      if (keepFocus) [...shadow.querySelectorAll('.theme-chip')].find(button => button.dataset.theme === chip.dataset.theme)?.focus();
    });
  }
  for (const btn of shadow.querySelectorAll('.widget-reaction-btn')) {
    btn.addEventListener('click', async () => {
      const reaction = btn.dataset.reaction;
      if (!reaction || !currentUsername) return;
      try {
        const res = await message({
          type: 'EDIT_JOURNAL',
          mode: 'personal',
          edit: { type: 'toggleProfileReaction', username: currentUsername, reaction },
        });
        if (res?.journal) personalJournal = res.journal;
        showResults(data);
      } catch {
        // Ignore if profile hasn't been saved to journal yet.
      }
    });
  }
  for (const logBtn of shadow.querySelectorAll('.item-log-btn')) {
    logBtn.addEventListener('click', event => {
      event.stopPropagation();
      activeLogPostId = logBtn.dataset.logPostId || null;
      showResults(data);
    });
  }
  if (activeLogPostId) {
    const activeAction = filteredActions.find(a => a.postId === activeLogPostId);
    const formEl = shadow.querySelector('.inline-log-form');
    if (activeAction && formEl) {
      bindInlineLogForm(formEl, {
        post: activeAction.source,
        finding: activeAction.finding,
        onCancel: () => {
          activeLogPostId = null;
          showResults(data);
        },
        onSave: async ({ kind, title, date }) => {
          const action = createAction({
            kind,
            title,
            date,
            source: 'instagram',
            sourcePostId: activeAction.postId,
          });
          await message({
            type: 'EDIT_JOURNAL',
            mode: 'personal',
            edit: { type: 'addAction', action },
          });
          loggedPostIds.add(activeAction.postId);
          activeLogPostId = null;
          updateMarkers();
          showResults(data);
        },
      });
    }
  }
  for (const itemEl of shadow.querySelectorAll('.action-list li[data-post-url]')) {
    itemEl.addEventListener('click', event => {
      if (event.target.closest('button, input, select, textarea, form, a')) return;
      const postUrl = itemEl.dataset.postUrl;
      const match = /\/(p|reel)\/([\w-]+)\/$/.exec(postUrl || '');
      if (!match) return;
      const tileLink = document.querySelector(`main a[href*="/${match[2]}/"]`);
      if (tileLink) {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        tileLink.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      }
    });
  }
  shadow.getElementById('again')?.addEventListener('click', () => analyze(highlight, {
    includeStories: Boolean(data.posts?.some(post => post.sourceType === 'story')),
  }));
  shadow.getElementById('review-share')?.addEventListener('click', reviewShare);
}

function reviewBatchLog(data, items) {
  keepWidgetOpen();
  const today = dateKey();
  const currentMonthStart = monthRange(new Date()).start;
  const rows = items.map(item => ({
    item,
    ...inferObservationAction({
      ...item.source,
      finding: item.finding,
    }),
  }));
  const olderCount = rows.filter(row => row.isBeforeCurrentMonth).length;
  const renderRows = () => rows.map(({ item, kind, title, originalDate, suggestedDate }, index) => {
    const isCustom = kind === 'custom';
    const optionsHtml = [
      ...ACTIONS.map(action => `<option value="${escape(action.id)}"${action.id === kind ? ' selected' : ''}>${escape(action.label)}</option>`),
      `<option value="custom"${isCustom ? ' selected' : ''}>Write my own</option>`,
    ].join('');
    return `<div class="batch-log-item">
      <label class="batch-log-check">
        <input type="checkbox" name="include" value="${index}" checked>
        <span>${escape(item.text)}<span class="batch-log-meta"> · ${escape(originalDate || 'No date')}</span></span>
      </label>
      <div class="batch-log-controls">
        <select data-batch-kind="${index}" aria-label="Action for post ${index + 1}">${optionsHtml}</select>
        <input type="date" data-batch-date="${index}" aria-label="Date for post ${index + 1}" value="${escape(suggestedDate)}" max="${escape(today)}">
      </div>
      <input type="text" data-batch-title="${index}" aria-label="Description for post ${index + 1}" maxlength="600" value="${escape(title)}"${isCustom ? '' : ' hidden'}>
    </div>`;
  }).join('');

  shell(`<h2>Review &amp; log</h2>
    <p>Confirm posts to add to your journal actions.</p>
    <form id="batch-log-form" class="batch-log-form">
      ${olderCount > 0 ? `<label class="batch-log-older"><input type="checkbox" id="batch-use-today"><span>Use today’s date (${escape(today)}) for ${olderCount} older ${olderCount === 1 ? 'post' : 'posts'}</span></label>` : ''}
      <div class="batch-log-list">${renderRows()}</div>
      <p class="inline-log-error" id="batch-log-error" role="alert" hidden></p>
      <button type="submit" class="primary" id="save-batch-log">Add ${rows.length} to journal</button>
      <button type="button" class="secondary" id="cancel-batch-log">Back</button>
    </form>`);

  const form = shadow.getElementById('batch-log-form');
  const submitBtn = shadow.getElementById('save-batch-log');
  const errorEl = shadow.getElementById('batch-log-error');
  const syncButtonCount = () => {
    const count = form.querySelectorAll('input[name="include"]:checked').length;
    submitBtn.disabled = count === 0;
    submitBtn.textContent = count ? `Add ${count} to journal` : 'Add to journal';
  };
  form.addEventListener('change', event => {
    if (event.target.matches('select[data-batch-kind]')) {
      const idx = event.target.dataset.batchKind;
      const titleInput = form.querySelector(`input[data-batch-title="${idx}"]`);
      if (titleInput) titleInput.hidden = event.target.value !== 'custom';
    }
    if (event.target.id === 'batch-use-today') {
      const checked = event.target.checked;
      rows.forEach((row, index) => {
        if (!row.originalDate || row.originalDate >= currentMonthStart) return;
        const dateInput = form.querySelector(`input[data-batch-date="${index}"]`);
        if (dateInput) dateInput.value = checked ? today : row.originalDate;
      });
    }
    if (event.target.matches('input[name="include"]')) syncButtonCount();
  });
  shadow.getElementById('cancel-batch-log')?.addEventListener('click', () => showResults(data));
  form.addEventListener('submit', async event => {
    event.preventDefault();
    errorEl.hidden = true;
    submitBtn.disabled = true;
    try {
      const checked = [...form.querySelectorAll('input[name="include"]:checked')].map(el => Number(el.value));
      const actions = checked.map(index => {
        const row = rows[index];
        const kind = form.querySelector(`select[data-batch-kind="${index}"]`)?.value || row.kind;
        const date = form.querySelector(`input[data-batch-date="${index}"]`)?.value || row.suggestedDate;
        const rawTitle = form.querySelector(`input[data-batch-title="${index}"]`)?.value?.trim() || row.title;
        return createAction({
          kind,
          title: rawTitle,
          date,
          source: 'instagram',
          sourcePostId: row.item.postId,
        });
      });
      await message({
        type: 'EDIT_JOURNAL',
        mode: 'personal',
        edit: { type: 'addInstagramActions', actions },
      });
      for (const action of actions) loggedPostIds.add(action.sourcePostId);
      updateMarkers();
      showResults(data);
    } catch (error) {
      errorEl.textContent = error?.message || 'Could not save actions.';
      errorEl.hidden = false;
      syncButtonCount();
    }
  });
}

function reviewShare() {
  keepWidgetOpen();
  const context = scanContext;
  shell(`<h2>Share to Community</h2>
    <p>Pick posts to share publicly (your own photos only).</p>
    <form id="share-form" class="share-form">
      <div class="scroll">${shareCandidates.map((post, i) => `<fieldset><label><input type="checkbox" name="include" value="${i}"> Include</label>
        <textarea aria-label="Action for post ${i + 1}" maxlength="600" rows="2">${escape(post.action)}</textarea>
        <div class="share-photos">${post.images.map(image => `<img src="${escape(image)}" alt="Photo to share">`).join('')}</div>
      </fieldset>`).join('')}</div>
      <button class="primary">Share selected</button>
      <button type="button" class="text-link" id="back">Back</button>
      <p role="status" id="share-status"></p>
    </form>`);
  shadow.getElementById('back').addEventListener('click', () => showResults(result));
  shadow.getElementById('share-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const status = shadow.getElementById('share-status');
    const descriptions = form.querySelectorAll('textarea');
    const posts = new FormData(form).getAll('include').map(index => ({
      ...shareCandidates[index], action: descriptions[index].value.trim(),
    }));
    if (!posts.length || posts.some(post => !post.action)) { status.textContent = 'Select at least one post and add an action for each selected post.'; return; }
    form.querySelector('.primary').disabled = true;
    try {
      await message({ type: 'SHARE_POSTS', username: currentUsername, posts });
      if (scanContext !== context) return;
      shareCandidates = shareCandidates.filter(post => !posts.some(shared => shared.id === post.id));
      showResults(result);
      const notice = document.createElement('p');
      notice.setAttribute('role', 'status');
      notice.textContent = 'Selected posts shared.';
      shadow.querySelector('.body').append(notice);
    } catch (e) {
      status.textContent = e.message;
      form.querySelector('.primary').disabled = false;
    }
  });
}

function positionWidget() {
  if (!host || !profile?.photo?.isConnected) return;
  const rect = profile.photo.getBoundingClientRect();
  const gap = 14;
  const edge = 12;
  const minPanelWidth = 196;
  const maxPanelWidth = 296;
  const leftRail = [...document.querySelectorAll('nav, aside, [role="navigation"]')]
    .map(element => element.getBoundingClientRect())
    .filter(rail => rail.left <= edge && rail.right <= rect.left && rail.height >= innerHeight / 2)
    .reduce((right, rail) => Math.max(right, rail.right), 0);
  const availableWidth = rect.left - gap - Math.max(edge, leftRail + gap);
  const compact = collapsed && !sharedProfile;

  if (availableWidth < minPanelWidth) {
    // Place the widget in the normal flow when the space beside the avatar is narrow.
    const header = profile.header;
    if (header?.contains(profile.photo)) {
      if (header.nextElementSibling !== host) header.after(host);
    } else {
      const main = profile.photo.closest('main');
      if (main && main.firstElementChild !== host) main.prepend(host);
    }
    host.dataset.placement = 'inline';
    host.style.cssText = `width:${compact ? 155 : maxPanelWidth}px`;
    return;
  }

  if (host.parentNode !== document.documentElement) document.documentElement.append(host);
  host.dataset.placement = 'left';
  const width = compact ? 155 : Math.min(maxPanelWidth, availableWidth);
  const left = rect.left - gap - width;
  const maxHeight = innerHeight - 2 * edge;
  host.style.width = `${width}px`;
  const widgetHeight = shadow.querySelector('.widget')?.getBoundingClientRect().height || 320;
  const top = Math.max(edge, Math.min(innerHeight - Math.min(widgetHeight, maxHeight) - edge, rect.top + 8));
  host.style.cssText = `width:${width}px;left:${left}px;top:${top}px;max-height:${maxHeight}px;
    overflow-y:auto;scrollbar-width:thin;display:${rect.bottom < 0 && !busy ? 'none' : 'block'}`;
}

let visibleCaption;
function verifyVisiblePost() {
  if (!/^\/(?:[\w.]+\/)?(?:p|reel)\/[\w-]+\/?$/.test(location.pathname)) {
    visibleCaption = null;
    return;
  }
  const caption = document.querySelector('main article h1')?.textContent?.trim().slice(0, 10000);
  if (!caption) return;
  const key = JSON.stringify([location.pathname, caption]);
  if (key === visibleCaption) return;
  visibleCaption = key;
  const code = location.pathname.split('/').filter(Boolean).at(-1);
  api.storage.local.get('evergreen:personal:v1').then(stored => {
    if (key !== visibleCaption) return;
    if (stored['evergreen:personal:v1']?.observedPosts?.some(post => post.id === `instagram:${code}` && post.revision && post.caption !== caption)) {
      return message({ type: 'VERIFY_VISIBLE_CAPTION', caption });
    }
  }).catch(() => {});
}

function mount() {
  verifyVisiblePost();
  postSpotlight.update(document, location.pathname);
  const next = profileFromDocument(document, location.pathname);
  if (!next) { if (host) { keepWidgetOpen(); observeAvatar(null); badgePopover.close(); canceled = true; message({ type: 'CANCEL_CAPTURE' }).catch(() => {}); host.remove(); host = null; profile = null; currentUsername = null; result = null; sharedProfile = null; shareCandidates = []; selectedTheme = null; activeLogPostId = null; changedPosts.clear(); historical = new Map(); scanContext++; updateMarkers(); } return; }
  profile = next;
  observeAvatar(next.photo);
  if (host?.isConnected && currentUsername === next.username) { positionWidget(); updateMarkers(); return; }
  if (host) { keepWidgetOpen(); badgePopover.close(); canceled = true; host.remove(); message({ type: 'CANCEL_CAPTURE' }).catch(() => {}); }
  currentUsername = next.username; result = null; sharedProfile = null; shareEnabled = false; shareCandidates = []; selectedTheme = null; activeLogPostId = null; changedPosts.clear(); historical = new Map(); scanContext++; updateMarkers(); collapsed = false;
  showScanOptions = false;
  host = document.createElement('evergreen-profile-widget'); host.setAttribute('aria-label', 'Touch Grass climate profile insights');
  shadow = host.attachShadow({ mode: 'open' });
  host.addEventListener('pointerenter', () => {
    clearTimeout(hoverTimer);
    host?.removeAttribute('data-closing');
  });
  host.addEventListener('pointerleave', scheduleClose);
  host.addEventListener('focusin', keepWidgetOpen);
  document.documentElement.append(host);
  positionWidget();
  collapsed = host.dataset.placement === 'left';
  render();
  const context = scanContext;
  const username = currentUsername;
  api.storage.local.get(['evergreen:personal:v1', 'touch-grass:instagram-handle']).then(stored => {
    if (scanContext !== context || busy) return;
    const journal = stored?.['evergreen:personal:v1'];
    personalJournal = journal || null;
    ownHandle = normalizeInstagramHandle(stored?.['touch-grass:instagram-handle'] || '');
    loggedPostIds.clear();
    for (const action of journal?.actions || []) {
      if (action?.sourcePostId) loggedPostIds.add(action.sourcePostId);
    }
    historical = new Map((journal?.observedPosts || []).filter(post => post.username === username)
      .map(post => [post.url, { post, finding: post.finding }]));
    updateMarkers();
    const saved = journal?.observations?.find(p => p.username === username);
    if (saved) {
      result = { ...saved, savedToJournal: true };
      updateMarkers();
      render();
    }
  }).catch(() => {});
  message({ type: 'COMMUNITY_PROFILE', username }).then(shared => {
    if (scanContext !== context || busy || !shared.profile?.posts?.length) return;
    sharedProfile = shared.profile;
    if (!result && !hoverOpened && (collapsed || host.dataset.placement === 'inline')) {
      collapsed = true;
      render();
    }
  }).catch(() => {});
}
let pending = false;
const isInternalWidgetNode = target => {
  const el = target?.nodeType === 1 ? target : target?.parentElement;
  return Boolean(
    el && (
      el === host
      || host?.contains(el)
      || el.closest?.('evergreen-profile-widget, evergreen-post-widget, touch-grass-popover, touch-grass-scanned')
    ),
  );
};
function scheduleMount() {
  if (pending) return;
  pending = true;
  setTimeout(() => { pending = false; mount(); }, 350);
}
const observer = new MutationObserver(mutations => {
  if (!mutations.every(m => isInternalWidgetNode(m.target))) scheduleMount();
});
observer.observe(document.documentElement, { childList: true, subtree: true, attributes: true, characterData: true, attributeFilter: ['src', 'srcset', 'sizes', 'alt', 'aria-label', 'href'] });
window.addEventListener('scroll', () => {
  positionWidget();
  scheduleMarkerLayout();
}, { capture: true, passive: true });
window.addEventListener('resize', () => {
  positionWidget();
  scheduleMarkerLayout();
  if (profile) scheduleMount();
});
// The browser can change currentSrc without a DOM mutation when a picture reflows.
document.addEventListener('load', event => {
  if (profile && event.target instanceof HTMLImageElement && event.target.closest('main a[href]')) scheduleMount();
}, true);
api.storage.onChanged?.addListener((changes, area) => {
  if (area !== 'local') return;
  let needsRender = false;
  if (changes['touch-grass:instagram-handle']) {
    ownHandle = normalizeInstagramHandle(changes['touch-grass:instagram-handle'].newValue || '');
    needsRender = true;
  }
  const personal = changes['evergreen:personal:v1'];
  if (!currentUsername || busy) return;
  if (personal) {
    const journal = personal.newValue;
    personalJournal = journal || null;
    const prevLogged = [...loggedPostIds].sort().join(',');
    loggedPostIds.clear();
    for (const action of journal?.actions || []) {
      if (action?.sourcePostId) loggedPostIds.add(action.sourcePostId);
    }
    if ([...loggedPostIds].sort().join(',') !== prevLogged) needsRender = true;
    historical = new Map((journal?.observedPosts || []).filter(post => post.username === currentUsername)
      .map(post => [post.url, { post, finding: post.finding }]));
    if (result && result.savedToJournal) {
      const saved = journal?.observations?.find(item => item.id === result.id);
      if (!saved || saved.posts.some((post, i) => post.stale && !result.posts[i]?.stale)) {
        result = saved || null;
        needsRender = true;
      }
    }
    updateMarkers();
  }
  if (needsRender && result && !showScanOptions && !activeLogPostId && !shadow?.getElementById('batch-log-form')) {
    render();
  }
});
mount();
