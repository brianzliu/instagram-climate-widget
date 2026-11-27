import { expect, test } from '@playwright/test';

test('Community shows a scan prompt until an Instagram profile has been scanned', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173/#community');
  await expect(page.getByRole('heading', { name: 'Community', exact: true })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No profiles scanned yet' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open Instagram' })).toHaveAttribute('href', 'https://www.instagram.com/');
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCount(0);
});

test('handles, scanned profiles and reactions work together in Community', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const key = 'evergreen:personal:v1';
    if (localStorage.getItem(key)) return;
    const observedPosts = [
      ['mine1', 'my.profile', '2026-11-01', 'supportive'],
      ['mine2', 'my.profile', '2026-11-02', 'supportive'],
      ['first', 'outside_ig', '2026-11-01', 'supportive'],
      ['second', 'another', null, 'uncertain'],
    ].map(([id, username, publishedDate, signal]) => ({
      id: `instagram:${id}`, username, publishedDate, finding: { signal },
    }));
    const photo = document.createElement('canvas');
    photo.width = photo.height = 64;
    const avatar = photo.toDataURL('image/jpeg');
    const observations = [{ username: 'Outside_IG', avatar, posts: [] }];
    localStorage.setItem(key, JSON.stringify({ version: 1, actions: [], observations, observedPosts, responses: [] }));
  });
  await page.goto('http://127.0.0.1:5173/#community');
  await page.getByRole('button', { name: 'Add your handle' }).click();
  const dialog = page.getByRole('dialog', { name: 'My Instagram profile' });
  await dialog.getByLabel('Instagram handle').fill('@My.Profile');
  await dialog.getByRole('button', { name: 'Save handle' }).click();
  await expect(page.locator('.sidebar-profile strong')).toHaveText('@my.profile');
  const table = page.getByRole('table');
  await expect(table.getByRole('columnheader', { name: /@my\.profile/ })).toBeVisible();
  const peerPhoto = table.getByRole('columnheader', { name: /@outside_ig/ }).locator('img');
  await expect(peerPhoto).toBeVisible();
  await expect(peerPhoto).toHaveJSProperty('naturalWidth', 64);
  await expect(table.getByRole('row', { name: /Best streak/ }).getByRole('cell')).toHaveText(['2 days', '1 day']);
  await expect(table.getByRole('row', { name: /Positive/ }).getByRole('cell')).toHaveText(['2', '1']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);

  await page.getByRole('button', { name: 'Cheer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('combobox', { name: 'Compare with' }).selectOption('another');
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(table.getByRole('row', { name: /Best streak/ }).getByRole('cell')).toHaveText(['2 days', 'No dates']);

  await page.reload();
  await expect(table.getByRole('columnheader', { name: /@my\.profile/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Delete scan for @outside_ig' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete scan' }).click();
  await expect(table.getByRole('columnheader', { name: /@outside_ig/ })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Compare with' })).toHaveValue('another');
});
