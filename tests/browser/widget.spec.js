import { test, expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { readHighlightPage } from '../../extension/highlights.js';
import { readPostPage } from '../../extension/collector.js';
import { compressImage } from '../../extension/compress.js';
import { ANALYSIS_POLICY_VERSION, parseModelAnalysis } from '../../src/analysis-contract.js';
import { gridRevision } from '../../src/post-revision.js';
const IMAGE = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jM1sAAAAASUVORK5CYII=';
function analysis() { return { summary: 'The sample includes a caption describing a plant-based lunch.', categories: Object.fromEntries(['transport','food','circular'].map(c => [c,{ supportive:c==='food'?10:0,higherImpact:0,uncertain:0,explanation:'Based on supplied posts.' }])), posts:Array.from({length:10},(_,i)=>({index:i+1,observation:'A plant-based meal is described.',category:'food',signal:'supportive',evidence:'Caption says vegan lunch.',confidence:'medium'})),limitations:'Curated posts are not a verified footprint.' }; }
const profileHTML = `<html><head><title>Fictional Instagram profile</title></head><body style="margin:0;font-family:Arial;background:#fff"><aside style="position:fixed;top:0;left:0;width:200px;height:100vh;border-right:1px solid #ddd;padding:25px;font-size:25px">Instagram</aside><main style="margin-left:240px;max-width:850px;padding:40px"><header style="display:flex;gap:50px;min-height:210px"><img alt="sample profile picture" src="${IMAGE}" style="width:145px;height:145px;border-radius:50%;background:#e2e4db"/><div><h2>sample</h2><p>10 posts · 280 followers · 312 following</p><b>A fictional profile for testing</b></div></header><section style="display:grid;grid-template-columns:repeat(3,1fr);gap:4px">${Array.from({length:10},(_,i)=>`<a href="/p/post${i}/"><img alt="Vegan lunch" src="${IMAGE}" style="width:100%;height:200px;background:${i%2?'#d6ddc3':'#d9ccb3'}"/></a>`).join('')}</section></main></body></html>`;

test('grid badges refresh when a responsive cover changes without an attribute update', async ({ page }) => {
  const cdn = 'https://media.cdninstagram.com';
  const preview = `${cdn}/large/1234_5678_n.jpg`;
  const narrow = `${cdn}/small/1234_5678_n.avif`;
  const different = `${cdn}/large/8765_4321_n.jpg`;
  const grid = `<a href="https://www.instagram.com/p/rightmost/?source=grid" style="display:contents"><picture>
    <source media="(max-width: 950px)" srcset="${narrow}">
    <img src="${different}" alt="Coastal trail" width="240" height="240">
  </picture></a>`;
  await page.route(`${cdn}/**`, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(IMAGE.split(',')[1], 'base64') }));
  await page.route('https://www.instagram.com/**', route => route.fulfill({
    contentType: 'text/html', body: profileHTML.replace('</section>', `${grid}</section>`),
  }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(revision => {
    window.chrome = {
      runtime: { sendMessage: async () => ({}) },
      storage: { local: { get: async () => ({
        'evergreen:personal:v1': { observedPosts: [{
          username: 'sample', url: 'https://www.instagram.com/p/rightmost/', gridRevision: revision,
          finding: { signal: 'supportive', observation: 'Walked along the coast.' },
        }] },
      }) } },
    };
  }, gridRevision({ preview, alt: 'Coastal trail', edited: false }));
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const tile = page.locator('a[href*="/p/rightmost/"]');
  const marker = page.locator('touch-grass-scanned[data-post-url$="/p/rightmost/"]');
  await expect(tile.locator('img')).toHaveJSProperty('currentSrc', different);
  await expect(marker).toHaveCount(0);
  await page.setViewportSize({ width: 940, height: 900 });
  await expect(tile.locator('img')).toHaveJSProperty('currentSrc', narrow);
  await expect(marker).toHaveAttribute('data-signal', 'supportive');
  await tile.locator('img').scrollIntoViewIfNeeded();
  await expect(marker).toBeVisible();
  const photoBox = await tile.locator('img').boundingBox();
  const markerBox = await marker.boundingBox();
  expect(markerBox.y - photoBox.y).toBeCloseTo(8);
  expect(photoBox.x + photoBox.width - markerBox.x - markerBox.width).toBeCloseTo(8);
  await tile.locator('img').evaluate(image => { image.alt = 'Edited caption'; });
  await expect(marker).toHaveCount(0);
});

test('profile widget scans and saves posts, showing only dated actions', async ({ page }) => {
  const errors = []; page.on('pageerror', error => errors.push(error.message));
  const avatarUrl = 'https://media.cdninstagram.com/sample-avatar.jpg';
  await page.route(avatarUrl, route => route.fulfill({ contentType: 'image/png', body: Buffer.from(IMAGE.split(',')[1], 'base64') }));
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType:'text/html',body:profileHTML.replace(IMAGE, avatarUrl) }));
  await page.goto('https://www.instagram.com/sample/');
  const answer = analysis();
  answer.posts[1] = { index: 2, observation: 'Try taking bulky waste to a collection site.', evidence: 'The post describes dumping waste outside.', confidence: 'high', signal: 'higherImpact' };
  await page.evaluate(({image, answer, avatarUrl}) => {
    window.requests=[];window.saved=[];window.edited=false;
    window.chrome={runtime:{sendMessage:async data=>{window.requests.push(data.type);
      if(data.type==='OPEN_JOURNAL') { window.journalView = data.view || 'journal'; window.journalIdea = data.idea ?? null; return {ok:true}; }
      if(data.type==='HEALTH') return {configured:true,model:'test/vision',analysisPolicyVersion:window.analysisPolicyVersion};
      if(data.type==='COLLECT_POST') return {caption:window.edited && data.url.endsWith('/post0/') ? 'Traded leftovers after a hike.' : 'A vegan lunch.',captionSource:'post heading',publishedAt:'2024-02-29T18:00:00Z',dateSource:'post permalink time',images:[{url:'https://media.cdninstagram.com/photo.jpg'}],warnings:[],isVideo:false};
      if(data.type==='CAPTURE_PROFILE_AVATAR' && data.url===avatarUrl) return {avatar:window.avatar};
      if(data.type==='FETCH_IMAGE') return {dataUrl:image,originalBytes:100000};
      if(data.type==='START_ANALYSIS'){window.sentPosts=data.posts;return {id:'11111111-1111-4111-8111-111111111111'};}
      if(data.type==='ANALYSIS_STATUS') return {state:'done',result:{analysis:{...answer,posts:answer.posts.slice(0,window.sentPosts.length)},model:'test/vision',analysisPolicyVersion:window.analysisPolicyVersion}};
      if(data.type==='SAVE_PROFILE'){window.saved.push(data.profile);return {ok:true};}
      return {ok:true};}},storage:{local:{
        get:async()=>window.widgetPreferences || {},
        set:async settings=>{ window.widgetPreferences = settings; },
      }}};
    const canvas = document.createElement('canvas');
    window.avatar = canvas.toDataURL('image/jpeg');
  }, {image:IMAGE,answer,avatarUrl});
  await page.addScriptTag({content:await readFile('dist/chromium/content.js','utf8')});
  const widget=page.locator('evergreen-profile-widget');
  await expect(widget.getByRole('button',{name:'Scan posts'})).toBeVisible();
  await widget.getByRole('button', { name: 'Open journal', exact: true }).click();
  expect(await page.evaluate(() => journalView)).toBe('journal');
  await page.evaluate(() => { window.journalView = null; });
  await widget.getByRole('button',{name:'Scan posts'}).click();
  await expect(widget.locator('.action-list strong').first()).toHaveText('Feb. 2024');
  const size = widget.getByRole('combobox', { name: 'Widget size' });
  const standardWidth = (await widget.boundingBox()).width;
  await size.selectOption({ label: 'Extra large' });
  await expect(widget.locator('.action-list')).toHaveCSS('font-size', '18px');
  await expect(widget.locator('.action-scroll')).toHaveCSS('max-height', '490px');
  expect((await widget.boundingBox()).width).toBeGreaterThan(standardWidth);
  expect(await page.evaluate(() => window.widgetPreferences['touch-grass:widget-size'])).toBe('extra');
  await size.selectOption({ label: 'Standard' });
  await expect(widget.locator('.action-list')).toHaveCSS('font-size', '14px');
  await expect(widget.getByText('@sample', { exact: false })).toHaveCount(0);
  await expect(widget.getByText(/positive actions spotted|posts read|collection notes|Caption:/i)).toHaveCount(0);
  await expect(widget.locator('.nudge')).toContainText('Try taking bulky waste to a collection site.');
  await widget.getByRole('button', { name: /Save idea/ }).click();
  expect(await page.evaluate(() => journalView)).toBe('plans');
  expect(await page.evaluate(() => journalIdea)).toBe('Try taking bulky waste to a collection site.');
  expect(await page.evaluate(()=>requests.filter(r=>r==='COLLECT_POST').length)).toBe(10);
  expect(await page.evaluate(()=>sentPosts.every(p=>p.caption==='A vegan lunch.'&&p.images[0].startsWith('data:image/jpeg;base64,')))).toBe(true);
  expect(await page.evaluate(() => saved[0].posts[0].caption)).toBe('A vegan lunch.');
  const savedLink = widget.getByRole('link', { name: 'Saved to journal', exact: true });
  await expect(widget.getByRole('link')).toHaveCount(1);
  await savedLink.click();
  expect(await page.evaluate(() => journalView)).toBe('journal');
  expect(await page.evaluate(()=>saved.length)).toBe(1);
  expect(await page.evaluate(()=>saved[0].posts.every(p=>p.publishedAt==='2024-02-29T18:00:00Z'))).toBe(true);
  expect(await page.evaluate(()=>saved[0].posts.every(p=>!p.images))).toBe(true);
  expect(await page.evaluate(() => saved[0].avatar)).toMatch(/^data:image\/jpeg;base64,/);
  expect(await page.evaluate(() => JSON.stringify(sentPosts).includes(avatar))).toBe(false);
  await expect(page.locator('touch-grass-scanned')).toHaveCount(10);
  await expect(widget.getByText('Checkmark status', { exact: true })).toHaveCount(0);
  await expect(page.locator('touch-grass-scanned[data-signal="supportive"]')).toHaveCount(9);
  await expect(page.locator('touch-grass-scanned').first()).toHaveAttribute('title', /^Last scan: /);
  const secondMarker = page.locator('touch-grass-scanned[data-post-url$="/p/post1/"]');
  await secondMarker.evaluate(element => element.remove());
  await expect(secondMarker).toHaveCount(1);
  await page.evaluate(() => { document.querySelector('a[href="/p/post0/"] img').alt = 'Updated caption'; window.edited = true; });
  await expect(page.locator('touch-grass-scanned')).toHaveCount(9);
  await widget.getByRole('button', { name: 'Scan for changes' }).click();
  await expect(widget.getByRole('link', { name: 'Saved to journal' })).toBeVisible();
  expect(await page.evaluate(() => saved.at(-1).coverage.reused)).toBe(9);
  expect(await page.evaluate(() => sentPosts.map(post => post.caption))).toEqual(['Traded leftovers after a hike.']);
  await expect(page.locator('touch-grass-scanned')).toHaveCount(10);
  await expect(page.locator('touch-grass-scanned').first()).toHaveAttribute('title', /^Last scan: /);

  await page.evaluate(version => { window.analysisPolicyVersion = version; }, ANALYSIS_POLICY_VERSION);
  await widget.getByRole('button', { name: 'Scan for changes' }).click();
  await expect.poll(() => page.evaluate(() => saved.length)).toBe(3);
  expect(await page.evaluate(() => sentPosts.length)).toBe(10);
  expect(await page.evaluate(() => saved.at(-1).analysis.posts.map(post => post.analysisPolicyVersion)))
    .toEqual(Array(10).fill(ANALYSIS_POLICY_VERSION));
  await expect(widget.getByRole('link', { name: 'Saved to journal' })).toBeVisible();
  await page.screenshot({path:'test-results/profile-widget.png',fullPage:true});
  const backToScan = widget.locator('.widget-header').getByRole('button', { name: 'Back', exact: true });
  await backToScan.press('Enter');
  await expect(widget.getByRole('button', { name: 'Scan posts', exact: true })).toBeFocused();
  await expect(widget.getByRole('button', { name: 'Scan highlights', exact: true })).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Open journal', exact: true })).toBeVisible();
  await expect(page.locator('touch-grass-scanned')).toHaveCount(10);
  await expect(page.locator('touch-grass-scanned').first()).toHaveAttribute('title', /^Last scan: /);
  expect(await page.evaluate(() => saved.length)).toBe(3);
  await page.evaluate(()=>{history.pushState({},'', '/anotherprofile/'); document.querySelector('header h2').textContent='anotherprofile';});
  await expect(widget.getByRole('button', { name: 'Scan posts', exact: true })).toBeVisible();
  await expect(widget.getByText('@anotherprofile', { exact: true })).toHaveCount(0);
  await page.evaluate(()=>{history.pushState({},'', '/explore/');document.querySelector('header h2').textContent='Explore';});
  await expect(widget).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('partial scans mark completed posts and explain why other checkmarks are missing', async ({ page }) => {
  const raw = analysis(); raw.posts = [raw.posts[0]];
  const parsed = parseModelAnalysis(JSON.stringify(raw), 10);
  const revision = gridRevision({ preview: IMAGE, alt: 'Vegan lunch', edited: false });
  const saved = { id:'partial', username:'sample', analyzedAt:new Date().toISOString(), analysis:parsed, model:'test/vision', coverage:{postsRead:10,postsRequested:10,photos:10,captions:10,compressedBytes:1000,originalBytes:10000,warnings:parsed.coverage.notes}, posts:Array.from({length:10},(_,i)=>({url:`https://www.instagram.com/p/post${i}/`,caption:`Caption ${i+1}`, gridRevision: revision})) };
  await page.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:profileHTML}));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(saved=>{window.chrome={runtime:{sendMessage:async()=>({ok:true})},storage:{local:{get:async()=>({'evergreen:personal:v1':{observations:[saved]}})}}};},saved);
  await page.addScriptTag({content:await readFile('dist/chromium/content.js','utf8')});
  const widget=page.locator('evergreen-profile-widget');
  await expect(widget.locator('.action-list li')).toHaveCount(1);
  await expect(widget.locator('.action-list strong')).toHaveText('Date unknown');
  await expect(widget.locator('.action-list li')).toContainText('A plant-based meal is described.');
  await expect(widget.getByRole('status')).toHaveText("9 posts couldn't be checked. Tap ↻ to retry.");
  await expect(page.locator('touch-grass-scanned')).toHaveCount(1);
  await expect(page.locator('touch-grass-scanned[data-post-url$="/p/post0/"]')).toBeVisible();
  await expect(widget.getByText(/model findings|caption|collection notes|positive action spotted/i)).toHaveCount(0);
  await page.locator('a[href="/p/post0/"] img').evaluate(image => { image.alt = 'New cover description'; });
  await expect(page.locator('touch-grass-scanned')).toHaveCount(0);
});

