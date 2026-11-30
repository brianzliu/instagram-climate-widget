import { useId, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { scanPhotoPreviews } from './scan-photos.js';
import './scan-photo-gallery.css';

export default function ScanPhotoGallery({ post }) {
  const dialog = useRef(null);
  const id = useId();
  const [index, setIndex] = useState(0);
  const photos = post.stale ? [] : scanPhotoPreviews(post.photoPreviews);
  if (!photos.length) return null;

  const activeIndex = Math.min(index, photos.length - 1);
  return <div className="scan-gallery">
    <button className="scan-gallery-preview" type="button" aria-haspopup="dialog"
      aria-label={`View post photos (${photos.length})`} onClick={() => { setIndex(0); dialog.current.showModal(); }}>
      <img src={photos[0]} alt="" loading="lazy" />
      {photos.length > 1 && <span>{photos.length} photos</span>}
    </button>
    <dialog ref={dialog} className="scan-gallery-dialog" aria-labelledby={id}
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}
      onKeyDown={event => {
        if (event.key === 'ArrowLeft') setIndex(Math.max(0, activeIndex - 1));
        if (event.key === 'ArrowRight') setIndex(Math.min(photos.length - 1, activeIndex + 1));
      }}>
      <div className="scan-gallery-panel">
        <header>
          <h3 id={id}>Post photos</h3>
          <form method="dialog"><button className="icon-button" aria-label="Close photo gallery" autoFocus><X size={20} aria-hidden="true" /></button></form>
        </header>
        <img className="scan-gallery-photo" src={photos[activeIndex]} alt={`Scanned post photo ${activeIndex + 1}`} loading="lazy" />
        {photos.length > 1 && <div className="scan-gallery-nav">
          <button className="icon-button" type="button" aria-label="Previous photo" disabled={activeIndex === 0} onClick={() => setIndex(activeIndex - 1)}><ChevronLeft size={20} aria-hidden="true" /></button>
          <span aria-live="polite">{activeIndex + 1} of {photos.length}</span>
          <button className="icon-button" type="button" aria-label="Next photo" disabled={activeIndex === photos.length - 1} onClick={() => setIndex(activeIndex + 1)}><ChevronRight size={20} aria-hidden="true" /></button>
        </div>}
      </div>
    </dialog>
  </div>;
}
