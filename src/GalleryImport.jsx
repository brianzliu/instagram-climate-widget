import React, { useEffect, useId, useRef, useState } from 'react';
import { Camera, Check, ImagePlus } from 'lucide-react';
import { compressImage } from '../extension/compress.js';
import { ACTIONS, createAction, dateKey } from './domain.js';
import { GALLERY_LIMIT, GALLERY_TYPES, galleryPhotoDate, gallerySuggestion } from './gallery-analysis.js';
import './gallery-import.css';

async function readHints(photos, signal) {
  const response = await fetch('http://127.0.0.1:8787/gallery/hints', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Evergreen-Client': 'extension' },
    body: JSON.stringify({ images: photos.map(photo => photo.image) }),
    credentials: 'omit',
    redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(29000)]),
  });
  if (!response.ok) throw new Error('Picture recognition was unavailable.');
  const { hints } = await response.json();
  if (!Array.isArray(hints) || hints.length !== photos.length) throw new Error('Picture recognition returned incomplete results.');
  return hints;
}

async function preparePhoto(file) {
  const url = URL.createObjectURL(file);
  try {
    const [image, capture] = await Promise.all([compressImage(url, { edge: 640 }), galleryPhotoDate(file)]);
    return { name: file.name, image, ...capture };
  } finally {
    URL.revokeObjectURL(url);
  }
}

