import { MAX_PHOTOS_PER_POST } from './analysis-limits.js';
import { isCompressedPhoto } from './action-photos.js';

export const MAX_SCAN_PREVIEW_LENGTH = 32_000;

export function scanPhotoPreviews(value) {
  if (!Array.isArray(value)) return [];
  return value.slice(0, MAX_PHOTOS_PER_POST)
    .filter(image => isCompressedPhoto(image) && image.length <= MAX_SCAN_PREVIEW_LENGTH);
}
