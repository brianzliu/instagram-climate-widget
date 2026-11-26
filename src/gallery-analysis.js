import { classifyCaption, dateKey } from './domain.js';

export const GALLERY_LIMIT = 10;
export const GALLERY_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/avif', 'image/heic', 'image/heif'];

function validDate(value) {
  const date = new Date(`${value}T12:00:00`);
  return dateKey(date) === value && value <= dateKey() ? value : '';
}

function exifDate(view) {
  const order = view.getUint16(0);
  if (order !== 0x4949 && order !== 0x4d4d) return '';
  const little = order === 0x4949;
  const word = offset => view.getUint16(offset, little);
  const long = offset => view.getUint32(offset, little);
  if (word(2) !== 42) return '';
  const entry = (ifd, tag) => {
    const count = word(ifd);
    for (let index = 0; index < count; index++) {
      const offset = ifd + 2 + 12 * index;
      if (word(offset) === tag) return offset;
    }
    return 0;
  };
  const exif = entry(long(4), 0x8769);
  if (!exif) return '';
  const directory = long(exif + 8);
  const original = entry(directory, 0x9003) || entry(directory, 0x9004);
  if (!original || word(original + 2) !== 2 || long(original + 4) < 10) return '';
  const dateOffset = long(original + 8);
  if (dateOffset + 10 > view.byteLength) return '';
  const bytes = new Uint8Array(view.buffer, view.byteOffset + dateOffset, 10);
  const date = new TextDecoder().decode(bytes).replaceAll(':', '-');
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? validDate(date) : '';
}

async function jpegCaptureDate(file) {
  // EXIF normally sits near the beginning. Scan only metadata before the JPEG image stream.
  const bytes = await file.slice(0, 256 * 1024).arrayBuffer();
  const view = new DataView(bytes);
  if (view.byteLength < 4 || view.getUint16(0) !== 0xffd8) return '';
  try {
    for (let offset = 2; offset + 4 <= view.byteLength;) {
      const marker = view.getUint16(offset);
      if ((marker & 0xff00) !== 0xff00 || marker === 0xffda || marker === 0xffd9) break;
      const length = view.getUint16(offset + 2);
      if (length < 2 || offset + 2 + length > view.byteLength) break;
      if (marker === 0xffe1 && length >= 16 && view.getUint32(offset + 4) === 0x45786966 && view.getUint16(offset + 8) === 0) {
        const date = exifDate(new DataView(bytes, offset + 10, length - 8));
        if (date) return date;
      }
      offset += length + 2;
    }
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  return '';
}

export async function galleryPhotoDate(file) {
  if (file.type === 'image/jpeg') {
    const date = await jpegCaptureDate(file);
    if (date) return { date, dateSource: 'Photo capture date' };
  }
  const fromName = file.name.match(/(?:^|\D)(20\d{2})[._-]?(\d{2})[._-]?(\d{2})(?!\d)/);
  const namedDate = fromName && validDate(fromName.slice(1).join('-'));
  if (namedDate) return { date: namedDate, dateSource: 'Date in filename' };
  const fileDate = file.lastModified > 0 ? validDate(dateKey(new Date(file.lastModified))) : '';
  return { date: fileDate, dateSource: fileDate ? 'File date, check when you took it' : 'Date unknown' };
}

function actionFromText(text = '') {
  if (typeof text !== 'string') return '';
  const matches = classifyCaption(text.replace(/[_-]+/g, ' ').trim());
  return matches.length === 1 && matches[0].confidence === 'Caption match' ? matches[0].kind : '';
}

const visualActions = [
  ['bike', /\b(bicycle|mountain bike|road bike|cycling|biking)\b/],
  ['bus', /\b(city bus|bus|streetcar|tram|tramway|subway train|passenger train|railroad train)\b|^train(?: real)?$/],
  ['recycle', /\b(recycling bin|recycling symbol)\b/],
];

export function gallerySuggestion(filename, hints) {
  const fileKind = actionFromText(filename.replace(/\.[^.]+$/, ''));
  if (fileKind) return { kind: fileKind, evidence: 'Suggested from the filename' };
  const textKind = actionFromText(hints?.text);
  if (textKind) return { kind: textKind, evidence: 'Suggested from text in the photo' };
  const labels = Array.isArray(hints?.labels)
    ? hints.labels.filter(label => typeof label === 'string').map(label => label.replace(/[_-]+/g, ' ').toLowerCase())
    : [];
  const matches = visualActions.flatMap(([kind, pattern]) => {
    const label = labels.find(value => pattern.test(value));
    return label ? [{ kind, evidence: `Photo may show ${label === 'train real' ? 'a train' : label}` }] : [];
  });
  return matches.length === 1 ? matches[0] : { kind: '', evidence: 'No clear action found' };
}
