import { test, expect } from '@playwright/test';
import { dateKey } from '../../src/domain.js';

test('overview bar details open on hover and focus and dismiss with Escape', async ({ page }) => {
  const now = new Date();
  await page.addInitScript(date => {
    localStorage.setItem('evergreen:personal:v1', JSON.stringify({
      version: 1,
      actions: [{ id: 'bar-test', date, kind: 'bike', title: 'Rode my bike', note: '' }],
    }));
  }, dateKey(now));
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Start my journal' }).click();

  const date = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
  const bar = page.getByRole('button', { name: `${date}, 1 action`, exact: true });
  const tooltip = page.getByRole('tooltip');
  await bar.hover();
  await expect(tooltip).toContainText('Rode my bike');
  await page.getByRole('heading', { name: 'Your overview' }).hover();
  await expect(tooltip).toHaveCount(0);
  await bar.focus();
  await expect(tooltip).toContainText('Rode my bike');
  await bar.press('Escape');
  await expect(tooltip).toHaveCount(0);
  await expect(bar).toBeFocused();
});
