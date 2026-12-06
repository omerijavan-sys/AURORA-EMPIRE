import { useEffect, useRef } from 'react';
import type { CSSProperties, KeyboardEvent, MouseEvent } from 'react';
import { CHAPTERS, HERO, LAST_STEP } from '../data/auroraChapters';
import type { Chapter } from '../data/auroraChapters';
import { clamp, smoothstep } from '../lib/math';
import { blendPalette } from '../lib/blend';
import { goTo, onStageFrame, stage, useStage } from '../state/stage';
import MediaStage from './MediaStage';

/** Angle (radians) between neighbouring cards on the helix. */
const STEP_ANGLE = 0.62;
/** Vertical drop (fraction of viewport height) between neighbouring cards. */
const PITCH = 0.5;

/**
 * Every app, product and section shares ONE card template. The cards ride a downward helix:
 * the next card waits above and to one side, swings around the front of the spiral as it falls
 * into focus, then keeps circling away below on the other side. One damped value
 * (`stage.current`) places every card; the pointer adds a subtle tilt. Transforms are written
 * straight to the DOM each frame (no React re-render) so motion stays smooth.
 */
export default function FloatingCardsStage() {
  const activeStep = useStage((s) => s.target);
  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLDivElement>(null);
  const cardRefs = useRef<(HTMLElement | null)[]>([]);

  useEffect(() => {
    return onStageFrame(() => {
      const root = rootRef.current;
      if (!root) return;

      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const radius = clamp(vw * 0.2, 150, 360);
      const pitch = clamp(vh * PITCH, 240, 460);

      root.style.setProperty('--px', (stage.sx).toFixed(3));
      root.style.setProperty('--py', (stage.sy).toFixed(3));
      root.style.setProperty('--sheen-x', `${(stage.sx * 0.5 + 0.5) * 100}%`);
      root.style.setProperty('--sheen-y', `${(-stage.sy * 0.5 + 0.5) * 100}%`);

      // hero copy recedes toward the viewer as we leave step 0
      const hero = heroRef.current;
      if (hero) {
        const h = stage.current;
        const op = clamp(1 - h * 1.7, 0, 1);
        hero.style.opacity = op.toFixed(3);
        hero.style.visibility = op < 0.01 ? 'hidden' : 'visible';
        hero.style.transform = `translate3d(${(-stage.sx * 16).toFixed(2)}px, ${(h * 40).toFixed(1)}px, ${(h * 260).toFixed(1)}px) scale(${(1 + h * 0.1).toFixed(3)})`;
      }

      const reveal = smoothstep(0.05, 0.95, stage.current);

      CHAPTERS.forEach((_, i) => {
        const el = cardRefs.current[i];
        if (!el) return;

        // d > 0: still ahead (waiting above). d < 0: already passed (circling away below).
        const d = i + 1 - stage.current;
        const ad = Math.abs(d);
        const opacity = clamp(1 - Math.max(0, ad - 0.25) * 0.48, 0, 1) * reveal;
        if (ad > 3.1 || opacity < 0.005) {
          el.style.visibility = 'hidden';
          return;
        }

        const near = 1 - Math.min(ad, 1);
        const phi = -d * STEP_ANGLE; // angle around the helix axis; 0 = facing the viewer
        const bob = stage.motion ? Math.sin(stage.time * 0.8 + i * 1.7) * 5 : 0;

        const x = Math.sin(phi) * radius - stage.sx * 10 * near;
        const y = -d * pitch + bob; // d>0 sits above
        const z = -(1 - Math.cos(phi)) * radius * 1.4 + near * 60;
        const rotY = (-phi * 180) / Math.PI * 0.55 + stage.sx * 7 * near;
        const rotX = -d * 7 - stage.sy * 5 * near;
        const rotZ = -Math.sin(phi) * 3;
        const scale = 1 - Math.min(ad, 3) * 0.055;

        // blended glass colour: each card carries the palette of the moment, cross-faded by distance
        const [c1, c2] = blendPalette(stage.current);

        el.style.visibility = 'visible';
        el.style.opacity = opacity.toFixed(3);
        el.style.zIndex = String(100 - Math.round(ad * 10));
        el.style.setProperty('--near', near.toFixed(3));
        el.style.setProperty('--b1', c1);
        el.style.setProperty('--b2', c2);
        el.style.filter = ad > 0.3 ? `blur(${(Math.min(ad, 2.5) * 1.1).toFixed(2)}px)` : 'none';
        el.style.transform =
          `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, ${z.toFixed(1)}px) ` +
          `rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) rotateZ(${rotZ.toFixed(2)}deg) ` +
          `scale(${scale.toFixed(3)})`;
      });
    });
  }, []);

  const onCardKey = (e: KeyboardEvent, step: number) => {
    if ((e.key === 'Enter' || e.key === ' ') && step !== stage.target && e.target === e.currentTarget) {
      e.preventDefault();
      goTo(step);
    }
  };

  /** A press on a card that is not in focus brings it to the front instead of following links. */
  const onCardClickCapture = (e: MouseEvent, step: number) => {
    if (step !== stage.target) {
      e.preventDefault();
      e.stopPropagation();
      goTo(step);
    }
  };

  const onCardClick = (e: MouseEvent, step: number) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    if (step === stage.target && step === LAST_STEP) goTo(0); // last card: restart the loop
  };

  return (
    <div className="stage" ref={rootRef}>
      <div className="hero" ref={heroRef} aria-hidden={activeStep !== 0}>
        <p className="hero-kicker">{HERO.kicker}</p>
        <h1 className="hero-title" aria-label={HERO.headline.join(' ')}>
          {HERO.headline.map((line) => (
            <span key={line} className="hero-line" aria-hidden="true">
              {line}
            </span>
          ))}
        </h1>
        <p className="hero-copy">{HERO.copy}</p>
        <div className="hero-actions">
          <button type="button" className="cta" onClick={() => goTo(1)} tabIndex={activeStep === 0 ? 0 : -1}>
            <span>{HERO.cta}</span>
            <i aria-hidden="true">→</i>
          </button>
          <span className="hero-hint">SCROLL · SWIPE · ARROW KEYS</span>
        </div>
      </div>

      <div className="cards">
        {CHAPTERS.map((c, i) => (
          <Card
            key={c.id}
            chapter={c}
            step={i + 1}
            active={activeStep === i + 1}
            setRef={(el) => {
              cardRefs.current[i] = el;
            }}
            onKey={onCardKey}
            onClickCapture={onCardClickCapture}
            onClick={onCardClick}
          />
        ))}
      </div>
    </div>
  );
}

