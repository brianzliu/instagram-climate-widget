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

test('Climate Wrapped calendar reveals the selected day’s actions', async ({ page }) => {
  const now = new Date();
  const first = new Date(now.getFullYear(), now.getMonth() - 1, 5);
  const latest = new Date(now.getFullYear(), now.getMonth() - 1, 13);
  await page.addInitScript(({ first, latest }) => {
    localStorage.setItem('evergreen:personal:v1', JSON.stringify({
      version: 1,
      actions: [
        { id: 'first-action', date: first, kind: 'repair', title: 'Mended a backpack', note: '' },
        { id: 'second-action', date: first, kind: 'bike', title: 'Rode my bike', note: '' },
        { id: 'last-action', date: latest, kind: 'reuse', title: 'Refilled my bottle', note: '' },
      ],
    }));
  }, { first: dateKey(first), latest: dateKey(latest) });
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();

  const month = first.toLocaleDateString('en-US', { month: 'short' });
  const firstDay = page.getByRole('button', { name: `${month} 5, 2 actions`, exact: true });
  const latestDay = page.getByRole('button', { name: `${month} 13, 1 action`, exact: true });
  const details = page.locator('.recap-ticket-stub [aria-live]');
  await expect(latestDay).toHaveAttribute('aria-pressed', 'true');
  await expect(details.getByRole('listitem')).toHaveText(['Refilled my bottle']);

  await firstDay.press('Enter');
  await expect(firstDay).toHaveAttribute('aria-pressed', 'true');
  await expect(latestDay).toHaveAttribute('aria-pressed', 'false');
  await expect(details.getByRole('listitem')).toHaveText(['Mended a backpack', 'Rode my bike']);

  await latestDay.click();
  await expect(details.getByRole('listitem')).toHaveText(['Refilled my bottle']);
  await expect(page.getByRole('button', { name: 'Save recap' })).toBeEnabled();
});

test('quick-log, action editing, Climate Wrapped preview, and timeframe preservation work together', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Week', exact: true }).click();
  await page.getByRole('button', { name: 'Took transit', exact: true }).click();
  await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();
  await page.getByRole('button', { name: 'Preview this month' }).click();
  await expect(page.getByText('Preview', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Save recap' })).toBeEnabled();

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Week', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: /Edit Took public transport/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Edit action' });
  await dialog.getByLabel(/Notes/).fill('Afternoon express route.');
  await dialog.getByRole('button', { name: 'Save action' }).click();
  await expect(page.getByText('Afternoon express route.')).toBeVisible();
});

test('Instagram observations require explicit review to add to journal and #plans?idea prefills PlanForm', async ({ page }) => {
  const today = dateKey(new Date());
  await page.addInitScript(({ today }) => {
    const observedPosts = [{
      id: 'instagram:bus1',
      username: 'samplepeer',
      url: 'https://www.instagram.com/p/bus1/',
      caption: 'I took the bus to campus today.',
      publishedDate: today,
      finding: { signal: 'supportive', observation: 'Took the campus bus.', evidence: 'Caption mentions taking the bus.' },
    }];
    localStorage.setItem('evergreen:personal:v1', JSON.stringify({
      version: 1,
      actions: [],
      observations: [{ username: 'samplepeer', posts: [] }],
      observedPosts,
      responses: [],
    }));
  }, { today });

  await page.goto('http://127.0.0.1:5173/#community');
  await page.getByRole('button', { name: 'Useful idea', exact: true }).click();
  await page.getByRole('button', { name: 'Save an idea to try' }).click();
  const planDialog = page.getByRole('dialog', { name: 'Plan a change' });
  await expect(planDialog.getByLabel('What do you want to try?')).toHaveValue('Took the campus bus.');
  await expect(planDialog.getByText('Inspired by @samplepeer')).toBeVisible();
  await planDialog.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Inspired by @samplepeer')).toBeVisible();

  await page.getByRole('button', { name: 'Community', exact: true }).click();
  await page.getByRole('button', { name: 'View posts' }).click();
  await expect(page.getByRole('button', { name: 'Save idea to try' })).toBeVisible();
  await page.getByRole('button', { name: 'Add to journal' }).click();
  const addDialog = page.getByRole('dialog', { name: 'Add action from Instagram' });
  await expect(addDialog.getByRole('combobox')).toHaveValue('bus');
  await addDialog.getByRole('button', { name: 'Save action' }).click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();

  await page.goto('about:blank');
  await page.goto('http://127.0.0.1:5173/#plans?idea=Bring%20a%20reusable%20mug&inspiredBy=eco_friend');
  await expect(page.getByRole('dialog', { name: 'Plan a change' }).getByLabel('What do you want to try?')).toHaveValue('Bring a reusable mug');
  await expect(page.getByRole('dialog', { name: 'Plan a change' }).getByText('Inspired by @eco_friend')).toBeVisible();
});

test('batch reviewing scanned own-profile posts transfers them to actions logged this month', async ({ page }) => {
  const now = new Date();
  const today = dateKey(now);
  const previousMonth = dateKey(new Date(now.getFullYear(), now.getMonth() - 1, 14));
  await page.addInitScript(({ today, previousMonth }) => {
    localStorage.setItem('touch-grass:instagram-handle', JSON.stringify('realmaleepicface'));
    const observedPosts = Array.from({ length: 7 }, (_, i) => ({
      id: `instagram:scan${i + 1}`,
      username: 'realmaleepicface',
      url: `https://www.instagram.com/p/scan${i + 1}/`,
      caption: i === 0 ? 'Took the bus to class' : 'Ate a plant-based lunch',
      publishedDate: i < 2 ? previousMonth : (i === 2 ? null : today),
      finding: {
        signal: 'supportive',
        observation: i === 0 ? 'Took the bus to class.' : `Plant-based meal ${i + 1}.`,
      },
    }));
    localStorage.setItem('evergreen:personal:v1', JSON.stringify({
      version: 1,
      actions: [],
      observations: [{ username: 'realmaleepicface', posts: [] }],
      observedPosts,
      responses: [],
    }));
  }, { today, previousMonth });

  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Start my journal' }).click();

  await expect(page.getByText(/7 scanned posts/)).toBeVisible();
  await page.getByRole('button', { name: 'Review & add (7)' }).click();

  const dialog = page.getByRole('dialog', { name: 'Add scanned posts to journal' });
  await expect(dialog.getByText('5 of 7 selected actions are dated in this month.')).toBeVisible();
  await dialog.getByLabel(/Log 2 older posts with today’s date/).check();
  await dialog.getByRole('button', { name: 'Add 7 actions' }).click();

  await expect(dialog).toHaveCount(0);
  await expect(page.locator('.overview-stats > div:first-child strong')).toContainText('7');
  await expect(page.getByRole('button', { name: /Review & add/ })).toHaveCount(0);

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('tab', { name: /Instagram/ }).click();
  await expect(page.getByText('Saved', { exact: true })).toHaveCount(7);
});
