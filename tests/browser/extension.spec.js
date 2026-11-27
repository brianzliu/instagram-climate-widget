import { test, expect, chromium } from '@playwright/test';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { cp, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createServer } from '../../server/index.mjs';

test('real Chromium extension stores and displays a profile photo under a restrictive page policy', async () => {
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
    await expect(page.getByText('No actions logged this period.')).toBeVisible();
    await page.getByRole('button', { name: 'Log an action' }).click();
    await page.getByRole('button', { name: 'Save action', exact: true }).click();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Settings & data', exact: true }).click();
    await page.getByRole('button', { name: 'Test connection', exact: true }).click();
    await expect(page.getByText('Backend online. Set OPENROUTER_API_KEY in .env.', { exact: true })).toBeVisible();

    const avatarUrl = 'https://media.cdninstagram.com/fictional-avatar.png';
    const png = await readFile('public/touch-grass-logo.png');
    await context.route(avatarUrl, route => route.fulfill({ contentType: 'image/png', body: png }));
    await context.route('https://www.instagram.com/**', route => route.fulfill({
      contentType: 'text/html',
      headers: { 'Content-Security-Policy': 'img-src https://media.cdninstagram.com' },
      body: `<main><header><img width="128" height="128" alt="fixture profile picture" src="${avatarUrl}"><h1>fixture</h1></header></main>`,
    }));
    await page.goto('https://www.instagram.com/fixture/');
    const saved = await worker.evaluate(async () => {
      const [tab] = await chrome.tabs.query({ url: 'https://www.instagram.com/fixture/' });
      const [capture] = await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          const url = document.querySelector('header img').currentSrc;
          const { avatar, error } = await chrome.runtime.sendMessage({ type: 'CAPTURE_PROFILE_AVATAR', url });
          if (!avatar) return { error: error || 'No avatar captured.' };
          return chrome.runtime.sendMessage({
            type: 'SAVE_PROFILE',
            profile: {
              username: 'fixture', avatar,
              posts: [{ url: 'https://www.instagram.com/p/fixture/', caption: 'I took the bus.' }],
              analysis: { posts: [{ index: 1, observation: 'Took the bus.' }] },
            },
          });
        },
      });
      return capture.result;
    });
    expect(saved).toEqual({ ok: true });
    await page.goto(`chrome-extension://${extensionId}/index.html#journal`);
    const avatar = page.locator('.observation-heading .profile-avatar img');
    await expect(page.getByRole('heading', { name: '@fixture' })).toBeVisible();
    await expect(avatar).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await expect.poll(() => avatar.evaluate(image => image.naturalWidth)).toBe(128);
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
