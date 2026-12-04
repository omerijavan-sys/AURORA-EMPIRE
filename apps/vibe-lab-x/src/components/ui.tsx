import { forwardRef, useEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { Check, Download, Link2 } from 'lucide-react';
import { FRAME_H, FRAME_W, OBSIDIAN, copyLink, exportCard } from '../utils/nativeShare';

export function GlassCard({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`glass p-4 ${className}`}>{children}</div>;
}

export function SectionTitle({ children, hint }: { children: ReactNode; hint?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between">
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-white/50">{children}</h3>
      {hint && <span className="text-[11px] text-white/35">{hint}</span>}
    </div>
  );
}

interface FrameProps {
  children: ReactNode;
  /** Optional CSS background-image (gradient) layered over the solid obsidian base. */
  bg?: string;
}

/**
 * 9:16 (360x640) capture container. Always carries a solid base colour plus gradient so exported
 * PNGs never have transparent/broken edges, and the built-in `VIBE LAB X • PRIMEGRAMX` watermark.
 */
export const ShareFrame = forwardRef<HTMLDivElement, FrameProps>(function ShareFrame({ children, bg }, ref) {
  const defaultBg =
    'radial-gradient(circle at 15% 0%, rgba(139,92,246,0.38), transparent 55%), radial-gradient(circle at 95% 100%, rgba(6,182,212,0.28), transparent 50%)';
  return (
    <div
      ref={ref}
      style={{
        width: FRAME_W,
        height: FRAME_H,
        position: 'relative',
        overflow: 'hidden',
        backgroundColor: OBSIDIAN,
        backgroundImage: bg ?? defaultBg,
        color: '#fff',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'SF Pro Display', Inter, system-ui, sans-serif",
      }}
    >
      <div style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 36 }}>{children}</div>
      <div
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 0,
          height: 36,
          background: OBSIDIAN,
          borderTop: '1px solid rgba(255,255,255,0.1)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <span
          style={{
            fontSize: 10,
            letterSpacing: '0.16em',
            textTransform: 'uppercase',
            fontWeight: 700,
            color: 'rgba(255,255,255,0.8)',
            padding: '4px 12px',
            borderRadius: 999,
            border: '1px solid rgba(255,255,255,0.22)',
            background: 'rgba(255,255,255,0.07)',
          }}
        >
          VIBE LAB X • PRIMEGRAMX
        </span>
      </div>
    </div>
  );
});

/** Scales a 360x640 frame down to fit narrow screens (360px+) while keeping capture size intact. */
export function ScaledFrame({ children }: { children: ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const update = () => setScale(Math.min(1, el.clientWidth / FRAME_W));
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div ref={wrap} className="flex w-full justify-center">
      <div
        style={{ width: FRAME_W * scale, height: FRAME_H * scale }}
        className="overflow-hidden rounded-[22px] shadow-[0_20px_70px_rgba(0,0,0,0.65)] ring-1 ring-white/10"
      >
        <div style={{ width: FRAME_W, height: FRAME_H, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
          {children}
        </div>
      </div>
    </div>
  );
}

interface ActionProps {
  targetRef: RefObject<HTMLDivElement>;
  link: string;
  filename: string;
  shareText: string;
}

/** Universal result buttons: Export Share Card (9:16) + Copy Challenge Link. */
export function ResultActions({ targetRef, link, filename, shareText }: ActionProps) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  const flash = (m: string) => {
    setMsg(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMsg(''), 2400);
  };

  const onExport = async () => {
    if (!targetRef.current || busy) return;
    setBusy(true);
    try {
      const r = await exportCard(targetRef.current, filename, `${shareText} ${link}`);
      if (r === 'shared') flash('Shared ✓');
      else if (r === 'downloaded') flash('PNG saved ✓');
    } catch {
      flash('Export failed — try again');
    } finally {
      setBusy(false);
    }
  };

  const onCopy = async () => {
    flash((await copyLink(link)) ? 'Challenge link copied ✓' : 'Copy failed — long-press the link');
  };

  return (
    <div className="mx-auto mt-5 w-full max-w-[360px]">
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <button onClick={onExport} disabled={busy} className="btn-primary spring flex items-center justify-center gap-2 text-sm">
          <Download size={16} />
          {busy ? 'Rendering…' : 'Export Share Card (9:16)'}
        </button>
        <button onClick={onCopy} className="btn-ghost spring flex items-center justify-center gap-2 text-sm">
          <Link2 size={16} />
          Copy Challenge Link
        </button>
      </div>
      <div className="mt-2 flex h-5 items-center justify-center gap-1 text-xs text-cyan-300">
        {msg && (
          <>
            <Check size={12} />
            {msg}
          </>
        )}
      </div>
    </div>
  );
}

export function Chip({
  active,
  onClick,
  children,
  disabled,
}: {
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
  disabled?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`spring rounded-full border px-3 py-1.5 text-left text-[13px] leading-tight ${
        active
          ? 'border-violet-400/70 bg-violet-500/25 text-white shadow-[0_0_16px_rgba(139,92,246,0.4)]'
          : 'border-white/12 bg-white/5 text-white/75'
      } ${disabled && !active ? 'opacity-35' : ''}`}
    >
      {children}
    </button>
  );
}

export function ModeIntro({ emoji, title, sub }: { emoji: string; title: string; sub: string }) {
  return (
    <div className="mb-4 text-center">
      <div className="text-3xl">{emoji}</div>
      <h2 className="mt-1 text-xl font-extrabold tracking-tight">{title}</h2>
      <p className="mt-0.5 text-[13px] text-white/50">{sub}</p>
    </div>
  );
}
