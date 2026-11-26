import assert from 'node:assert/strict';
import { test } from 'node:test';
import { blankJournal, createAction } from '../src/domain.js';
import { galleryPhotoDate, gallerySuggestion } from '../src/gallery-analysis.js';
import { editJournal } from '../src/journal-mutations.js';

function exifPhoto(capture) {
  const tiff = Buffer.alloc(64);
  tiff.write('II');
  tiff.writeUInt16LE(42, 2);
  tiff.writeUInt32LE(8, 4);
  tiff.writeUInt16LE(1, 8);
  tiff.writeUInt16LE(0x8769, 10);
  tiff.writeUInt32LE(26, 18);
  tiff.writeUInt16LE(1, 26);
  tiff.writeUInt16LE(0x9003, 28);
  tiff.writeUInt16LE(2, 30);
  tiff.writeUInt32LE(20, 32);
  tiff.writeUInt32LE(44, 36);
  tiff.write(`${capture} 12:30:00\0`, 44);
  const header = Buffer.from([0xff, 0xd8, 0xff, 0xe1, 0, tiff.length + 8]);
  const jpeg = Buffer.concat([header, Buffer.from('Exif\0\0'), tiff, Buffer.from([0xff, 0xd9])]);
  return new File([jpeg], 'IMG_20240405.jpg', { type: 'image/jpeg', lastModified: Date.UTC(2025, 0, 10, 12) });
}

test('gallery dates prefer EXIF capture dates and fall back to valid filename dates', async () => {
  assert.deepEqual(await galleryPhotoDate(exifPhoto('2024:02:29')), { date: '2024-02-29', dateSource: 'Photo capture date' });
  assert.deepEqual(await galleryPhotoDate(exifPhoto('2024:02:30')), { date: '2024-04-05', dateSource: 'Date in filename' });
});

test('gallery suggestions use visual labels, text, or filenames and skip unclear signals', () => {
  assert.equal(gallerySuggestion('biked_to_work.jpg').kind, 'bike');
  assert.equal(gallerySuggestion('IMG_100.jpg', { labels: ['city_bus'] }).kind, 'bus');
  assert.equal(gallerySuggestion('IMG_100.jpg', { labels: ['train_real'] }).kind, 'bus');
  assert.equal(gallerySuggestion('IMG_100.jpg', { labels: ['train_toy'] }).kind, '');
  assert.equal(gallerySuggestion('IMG_101.jpg', { text: 'I brought my cup' }).kind, 'reuse');
  assert.equal(gallerySuggestion('didn’t-bike-to-work.jpg').kind, '');
  assert.equal(gallerySuggestion('IMG_102.jpg', { labels: ['city_bus', 'bicycle'] }).kind, '');
});

test('only reviewed gallery actions reach the journal and retain their source through import', () => {
  const action = createAction({ kind: 'bike', date: '2024-02-29', source: 'gallery' });
  const journal = editJournal(blankJournal(), { type: 'addGalleryActions', actions: [action] });
  assert.deepEqual(journal.actions, [action]);
  assert.deepEqual(editJournal(journal, { type: 'addGalleryActions', actions: [action] }).actions, [action]);
  assert.throws(() => editJournal(journal, { type: 'addGalleryActions', actions: [{ ...action, photos: ['invalid'] }] }));
  assert.equal(editJournal(blankJournal(), { type: 'importActions', data: { mode: 'personal', actions: [action] } }).actions[0].source, 'gallery');
});