test('collector reads full caption and advances a carousel without reading comments', async ({ page }) => {
  const html=`<main><article><img alt="author profile picture" src="https://media.cdninstagram.com/avatar.jpg" style="width:40px;height:40px"/><h1>I took the bus, then made a vegan lunch.</h1><img id="photo" src="https://media.cdninstagram.com/one.jpg" style="width:500px;height:500px"/><button id="next" aria-label="Next">Next</button><li>Comment: I went on a flight! <time datetime="2026-11-11T12:00:00Z">Yesterday</time></li><a href="/p/test/"><time datetime="2024-02-29T18:00:00Z">February 29, 2024</time></a></article></main><script>document.getElementById('next').onclick=()=>{document.getElementById('photo').src='https://media.cdninstagram.com/two.jpg';document.getElementById('next').remove();}</script>`;
  await page.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route('https://media.cdninstagram.com/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(IMAGE.split(',')[1],'base64')}));
  await page.goto('https://www.instagram.com/p/test/');
  const result=await page.evaluate(readPostPage);
  expect(result.caption).toBe('I took the bus, then made a vegan lunch.');expect(result.images).toHaveLength(2);expect(result.images.every(i=>!i.url.includes('avatar'))).toBe(true);
  expect(result.publishedAt).toBe('2024-02-29T18:00:00.000Z');expect(result.dateSource).toBe('post permalink time');
});

test('collector selects the largest allowed srcset photo on each carousel slide', async ({ page }) => {
  const html = `<main><article><h1>Carousel caption.</h1><img id="photo" src="https://media.cdninstagram.com/one-small.jpg" srcset="https://media.cdninstagram.com/one-small.jpg 320w, https://media.cdninstagram.com/one-large.jpg 1080w, https://example.com/untrusted.jpg 2000w" style="width:500px;height:500px"><button aria-label="Next">Next</button></article></main><script>document.querySelector('button').onclick=()=>{const img=document.getElementById('photo');img.src='https://media.cdninstagram.com/two-small.jpg';img.srcset='https://media.cdninstagram.com/two-large.jpg 2x, https://media.cdninstagram.com/two-small.jpg 1x';document.querySelector('button').remove();}</script>`;
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.route('https://media.cdninstagram.com/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(IMAGE.split(',')[1], 'base64') }));
  await page.route('https://example.com/**', route => route.abort());
  await page.goto('https://www.instagram.com/p/test/');
  const result = await page.evaluate(readPostPage);
  expect(result.images.map(photo => photo.url)).toEqual(['https://media.cdninstagram.com/one-large.jpg', 'https://media.cdninstagram.com/two-large.jpg']);
});

test('unconfigured OpenRouter shows a setup error without collecting posts', async ({ page }) => {
  await page.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:profileHTML}));await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(()=>{window.requests=[];window.opened=[];window.chrome={runtime:{sendMessage:async data=>{requests.push(data.type);if(data.type==='OPEN_JOURNAL')opened.push(data);return {configured:false};}},storage:{local:{get:async()=>({})}}};});
  await page.addScriptTag({content:await readFile('dist/chromium/content.js','utf8')});const widget=page.locator('evergreen-profile-widget');
  await widget.getByRole('button',{name:'Scan posts'}).click();await expect(widget.getByRole('alert')).toContainText("AI scanning isn't set up yet.");
  const openSettings = widget.getByRole('button', { name: 'Open settings' });
  await expect(openSettings).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Open journal', exact: true })).toBeVisible();
  await openSettings.click();
  expect(await page.evaluate(() => opened)).toEqual([{ type: 'OPEN_JOURNAL', view: 'settings' }]);
  expect(await page.evaluate(()=>requests.includes('COLLECT_POST'))).toBe(false);
});

