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
    await expect(page.getByRole('button', { name: 'Open journal' })).toBeVisible();
    await page.goto(`chrome-extension://${extensionId}/index.html`);
    await expect(page.getByRole('heading', { name: 'Your overview', exact: true })).toBeVisible();
    await expect(page.getByText('Nothing logged yet.')).toBeVisible();
    await page.getByRole('button', { name: 'Log an action' }).click();
    await page.getByRole('button', { name: 'Save action', exact: true }).click();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByText('Took public transport', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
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
          const { images } = await chrome.runtime.sendMessage({ type: 'FETCH_AND_COMPRESS_IMAGES', items: [{ url, previewOnly: true }] });
          if (!images?.[0]?.preview || images[0].dataUrl) return { error: 'Expected a local preview only.' };
          return chrome.runtime.sendMessage({
            type: 'SAVE_PROFILE',
            profile: {
              username: 'fixture', avatar,
              posts: [{ url: 'https://www.instagram.com/p/fixture/', caption: 'I took the bus.', photoPreviews: [images[0].preview] }],
              analysis: { posts: [{ index: 1, signal: 'supportive', observation: 'Took the bus.' }] },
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
    await page.getByRole('button', { name: 'View post photos (1)' }).click();
    const gallery = page.getByRole('dialog', { name: 'Post photos' });
    await expect(gallery.getByRole('img', { name: 'Scanned post photo 1' })).toHaveJSProperty('naturalWidth', 192);
    await gallery.getByRole('button', { name: 'Close photo gallery' }).click();

    // FETCH_PROFILE_AVATAR parses the avatar from an open or fetched profile, backfills existing observations, and updates the bottom-left sidebar.
    await page.evaluate(async () => {
      const stored = await chrome.storage.local.get('evergreen:personal:v1');
      const journal = stored['evergreen:personal:v1'];
      journal.observations.push({
        id: 'obs-noavatar',
        username: 'noavatar',
        posts: [{ url: 'https://www.instagram.com/p/noavatar/', caption: 'Rode a bike.' }],
        analysis: { posts: [{ index: 1, observation: 'Rode a bike.' }] },
      });
      await chrome.storage.local.set({ 'evergreen:personal:v1': journal });
    });
    const profileTab = await context.newPage();
    await profileTab.route('https://www.instagram.com/noavatar/', route => route.fulfill({
      contentType: 'text/html',
      body: `<html><head><meta property="og:image" content="${avatarUrl}"></head><body><main></main></body></html>`,
    }));
    await profileTab.goto('https://www.instagram.com/noavatar/');
    const fetched = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'FETCH_PROFILE_AVATAR', username: '@noavatar' }));
    expect(fetched.avatar).toMatch(/^data:image\/jpeg;base64,/);
    const updatedAvatar = await page.evaluate(async () => {
      const stored = await chrome.storage.local.get('evergreen:personal:v1');
      return stored['evergreen:personal:v1'].observations.find(item => item.username === 'noavatar')?.avatar;
    });
    expect(updatedAvatar).toBe(fetched.avatar);
    const invalidFetch = await page.evaluate(() => chrome.runtime.sendMessage({ type: 'FETCH_PROFILE_AVATAR', username: '../bad' }));
    expect(invalidFetch).toEqual({ error: 'Invalid Instagram handle.' });

    // Saving a handle via the bottom-left sidebar button parses and displays the profile photo there.
    await page.getByRole('button', { name: /My Instagram profile/ }).click();
    const handleDialog = page.getByRole('dialog', { name: 'My Instagram profile' });
    await handleDialog.getByLabel('Instagram handle').fill('@noavatar');
    await handleDialog.getByRole('button', { name: 'Save handle' }).click();
    const sidebarImg = page.locator('.sidebar-profile .profile-avatar img');
    await expect(sidebarImg).toHaveAttribute('src', /^data:image\/jpeg;base64,/);
    await expect.poll(() => sidebarImg.evaluate(image => image.naturalWidth)).toBe(128);
    await profileTab.close();
    expect(errors).toEqual([]);
  } finally {
    await context?.close();
    await new Promise(resolve => server.close(resolve));
    await rm(directory, { recursive: true, force: true });
  }
});
