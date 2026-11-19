import { test, expect, chromium } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from '../../server/index.mjs';

test('real Chromium extension loads its service worker, popup, and private dashboard', async () => {
  const executablePath = process.env.EVERGREEN_EXTENSION_BROWSER || chromium.executablePath();
  test.skip(!existsSync(executablePath), 'Install Playwright Chromium or set EVERGREEN_EXTENSION_BROWSER to a Chromium-for-testing executable.');
  const server = createServer({ apiKey: '', model: 'test/vision' });
  const directory = await mkdtemp(join(tmpdir(), 'touch-grass-extension-'));
  let context;
  try {
    await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
    await cp('dist/chromium', directory, { recursive: true });
    // Use a dedicated port so an existing local Touch Grass server can keep running.
    const backend = `http://127.0.0.1:${server.address().port}`;
    for (const asset of ['manifest.json', 'background.js']) {
      const path = join(directory, asset);
      const source = await readFile(path, 'utf8');
      await writeFile(path, source.replaceAll('http://127.0.0.1:8787', backend));
    }
    context = await chromium.launchPersistentContext('', { executablePath, headless: true, args: [`--disable-extensions-except=${directory}`, `--load-extension=${directory}`] });
    const worker = context.serviceWorkers()[0] || await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    expect(await worker.evaluate(() => chrome.runtime.getManifest().name)).toBe('Touch Grass');
    const page = await context.newPage(); const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`chrome-extension://${extensionId}/popup.html`);
    await expect(page.getByRole('button', { name: 'Open my journal' })).toBeVisible();
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await expect(page.getByRole('heading', { name: 'Your overview', exact: true })).toBeVisible();
    await expect(page.getByText('Your journal has room to grow.')).toBeVisible();
    await page.getByRole('button', { name: 'Log an action' }).click();
    await page.getByRole('button', { name: 'Save action', exact: true }).click();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Settings & data', exact: true }).click();
    await page.getByRole('button', { name: 'Test connection', exact: true }).click();
    await expect(page.getByText('Backend online. Set OPENROUTER_API_KEY in .env.', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
