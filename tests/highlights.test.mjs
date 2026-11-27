import { test } from 'node:test';
import assert from 'node:assert/strict';
import { blankJournal } from '../src/domain.js';
import { instagramHighlightId, instagramStoryTarget } from '../src/instagram-highlight.js';
import {
  gridRevision,
  highlightTrayRevision,
  matchesHighlightTrayRevision,
  postRevision,
} from '../src/post-revision.js';
import { journalObservations, mergeProfileIntoJournal } from '../src/journal-observations.js';
import { buildRequest, validateInput } from '../server/index.mjs';

test('instagramStoryTarget parses Highlights and 24h stories while rejecting reserved and external URLs', () => {
  assert.equal(instagramHighlightId('https://www.instagram.com/stories/highlights/17987654321/'), '17987654321');
  assert.deepEqual(
    instagramStoryTarget('https://instagram.com/stories/highlights/17987654321'),
    {
      kind: 'highlight',
      id: '17987654321',
      canonicalUrl: 'https://www.instagram.com/stories/highlights/17987654321/',
    },
  );

  assert.deepEqual(
    instagramStoryTarget('https://www.instagram.com/stories/Alice.Eco/'),
    {
      kind: 'story',
      username: 'alice.eco',
      canonicalUrl: 'https://www.instagram.com/stories/alice.eco/',
    },
  );
  assert.deepEqual(
    instagramStoryTarget('https://www.instagram.com/stories/Alice.Eco/3498123498123/?hl=en'),
    {
      kind: 'story',
      username: 'alice.eco',
      canonicalUrl: 'https://www.instagram.com/stories/alice.eco/',
    },
  );
  assert.deepEqual(
    instagramStoryTarget('/stories/trail_runner/12345/'),
    {
      kind: 'story',
      username: 'trail_runner',
      canonicalUrl: 'https://www.instagram.com/stories/trail_runner/',
    },
  );

  for (const invalid of [
    '',
    null,
    'https://www.instagram.com/stories/highlights/',
    'https://www.instagram.com/stories/highlights/not-a-number/',
    'https://www.instagram.com/stories/explore/',
    'https://www.instagram.com/stories/..',
    'https://www.instagram.com/stories/alice/not-numeric/',
    'https://www.instagram.com/p/C123abc/',
    'http://www.instagram.com/stories/alice/',
    'https://evil.example/stories/alice/',
    '//evil.example/stories/alice/',
  ]) {
    assert.equal(instagramStoryTarget(invalid), null, `expected null for ${String(invalid)}`);
  }
});

test('postRevision supports canvas mediaKey frames and story/highlight viewer sources', async () => {
  const storyVideoPost = {
    caption: 'Biked to the farmers market.',
    captionSource: 'story viewer',
    isVideo: true,
    images: [{ mediaKey: 'video-frame:slide-1', dataUrl: 'data:image/jpeg;base64,/9j/' }],
  };
  const rev1 = await postRevision(storyVideoPost);
  assert.match(rev1, /^[a-f0-9]{64}$/);
  assert.equal(await postRevision({ ...storyVideoPost, captionSource: 'story viewer' }), rev1);
  assert.notEqual(
    await postRevision({ ...storyVideoPost, images: [{ mediaKey: 'video-frame:slide-2', dataUrl: 'data:image/jpeg;base64,/9j/' }] }),
    rev1,
  );
  assert.match(
    await postRevision({ ...storyVideoPost, captionSource: 'highlight viewer' }),
    /^[a-f0-9]{64}$/,
  );
  assert.equal(
    await postRevision({ ...storyVideoPost, images: [{ dataUrl: 'data:image/jpeg;base64,/9j/' }] }),
    null,
  );
});

test('highlightTrayRevision and matchesHighlightTrayRevision cache covers across CDN resizes', () => {
  const tile = { preview: 'https://a.cdninstagram.com/s640x640/1234_5678_n.jpg', title: 'Outdoors' };
  const saved = highlightTrayRevision(tile);
  const resized = { preview: 'https://b.cdninstagram.com/s150x150/1234_5678_n.jpg?token=rotated', title: 'Outdoors' };

  assert.equal(matchesHighlightTrayRevision(saved, tile), true);
  assert.equal(matchesHighlightTrayRevision(saved, resized), true);
  assert.equal(matchesHighlightTrayRevision(saved, { ...resized, title: 'Compost' }), false);
  assert.equal(matchesHighlightTrayRevision(saved, { ...resized, preview: resized.preview.replace('1234', '9999') }), false);
  assert.equal(matchesHighlightTrayRevision(gridRevision({ preview: tile.preview, alt: 'Outdoors', edited: false }), tile), false);
});

