export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={`${className} drop-shadow-[0_0_14px_rgb(245_158_11/0.35)]`} aria-hidden>
      <defs>
        <linearGradient id="sd-scan" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#06b6d4" stopOpacity="0" />
          <stop offset="0.5" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#06b6d4" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="#0d0d10" stroke="rgb(255 255 255 / 0.1)" strokeWidth="8" />
      <rect x="160" y="128" width="192" height="256" rx="18" fill="rgb(255 255 255 / 0.06)" stroke="rgb(255 255 255 / 0.22)" strokeWidth="10" />
      <g stroke="rgb(255 255 255 / 0.35)" strokeWidth="14" strokeLinecap="round">
        <line x1="198" y1="186" x2="314" y2="186" />
        <line x1="198" y1="226" x2="290" y2="226" />
        <line x1="198" y1="306" x2="314" y2="306" />
        <line x1="198" y1="346" x2="262" y2="346" />
      </g>
      <rect x="132" y="258" width="248" height="14" rx="7" fill="url(#sd-scan)" />
      <g fill="none" stroke="#f59e0b" strokeWidth="22" strokeLinecap="round" strokeLinejoin="round">
        <path d="M112 168 V112 H168" />
        <path d="M344 112 H400 V168" />
        <path d="M400 344 V400 H344" />
        <path d="M168 400 H112 V344" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5 text-left">
      <LogoMark />
      <div className="leading-none">
        <p className="text-[17px] font-semibold tracking-tight">
          SnapDoc <span className="text-gold-glow">Studio</span>
        </p>
        <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">Scan · Read · Sign</p>
      </div>
    </div>
  );
}
