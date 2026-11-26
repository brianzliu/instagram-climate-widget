import { expect, test } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=', 'base64');
const photo = name => ({ name, mimeType: 'image/png', buffer: png });

test('gallery scans suggest actions locally and save only reviewed personal entries', async ({ page }) => {
  const remote = [];
  page.on('request', request => {
    const { hostname, protocol } = new URL(request.url());
    if (['http:', 'https:'].includes(protocol) && hostname !== '127.0.0.1') remote.push(request.url());
  });
  await page.route('http://127.0.0.1:8787/gallery/hints', route => route.fulfill({ status: 503, json: { error: 'Offline' } }));
  await page.goto('http://127.0.0.1:5173/#journal');
  await expect(page.getByRole('button', { name: 'Scan photo gallery' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Scan photo gallery' }).click();

  const dialog = page.getByRole('dialog', { name: 'Scan photo gallery' });
  await dialog.getByLabel('Choose photos').setInputFiles([
    photo('biked_to_work.png'), photo('plant_based_lunch.png'), photo('IMG_3237.png'),
  ]);
  await expect(dialog.getByText('Used filenames and dates.', { exact: false })).toBeVisible();
  await expect(dialog.getByRole('group', { name: 'Photo 1' }).getByLabel('Action')).toHaveValue('bike');
  await expect(dialog.getByRole('group', { name: 'Photo 3' }).getByLabel('Include')).not.toBeChecked();
  await dialog.getByRole('group', { name: 'Photo 2' }).getByLabel('Include').uncheck();
  await dialog.getByLabel('Keep selected photos with the actions').check();
  const savedActions = () => page.evaluate(() => JSON.parse(localStorage.getItem('evergreen:personal:v1'))?.actions || []);
  expect(await savedActions()).toEqual([]);

  await dialog.getByRole('button', { name: 'Save 1 action' }).click();
  await expect(page.getByText('From photo gallery', { exact: true })).toBeVisible();
  const actions = await savedActions();
  expect(actions).toHaveLength(1);
  expect(actions[0]).toMatchObject({ kind: 'bike', source: 'gallery', photos: [expect.stringMatching(/^data:image\/jpeg;base64,/)] });
  await page.reload();
  await expect.poll(async () => (await savedActions()).length).toBe(1);
  expect(remote).toEqual([]);
});

test('gallery uses loopback picture labels for unnamed photos', async ({ page }) => {
  await page.route('http://127.0.0.1:8787/gallery/hints', route => {
    expect(route.request().postDataJSON()).toEqual({ images: [expect.stringMatching(/^data:image\/jpeg;base64,/)] });
    return route.fulfill({ json: { hints: [{ labels: ['bicycle'], text: '' }] } });
  });
  await page.goto('http://127.0.0.1:5173/#journal');
  await page.getByRole('button', { name: 'Start my journal' }).click();
  await page.getByRole('button', { name: 'Scan photo gallery' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Choose photos').setInputFiles(photo('IMG_3237.png'));
  await expect(dialog.getByText('Photo may show bicycle')).toBeVisible();
  await expect(dialog.getByRole('combobox')).toHaveValue('bike');
  await expect(dialog.getByLabel('Include')).toBeChecked();
});