test('journal observations isolate 24h stories by date and preserve Highlight slide metadata', () => {
  const datedHighlight = {
    id: 'scan-1',
    username: 'sample',
    analyzedAt: '2026-11-27T10:00:00Z',
    posts: [
      {
        url: 'https://www.instagram.com/stories/highlights/98765/',
        highlightTitle: 'Zero Waste',
        publishedDate: '2026-11-20',
        dateSource: 'story timestamp',
        slideCount: 4,
        firstSlideKey: '/v/t51/slide1.jpg',
        coverKey: '/v/t51/cover.jpg',
        caption: 'Brought jars to bulk shop.',
        photoCount: 4,
      },
      {
        url: 'https://www.instagram.com/stories/Sample/111222/',
        publishedDate: '2026-11-26',
        dateSource: 'story timestamp',
        slideCount: 2,
        firstSlideKey: 'video-frame:story-1',
        caption: 'Took the commuter train.',
        photoCount: 2,
      },
      {
        url: 'https://www.instagram.com/stories/Sample/333444/',
        caption: 'Undated fallback story.',
        photoCount: 1,
      },
    ],
    analysis: {
      posts: [
        { index: 1, category: 'waste', signal: 'supportive', observation: 'Bulk shopping.', confidence: 'medium', evidence: 'Sticker text.' },
        { index: 2, category: 'transport', signal: 'supportive', observation: 'Train commute.', confidence: 'medium', evidence: 'Overlay text.' },
        { index: 3, category: 'food', signal: 'neutral', observation: 'Snack photo.', confidence: 'low', evidence: 'Photo only.' },
      ],
    },
  };

  const journal = mergeProfileIntoJournal(blankJournal(), datedHighlight);
  const observations = journalObservations(journal);
  assert.equal(observations.length, 3);

  const highlightEntry = observations.find(entry => entry.id === 'instagram:highlight-98765');
  assert.equal(highlightEntry.sourceType, 'highlight');
  assert.equal(highlightEntry.highlightTitle, 'Zero Waste');
  assert.equal(highlightEntry.date, '2026-11-20');
  assert.equal(highlightEntry.slideCount, 4);
  assert.equal(highlightEntry.firstSlideKey, '/v/t51/slide1.jpg');
  assert.equal(highlightEntry.coverKey, '/v/t51/cover.jpg');

  const datedStory = observations.find(entry => entry.id === 'instagram:story-sample-2026-11-26');
  assert.equal(datedStory.sourceType, 'story');
  assert.equal(datedStory.date, '2026-11-26');
  assert.equal(datedStory.slideCount, 2);
  assert.equal(datedStory.firstSlideKey, 'video-frame:story-1');

  const analyzedFallbackStory = observations.find(entry => entry.id === 'instagram:story-sample-2026-11-27');
  assert.equal(analyzedFallbackStory.sourceType, 'story');
  assert.equal(analyzedFallbackStory.date, null);

  const undatedCurrentStory = journalObservations({
    observations: [{
      id: 'no-date',
      username: 'sample',
      posts: [{ url: 'https://www.instagram.com/stories/Sample/' }],
    }],
  });
  assert.equal(undatedCurrentStory[0].id, 'instagram:story-sample-current');
  assert.equal(undatedCurrentStory[0].sourceType, 'story');
});

test('validateInput and buildRequest accept caption-only story and highlight entries', () => {
  const highlightTextOnly = {
    sourceType: 'highlight',
    caption: 'Switched to a heat pump water heater.',
    captionSource: 'highlight viewer',
    images: [],
    warnings: ['No readable images in this Highlight.'],
  };
  const storyTextOnly = {
    sourceType: 'story',
    caption: 'Repair cafe this Saturday!',
    captionSource: 'story viewer',
    images: [],
    warnings: [],
  };

  assert.equal(validateInput({ posts: [highlightTextOnly] }).length, 1);
  assert.equal(validateInput({ posts: [storyTextOnly] }).length, 1);
  assert.throws(() => validateInput({ posts: [{ ...storyTextOnly, caption: '   ' }] }));
  assert.throws(() => validateInput({ posts: [{ ...highlightTextOnly, caption: '' }] }));

  const req = buildRequest([storyTextOnly, highlightTextOnly, { ...storyTextOnly, sourceType: undefined }], 'provider/model');
  const metadata = req.messages[1].content
    .filter(item => item.type === 'text' && item.text.startsWith('{'))
    .map(item => JSON.parse(item.text));
  assert.deepEqual(
    metadata.map(m => m.kind),
    ['Instagram story', 'Instagram Highlight', 'grid post'],
  );
});