test('photo compression preserves aspect ratio and bounds pixel dimensions', async ({ page }) => {
  await page.goto('http://127.0.0.1:5173');
  const original = await page.evaluate(() => { const c=document.createElement('canvas');c.width=1600;c.height=900;const ctx=c.getContext('2d');ctx.fillStyle='#aacb77';ctx.fillRect(0,0,1600,900);return c.toDataURL('image/png'); });
  const compressed = await page.evaluate(compressImage, original);
  expect(compressed.startsWith('data:image/jpeg;base64,')).toBe(true);
  const size = await page.evaluate(async src => { const i=new Image();i.src=src;await i.decode();return [i.naturalWidth,i.naturalHeight]; }, compressed);
  expect(size).toEqual([448,252]);
});

test('eight-photo carousel responses yield at most 50 uploads and retain all ten captions', async ({ page }) => {
  await page.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:profileHTML}));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(({image,answer})=>{
    window.downloads=0; window.requests=[]; window.sentPosts=[];
    window.chrome={runtime:{sendMessage:async data=>{
      requests.push(data);
      if(data.type==='HEALTH') return {configured:true,model:'test/vision'};
      if(data.type==='COLLECT_POST') return {caption:`Caption for ${data.url}`,captionSource:'post heading',images:Array.from({length:8},(_,i)=>({url:`https://media.cdninstagram.com/${i}.jpg`})),warnings:[],isVideo:false};
      if(data.type==='FETCH_IMAGE'){downloads++;return {dataUrl:image,originalBytes:10000};}
      if(data.type==='START_ANALYSIS'){sentPosts=data.posts;return {id:'11111111-1111-4111-8111-111111111111'};}
      if(data.type==='ANALYSIS_STATUS') return {state:'done',result:{analysis:answer,model:'test/vision'}};
      return {ok:true};
    }},storage:{local:{get:async()=>({})}}};
  },{image:IMAGE,answer:analysis()});
  await page.addScriptTag({content:await readFile('dist/chromium/content.js','utf8')});
  const widget=page.locator('evergreen-profile-widget');
  await widget.getByRole('button',{name:'Scan posts'}).click();
  await expect(widget.getByRole('link', { name: 'Saved to journal' })).toBeVisible();
  expect(await page.evaluate(()=>downloads)).toBe(50);
  expect(await page.evaluate(()=>sentPosts.map(p=>p.images.length))).toEqual(Array(10).fill(5));
  expect(await page.evaluate(()=>new Set(sentPosts.map(p=>p.caption)).size)).toBe(10);
  expect(await page.evaluate(()=>requests.filter(r=>r.type==='COLLECT_POST').every(r=>r.maxPhotos===5))).toBe(true);
});

