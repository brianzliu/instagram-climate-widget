import { createAction, dateKey } from '../src/domain.js';

const api = globalThis.browser || chrome;
document.getElementById('journal').onclick = () => api.tabs.create({ url: api.runtime.getURL('index.html') });
document.getElementById('settings').onclick = () => api.tabs.create({ url: api.runtime.getURL('index.html#settings') });
document.getElementById('open-plans')?.addEventListener('click', () => {
  api.tabs.create({ url: api.runtime.getURL('index.html#plans') });
});

const RESERVED = new Set(['accounts', 'direct', 'explore', 'reels', 'stories', 'p', 'reel', 'about', 'legal', 'privacy', 'developer', 'web']);
api.tabs?.query?.({ active: true, currentWindow: true }).then(tabs => {
  const rawUrl = tabs?.[0]?.url;
  if (!rawUrl) return;
  const parsed = new URL(rawUrl);
  if (!['www.instagram.com', 'instagram.com'].includes(parsed.hostname)) return;
  const match = /^\/([A-Za-z0-9_.]{1,30})\/?$/.exec(parsed.pathname);
  const subtitle = document.getElementById('popup-subtitle');
  if (match && !RESERVED.has(match[1].toLowerCase()) && subtitle) {
    subtitle.textContent = `Viewing @${match[1]} on Instagram — use the on-page widget or quick-log below.`;
  }
}).catch(() => {});

api.storage?.local?.get?.('evergreen:personal:v1').then(stored => {
  const steps = stored?.['evergreen:personal:v1']?.nextSteps || [];
  const pending = steps.find(step => step && !step.actionId && step.title);
  if (!pending) return;
  const box = document.getElementById('saved-idea');
  const titleEl = document.getElementById('saved-idea-title');
  const metaEl = document.getElementById('saved-idea-meta');
  if (box && titleEl) {
    titleEl.textContent = pending.title;
    if (metaEl) {
      metaEl.textContent = pending.inspiredBy ? `Inspired by @${pending.inspiredBy}` : '';
      metaEl.style.display = pending.inspiredBy ? 'block' : 'none';
    }
    box.style.display = 'block';
  }
}).catch(() => {});

const quickStatus = document.getElementById('quick-status');
for (const button of document.querySelectorAll('[data-kind]')) {
  button.addEventListener('click', async () => {
    const kind = button.dataset.kind;
    button.disabled = true;
    try {
      const response = await api.runtime.sendMessage({
        type: 'EDIT_JOURNAL',
        mode: 'personal',
        edit: { type: 'addAction', action: createAction({ kind, date: dateKey() }) },
      });
      if (response?.error) throw new Error(response.error);
      quickStatus.textContent = 'Saved to your personal journal.';
    } catch (error) {
      quickStatus.textContent = error?.message || 'Could not save right now.';
    } finally {
      button.disabled = false;
    }
  });
}
