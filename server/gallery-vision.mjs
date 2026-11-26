import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { isCompressedPhoto } from '../src/action-photos.js';
import { GALLERY_LIMIT } from '../src/gallery-analysis.js';

const swiftScript = fileURLToPath(new URL('./gallery-vision.swift', import.meta.url));
const photoPrefix = 'data:image/jpeg;base64,';

function readPhotoHints(images) {
  return new Promise((resolve, reject) => {
    // Pass photo bytes to the OS framework over stdin, without creating photo files.
    const child = execFile('/usr/bin/swift', [swiftScript], { timeout: 25000, maxBuffer: 64 * 1024 }, (error, stdout) => {
      if (error) return reject(error);
      try { resolve(JSON.parse(stdout)); }
      catch (invalid) { reject(invalid); }
    });
    child.stdin.on('error', reject);
    child.stdin.end(JSON.stringify(images.map(image => image.slice(photoPrefix.length))));
  });
}

export function galleryVision() {
  let active = false;
  return async function analyzeGallery(req, send) {
    if (process.platform !== 'darwin') return send(503, { error: 'Picture recognition is available with the macOS local backend.' });
    if (!req.headers['content-type']?.startsWith('application/json')) return send(415, { error: 'Use application/json.' });
    if (active) return send(429, { error: 'A gallery scan is already running.' });

    active = true;
    try {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > GALLERY_LIMIT * 200000 + 256) return send(413, { error: 'Gallery selection is too large.' });
        chunks.push(chunk);
      }
      let images;
      try { ({ images } = JSON.parse(Buffer.concat(chunks).toString())); }
      catch { return send(400, { error: 'Choose valid gallery photos.' }); }
      if (!Array.isArray(images) || !images.length || images.length > GALLERY_LIMIT || !images.every(isCompressedPhoto)) {
        return send(400, { error: 'Choose valid gallery photos.' });
      }
      const hints = await readPhotoHints(images);
      if (!Array.isArray(hints) || !hints.some(Boolean)) throw new Error('No photos could be analyzed.');
      return send(200, { hints });
    } catch {
      return send(503, { error: 'Picture recognition could not run. Check that Swift is available, then try again.' });
    } finally {
      active = false;
    }
  };
}