test('collector stops advancing an eight-slide carousel after five photos', async ({ page }) => {
  const html=`<main><article><h1>Full caption stays available.</h1><img id="photo" src="https://media.cdninstagram.com/0.jpg" style="width:500px;height:500px"/><button id="next" aria-label="Next">Next</button></article></main><script>window.slide=0;document.getElementById('next').onclick=()=>{slide++;document.getElementById('photo').src='https://media.cdninstagram.com/'+slide+'.jpg';if(slide===7)document.getElementById('next').remove();}</script>`;
  await page.route('https://www.instagram.com/**',r=>r.fulfill({contentType:'text/html',body:html}));
  await page.route('https://media.cdninstagram.com/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(IMAGE.split(',')[1],'base64')}));
  await page.goto('https://www.instagram.com/p/test/');
  const result=await page.evaluate(readPostPage);
  expect(result.images).toHaveLength(5); expect(await page.evaluate(()=>slide)).toBe(4);
  expect(result.caption).toBe('Full caption stays available.'); expect(result.warnings.some(w=>w.includes('Photo limit'))).toBe(true);
  expect(result.publishedAt).toBeNull();expect(result.publishedDate).toBeNull();
});

test('matching shared findings can backfill local previews without a model', async ({ page }) => {
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(async () => {
    const caption = 'I volunteered at the park.';
    const photo = 'https://media.cdninstagram.com/park.jpg';
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([caption, ['/park.jpg'], false, null])));
    const revision = Array.from(new Uint8Array(bytes), byte => byte.toString(16).padStart(2, '0')).join('');
    const posts = Array.from({ length: 10 }, (_, i) => ({
      revision, action: 'Joined a park cleanup.', publishedDate: '2026-08-15', url: `https://www.instagram.com/p/post${i}/`,
    }));
    window.sharedRequests = [];
    window.previewOnly = [];
    const preview = document.createElement('canvas').toDataURL('image/jpeg');
    window.chrome = {
      runtime: { sendMessage: async data => {
        sharedRequests.push(data.type);
        if (data.type === 'HEALTH') return { configured: false, community: true };
        if (data.type === 'COMMUNITY_PROFILE') return { profile: { posts } };
        if (data.type === 'COLLECT_POST') return { caption, captionSource: 'post heading', images: [{ url: photo }], warnings: [], isVideo: false };
        if (data.type === 'FETCH_AND_COMPRESS_IMAGES') {
          previewOnly.push(...data.items.map(item => item.previewOnly));
          return { images: [{ preview }] };
        }
        if (data.type === 'SAVE_PROFILE') window.backfilledProfile = data.profile;
        return { ok: true };
      } },
      storage: { local: { get: async () => ({}) } },
    };
  });
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const widget = page.locator('evergreen-profile-widget');
  const open = widget.getByRole('button', { name: 'Open Touch Grass' });
  const tooltip = widget.getByRole('tooltip');
  await expect(tooltip).toBeHidden();
  await open.hover();
  await expect(tooltip).toBeVisible();
  await expect(tooltip.locator('li')).toHaveCount(3);
  await expect(tooltip.locator('li').first()).toContainText('Aug. 2026: Joined a park cleanup.');
  await open.click();
  await widget.getByRole('button', { name: 'Scan posts' }).click();
  await expect(widget.getByRole('link', { name: 'Saved to journal' })).toBeVisible();
  await expect(widget.locator('.action-list strong').first()).toHaveText('Aug. 2026');
  await expect(page.locator('touch-grass-scanned')).toHaveCount(10);
  await expect(page.locator('touch-grass-scanned').first()).toHaveAttribute('title', /^Last scan: /);
  expect(await page.evaluate(() => previewOnly)).toEqual(Array(10).fill(true));
  expect(await page.evaluate(() => backfilledProfile.posts.every(post => post.photoPreviews.length === 1))).toBe(true);
  expect(await page.evaluate(() => sharedRequests.filter(type => ['START_ANALYSIS', 'FETCH_IMAGE', 'SHARE_POSTS'].includes(type)))).toEqual([]);
});

