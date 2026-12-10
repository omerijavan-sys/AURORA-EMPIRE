export function Logo({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg viewBox="0 0 64 64" className={className} aria-hidden>
      <defs>
        <linearGradient id="cf-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#EF4444" />
          <stop offset="1" stopColor="#F59E0B" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill="#0D0D10" />
      <rect x="1" y="1" width="62" height="62" rx="15" fill="none" stroke="url(#cf-g)" strokeOpacity=".5" strokeWidth="2" />
      <path d="M24 20 12 32l12 12M40 20l12 12-12 12" fill="none" stroke="url(#cf-g)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <path d="M35 14 29 34h7l-6 16 13-21h-7l5-15z" fill="#F59E0B" />
    </svg>
  );
}
