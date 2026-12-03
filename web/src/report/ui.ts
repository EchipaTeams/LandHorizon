import type { CSSProperties } from 'react'

/** The landing's sample report card ("Four answers"): paper, 4px corners, soft drop shadow */
export const card = 'rounded-[4px] bg-paper p-5 text-forest shadow-[0_24px_48px_-28px_rgba(4,20,15,0.7),0_0_0_1px_rgba(4,20,15,0.08)]'
export const outlineBtn =
  'inline-flex h-12 cursor-pointer items-center justify-center gap-2 rounded-lg border border-forest/25 px-5 font-medium text-forest transition-colors hover:border-forest/60 hover:bg-forest/[0.04]'

/** Entrance timing for one element: delay in ms, rise in px (styles.css "Plot page") */
export const at = (d: number, y?: number) => ({ '--d': `${d}ms`, ...(y === undefined ? {} : { '--y': `${y}px` }) }) as CSSProperties

/** "25 November 2026": the date of a check, on screen and in the PDF */
export const longDate = (iso: string) => new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