test('publishing uploads only photos and actions explicitly selected after review', async ({ page }) => {
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(({ image, answer }) => {
    window.published = [];
    window.chrome = {
      runtime: { sendMessage: async data => {
        if (data.type === 'HEALTH') return { configured: true, community: true, publisher: 'sample' };
        if (data.type === 'COMMUNITY_PROFILE') return { profile: null };
        if (data.type === 'COLLECT_POST') return { caption: 'Caption stays private.', captionSource: 'post heading', images: [{ url: 'https://media.cdninstagram.com/photo.jpg' }], warnings: [], isVideo: false };
        if (data.type === 'FETCH_IMAGE') return { dataUrl: image, originalBytes: 100 };
        if (data.type === 'ANALYSIS_STATUS') return { state: 'done', result: { analysis: answer } };
        if (data.type === 'SHARE_POSTS') published.push(data);
        return { ok: true };
      } },
      storage: { local: { get: async () => ({}) } },
    };
  }, { image: IMAGE, answer: analysis() });
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const widget = page.locator('evergreen-profile-widget');
  await widget.getByRole('button', { name: 'Scan posts' }).click();
  await widget.getByRole('button', { name: 'Share photos' }).click();
  expect(await page.evaluate(() => published)).toEqual([]);
  await widget.getByRole('checkbox', { name: 'Include' }).first().check();
  await widget.getByLabel('Action for post 1', { exact: true }).fill('Packed a vegan lunch.');
  await widget.getByRole('button', { name: 'Share selected' }).click();
  await expect(widget.getByText('Selected posts shared.')).toBeVisible();
  const [{ posts }] = await page.evaluate(() => published);
  expect(posts).toHaveLength(1);
  expect(posts[0]).toMatchObject({ id: 'post0', action: 'Packed a vegan lunch.' });
  expect(posts[0].images[0]).toMatch(/^data:image\/jpeg;base64,/);
  expect(posts[0]).not.toHaveProperty('caption');
});

test('the avatar reveals the widget on the left, with keyboard and narrow-screen access', async ({ page }) => {
  const desktopProfile = profileHTML.replace('margin-left:240px', 'margin-left:600px');
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: desktopProfile }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(() => {
    window.chrome = { runtime: { sendMessage: async () => ({}) }, storage: { local: { get: async () => ({}) } } };
  });
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });

  const widget = page.locator('evergreen-profile-widget');
  const avatar = page.getByAltText('sample profile picture');
  const right = rect => rect.x + rect.width;
  await expect(widget).toHaveAttribute('data-placement', 'left');
  const panel = widget.locator('.widget');
  const open = widget.getByRole('button', { name: 'Open Touch Grass' });
  await expect(open).toHaveCSS('opacity', '0.92');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await avatar.hover();
  await expect(panel).toBeVisible();
  await expect(panel).toHaveCSS('animation-name', 'reveal-left');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(panel).toHaveCSS('animation-name', 'none');
  expect(right(await widget.boundingBox())).toBeLessThan((await avatar.boundingBox()).x);
  expect((await widget.boundingBox()).x).toBeGreaterThan(right(await page.locator('aside').boundingBox()));

  await panel.hover();
  await expect(panel).toBeVisible();
  await page.locator('header h2').hover();
  await expect(panel).toHaveCount(0);
  await open.focus();
  await expect(open).toHaveCSS('opacity', '1');
  await open.press('Enter');
  await expect(panel).toBeVisible();

  await page.addStyleTag({ content: '@media (max-width: 500px) { aside { display: none; } main { margin-left: 0 !important; } }' });
  await page.setViewportSize({ width: 390, height: 780 });
  await expect(widget).toHaveAttribute('data-placement', 'inline');
  await widget.getByRole('combobox', { name: 'Widget size' }).selectOption({ label: 'Extra large' });
  expect((await widget.boundingBox()).y).toBeGreaterThanOrEqual((await page.locator('header').boundingBox()).y + (await page.locator('header').boundingBox()).height);
  expect(right(await widget.boundingBox())).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1440, height: 1000 });
  await expect(widget).toHaveAttribute('data-placement', 'left');
  expect(right(await widget.boundingBox())).toBeLessThan((await avatar.boundingBox()).x);
});

