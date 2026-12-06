import { useEffect, useRef, useState } from 'react';
import { CHAPTERS, GALLERY } from '../data/auroraChapters';
import { closeLightbox, goTo, stepLightbox, useStage } from '../state/stage';

/**
 * Full-view mode: the picture floats in an obsidian glass showcase over the (blurred, still
 * moving) scene. Arrow keys, wheel, swipe and the arrow buttons step through every picture on
 * the site; Esc / backdrop closes. Closing returns to the same spot on the card wheel.
 */
export default function Lightbox() {
  const index = useStage((s) => s.lightbox);
  const open = index >= 0;
  const entry = open ? GALLERY[index] : null;
  const closeRef = useRef<HTMLButtonElement>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => setLoaded(false), [index]);

  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();

    let lastStep = 0;
    let lastWheel = 0;
    let touchX = 0;
    const step = (dir: 1 | -1) => {
      const now = performance.now();
      if (now - lastStep < 280) return;
      lastStep = now;
      stepLightbox(dir);
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeLightbox();
      } else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') {
        e.preventDefault();
        step(1);
      } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') {
        e.preventDefault();
        step(-1);
      } else if (e.key === 'Tab') {
        // keep focus inside the dialog
        const items = Array.from(document.querySelectorAll<HTMLElement>('.lightbox button'));
        if (!items.length) return;
        const first = items[0];
        const last = items[items.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const now = performance.now();
      const gap = now - lastWheel;
      lastWheel = now;
      const d = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
      if (Math.abs(d) < 6 || gap < 90) return;
      step(d > 0 ? 1 : -1);
    };
    const onTouchStart = (e: TouchEvent) => {
      touchX = e.touches[0]?.clientX ?? 0;
    };
    const onTouchEnd = (e: TouchEvent) => {
      const dx = (e.changedTouches[0]?.clientX ?? 0) - touchX;
      if (Math.abs(dx) > 48) step(dx < 0 ? 1 : -1);
    };

    window.addEventListener('keydown', onKey, true);
    window.addEventListener('wheel', onWheel, { passive: false });
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchend', onTouchEnd, { passive: true });
    return () => {
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('wheel', onWheel);
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchend', onTouchEnd);
      previous?.focus?.();
    };
  }, [open]);

  if (!entry) return null;
  const chapter = CHAPTERS[entry.step - 1];

  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={`Picture: ${entry.alt}`}>
      <div className="lb-scrim" onClick={closeLightbox} aria-hidden="true" />

      <figure className="lb-stage" style={{ '--aspect': `${entry.w} / ${entry.h}` } as React.CSSProperties}>
        <div className={`lb-frame${loaded ? ' is-loaded' : ''}`}>
          <img
            key={entry.src}
            src={entry.src}
            alt={entry.alt}
            width={entry.w}
            height={entry.h}
            onLoad={() => setLoaded(true)}
            onError={() => setLoaded(true)}
            draggable={false}
          />
          <i className="media-grain" aria-hidden="true" />
          <i className="media-sheen always" aria-hidden="true" />
        </div>
        <figcaption className="lb-caption">
          <span className="pill-tag">{entry.title}</span>
          <span className="lb-alt">{entry.alt}</span>
          <span className="pill-tag">
            {index + 1} / {GALLERY.length}
          </span>
        </figcaption>
      </figure>

      <button type="button" className="pill lb-nav lb-prev" onClick={() => stepLightbox(-1)} aria-label="Previous picture">
        ←
      </button>
      <button type="button" className="pill lb-nav lb-next" onClick={() => stepLightbox(1)} aria-label="Next picture">
        →
      </button>

      <div className="lb-top">
        <button
          type="button"
          className="pill"
          onClick={() => {
            closeLightbox();
            if (chapter) goTo(entry.step);
          }}
        >
          GO TO {chapter?.title}
        </button>
        <button ref={closeRef} type="button" className="pill icon" onClick={closeLightbox} aria-label="Close full view">
          ✕
        </button>
      </div>
    </div>
  );
}
