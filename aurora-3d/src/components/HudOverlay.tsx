import { useEffect, useRef, useState } from 'react';
import { BRAND, CHAPTERS, LAST_STEP } from '../data/auroraChapters';
import { ambient } from '../lib/audio';
import { goTo, setMotion, setSound, startReel, stopReel, useStage } from '../state/stage';
import ContactDrawer from './ContactDrawer';

const pad = (n: number) => String(n).padStart(2, '0');

/** Minimal HUD: corner pills, chapter selector (bottom-left), progress (bottom-right), contact drawer. */
export default function HudOverlay() {
  const target = useStage((s) => s.target);
  const motion = useStage((s) => s.motion);
  const sound = useStage((s) => s.sound);
  const reel = useStage((s) => s.reel);
  const [menuOpen, setMenuOpen] = useState(false);
  const [contactOpen, setContactOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  // ambient drone follows the sound pill and the active chapter
  useEffect(() => {
    if (sound) {
      ambient.start();
      ambient.setStep(target);
    } else {
      ambient.stop();
    }
  }, [sound, target]);

  // close the selector on outside press or Escape
  useEffect(() => {
    if (!menuOpen) return;
    const onDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const chapter = target > 0 ? CHAPTERS[target - 1] : null;
  const progress = (target / LAST_STEP) * 100;

  const jump = (step: number) => {
    goTo(step);
    setMenuOpen(false);
  };

  return (
    <div className="hud">
      <p className="sr-only" aria-live="polite">
        {chapter ? `${chapter.index} of ${pad(LAST_STEP)}: ${chapter.title}. ${chapter.tagline}` : 'Home'}
      </p>

      {/* ---------- top-left ---------- */}
      <div className="hud-corner tl">
        <button type="button" className="pill brand" onClick={() => jump(0)} aria-label={`${BRAND.name}, go to start`}>
          <span className="brand-mark" aria-hidden="true" />
          <span>{BRAND.name}</span>
        </button>
      </div>

      {/* ---------- top-right ---------- */}
      <div className="hud-corner tr">
        <button
          type="button"
          className={`pill toggle${sound ? ' on' : ''}`}
          aria-pressed={sound}
          onClick={() => setSound(!sound)}
          title="Ambient sound"
        >
          <span className="glyph" aria-hidden="true">
            {sound ? '♪' : '∅'}
          </span>
          <span className="lbl">SOUND {sound ? 'ON' : 'OFF'}</span>
        </button>
        <button
          type="button"
          className={`pill toggle${motion ? ' on' : ''}`}
          aria-pressed={motion}
          onClick={() => setMotion(!motion)}
          title="Motion and pointer effects"
        >
          <span className="glyph" aria-hidden="true">
            ◐
          </span>
          <span className="lbl">MOTION {motion ? 'ON' : 'OFF'}</span>
        </button>
        {target === 0 && (
          <button type="button" className="pill accent" onClick={() => jump(1)}>
            ENTER
          </button>
        )}
        <button
          type="button"
          className="pill"
          onClick={() => {
            stopReel();
            setMenuOpen(false);
            setContactOpen(true);
          }}
          aria-haspopup="dialog"
        >
          CONTACT
        </button>
      </div>

      {/* ---------- bottom-left: chapter selector ---------- */}
      <div className="hud-corner bl" ref={menuRef}>
        {menuOpen && (
          <nav className="selector-panel" id="chapter-nav" aria-label="Sections">
            <div className="selector-list" data-scroll>
              <button type="button" className={target === 0 ? 'on' : ''} onClick={() => jump(0)}>
                <span>00</span>
                HOME
              </button>
              {CHAPTERS.map((c, i) => (
                <div key={c.id} className="selector-item">
                  {c.group !== CHAPTERS[i - 1]?.group && <p className="sel-group">{c.group}</p>}
                  <button
                    type="button"
                    className={target === i + 1 ? 'on' : ''}
                    aria-current={target === i + 1 ? 'step' : undefined}
                    onClick={() => jump(i + 1)}
                  >
                    <span>{c.index}</span>
                    {c.title}
                  </button>
                </div>
              ))}
            </div>
            <button
              type="button"
              className="reel"
              onClick={() => {
                setMenuOpen(false);
                startReel();
              }}
            >
              <span>▶</span>
              VIEW FULL REEL
            </button>
          </nav>
        )}
        <button
          type="button"
          className="pill selector-btn"
          aria-expanded={menuOpen}
          aria-controls="chapter-nav"
          onClick={() => setMenuOpen((v) => !v)}
        >
          <span className="dot" aria-hidden="true" />
          <span className="lbl-long">WHAT ARE YOU LOOKING FOR?</span>
          <span className="lbl-short">EXPLORE</span>
          <span className="chev" aria-hidden="true">
            {menuOpen ? '−' : '+'}
          </span>
        </button>
      </div>

      {/* ---------- bottom-right: progress ---------- */}
      <div className="hud-corner br">
        {reel && (
          <button type="button" className="pill accent" onClick={stopReel}>
            ■ STOP REEL
          </button>
        )}
        <div className="progress" aria-hidden="true">
          <span className="progress-count">
            {pad(target)} <em>/ {pad(LAST_STEP)}</em>
          </span>
          <span className="progress-title">{chapter ? chapter.title : 'SCROLL ↓'}</span>
          <span className="progress-bar">
            <i style={{ width: `${progress}%` }} />
          </span>
        </div>
      </div>

      <ContactDrawer open={contactOpen} onClose={() => setContactOpen(false)} />
    </div>
  );
}