test('a stale local API prompts a restart before trying to collect photos', async ({ page }) => {
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(() => {
    window.requests = [];
    window.chrome = {
      runtime: { sendMessage: async ({ type }) => {
        window.requests.push(type);
        return type === 'HEALTH' ? { configured: true, photoLimit: 20, photosPerPost: 2 } : {};
      } },
      storage: { local: { get: async () => ({}) } },
    };
  });
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const widget = page.locator('evergreen-profile-widget');
  await widget.getByRole('button', { name: 'Scan posts' }).click();
  await expect(widget.getByRole('alert')).toContainText('Stop and restart it with npm run api');
  expect(await page.evaluate(() => requests)).not.toContain('COLLECT_POST');
  expect(await page.evaluate(() => requests)).not.toContain('START_ANALYSIS');
});

test('Highlight collector reads visible slides and stops at the next Highlight', async ({ page }) => {
  const imageURL = 'https://img.cdninstagram.com/';
  const viewer = `<main>
    <img alt="Profile picture" src="${imageURL}avatar.jpg" width="40" height="40" />
    <img src="${imageURL}preview.jpg" style="position:fixed;left:15px;top:50px;width:180px;height:240px" />
    <img id="active" src="${imageURL}hike.jpg" style="position:fixed;left:calc(50% - 140px);top:40px;width:280px;height:500px" />
    <button aria-label="Next story">Next</button>
  </main><script>
    document.querySelector('button').onclick = () => {
      const image = document.querySelector('#active');
      if (image.src.endsWith('/hike.jpg')) image.src = '${imageURL}garden.jpg';
      else {
        history.pushState({}, '', '/stories/highlights/456/');
        image.src = '${imageURL}outside-request.jpg';
      }
    };
  </script>`;
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: viewer }));
  await page.route('https://img.cdninstagram.com/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(IMAGE.split(',')[1], 'base64') }));
  await page.goto('https://www.instagram.com/stories/highlights/123/');
  const result = await page.evaluate(readHighlightPage, { id: '123', maxPhotos: 5 });
  expect(result.images.map(image => image.url)).toEqual([imageURL + 'hike.jpg', imageURL + 'garden.jpg']);
  expect(result.captionSource).toBe('highlight viewer');
});

test('Scan highlights uses visible profile links, sends capped images, and saves the findings locally', async ({ page }) => {
  const html = profileHTML.replace('</header>', '</header><div><a href="/stories/highlights/123/">Outdoors</a><a href="/stories/highlights/123/?duplicate=1">Duplicate</a><a href="https://elsewhere.test/stories/highlights/1234/">Other site</a><a href="/stories/highlights/456/" aria-hidden="true">Hidden</a></div>');
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: html }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(image => {
    window.requests = [];
    window.chrome = {
      runtime: { sendMessage: async message => {
        window.requests.push(message);
        switch (message.type) {
          case 'HEALTH': return { configured: true, publisher: 'sample' };
          case 'COLLECT_HIGHLIGHT': return { caption: '', captionSource: 'highlight viewer', images: [{ url: 'https://img.cdninstagram.com/hike.jpg' }], warnings: [], isVideo: false };
          case 'FETCH_IMAGE': return { dataUrl: image, originalBytes: 100 };
          case 'ANALYSIS_STATUS': return { state: 'done', result: { analysis: { posts: [{ index: 1, observation: 'Shared a forest hike.', signal: 'supportive', evidence: 'Forest trail', confidence: 'high' }] } } };
          default: return {};
        }
      } },
      storage: { local: { get: async () => ({}) } },
    };
  }, IMAGE);
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const widget = page.locator('evergreen-profile-widget');
  expect(await page.evaluate(() => requests.some(request => request.type === 'COLLECT_HIGHLIGHT'))).toBe(false);
  await widget.getByRole('button', { name: 'Scan highlights', exact: true }).click();
  await expect(widget.getByText('Outdoors · Shared a forest hike.')).toBeVisible();
  await expect(widget.getByRole('link', { name: 'Saved to journal' })).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Share photos' })).toHaveCount(0);
  const result = await page.evaluate(() => ({
    collected: requests.filter(request => request.type === 'COLLECT_HIGHLIGHT'),
    sent: requests.find(request => request.type === 'START_ANALYSIS').posts,
    saved: requests.find(request => request.type === 'SAVE_PROFILE').profile,
  }));
  expect(result.collected[0]).toMatchObject({ type: 'COLLECT_HIGHLIGHT', url: 'https://www.instagram.com/stories/highlights/123/', maxPhotos: 5, title: 'Outdoors' });
  expect(result.sent[0].images[0]).toMatch(/^data:image\/jpeg;base64,/);
  expect(result.saved.posts[0]).toMatchObject({ sourceType: 'highlight', highlightTitle: 'Outdoors', publishedDate: null });
  expect(result.saved.posts[0]).not.toHaveProperty('images');
});

