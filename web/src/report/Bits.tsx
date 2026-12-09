import type { ReactNode } from 'react'
import { CaretDown } from '@phosphor-icons/react'
import type { Status } from '../api/display'

// incomplete reads as Unknown, like every unknown answer
const LABEL: Record<Status, string> = { flagged: 'Flagged', not_flagged: 'Not flagged', incomplete: 'Unknown', measured: 'Measured' }
const hatch = 'bg-[repeating-linear-gradient(135deg,#e8e2d2_0_3px,transparent_3px_6px)]'

export function StatusChip({ status }: { status: Status }) {
  const look =
    status === 'flagged' ? 'border-forest bg-forest text-on-dark' : status === 'incomplete' ? `border-forest/20 text-ink-soft ${hatch}` : 'border-forest/20 text-ink-soft'
  return (
    <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-[3px] border px-2 py-0.5 text-[0.75rem] font-medium ${look}`}>
      {(status === 'not_flagged' || status === 'measured') && <span className="size-1.5 rounded-full bg-green-mid" aria-hidden="true" />}
      {LABEL[status]}
    </span>
  )
}

/** Detail a buyer can open, folded by default (the FAQ's chevron, flipping up when open). The PDF prints it unfolded. */
export function Fold({ label, children }: { label: string; children: ReactNode }) {
  return (
    <details className="group mt-3">
      <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 rounded text-[0.8125rem] font-medium text-green-mid hover:text-forest [&::-webkit-details-marker]:hidden">
        {label}
        <CaretDown weight="bold" className="size-3 transition-transform group-open:rotate-180" aria-hidden="true" />
      </summary>
      <div className="mt-2">{children}</div>
    </details>
  )
}