export default function GalleryImport({ onSave, onClose }) {
  const inputId = useId();
  const controller = useRef(null);
  const [items, setItems] = useState([]);
  const [busy, setBusy] = useState('');
  const [notice, setNotice] = useState('');
  const [hintsFailed, setHintsFailed] = useState(false);
  const [enlargedIndex, setEnlargedIndex] = useState(null);
  const [error, setError] = useState('');
  const [attach, setAttach] = useState(false);
  const selected = items.filter(item => item.selected);

  useEffect(() => () => controller.current?.abort(), []);

  async function choose(event) {
    const files = Array.from(event.target.files);
    event.target.value = '';
    if (!files.length) return;
    const remaining = GALLERY_LIMIT - items.length;
    if (remaining <= 0) {
      setError(`You can include up to ${GALLERY_LIMIT} photos at a time.`);
      return;
    }
    if (files.length > remaining) {
      setError(items.length
        ? `You can add ${remaining} more ${remaining === 1 ? 'photo' : 'photos'} (up to ${GALLERY_LIMIT} total).`
        : `Choose up to ${GALLERY_LIMIT} photos at a time.`);
      return;
    }
    setError('');
    setNotice('');
    setHintsFailed(false);
    setBusy('Reading photos…');
    const scan = new AbortController();
    controller.current = scan;
    try {
      const prepared = [];
      for (const file of files) {
        if (scan.signal.aborted) return;
        if (!GALLERY_TYPES.includes(file.type) || file.size > 12 * 1024 * 1024) continue;
        try { prepared.push(await preparePhoto(file)); }
        catch { /* A damaged or unsupported photo should not stop the batch. */ }
      }
      if (scan.signal.aborted) return;
      if (!prepared.length) throw new Error('No photos could be read. Try JPEG, PNG, WebP, or AVIF files under 12 MB each.');
      const notices = [];
      if (prepared.length < files.length) {
        const skipped = files.length - prepared.length;
        notices.push(`${skipped} ${skipped === 1 ? 'photo was' : 'photos were'} skipped because the format or size could not be read.`);
      }
      let hints = [];
      try {
        hints = await readHints(prepared, scan.signal);
      } catch {
        setHintsFailed(true);
        notices.push('Used filenames and dates. For picture recognition, start the local API on macOS with Swift installed.');
      }
      if (scan.signal.aborted) return;
      setNotice(notices.join(' '));
      const newItems = prepared.map((photo, index) => {
        const suggestion = gallerySuggestion(photo.name, hints[index]);
        return { ...photo, ...suggestion, selected: Boolean(suggestion.kind), title: '', note: '' };
      });
      setItems(current => [...current, ...newItems]);
    } catch (failure) {
      if (!scan.signal.aborted) setError(failure.message);
    } finally {
      if (!scan.signal.aborted) setBusy('');
    }
  }

  async function retryHints() {
    if (!items.length || busy) return;
    setError('');
    setNotice('');
    setBusy('Checking photos…');
    controller.current?.abort();
    const scan = new AbortController();
    controller.current = scan;
    try {
      const hints = await readHints(items, scan.signal);
      if (scan.signal.aborted) return;
      setHintsFailed(false);
      setItems(current => current.map((item, index) => {
        const suggestion = gallerySuggestion(item.name, hints[index]);
        const nextKind = item.kind || suggestion.kind;
        return {
          ...item,
          evidence: suggestion.evidence,
          kind: nextKind,
          selected: item.selected || Boolean(nextKind),
        };
      }));
    } catch {
      if (!scan.signal.aborted) {
        setHintsFailed(true);
        setNotice('Used filenames and dates. For picture recognition, start the local API on macOS with Swift installed.');
      }
    } finally {
      if (!scan.signal.aborted) setBusy('');
    }
  }

  const update = (index, patch) => setItems(current => current.map((item, i) => i === index ? { ...item, ...patch } : item));
  const selectAll = () => setItems(current => current.map(item => ({ ...item, selected: true })));
  const clearSelection = () => setItems(current => current.map(item => ({ ...item, selected: false })));

  async function save(event) {
    event.preventDefault();
    if (busy || !selected.length) return;
    setError('');
    setBusy('Saving…');
    try {
      const actions = selected.map(({ kind, title, date, note, image }) => ({
        ...createAction({ kind, title, date, note: note || '', source: 'gallery' }),
        ...(attach ? { photos: [image] } : {}),
      }));
      await onSave(actions);
      onClose();
    } catch (failure) {
      setError(failure.message);
      setBusy('');
    }
  }

  return <form className="gallery-import" onSubmit={save}>
    <p>Choose photos to find possible journal actions. Confirm that you took each action before saving it.</p>
    <label className="gallery-import-picker" htmlFor={inputId}><span><ImagePlus size={18} />Choose photos</span>
      <input id={inputId} type="file" accept={GALLERY_TYPES.join(',')} multiple disabled={Boolean(busy)} onChange={choose} />
    </label>
    {(notice || (hintsFailed && items.length > 0 && !busy)) && (
      <div className="gallery-import-notice" role="status">
        {notice && <p className="muted">{notice}</p>}
        {hintsFailed && items.length > 0 && !busy && (
          <button type="button" className="text-button" onClick={retryHints}>Retry picture recognition</button>
        )}
      </div>
    )}
    {busy && <p role="status">{busy}</p>}
    {error && <p role="alert" className="error">{error}</p>}
    {!!items.length && <>
      <div className="gallery-import-toolbar">
        <span className="muted">{selected.length} of {items.length} selected</span>
        <div className="gallery-import-toolbar-actions">
          <button type="button" className="text-button" disabled={Boolean(busy) || selected.length === items.length} onClick={selectAll}>Select all</button>
          <button type="button" className="text-button" disabled={Boolean(busy) || selected.length === 0} onClick={clearSelection}>Clear selection</button>
        </div>
      </div>
      <div className="gallery-import-list">{items.map((item, index) => {
        const isEnlarged = enlargedIndex === index;
        return <fieldset key={index} className="gallery-import-item" disabled={Boolean(busy)}>
          <legend className="gallery-import-sr">Photo {index + 1}</legend>
          <div className="gallery-import-preview">
            <button type="button" className="gallery-import-thumb"
              aria-label={isEnlarged ? `Shrink preview for ${item.name}` : `Enlarge preview for ${item.name}`}
              aria-pressed={isEnlarged}
              onClick={() => setEnlargedIndex(current => current === index ? null : index)}>
              <img src={item.image} alt="" data-enlarged={isEnlarged ? 'true' : undefined} />
            </button>
            <div><strong title={item.name}>{item.name}</strong><small>{item.evidence}</small></div>
            <label className="gallery-import-check"><input type="checkbox" checked={item.selected}
              onChange={event => update(index, { selected: event.target.checked })} />Include</label>
          </div>
          {isEnlarged && (
            <div className="gallery-import-enlarged" data-enlarged="true">
              <img src={item.image} alt={item.name} />
            </div>
          )}
          {item.selected && <div className="gallery-import-fields">
            <label>Action<select required value={item.kind} onChange={event => update(index, { kind: event.target.value })}>
              <option value="">Choose an action</option>
              {ACTIONS.map(action => <option key={action.id} value={action.id}>{action.label}</option>)}
              <option value="custom">Write my own</option>
            </select></label>
            {item.kind === 'custom' && <label>Description<input required maxLength={600} value={item.title}
              onChange={event => update(index, { title: event.target.value })} /></label>}
            <label>Date<input type="date" required max={dateKey()} value={item.date} onChange={event => update(index, { date: event.target.value })} />
              <small className="muted">{item.dateSource}</small>
            </label>
            <label>Note <span className="muted">optional</span>
              <input type="text" maxLength={600} placeholder="Add context if helpful" value={item.note || ''}
                onChange={event => update(index, { note: event.target.value })} />
            </label>
          </div>}
        </fieldset>;
      })}</div>
      <label className="gallery-import-check gallery-import-attach"><input type="checkbox" checked={attach} disabled={Boolean(busy)}
        onChange={event => setAttach(event.target.checked)} /><Camera size={17} />Keep selected photos with the actions</label>
      <button className="button primary full" disabled={!selected.length || Boolean(busy)}>
        {selected.length ? `Save ${selected.length} ${selected.length === 1 ? 'action' : 'actions'}` : 'Save actions'}<Check size={16} />
      </button>
    </>}
  </form>;
}