test('progress view updates in place and supports canceling while polling analysis status', async ({ page }) => {
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(image => {
    let releaseFirstPost;
    window.firstPostReady = new Promise(resolve => { releaseFirstPost = resolve; });
    window.releaseFirstPost = releaseFirstPost;
    let firstCollect = true;
    window.chrome = {
      runtime: { sendMessage: async message => {
        switch (message.type) {
          case 'HEALTH': return { configured: true };
          case 'COLLECT_POST':
            if (firstCollect) { firstCollect = false; await window.firstPostReady; }
            return { caption: 'A vegan lunch.', captionSource: 'post heading', images: [{ url: 'https://media.cdninstagram.com/photo.jpg' }], warnings: [], isVideo: false };
          case 'FETCH_IMAGE': return { dataUrl: image, originalBytes: 100 };
          case 'START_ANALYSIS': return { id: '11111111-1111-4111-8111-111111111111' };
          case 'ANALYSIS_STATUS': return { state: 'pending' };
          default: return { ok: true };
        }
      } },
      storage: { local: { get: async () => ({}) } },
    };
  }, IMAGE);
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });
  const widget = page.locator('evergreen-profile-widget');
  await widget.getByRole('button', { name: 'Scan posts' }).click();
  const spinner = widget.locator('[data-view="progress"] .spinner');
  await expect(widget.getByRole('button', { name: 'Cancel' })).toBeVisible();
  await spinner.evaluate(el => { el.__preserved = true; });
  await page.evaluate(() => window.releaseFirstPost());
  const stopButton = widget.getByRole('button', { name: 'Stop' });
  await expect(stopButton).toBeVisible();
  await expect(widget.locator('.progress.indeterminate')).toBeVisible();
  expect(await spinner.evaluate(el => el.__preserved)).toBe(true);
  await stopButton.click();
  await expect(widget.getByRole('button', { name: 'Scan posts' })).toBeVisible();
});

test('Highlight reader handles View story gates, extracts dates/stickers/links, and strided-samples long stories', async ({ page }) => {
  const imageURL = 'https://img.cdninstagram.com/';
  const viewer = `<html><body><main>
    <div style="position:fixed;left:calc(50% - 140px);top:40px;width:280px;height:520px">
      <div id="bars" style="display:flex;gap:2px;height:3px;width:260px">${Array.from({ length: 8 }, () => '<div style="flex:1;height:2px"></div>').join('')}</div>
      <div id="gate"><button type="button">View story</button></div>
      <div id="slide" style="display:none">
        <time id="ts" datetime="2026-11-10T14:00:00Z">Nov 10</time>
        <img id="photo" src="${imageURL}s0.jpg" alt="Zero waste refill shop" style="width:280px;height:460px" />
        <span id="sticker">Brought jars for bulk oats</span>
        <a id="link" href="https://l.instagram.com/?u=https%3A%2F%2Frefill.example.org%2Fguide">Guide</a>
      </div>
    </div>
    <button id="next" aria-label="Next story" style="position:fixed;right:20px;top:250px">Next</button>
  </main><script>
    let idx = 0;
    document.querySelector('#gate button').onclick = () => {
      document.getElementById('gate').remove();
      document.getElementById('slide').style.display = 'block';
    };
    document.getElementById('next').onclick = () => {
      idx++;
      if (idx >= 8) { history.pushState({}, '', '/stories/highlights/999/'); return; }
      document.getElementById('photo').src = '${imageURL}s' + idx + '.jpg';
      document.getElementById('photo').alt = 'Slide ' + idx;
      document.getElementById('sticker').textContent = idx === 7 ? 'Composted scraps at home' : 'Slide note ' + idx;
      document.getElementById('ts').setAttribute('datetime', idx === 7 ? '2026-11-12T18:00:00Z' : '2026-11-10T14:00:00Z');
    };
  </script></body></html>`;
  await page.route('https://www.instagram.com/**', route => route.fulfill({ contentType: 'text/html', body: viewer }));
  await page.route('https://img.cdninstagram.com/**', route => route.fulfill({ contentType: 'image/png', body: Buffer.from(IMAGE.split(',')[1], 'base64') }));
  await page.goto('https://www.instagram.com/stories/highlights/123/');
  const result = await page.evaluate(readHighlightPage, { id: '123', maxPhotos: 3, title: 'Zero Waste' });
  expect(result.images).toHaveLength(3);
  expect(result.images[0].url).toBe(`${imageURL}s0.jpg`);
  expect(result.images[2].url).toBe(`${imageURL}s7.jpg`);
  expect(result.publishedAt).toBe('2026-11-12T18:00:00.000Z');
  expect(result.dateSource).toBe('highlight slide time');
  expect(result.slideCount).toBe(8);
  expect(result.caption).toContain('Highlight: Zero Waste');
  expect(result.caption).toContain('Brought jars for bulk oats');
  expect(result.caption).toContain('Composted scraps at home');
  expect(result.caption).toContain('refill.example.org');

  // Slide 1 early-exit cache check returns immediately when segment count and first slide match.
  await page.goto('https://www.instagram.com/stories/highlights/123/');
  await page.click('#gate button');
  const cached = await page.evaluate(readHighlightPage, {
    id: '123',
    maxPhotos: 3,
    expectedSlideCount: result.slideCount,
    expectedFirstSlideKey: result.firstSlideKey,
  });
  expect(cached.cachedMatch).toBe(true);
  expect(cached.images).toEqual([]);
});

