import { ACTIONS, CATEGORIES, classifyCaption, createAction, dateKey } from '../src/domain.js';
import { instagramStoryTarget } from '../src/instagram-highlight.js';
import { observationText } from '../src/observation-text.js';
import { normalizeInstagramHandle, PROFILE_REACTIONS } from '../src/profile-comparison.js';

const defaultEscape = text =>
  String(text ?? '').replace(/[&<>"']/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[c]));

const POST_PATH_RE = /^\/(?:([\w.]+)\/)?(?:p|reel)\/([\w-]+)\/?$/;

export const REACTION_LABELS = {
  cheer: 'Cheer',
  inspired: 'Inspired',
  useful: 'Useful',
};

export function postIdFromUrl(url, post = null) {
  if (typeof url !== 'string' || !url) return null;
  try {
    const target = instagramStoryTarget(url);
    if (target?.kind === 'highlight') return `instagram:highlight-${target.id}`;
    if (target?.kind === 'story') {
      const day = post?.publishedDate || (typeof post?.analyzedAt === 'string' ? post.analyzedAt.slice(0, 10) : '') || dateKey();
      return `instagram:story-${target.username}-${day}`;
    }
    const pathname = url.startsWith('http') ? new URL(url).pathname : url;
    const match = POST_PATH_RE.exec(pathname);
    return match ? `instagram:${match[2]}` : null;
  } catch {
    return null;
  }
}

function validActionDate(candidate) {
  const today = dateKey();
  if (typeof candidate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return today;
  const parsed = new Date(`${candidate}T12:00:00`);
  if (Number.isNaN(parsed.getTime()) || dateKey(parsed) !== candidate || candidate > today) return today;
  return candidate;
}

export function inferPostCategory(finding, post) {
  if (finding?.category && CATEGORIES[finding.category]) {
    return finding.category;
  }
  const matches = classifyCaption(`${finding?.observation || ''} ${post?.caption || ''}`);
  const category = matches[0]?.category;
  return category && CATEGORIES[category] ? category : null;
}

export function sharedThemesForScan(data, journal) {
  const personalCategories = new Set();
  for (const action of journal?.actions || []) {
    const category = action?.category || ACTIONS.find(a => a.id === action?.kind)?.category;
    if (category && CATEGORIES[category]) {
      personalCategories.add(category);
    }
  }
  if (!personalCategories.size) return [];

  const matched = new Set();
  for (const finding of data?.analysis?.posts || []) {
    if (finding?.signal !== 'supportive') continue;
    const post = data?.posts?.[finding.index - 1];
    if (post?.stale) continue;
    const category = inferPostCategory(finding, post);
    if (category && personalCategories.has(category)) {
      matched.add(category);
    }
  }

  return Object.keys(CATEGORIES)
    .filter(cat => matched.has(cat))
    .map(cat => CATEGORIES[cat].short);
}

export function scanCategoryCounts(data) {
  const counts = Object.fromEntries(Object.keys(CATEGORIES).map(id => [id, 0]));
  for (const finding of data?.analysis?.posts || []) {
    if (!['supportive', 'higherImpact'].includes(finding?.signal)) continue;
    const post = data?.posts?.[finding.index - 1];
    if (post?.stale) continue;
    const category = inferPostCategory(finding, post);
    if (category && Object.hasOwn(counts, category)) {
      counts[category]++;
    }
  }
  return Object.entries(CATEGORIES)
    .filter(([id]) => counts[id] > 0)
    .map(([id, meta]) => ({
      id,
      label: meta.short,
      color: meta.color,
      count: counts[id],
    }));
}

export function renderReactionBar({ username, journal, escape = defaultEscape } = {}) {
  const handle = normalizeInstagramHandle(username);
  if (!handle) return '';
  const active = new Set(journal?.profileReactions?.[handle] || []);
  return `<div class="widget-reactions" role="group" aria-label="Profile reactions">${PROFILE_REACTIONS.map(reaction => {
    const pressed = active.has(reaction);
    const label = REACTION_LABELS[reaction] || reaction;
    return `<button type="button" class="widget-reaction-btn" data-reaction="${escape(reaction)}" aria-pressed="${pressed}">${escape(label)}</button>`;
  }).join('')}</div>`;
}

export function bindInlineLogForm(root, { post, finding, onSave, onCancel } = {}) {
  const form = root?.tagName === 'FORM' ? root : root?.querySelector?.('.inline-log-form');
  if (!form) return null;

  const defaultTitle = (observationText(finding) || post?.caption?.trim() || '').slice(0, 600);
  const rawDate = post?.publishedDate || (typeof post?.publishedAt === 'string' ? post.publishedAt.slice(0, 10) : '');
  const defaultDate = validActionDate(rawDate);

  const kindSelect = form.querySelector('select[name="kind"]');
  const titleInput = form.querySelector('input[name="title"]');
  const titleField = form.querySelector('.inline-log-title-field');
  const dateInput = form.querySelector('input[name="date"]');
  const errorEl = form.querySelector('.inline-log-error');
  const cancelBtn = form.querySelector('.inline-log-cancel');
  const saveBtn = form.querySelector('.inline-log-save');

  const syncCustomTitle = () => {
    const isCustom = (kindSelect?.value || 'custom') === 'custom';
    if (titleInput) titleInput.hidden = !isCustom;
    if (titleField) titleField.hidden = !isCustom;
    if (isCustom && titleInput && !titleInput.value.trim() && defaultTitle) {
      titleInput.value = defaultTitle;
    }
  };

  kindSelect?.addEventListener('change', syncCustomTitle);
  cancelBtn?.addEventListener('click', event => {
    event.preventDefault();
    onCancel?.(event);
  });

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (errorEl) {
      errorEl.hidden = true;
      errorEl.textContent = '';
    }
    const kind = kindSelect?.value || 'custom';
    const rawTitle = titleInput?.value?.trim() || '';
    const presetLabel = ACTIONS.find(a => a.id === kind)?.label || '';
    const title = kind === 'custom' ? (rawTitle || defaultTitle) : (presetLabel || rawTitle || defaultTitle);
    const date = dateInput?.value || defaultDate;

    if (saveBtn) saveBtn.disabled = true;
    try {
      await onSave?.({ kind, title, date, form, event });
    } catch (error) {
      if (errorEl) {
        errorEl.textContent = error?.message || 'Could not save action.';
        errorEl.hidden = false;
      }
    } finally {
      if (saveBtn?.isConnected) saveBtn.disabled = false;
    }
  });

  return form;
}

export function renderInlineLogForm({ post, finding, escape = defaultEscape, onSave, onCancel, container } = {}) {
  const esc = escape || defaultEscape;
  const matchedKind = classifyCaption(`${finding?.observation || ''} ${post?.caption || ''}`)[0]?.kind;
  const defaultKind = matchedKind && ACTIONS.some(a => a.id === matchedKind) ? matchedKind : 'custom';
  const defaultTitle = (observationText(finding) || post?.caption?.trim() || '').slice(0, 600);
  const rawDate = post?.publishedDate || (typeof post?.publishedAt === 'string' ? post.publishedAt.slice(0, 10) : '');
  const defaultDate = validActionDate(rawDate);
  const today = dateKey();
  const isCustom = defaultKind === 'custom';

  const optionsHtml = [
    ...ACTIONS.map(action => `<option value="${esc(action.id)}"${action.id === defaultKind ? ' selected' : ''}>${esc(action.label)}</option>`),
    `<option value="custom"${isCustom ? ' selected' : ''}>Write my own</option>`,
  ].join('');

  const html = `<form class="inline-log-form" aria-label="Review and log action">
    <label class="inline-log-field">
      <span class="inline-log-label">Action</span>
      <select name="kind" aria-label="Action type">${optionsHtml}</select>
    </label>
    <label class="inline-log-field inline-log-title-field"${isCustom ? '' : ' hidden'}>
      <span class="inline-log-label">Description</span>
      <input type="text" name="title" aria-label="Custom action description" maxlength="600" value="${esc(defaultTitle)}" placeholder="Describe the action"${isCustom ? '' : ' hidden'}>
    </label>
    <label class="inline-log-field">
      <span class="inline-log-label">Date</span>
      <input type="date" name="date" aria-label="Action date" value="${esc(defaultDate)}" max="${esc(today)}">
    </label>
    <p class="inline-log-error" role="alert" hidden></p>
    <div class="inline-log-actions">
      <button type="submit" class="primary inline-log-save">Save to journal</button>
      <button type="button" class="secondary inline-log-cancel">Cancel</button>
    </div>
  </form>`;

  if (container && typeof container === 'object' && 'innerHTML' in container) {
    container.innerHTML = html;
    bindInlineLogForm(container, { post, finding, onSave, onCancel });
  }

  return html;
}

export function createBadgePopoverController({ api, message, styles = '', getContext } = {}) {
  let host = null;
  let shadow = null;
  let activeState = null;
  let showingLogForm = false;
  let outsideListener = null;

  function removeListeners(doc) {
    if (outsideListener && doc) {
      doc.removeEventListener('keydown', outsideListener.onKeyDown, true);
      doc.removeEventListener('pointerdown', outsideListener.onPointerDown, true);
    }
    outsideListener = null;
  }

  function close() {
    const doc = host?.ownerDocument || globalThis.document;
    removeListeners(doc);
    if (host) {
      host.remove();
      host = null;
      shadow = null;
    }
    activeState = null;
    showingLogForm = false;
  }

  function positionPopover(anchor) {
    if (!host) return;
    const rect = anchor?.getBoundingClientRect?.() || { top: 80, bottom: 104, left: 80, right: 104 };
    const width = 272;
    const edge = 12;
    const viewW = globalThis.innerWidth || 1024;
    const viewH = globalThis.innerHeight || 768;
    const left = Math.max(edge, Math.min(viewW - width - edge, rect.right - width));
    const placeAbove = rect.bottom + 240 > viewH && rect.top > 240;
    const top = placeAbove ? Math.max(edge, rect.top - 8) : Math.min(viewH - edge, rect.bottom + 8);
    host.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${width}px;z-index:2147483001;${placeAbove ? 'transform:translateY(-100%);' : ''}`;
  }

  function render() {
    if (!shadow || !activeState) return;
    const { post, finding, username, postId } = activeState;
    const catId = inferPostCategory(finding, post);
    const category = catId ? CATEGORIES[catId] : null;
    const signalLabel = finding?.signal === 'higherImpact'
      ? 'Idea to try'
      : finding?.signal === 'supportive'
        ? 'Climate action'
        : 'Reviewed post';
    const observation = observationText(finding);
    const evidence = finding?.evidence?.trim() || '';
    const hasDistinctEvidence = Boolean(evidence && evidence !== observation.trim());
    const context = getContext?.() || {};
    const isLogged = Boolean(postId && context.loggedPostIds?.has?.(postId));

    shadow.innerHTML = `<style>${styles}</style>
      <div class="popover-card" role="dialog" aria-label="Post climate details">
        <div class="popover-head">
          ${category ? `<span class="popover-category" style="--cat-color:${category.color}">${defaultEscape(category.short)}</span>` : ''}
          <span class="popover-signal">${defaultEscape(signalLabel)}</span>
          <button type="button" class="close popover-close" aria-label="Close post details">×</button>
        </div>
        <p class="popover-observation">${defaultEscape(observation)}</p>
        ${hasDistinctEvidence ? `<details class="popover-evidence"><summary>Evidence</summary><p>${defaultEscape(evidence)}</p></details>` : ''}
        <div class="popover-actions">
          <button type="button" class="secondary popover-save-idea">Save idea ↗</button>
          ${isLogged
            ? '<span class="popover-logged">✓ In your journal</span>'
            : !showingLogForm
              ? '<button type="button" class="primary popover-log-btn">Review & log</button>'
              : ''}
        </div>
        ${!isLogged && showingLogForm ? `<div class="popover-form-container">${renderInlineLogForm({ post, finding, escape: defaultEscape })}</div>` : ''}
      </div>`;

    shadow.querySelector('.popover-close')?.addEventListener('click', () => close());
    shadow.querySelector('.popover-save-idea')?.addEventListener('click', () => {
      const inspiredBy = normalizeInstagramHandle(username) || username;
      message?.({
        type: 'OPEN_JOURNAL',
        view: 'plans',
        idea: observation,
        ...(inspiredBy ? { inspiredBy } : {}),
      })?.catch?.(() => {});
    });
    shadow.querySelector('.popover-log-btn')?.addEventListener('click', () => {
      showingLogForm = true;
      render();
    });

    if (!isLogged && showingLogForm) {
      bindInlineLogForm(shadow, {
        post,
        finding,
        onCancel: () => {
          showingLogForm = false;
          render();
        },
        onSave: async ({ kind, title, date }) => {
          const action = createAction({
            kind,
            title,
            date,
            source: 'instagram',
            ...(postId ? { sourcePostId: postId } : {}),
          });
          await message({
            type: 'EDIT_JOURNAL',
            mode: 'personal',
            edit: { type: 'addAction', action },
          });
          const ctx = getContext?.();
          if (postId) ctx?.loggedPostIds?.add?.(postId);
          ctx?.onLogged?.(action);
          showingLogForm = false;
          render();
        },
      });
    }
  }

  function open({ anchor, post, finding, username, postId } = {}) {
    if (!finding) return;
    const doc = anchor?.ownerDocument || globalThis.document;
    if (!doc?.documentElement) return;

    const resolvedPostId = postId || post?.id || postIdFromUrl(post?.url);
    activeState = { anchor, post, finding, username, postId: resolvedPostId };
    showingLogForm = false;

    if (!host || !host.isConnected || host.ownerDocument !== doc) {
      removeListeners(host?.ownerDocument || doc);
      host?.remove();
      host = doc.createElement('touch-grass-popover');
      shadow = host.attachShadow({ mode: 'open' });
      doc.documentElement.append(host);

      const onKeyDown = event => {
        if (event.key === 'Escape') close();
      };
      const onPointerDown = event => {
        const target = event.target;
        if (!host || target === host || host.contains?.(target) || activeState?.anchor?.contains?.(target)) return;
        close();
      };
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('pointerdown', onPointerDown, true);
      outsideListener = { onKeyDown, onPointerDown };
    }

    positionPopover(anchor);
    render();
  }

  return { open, close };
}

export function createPostSpotlightController({ api, message, styles = '', grassLogo = '' } = {}) {
  let host = null;
  let shadow = null;
  let currentCode = null;
  let collapsed = false;
  let showingLogForm = false;
  let updateToken = 0;
  const loggedPostIds = new Set();

  function destroy() {
    updateToken++;
    if (host) {
      host.remove();
      host = null;
      shadow = null;
    }
    currentCode = null;
    showingLogForm = false;
  }

  function renderCard({ code, routeUsername, caption, observedPost, captionMatches }) {
    if (!shadow) return;
    const postId = `instagram:${code}`;
    const isLogged = loggedPostIds.has(postId);
    const topMatch = captionMatches[0] || null;
    const inspiredBy = normalizeInstagramHandle(observedPost?.username || routeUsername || '');

    if (collapsed) {
      shadow.innerHTML = `<style>${styles}</style>
        <button type="button" class="collapsed" id="spotlight-expand" aria-label="Open Touch Grass post spotlight">
          <img class="grass-logo" src="${defaultEscape(grassLogo)}" alt="">Touch Grass
        </button>`;
      shadow.getElementById('spotlight-expand')?.addEventListener('click', () => {
        collapsed = false;
        renderCard({ code, routeUsername, caption, observedPost, captionMatches });
      });
      return;
    }

    let bodyHtml = '';
    let formPost = observedPost || { caption };
    let formFinding = observedPost?.finding || { observation: caption || topMatch?.label || '' };

    if (observedPost?.finding?.observation) {
      const catId = inferPostCategory(observedPost.finding, observedPost);
      const category = catId ? CATEGORIES[catId] : null;
      bodyHtml = `
        ${category ? `<div class="popover-head"><span class="popover-category" style="--cat-color:${category.color}">${defaultEscape(category.short)}</span></div>` : ''}
        <p class="popover-observation">${defaultEscape(observationText(observedPost.finding))}</p>
        <div class="popover-actions">
          <button type="button" class="secondary" id="spotlight-save-idea">Save idea ↗</button>
          ${isLogged
            ? '<span class="popover-logged">✓ In your journal</span>'
            : !showingLogForm
              ? '<button type="button" class="primary" id="spotlight-log">Review & log</button>'
              : ''}
        </div>
        ${!isLogged && showingLogForm ? `<div class="spotlight-form-container">${renderInlineLogForm({ post: formPost, finding: formFinding, escape: defaultEscape })}</div>` : ''}`;
    } else if (topMatch) {
      const category = topMatch.category ? CATEGORIES[topMatch.category] : null;
      formFinding = { observation: caption || topMatch.label };
      bodyHtml = `
        <div class="popover-head">
          ${category ? `<span class="popover-category" style="--cat-color:${category.color}">${defaultEscape(category.short)}</span>` : ''}
          <span class="popover-signal">${defaultEscape(topMatch.confidence)}</span>
        </div>
        <p class="popover-observation"><strong>${defaultEscape(topMatch.label)}</strong> (${defaultEscape(topMatch.confidence)})</p>
        <div class="popover-actions">
          <button type="button" class="secondary" id="spotlight-save-idea">Save idea ↗</button>
          ${isLogged
            ? '<span class="popover-logged">✓ In your journal</span>'
            : !showingLogForm
              ? '<button type="button" class="primary" id="spotlight-log">Review & log</button>'
              : ''}
        </div>
        ${!isLogged && showingLogForm ? `<div class="spotlight-form-container">${renderInlineLogForm({ post: formPost, finding: formFinding, escape: defaultEscape })}</div>` : ''}`;
    } else {
      bodyHtml = `
        <p class="popover-observation">Viewing post</p>
        <div class="popover-actions">
          <button type="button" class="secondary" id="spotlight-open-journal">Open journal ↗</button>
        </div>`;
    }

    shadow.innerHTML = `<style>${styles}</style>
      <div class="widget">
        <div class="widget-header">
          <img class="grass-logo" src="${defaultEscape(grassLogo)}" alt="">
          <span class="wordmark">Touch Grass</span>
          <button type="button" class="close" id="spotlight-collapse" aria-label="Collapse post spotlight">×</button>
        </div>
        <div class="body">${bodyHtml}</div>
      </div>`;

    shadow.getElementById('spotlight-collapse')?.addEventListener('click', () => {
      collapsed = true;
      renderCard({ code, routeUsername, caption, observedPost, captionMatches });
    });

    shadow.getElementById('spotlight-save-idea')?.addEventListener('click', () => {
      const idea = observationText(observedPost?.finding) || caption || topMatch?.label || '';
      message?.({
        type: 'OPEN_JOURNAL',
        view: 'plans',
        idea,
        ...(inspiredBy ? { inspiredBy } : {}),
      })?.catch?.(() => {});
    });

    shadow.getElementById('spotlight-open-journal')?.addEventListener('click', () => {
      message?.({ type: 'OPEN_JOURNAL' })?.catch?.(() => {});
    });

    shadow.getElementById('spotlight-log')?.addEventListener('click', () => {
      showingLogForm = true;
      renderCard({ code, routeUsername, caption, observedPost, captionMatches });
    });

    if (!isLogged && showingLogForm) {
      bindInlineLogForm(shadow, {
        post: formPost,
        finding: formFinding,
        onCancel: () => {
          showingLogForm = false;
          renderCard({ code, routeUsername, caption, observedPost, captionMatches });
        },
        onSave: async ({ kind, title, date }) => {
          const action = createAction({
            kind,
            title,
            date,
            source: 'instagram',
            sourcePostId: postId,
          });
          await message({
            type: 'EDIT_JOURNAL',
            mode: 'personal',
            edit: { type: 'addAction', action },
          });
          loggedPostIds.add(postId);
          showingLogForm = false;
          renderCard({ code, routeUsername, caption, observedPost, captionMatches });
        },
      });
    }
  }

  async function update(doc = globalThis.document, pathname = globalThis.location?.pathname || '') {
    const match = POST_PATH_RE.exec(pathname || '');
    const article = doc?.querySelector?.('main article');
    if (!match || !article || !doc?.documentElement) {
      destroy();
      return;
    }

    const [, routeUsername, code] = match;
    const postId = `instagram:${code}`;
    const isSamePost = currentCode === code;
    if (!isSamePost) {
      currentCode = code;
      showingLogForm = false;
    }

    if (!host || !host.isConnected || host.ownerDocument !== doc) {
      host?.remove();
      host = doc.createElement('evergreen-post-widget');
      host.setAttribute('aria-label', 'Touch Grass post spotlight');
      host.style.cssText = 'position:fixed;right:18px;bottom:18px;left:auto;top:auto;z-index:2147482999;width:276px;';
      shadow = host.attachShadow({ mode: 'open' });
      doc.documentElement.append(host);
    }

    if (isSamePost && showingLogForm) return;

    const caption = doc.querySelector('main article h1')?.textContent?.trim() || '';
    const captionMatches = caption ? classifyCaption(caption) : [];
    const token = ++updateToken;

    let journal = null;
    try {
      const stored = await api?.storage?.local?.get?.('evergreen:personal:v1');
      journal = stored?.['evergreen:personal:v1'] || null;
    } catch {
      journal = null;
    }

    if (token !== updateToken || !host?.isConnected) return;

    for (const action of journal?.actions || []) {
      if (action?.sourcePostId) loggedPostIds.add(action.sourcePostId);
    }
    const observedPost = (journal?.observedPosts || []).find(entry => entry?.id === postId) || null;

    if (showingLogForm && isSamePost) return;
    renderCard({ code, routeUsername, caption, observedPost, captionMatches });
  }

  return { update, destroy };
}
