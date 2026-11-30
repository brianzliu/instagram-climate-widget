import { test, expect } from '@playwright/test';

const photo = {
  name: 'park.png',
  mimeType: 'image/png',
  buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=', 'base64'),
};

test('journal actions persist and remain separate from the demo', async ({ page }) => {
  const errors = []; page.on('pageerror', e => errors.push(e.message));
  await page.goto('http://127.0.0.1:5173');
  await expect(page).toHaveTitle('Touch Grass · Your climate journal');
  await expect(page.getByRole('heading', { name: 'Your overview', exact: true })).toBeVisible();
  await expect(page.getByText('Sample journal — fictional actions.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await expect(page.getByText('Nothing logged yet.')).toBeVisible();
  await page.getByRole('button', { name: 'Log an action' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('combobox').selectOption('bike');
  await dialog.getByPlaceholder('What made this possible?').fill('A protected bike lane made it possible.');
  await dialog.getByRole('button', { name: 'Save action' }).click();
  await expect(page.getByText('Rode my bike', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('searchbox').fill('protected');
  await expect(page.getByText('Rode my bike', { exact: true })).toBeVisible();
  await page.getByRole('searchbox').fill('no-match');
  await expect(page.getByText('Rode my bike', { exact: true })).toHaveCount(0);
  await page.getByRole('searchbox').fill('');
  await page.getByRole('button', { name: 'Personal mode' }).click();
  await expect(page.getByText('Rode my bike', { exact: true }).first()).toBeVisible();
  await page.getByRole('button', { name: 'Demo mode', exact: true }).click();
  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nothing logged yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Personal mode' }).click();
  const download = page.waitForEvent('download'); await page.getByRole('button', { name: 'Save recap' }).click();
  expect((await download).suggestedFilename()).toBe('touch-grass-wrapped.svg');
  await page.reload(); await page.getByRole('button', { name: 'Start my journal' }).click();
  await expect(page.getByText('Rode my bike', { exact: true })).toBeVisible();
  expect(errors).toEqual([]);
});

test('Instagram observations use published dates, keep unknown dates visible, and do not become personal actions', async ({ page }) => {
  const current = new Date(); const today = `${current.getFullYear()}-${String(current.getMonth()+1).padStart(2,'0')}-${String(current.getDate()).padStart(2,'0')}`;
  await page.addInitScript(({today})=>{
    const observedPosts=[
      {id:'instagram:old',username:'example',url:'https://www.instagram.com/p/old/',caption:'An older bus journey.',publishedDate:'2023-05-03',publishedAt:null,dateSource:'post permalink time',analyzedAt:new Date().toISOString(),finding:{category:'transport',signal:'supportive',observation:'An older transport observation.',evidence:'The caption describes a journey.',confidence:'medium'}},
      {id:'instagram:today',username:'example',url:'https://www.instagram.com/p/today/',caption:'A plant-based meal.',publishedDate:today,dateSource:'page publication metadata',analyzedAt:new Date().toISOString(),finding:{category:'food',signal:'supportive',observation:'A current food observation.',evidence:'Caption evidence.',confidence:'medium'}},
      {id:'instagram:unknown',username:'another',url:'https://www.instagram.com/p/unknown/',caption:'Undated caption.',publishedAt:null,publishedDate:null,dateSource:'unknown',analyzedAt:new Date().toISOString(),finding:null},
    ];
    const photo = document.createElement('canvas');
    photo.width = photo.height = 64;
    observedPosts[0].photoPreviews = [photo.toDataURL('image/jpeg'), photo.toDataURL('image/jpeg')];
    const observations = [{ username: 'Example', avatar: photo.toDataURL('image/jpeg'), posts: [] }];
    localStorage.setItem('evergreen:personal:v1',JSON.stringify({version:1,actions:[],observations,observedPosts,responses:[]}));
  },{today});
  await page.goto('http://127.0.0.1:5173/#journal');await page.getByRole('button',{name:'Start my journal'}).click();
  await expect(page.getByRole('tab', { name: 'Instagram (3)' })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByText('May 3, 2023', { exact: true })).toBeVisible();
  await expect(page.locator('.observation-meta time').filter({ hasText: 'No date' })).toBeVisible();
  const profile = page.locator('.observation-profile').filter({ has: page.getByRole('heading', { name: '@example' }) });
  await expect(profile.locator('.observation-entry')).toHaveCount(2);
  await expect(profile.locator('.profile-avatar img')).toHaveJSProperty('naturalWidth', 64);
  const olderEntry = profile.locator('.observation-entry').filter({ hasText: 'An older transport observation.' });
  await expect(olderEntry.getByText('Post details')).toHaveCount(0);
  const preview = olderEntry.getByRole('button', { name: 'View post photos (2)' });
  await preview.click();
  const gallery = page.getByRole('dialog', { name: 'Post photos' });
  await expect(gallery.getByRole('img', { name: 'Scanned post photo 1' })).toHaveJSProperty('naturalWidth', 64);
  await gallery.getByRole('button', { name: 'Next photo' }).click();
  await expect(gallery.getByText('2 of 2')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(gallery).toBeHidden();
  await expect(preview).toBeFocused();
  await expect(page.getByText(/posts are grouped|needs review|caption & evidence/i)).toHaveCount(0);
  await page.getByLabel('Observation dates').selectOption('period');
  await expect(page.getByText('A current food observation.', { exact: true })).toBeVisible();
  await expect(page.getByText('An older transport observation.', { exact: true })).toHaveCount(0);
  await page.getByLabel('Observation dates').selectOption('unknown');
  await expect(page.locator('.observation-entry')).toHaveCount(1);
  await page.getByRole('button', { name: 'Overview', exact: true }).click();
  await expect(page.locator('.stats-row > div:first-child strong')).toHaveText(/^0/);
  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Nothing logged yet' })).toBeVisible();
  await page.getByRole('button', { name: 'Next period' }).click();
  await expect(page.getByRole('heading', { name: 'Still growing' })).toBeVisible();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByLabel('Observation dates').selectOption('period');
  await expect(page.getByText('A current food observation.', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Review for my journal' })).toHaveCount(0);
  await page.getByRole('tab', { name: 'Actions' }).click();
  await expect(page.getByText('Nothing logged yet.')).toBeVisible();
});

test('small screen layout stays within the viewport and supports keyboard dialogs', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('http://127.0.0.1:5173');
  await expect(page.getByRole('heading', { name: 'Your overview', exact: true })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  await page.screenshot({ path: 'test-results/dashboard-mobile.png', fullPage: true });
  await page.getByRole('button', { name: 'Log an action' }).click();
  await expect(page.getByRole('dialog')).toBeVisible(); await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('all journal screens render and controls change time periods', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173');
  await expect(page.locator('.stats-row > div:first-child strong')).toHaveText(/^28/);
  await page.screenshot({ path: 'test-results/dashboard-desktop.png', fullPage: true });
  await page.getByRole('button', { name: 'Previous period' }).click();
  await expect(page.locator('.stats-row > div:first-child strong')).toHaveText(/^14/);
  await page.getByRole('button', { name: 'Year', exact: true }).click();
  await expect(page.getByRole('img', { name: /^year action chart/ })).toBeVisible();
  for (const [button, heading] of [['Community', 'Community'], ['About', 'About Touch Grass'], ['Settings', 'Settings'], ['Climate Wrapped', 'Climate Wrapped']]) {
    await page.getByRole('button', { name: button, exact: true }).click(); await expect(page.getByRole('heading', { name: heading, exact: true })).toBeVisible();
  }
  await page.screenshot({ path: 'test-results/wrapped-desktop.png', fullPage: true });
});

test('photo journals and completed alternatives stay private and count in the recap', async ({ page }) => {
  const outbound = [];
  page.on('request', request => { if (['PUT', 'POST'].includes(request.method())) outbound.push(request.url()); });
  await page.goto('http://127.0.0.1:5173');
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Log an action' }).click();
  await page.getByRole('dialog').getByLabel(/^Photos/).setInputFiles(photo);
  await expect(page.getByRole('img', { name: 'Selected photo 1' })).toBeVisible();
  await page.getByRole('button', { name: 'Save action' }).click();
  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await expect(page.getByRole('img', { name: 'Journal photo 1 of 1' })).toBeVisible();
  await page.getByRole('tab', { name: 'Ideas to try' }).click();
  await page.getByRole('button', { name: 'Add plan' }).click();
  await page.getByLabel('What do you want to try?').fill('Take old electronics to a drop-off.');
  await page.getByRole('button', { name: 'Save plan' }).click();
  await expect(page.getByText('Take old electronics to a drop-off.')).toBeVisible();
  await expect(page.getByText('1 change tried')).toHaveCount(0);
  await page.getByRole('button', { name: 'I tried it' }).click();
  await page.getByRole('dialog').getByLabel('Action', { exact: true }).fill('Dropped off my old laptop for recycling.');
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const date = [yesterday.getFullYear(), yesterday.getMonth() + 1, yesterday.getDate()].map(value => String(value).padStart(2, '0')).join('-');
  await page.getByRole('dialog').getByLabel('When?').fill(date);
  await page.getByRole('button', { name: 'Save action' }).click();
  await expect(page.getByText('1 change tried')).toBeVisible();
  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(page.getByText('Dropped off my old laptop for recycling.')).toBeVisible();
  await expect(page.getByRole('term').filter({ hasText: 'Changes tried' })).toBeVisible();
  expect(outbound).toEqual([]);
});

test('climate comparisons use private journal distances and published benchmarks', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-11-19T12:00:00'));
  await page.goto('http://127.0.0.1:5173');
  const comparison = page.locator('.climate-comparison');
  await expect(comparison.getByText('Demo trips')).toBeVisible();
  await comparison.getByRole('button', { name: 'Plant-based meals' }).click();
  await expect(comparison.getByText('25.1%', { exact: true })).toBeVisible();
  await expect(comparison.getByRole('link', { name: /Nature Food/ })).toHaveAttribute('href', /PMC10365988/);

  await page.getByRole('button', { name: 'Start my journal' }).click();
  await expect(comparison).toHaveCount(0);
  for (const [kind, distance] of [['bike', '2'], ['walk', '3']]) {
    await page.getByRole('button', { name: 'Log an action' }).click();
    const dialog = page.getByRole('dialog');
    await dialog.getByRole('combobox').selectOption(kind);
    await dialog.getByLabel(/Miles/).fill(distance);
    await dialog.getByLabel('When?').fill('2026-11-18');
    await dialog.getByRole('button', { name: 'Save action' }).click();
  }
  await expect(comparison.getByText('50%', { exact: true })).toBeVisible();
  await expect(comparison.getByText('52%', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Journal', exact: true }).click();
  await page.getByRole('button', { name: 'Edit climate comparison for Walked instead' }).click();
  const edit = page.getByRole('dialog', { name: 'Edit climate comparison' });
  await edit.getByLabel(/Miles/).fill('1');
  await edit.getByRole('button', { name: 'Save comparison' }).click();
  await expect(comparison.getByText('100%', { exact: true })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Climate Wrapped', exact: true }).click();
  await page.getByRole('button', { name: 'Day', exact: true }).click();
  await expect(comparison.getByText('100%', { exact: true })).toBeVisible();
  await expect(comparison.getByText('2 of 2 trips were under 3 miles.')).toBeVisible();
});
