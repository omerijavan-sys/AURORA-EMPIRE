export function LogoMark({ className = "size-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 512 512" className={`${className} drop-shadow-[0_0_14px_rgb(239_68_68/0.35)]`} aria-hidden>
      <defs>
        <linearGradient id="ev-wave" gradientUnits="userSpaceOnUse" x1="160" y1="0" x2="352" y2="0">
          <stop offset="0" stopColor="#ef4444" />
          <stop offset="0.55" stopColor="#06b6d4" />
          <stop offset="1" stopColor="#10b981" />
        </linearGradient>
      </defs>
      <rect width="512" height="512" rx="112" fill="#0d0d10" stroke="rgb(255 255 255 / 0.1)" strokeWidth="8" />
      <path d="M256 104 C330 104 376 150 376 214 V262 C376 340 324 398 256 412 C188 398 136 340 136 262 V214 C136 150 182 104 256 104 Z" fill="none" stroke="rgb(255 255 255 / 0.14)" strokeWidth="18" />
      <g stroke="url(#ev-wave)" strokeWidth="26" strokeLinecap="round">
        <line x1="176" y1="236" x2="176" y2="292" />
        <line x1="216" y1="200" x2="216" y2="328" />
        <line x1="256" y1="168" x2="256" y2="360" />
        <line x1="296" y1="210" x2="296" y2="318" />
        <line x1="336" y1="242" x2="336" y2="286" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <div className="flex items-center gap-2.5 text-left">
      <LogoMark />
      <div className="leading-none">
        <p className="text-[17px] font-semibold tracking-tight">EchoVault</p>
        <p className="mt-1 text-[10px] font-medium uppercase tracking-[0.2em] text-white/40">Private voice notes</p>
      </div>
    </div>
  );
}
