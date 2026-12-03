type Props = { className?: string; gap?: string; wordClassName?: string }

/* "Signal" mark (design-research/logo/a3-v3-signal.svg): an L-shaped plot with a corner marker and a satellite
   above it. Drawn in currentColor, so the parent decides the colour: lime on dark, green-mid on light. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 100 100" className={`overflow-visible ${className ?? ''}`} aria-hidden="true" focusable="false">
      <path
        d="M18 8 L46 12 L42 62 L84 68 L80 92 L14 86 Z"
        fill="currentColor"
        fillOpacity=".16"
        stroke="currentColor"
        strokeWidth="6"
        strokeLinejoin="round"
      />
      <circle cx="84" cy="68" r="7.5" fill="currentColor" />
      {/* Still on purpose (2026-12-02): the endless swing cost ~18 % of a CPU core whenever the logo was on screen */}
      <g transform="translate(80 21) scale(1.045) rotate(35)">
        <SatelliteShape />
      </g>
    </svg>
  )
}

/** The mark's satellite, centred on 0,0 (about 34 × 32 units), in currentColor. Shared by the mark and the question form. */
export function SatelliteShape() {
  return (
    <g stroke="currentColor">
      <rect x="-4" y="-4" width="8" height="8" rx="1.5" fill="currentColor" stroke="none" />
      <path d="M-6 0H-4M4 0H6" strokeWidth="1.8" />
      <rect x="-17" y="-5" width="11" height="10" rx="1" fill="none" strokeWidth="1.8" />
      <path d="M-11.5 -5V5M-17 0H-6" strokeWidth="1.2" />
      <rect x="6" y="-5" width="11" height="10" rx="1" fill="none" strokeWidth="1.8" />
      <path d="M11.5 -5V5M6 0H17" strokeWidth="1.2" />
      <path d="M5.8 11.9A9 9 0 0 1 -5.8 11.9M9 15.7A14 14 0 0 1 -9 15.7" fill="none" strokeWidth="1.6" strokeLinecap="round" />
    </g>
  )
}

export function Logo({ className = '', gap = 'gap-2.5', wordClassName = '' }: Props) {
  return (
    <span className={`inline-flex items-center ${gap} ${className}`}>
      {/* Lime inside dark surfaces (.on-dark: the nav over the photo, forest bands), green-mid on light ones */}
      <LogoMark className="h-[1.9em] w-auto shrink-0 text-green-mid in-[.on-dark]:text-lime" />
      <span className={`font-brand text-[1.15em] font-bold leading-none tracking-[-0.035em] ${wordClassName}`}>LandHorizon</span>
    </span>
  )
}
