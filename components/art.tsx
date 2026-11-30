/** Hearts, the sealed note and the heart meter. Pure drawing, no state. */
import type { CSSProperties } from "react";

export const HEART_PATH =
  "M50 90C-5 52 0 14 26 9c12-2 21 5 24 15 3-10 12-17 24-15 26 5 31 43-24 81z";

export function Heart({ className, style, fill = "currentColor" }: { className?: string; style?: CSSProperties; fill?: string }) {
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" focusable="false" className={className} style={style}>
      <path d={HEART_PATH} fill={fill} />
    </svg>
  );
}

const FLOATING = [
  [6, 18, 0, 15], [17, 12, 7, 19], [29, 26, 3, 23], [44, 10, 11, 17], [57, 20, 1, 21],
  [69, 14, 9, 16], [80, 30, 5, 25], [91, 16, 13, 18],
] as const;

export function FloatingHearts({ heavy = false }: { heavy?: boolean }) {
  const hearts = heavy
    ? [...FLOATING, ...FLOATING.map(([x, s, d, t]) => [(x + 8) % 96, s * 0.8, d + 4, t - 3] as const)]
    : FLOATING;
  return (
    <div className="hearts" aria-hidden="true">
      {hearts.map(([left, size, delay, seconds], i) => (
        <Heart
          key={i}
          fill={i % 3 === 1 ? "#7C3AED" : "#FF2D55"}
          style={{ left: `${left}%`, width: size, height: size, animationDelay: `${delay}s`, animationDuration: `${seconds}s`, opacity: 0 }}
        />
      ))}
    </div>
  );
}

const WIDTHS = [
  [22, 14, 30, 18], [16, 28, 12, 24], [30, 18, 20, 10], [14, 22, 26, 16],
];

/** Blurred lines standing in for words that are not sent to this phone. */
export function Smudges({ lines }: { lines: number }) {
  return (
    <div className="space-y-3" aria-hidden="true">
      {WIDTHS.slice(0, lines).map((row, i) => (
        <div key={i} className="flex gap-2">
          {row.map((w, j) => (
            <span key={j} className="smudge" style={{ width: `${i === lines - 1 && j > 1 ? w / 2 : w}%` }} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Seal({ className = "" }: { className?: string }) {
  return (
    // The outer box is placed by the caller; the inner one anchors the lock.
    <span className={`inline-block ${className}`} aria-hidden="true">
      <span className="relative block h-full w-full">
        <Heart fill="#FF2D55" className="h-full w-full drop-shadow-lg" />
        <svg viewBox="0 0 24 24" className="absolute left-1/2 top-[46%] h-[34%] w-[34%] -translate-x-1/2 -translate-y-1/2">
          <path d="M7 10V8a5 5 0 0 1 10 0v2h1v10H6V10zm2 0h6V8a3 3 0 0 0-6 0z" fill="#fff" />
        </svg>
      </span>
    </span>
  );
}

/** A heart that fills up to the crush level. */
export function HeartMeter({ level }: { level: number }) {
  const top = 90 - (Math.max(0, Math.min(100, level)) / 100) * 81;
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={`Crush level ${level} percent`} className="beat h-28 w-28 shrink-0">
      <defs>
        <clipPath id="meter-clip">
          <path d={HEART_PATH} />
        </clipPath>
      </defs>
      <g clipPath="url(#meter-clip)">
        <rect width="100" height="100" fill="#2A1A3D" />
        <rect y={top} width="100" height={100 - top} fill="#FF2D55" />
        {level > 0 && <rect y={top} width="100" height="4" fill="#FF8AA0" />}
      </g>
      <path d={HEART_PATH} fill="none" stroke="#FF2D55" strokeWidth="2.5" />
      <text x="50" y="52" textAnchor="middle" fontSize="22" fill="#fff" className="font-display">
        {level}%
      </text>
    </svg>
  );
}
