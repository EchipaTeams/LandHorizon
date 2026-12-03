import type { ReactNode } from 'react'
import { ArrowLeft, ArrowUpRight } from '@phosphor-icons/react'

/** Same look as the landing's Button (forest, lime arrow tile that turns on hover), as a <button> */
export function ArrowButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="group inline-flex h-14 cursor-pointer items-center justify-between gap-3 rounded-lg border border-forest bg-forest pl-6 pr-1.5 text-[1.0625rem] font-medium text-on-dark transition-[background-color,transform] duration-200 hover:bg-forest-deep active:scale-[0.98]"
    >
      {children}
      <span className="grid size-11 place-items-center rounded-[5px] bg-lime text-forest-deep" aria-hidden="true">
        <ArrowUpRight weight="bold" className="size-4 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" />
      </span>
    </button>
  )
}

export function BackLink({ onClick }: { onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex cursor-pointer items-center gap-1.5 text-sm font-medium text-ink-soft hover:text-forest">
      <ArrowLeft weight="bold" className="size-3.5" aria-hidden="true" />
      Back to your plot
    </button>
  )
}
