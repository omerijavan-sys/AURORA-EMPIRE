import type { Track } from "@/lib/tracks";

/** Procedural cover-art placeholder generated from each track's palette. */
export function CoverArt({ track, className = "" }: { track: Track; className?: string }) {
  const [a, b, c] = track.palette;
  const id = `cv-${track.id}`;
  return (
    <div className={`relative isolate overflow-hidden grain ${className}`} aria-hidden>
      <svg viewBox="0 0 200 200" className="absolute inset-0 h-full w-full" preserveAspectRatio="xMidYMid slice">
        <defs>
          <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor={a} />
            <stop offset="1" stopColor={b} />
          </linearGradient>
          <radialGradient id={`${id}-glow`} cx="0.3" cy="0.25" r="0.8">
            <stop offset="0" stopColor={c} stopOpacity="0.85" />
            <stop offset="1" stopColor={c} stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="200" height="200" fill={`url(#${id}-bg)`} />
        <rect width="200" height="200" fill={`url(#${id}-glow)`} />
        <Art kind={track.art} c={c} seed={track.seed} />
        <rect width="200" height="200" fill="black" opacity="0.12" />
      </svg>
    </div>
  );
}

function Art({ kind, c, seed }: { kind: Track["art"]; c: string; seed: number }) {
  const r = (n: number) => ((seed * (n + 3) * 7919) % 100) / 100;
  switch (kind) {
    case "sun":
      return (
        <g>
          <circle cx="100" cy="118" r="52" fill={c} opacity="0.9" />
          {[0, 1, 2, 3, 4].map((i) => (
            <rect key={i} x="40" y={118 + i * 9} width="120" height={2 + i * 1.4} fill="#0a0504" opacity="0.55" />
          ))}
          <path d="M0 160 Q50 140 100 160 T200 150 V200 H0Z" fill="#0a0504" opacity="0.6" />
        </g>
      );
    case "waves":
      return (
        <g fill="none" stroke={c} strokeWidth="2.2" opacity="0.85">
          {Array.from({ length: 9 }).map((_, i) => (
            <path key={i} d={`M-10 ${60 + i * 16} Q 30 ${40 + i * 16} 70 ${60 + i * 16} T 150 ${60 + i * 16} T 230 ${60 + i * 16}`} opacity={1 - i * 0.08} />
          ))}
          <circle cx="150" cy="45" r="16" fill={c} stroke="none" />
        </g>
      );
    case "grid":
      return (
        <g stroke={c} strokeWidth="1.1" opacity="0.7">
          {Array.from({ length: 10 }).map((_, i) => (
            <g key={i}>
              <line x1={i * 22 - 10} y1="200" x2={100 + (i - 4.5) * 8} y2="95" />
              <line x1="0" x2="200" y1={100 + i * i * 1.3} y2={100 + i * i * 1.3} />
            </g>
          ))}
          <circle cx="100" cy="72" r="30" fill={c} opacity="0.75" stroke="none" />
        </g>
      );
    case "rings":
      return (
        <g fill="none" stroke={c} strokeWidth="2">
          {[14, 30, 46, 62, 80, 100].map((rad, i) => (
            <circle key={rad} cx="100" cy="100" r={rad} opacity={0.9 - i * 0.12} strokeDasharray={i % 2 ? "4 6" : undefined} />
          ))}
          <circle cx="100" cy="100" r="6" fill={c} stroke="none" />
        </g>
      );
    case "orbs":
      return (
        <g>
          {[0, 1, 2, 3, 4].map((i) => (
            <circle key={i} cx={30 + r(i) * 140} cy={30 + r(i + 5) * 140} r={18 + r(i + 2) * 36} fill={c} opacity={0.22 + (i % 3) * 0.1} />
          ))}
          <circle cx="100" cy="100" r="34" fill="none" stroke={c} strokeWidth="2" opacity="0.9" />
        </g>
      );
    case "neural":
      return (
        <g stroke={c} strokeWidth="1" opacity="0.85">
          {Array.from({ length: 14 }).map((_, i) => {
            const x1 = 20 + r(i) * 160, y1 = 20 + r(i + 9) * 160;
            const x2 = 20 + r(i + 4) * 160, y2 = 20 + r(i + 13) * 160;
            return (
              <g key={i}>
                <line x1={x1} y1={y1} x2={x2} y2={y2} opacity="0.55" />
                <circle cx={x1} cy={y1} r={2 + r(i + 1) * 4} fill={c} />
              </g>
            );
          })}
        </g>
      );
  }
}
