import { readFile } from 'node:fs/promises';
import { expect, test } from '@playwright/test';

test('opens from Settings and exports the current chart as a PNG', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Open generator' }).click();
  await expect(page.getByRole('heading', { name: 'Pie chart generator' })).toBeVisible();

  const saveButton = page.getByRole('button', { name: 'Download PNG' });
  await expect(saveButton).toBeEnabled();
  const getPng = async () => {
    const downloading = page.waitForEvent('download');
    await saveButton.click();
    const download = await downloading;
    expect(download.suggestedFilename()).toBe('pie-chart.png');
    return readFile(await download.path());
  };

  const example = await getPng();
  expect(example.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(example.readUInt32BE(16)).toBe(1968);
  expect(example.readUInt32BE(20)).toBe(1044);

  await page.getByRole('button', { name: 'Add category' }).click();
  await expect(saveButton).toBeDisabled();
  await page.getByRole('textbox', { name: 'Label for row 6' }).fill('Other');
  await page.getByRole('spinbutton', { name: 'Value for row 6' }).fill('2.5');
  const edited = await getPng();
  expect(edited.equals(example)).toBe(false);
  await page.getByRole('button', { name: 'Remove row 6' }).click();
  expect((await getPng()).equals(example)).toBe(true);

  for (const input of await page.getByRole('spinbutton').all()) await input.fill('0');
  await expect(page.getByRole('status')).toHaveText('Enter at least one value greater than zero.');
  await expect(saveButton).toBeDisabled();
});