test('interactive grid badges, theme filter chips, shared themes, and post spotlight pill work together', async ({ page }) => {
  const revision = gridRevision({ preview: IMAGE, alt: 'Vegan lunch', edited: false });
  const savedScan = {
    id: 'scan-mixed',
    username: 'sample',
    analyzedAt: new Date().toISOString(),
    posts: [
      { url: 'https://www.instagram.com/p/post0/', caption: 'Rode my bike to campus.', publishedDate: '2026-11-10', gridRevision: revision },
      { url: 'https://www.instagram.com/p/post1/', caption: 'Made a vegan lunch bowl.', publishedDate: '2026-11-11', gridRevision: revision },
    ],
    analysis: {
      posts: [
        { index: 1, category: 'transport', signal: 'supportive', observation: 'Biked to campus.', evidence: 'Bicycle on campus path.', confidence: 'high' },
        { index: 2, category: 'food', signal: 'supportive', observation: 'Prepared a vegan lunch.', evidence: 'Plant-based meal photo.', confidence: 'high' },
      ],
    },
  };
  await page.route('https://www.instagram.com/**', r => r.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(saved => {
    window.journalEdits = [];
    window.openedIdeas = [];
    window.chrome = {
      runtime: {
        sendMessage: async msg => {
          if (msg.type === 'EDIT_JOURNAL') {
            window.journalEdits.push(msg.edit);
            return { ok: true };
          }
          if (msg.type === 'OPEN_JOURNAL') {
            window.openedIdeas.push(msg);
            return { ok: true };
          }
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: async () => ({
            'evergreen:personal:v1': {
              actions: [{ id: 'a1', kind: 'bike', category: 'transport', title: 'Rode my bike', date: '2026-11-01' }],
              observations: [saved],
              observedPosts: [],
            },
            'touch-grass:instagram-handle': 'my_handle',
          }),
        },
      },
    };
  }, savedScan);
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });

  const widget = page.locator('evergreen-profile-widget');
  await expect(widget.getByText('Shared themes: Transport')).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Transport' })).toBeVisible();
  await expect(widget.getByRole('button', { name: 'Food' })).toBeVisible();

  // Filter by Transport chip -> highlights transport grid badge and filters list
  await widget.getByRole('button', { name: 'Transport' }).click();
  await expect(widget.locator('.action-list li')).toHaveCount(1);
  await expect(widget.locator('.action-list li')).toContainText('Biked to campus.');
  const transportBadge = page.locator('touch-grass-scanned[data-post-url$="/p/post0/"]');
  await expect(transportBadge).toHaveAttribute('data-highlighted', 'true');

  // Click grid badge -> opens interactive popover with observation, evidence, Save idea, and Review & log
  await transportBadge.click();
  const popover = page.locator('touch-grass-popover');
  await expect(popover.getByText('Biked to campus.')).toBeVisible();
  await popover.getByRole('button', { name: /Save idea/ }).click();
  expect(await page.evaluate(() => window.openedIdeas.at(-1))).toMatchObject({
    type: 'OPEN_JOURNAL',
    view: 'plans',
    idea: 'Biked to campus.',
    inspiredBy: 'sample',
  });

  await popover.getByRole('button', { name: 'Review & log' }).click();
  await popover.getByRole('button', { name: 'Save to journal' }).click();
  await expect(popover.getByText('✓ In your journal')).toBeVisible();
  expect(await page.evaluate(() => window.journalEdits.at(-1)?.action?.sourcePostId)).toBe('instagram:post0');

  // Navigate to single post page -> Spotlight pill mounts and classifies visible caption locally
  await page.evaluate(() => {
    history.pushState({}, '', '/p/post99/');
    document.querySelector('main').innerHTML = '<article><h1>I rode my bike to the library today.</h1></article>';
  });
  const spotlight = page.locator('evergreen-post-widget');
  await expect(spotlight.getByText('Rode my bike')).toBeVisible();
});

test('own-profile widget offers Review & log batch flow to add scanned posts to journal', async ({ page }) => {
  const revision = gridRevision({ preview: IMAGE, alt: 'Vegan lunch', edited: false });
  const now = new Date();
  const prevMonth = `${new Date(now.getFullYear(), now.getMonth() - 1, 2).toISOString().slice(0, 10)}`;
  const thisMonth = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  const savedScan = {
    id: 'own-scan-1',
    username: 'sample',
    analyzedAt: now.toISOString(),
    savedToJournal: true,
    posts: [
      { url: 'https://www.instagram.com/p/post0/', caption: 'Took the bus to class.', publishedDate: prevMonth, gridRevision: revision },
      { url: 'https://www.instagram.com/p/post1/', caption: 'Vegan lunch today.', publishedDate: thisMonth, gridRevision: revision },
    ],
    analysis: {
      posts: [
        { index: 1, category: 'transport', signal: 'supportive', observation: 'Took the bus to class.', confidence: 'high' },
        { index: 2, category: 'food', signal: 'supportive', observation: 'Vegan lunch today.', confidence: 'high' },
      ],
    },
  };
  await page.route('https://www.instagram.com/**', r => r.fulfill({ contentType: 'text/html', body: profileHTML }));
  await page.goto('https://www.instagram.com/sample/');
  await page.evaluate(saved => {
    window.journalEdits = [];
    window.chrome = {
      runtime: {
        sendMessage: async msg => {
          if (msg.type === 'EDIT_JOURNAL') {
            window.journalEdits.push(msg.edit);
            return { ok: true };
          }
          return { ok: true };
        },
      },
      storage: {
        local: {
          get: async () => ({
            'evergreen:personal:v1': { actions: [], observations: [saved], observedPosts: [] },
            'touch-grass:instagram-handle': 'sample',
          }),
        },
      },
    };
  }, savedScan);
  await page.addScriptTag({ content: await readFile('dist/chromium/content.js', 'utf8') });

  const widget = page.locator('evergreen-profile-widget');
  await expect(widget.getByRole('button', { name: 'Review & log (2)' })).toBeVisible();
  await expect(widget.getByText('Your profile', { exact: true })).toHaveCount(0);
  await widget.getByRole('button', { name: 'Review & log (2)' }).click();
  await widget.locator('#batch-use-today').check();
  await widget.getByRole('button', { name: 'Add 2 to journal' }).click();

  await expect(widget.getByText('✓ In journal')).toHaveCount(2);
  const lastEdit = await page.evaluate(() => window.journalEdits.at(-1));
  expect(lastEdit.type).toBe('addInstagramActions');
  expect(lastEdit.actions.map(action => action.sourcePostId)).toEqual(['instagram:post1', 'instagram:post0']);
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  expect(lastEdit.actions.find(action => action.sourcePostId === 'instagram:post0')?.date).toBe(todayStr);
});
