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
      ['mine1', 'my.profile', '2026-11-01', 'supportive', 'Took a hike in a park.'],
      ['mine2', 'my.profile', '2026-11-02', 'supportive', 'Took the bus to class.'],
      ['first', 'outside_ig', '2026-11-01', 'supportive', 'Hiked on a local trail.'],
      ['second', 'another', null, 'uncertain', 'Maybe a bike ride.'],
    ].map(([id, username, publishedDate, signal, observation]) => ({
      id: `instagram:${id}`, username, publishedDate, finding: { signal, observation },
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
  await expect(table.getByRole('row', { name: 'Posts checked' }).getByRole('cell')).toHaveText(['2', '1']);
  await expect(table.getByRole('row', { name: 'Walking and hiking' }).getByRole('cell')).toHaveText(['1', '1']);
  await expect(table.getByRole('row', { name: 'Public transit' }).getByRole('cell')).toHaveText(['1', '0']);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  const second = page.getByRole('combobox', { name: 'Second profile' });
  await second.selectOption('another');
  await expect(table.getByRole('columnheader', { name: /@another/ })).toBeVisible();
  await expect(table.getByRole('row', { name: 'Walking and hiking' }).getByRole('cell')).toHaveText(['1', '1', '0']);
  await expect(page.getByRole('combobox', { name: 'Compare with' }).locator('option[value="another"]')).toHaveCount(0);
  await expect(page.getByRole('region', { name: 'Three-profile comparison' })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await second.selectOption('');

  await page.getByRole('button', { name: 'Cheer', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('combobox', { name: 'Compare with' }).selectOption('another');
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await expect(table.getByRole('row', { name: 'Walking and hiking' }).getByRole('cell')).toHaveText(['1', '0']);

  await page.reload();
  await expect(table.getByRole('columnheader', { name: /@my\.profile/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Cheer', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Delete scan for @outside_ig' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete scan' }).click();
  await expect(table.getByRole('columnheader', { name: /@outside_ig/ })).toHaveCount(0);
  await expect(page.getByRole('combobox', { name: 'Compare with' })).toHaveValue('another');
});

test('Community feed displays filterable profile moments and triggers reactions', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const preview = document.createElement('canvas').toDataURL('image/jpeg');
    localStorage.setItem('touch-grass:instagram-handle', JSON.stringify('realmaleepicface'));
    localStorage.setItem('evergreen:personal:v1', JSON.stringify({
      version: 1,
      actions: [],
      observations: [{ username: 'bri_woodd', posts: [] }, { username: 'realmaleepicface', posts: [] }],
      observedPosts: [
        {
          id: 'instagram:p1',
          username: 'realmaleepicface',
          url: 'https://www.instagram.com/p/p1/',
          caption: 'Took the bus to class.',
          publishedDate: '2026-11-11',
          finding: { signal: 'supportive', category: 'transport', observation: 'Took the campus bus today.' },
        },
        {
          id: 'instagram:p2',
          username: 'bri_woodd',
          url: 'https://www.instagram.com/p/p2/',
          caption: 'Homemade veggie dinner.',
          publishedDate: '2026-11-12',
          photoPreviews: [preview],
          finding: { signal: 'supportive', category: 'food', observation: 'Among the accessible photos, the photo shows a plant-based dinner.' },
        },
      ],
      responses: [],
    }));
  });

  await page.goto('http://127.0.0.1:5173/#community');
  await expect(page.getByRole('heading', { name: 'Community feed' })).toBeVisible();
  await expect(page.locator('.community-feed-card')).toHaveCount(2);

  await page.getByRole('button', { name: '@bri_woodd', exact: true }).click();
  await expect(page.locator('.community-feed-card')).toHaveCount(1);
  await expect(page.locator('.community-feed-card')).toContainText('Shared a photo of a plant-based dinner.');
  await expect(page.getByText('Homemade veggie dinner.', { exact: false })).toHaveCount(0);
  const thumbnail = page.getByRole('button', { name: 'View post photos (1)' });
  const summary = page.locator('.community-feed-summary');
  expect((await thumbnail.boundingBox()).y).toBeLessThan((await summary.boundingBox()).y);
  await thumbnail.click();
  await expect(page.getByRole('dialog', { name: 'Post photos' })).toBeVisible();
  await page.getByRole('button', { name: 'Close photo gallery' }).click();

  await page.getByRole('button', { name: 'Cheer @bri_woodd' }).click();
  await expect(page.getByRole('button', { name: 'Cheer @bri_woodd' })).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
