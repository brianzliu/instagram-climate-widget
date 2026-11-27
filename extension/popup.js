import { createAction, dateKey } from '../src/domain.js';

const api = globalThis.browser || chrome;
document.getElementById('journal').onclick = () => api.tabs.create({ url: api.runtime.getURL('index.html') });
document.getElementById('settings').onclick = () => api.tabs.create({ url: api.runtime.getURL('index.html#settings') });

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
