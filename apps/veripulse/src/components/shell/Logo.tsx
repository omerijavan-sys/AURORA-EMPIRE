export function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <svg viewBox="0 0 512 512" className="size-9 drop-shadow-[0_0_14px_rgb(16_185_129/0.45)]" aria-hidden>
        <defs>
          <linearGradient id="vp-logo" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#10b981" />
            <stop offset="1" stopColor="#06b6d4" />
          </linearGradient>
        </defs>
        <rect width="512" height="512" rx="112" fill="#0d0d10" stroke="rgb(255 255 255 / 0.1)" strokeWidth="8" />
        <path d="M256 92 L392 144 V252 C392 340 334 400 256 428 C178 400 120 340 120 252 V144 Z" fill="none" stroke="url(#vp-logo)" strokeWidth="26" strokeLinejoin="round" />
        <path d="M160 268 H210 L232 220 L262 316 L288 244 L304 268 H352" fill="none" stroke="#f5f5f7" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="leading-none">
        <p className="text-[17px] font-semibold tracking-tight">VeriPulse</p>
        <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">Proof of real</p>
      </div>
    </div>
  );
}
