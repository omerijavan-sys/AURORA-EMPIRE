import { useState } from 'react';
import type { CSSProperties, MouseEvent } from 'react';
import { GALLERY_INDEX } from '../data/auroraChapters';
import type { CardMedia, MediaItem } from '../data/auroraChapters';
import { openLightbox } from '../state/stage';

interface Props {
  media: CardMedia;
  /** "01 · COMPANY" */
  label: string;
  badge: string;
  title: string;
  /** only the card in focus can open the lightbox / receive focus */
  active: boolean;
}

/** One picture: lazy loaded, dark shimmer until decoded, optional click-to-expand. */
function Pic({
  item,
  active,
  position,
  decorative,
  className = '',
}: {
  item: MediaItem;
  active: boolean;
  position?: string;
  decorative?: boolean;
  className?: string;
}) {
  const [loaded, setLoaded] = useState(false);
  return (
    <img
      className={`pic${loaded ? ' is-loaded' : ''} ${className}`}
      src={item.src}
      alt={decorative ? '' : item.alt}
      aria-hidden={decorative ? true : undefined}
      width={item.w}
      height={item.h}
      loading="lazy"
      decoding="async"
      draggable={false}
      style={position ? ({ objectPosition: position } as CSSProperties) : undefined}
      onLoad={() => setLoaded(true)}
      onError={() => setLoaded(true)}
      data-active={active ? '' : undefined}
    />
  );
}

/** A picture that opens the full-view lightbox. */
function Expandable({
  item,
  active,
  className,
  children,
}: {
  item: MediaItem;
  active: boolean;
  className: string;
  children: React.ReactNode;
}) {
  const onClick = (e: MouseEvent) => {
    if (!active) return; // a press on a background card brings it forward instead (handled by the card)
    e.stopPropagation();
    openLightbox(GALLERY_INDEX[item.src] ?? 0);
  };
  return (
    <button
      type="button"
      className={className}
      onClick={onClick}
      tabIndex={active ? 0 : -1}
      aria-label={`View full size: ${item.alt}`}
    >
      {children}
    </button>
  );
}

/**
 * The liquid-glass picture panel at the top of every card. Same frame for every card; the
 * arrangement inside depends on what pictures that card has:
 *   shards – one hero picture fractured into three offset panes
 *   phones – portrait screenshots layered in depth
 *   wide   – landscape screenshots layered in depth
 *   icon   – app icon with depth echoes
 */
export default function MediaStage({ media, label, badge, title, active }: Props) {
  const [hero, second, third] = media.items;
  const icon = media.icon;

  return (
    <div className={`media media-${media.mode}`}>
      <div className="media-glow" aria-hidden="true" />

      {media.mode === 'shards' && (
        <div className="shards">
          {[0, 1, 2].map((i) => (
            <div key={i} className={`shard s${i}`} aria-hidden={i > 0 ? true : undefined}>
              {i === 0 ? (
                <Expandable item={hero} active={active} className="shard-hit">
                  <Pic item={hero} active={active} position={media.position} />
                </Expandable>
              ) : (
                <Pic item={hero} active={active} position={media.position} decorative />
              )}
            </div>
          ))}
        </div>
      )}

      {media.mode === 'phones' && (
        <div className="phones">
          {[second ?? icon ?? hero, hero, third ?? icon ?? hero].map((m, slot) => {
            const real = slot === 1 || (slot === 0 ? !!second : !!third);
            return (
              <div key={slot} className={`phone ph${slot}`}>
                {real ? (
                  <Expandable item={m} active={active} className="phone-hit">
                    <Pic item={m} active={active} />
                  </Expandable>
                ) : (
                  <Pic item={m} active={active} decorative />
                )}
              </div>
            );
          })}
        </div>
      )}

      {media.mode === 'wide' && (
        <div className="wides">
          {[second, hero, third].map((m, slot) => {
            if (!m) return null;
            return (
              <div key={slot} className={`wide w${slot}`}>
                <Expandable item={m} active={active} className="wide-hit">
                  <Pic item={m} active={active} />
                </Expandable>
              </div>
            );
          })}
        </div>
      )}

      {media.mode === 'icon' && (
        <div className="icons">
          <Pic item={hero} active={active} decorative className="echo e1" />
          <Pic item={hero} active={active} decorative className="echo e2" />
          <Expandable item={hero} active={active} className="icon-hit">
            <Pic item={hero} active={active} />
          </Expandable>
        </div>
      )}

      {icon && media.mode !== 'icon' && (
        <Expandable item={icon} active={active} className="icon-chip">
          <Pic item={icon} active={active} />
        </Expandable>
      )}

      <span className="pill-tag tag-l">{label}</span>
      <span className="pill-tag tag-r">{badge}</span>
      <span className="sr-only">{title} pictures</span>
      <i className="media-grain" aria-hidden="true" />
      <i className="media-sheen" aria-hidden="true" />
    </div>
  );
}
