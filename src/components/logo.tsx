export function LogoMark({ className = "h-9 w-9" }: { className?: string }) {
  return (
    <svg viewBox="0 0 48 48" fill="none" className={className} aria-hidden>
      <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="1" opacity="0.25" />
      <circle cx="24" cy="24" r="14" stroke="currentColor" strokeWidth="1" opacity="0.45" />
      <circle cx="24" cy="24" r="7" stroke="currentColor" strokeWidth="1.2" opacity="0.85" />
      <path d="M24 24 38 10" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
      <path d="M24 3v6M45 24h-6M24 45v-6M3 24h6" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" opacity="0.6" />
      <circle cx="24" cy="24" r="2.4" fill="currentColor" />
      <circle cx="38" cy="10" r="1.7" fill="currentColor" />
    </svg>
  );
}