interface CardProps {
  chapter: Chapter;
  step: number;
  active: boolean;
  setRef: (el: HTMLElement | null) => void;
  onKey: (e: KeyboardEvent, step: number) => void;
  onClickCapture: (e: MouseEvent, step: number) => void;
  onClick: (e: MouseEvent, step: number) => void;
}

/** The one card template used for every chapter. */
function Card({ chapter: c, step, active, setRef, onKey, onClickCapture, onClick }: CardProps) {
  const style = {
    '--ca': c.scene.palette[0],
    '--cb': c.scene.palette[1],
    '--cc': c.scene.palette[2],
    visibility: 'hidden',
  } as CSSProperties;

  return (
    <article
      ref={setRef}
      className={`card${active ? ' is-active' : ''}`}
      style={style}
      role={active ? 'group' : 'button'}
      aria-roledescription={active ? 'card' : undefined}
      aria-label={active ? `${c.index}. ${c.title}` : `Go to ${c.index}. ${c.title}`}
      aria-current={active ? 'step' : undefined}
      tabIndex={0}
      onClickCapture={(e) => onClickCapture(e, step)}
      onClick={(e) => onClick(e, step)}
      onKeyDown={(e) => onKey(e, step)}
    >
      <MediaStage
        media={c.media}
        label={`${c.index} · ${c.group}`}
        badge={c.badge}
        title={c.title}
        active={active}
      />

      <div className="card-body" data-card-scroll tabIndex={active ? 0 : -1}>
        <h2 className="card-title">{c.title}</h2>
        <p className="card-discipline">{c.tagline}</p>
        <p className="card-blurb">{c.blurb}</p>

        {c.facts && (
          <dl className={`card-facts ${c.factsLayout ?? 'grid'}`}>
            {c.facts.map((f) => (
              <div key={f.k}>
                <dt>{f.k}</dt>
                <dd>{f.v}</dd>
              </div>
            ))}
          </dl>
        )}

        <ul className="card-tags">
          {c.tags.map((t) => (
            <li key={t}>{t}</li>
          ))}
        </ul>
      </div>

      <div className="card-foot">
        <span className="card-links">
          {c.links?.map((l) => {
            const isWeb = /^https?:/.test(l.href);
            return (
              <a
                key={l.href}
                href={l.href}
                tabIndex={active ? 0 : -1}
                {...(isWeb ? { target: '_blank', rel: 'noopener noreferrer' } : {})}
              >
                {l.label} <i aria-hidden="true">↗</i>
              </a>
            );
          })}
        </span>
        <span className="card-next" aria-hidden="true">
          {step < LAST_STEP ? '↓' : '↺'}
        </span>
      </div>
    </article>
  );
}
