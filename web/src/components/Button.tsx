import type { ReactNode } from 'react'
import { ArrowUpRight, type Icon } from '@phosphor-icons/react'

type Variant = 'lime' | 'glass' | 'forest'

const styles: Record<Variant, { shell: string; tile: string }> = {
  lime: {
    shell: 'bg-lime text-forest-deep hover:bg-[#d2fa66] border-lime',
    tile: 'bg-forest-deep text-lime',
  },
  glass: {
    shell: 'bg-transparent text-on-dark border-white/40 hover:bg-white/10 hover:border-white/60',
    tile: 'bg-paper text-forest-deep',
  },
  forest: {
    shell: 'bg-forest text-on-dark hover:bg-forest-deep border-forest',
    tile: 'bg-lime text-forest-deep',
  },
}

type Props = {
  href: string
  children: ReactNode
  variant?: Variant
  size?: 'md' | 'lg'
  className?: string
  /** Tile icon; default the arrow, which turns 45° on hover */
  icon?: Icon
}

/** Button with an arrow tile: 8px corners, tile 5px so the corners stay concentric. */
export function Button({ href, children, variant = 'lime', size = 'md', className = '', icon: TileIcon }: Props) {
  const s = styles[variant]
  const pad = size === 'lg' ? 'h-14 pl-6 pr-1.5 text-[1.0625rem]' : 'h-11 pl-4.5 pr-1 text-[0.9375rem]'
  const tile = size === 'lg' ? 'size-11' : 'size-9'
  return (
    <a
      href={href}
      className={`group inline-flex cursor-pointer items-center gap-3 rounded-lg border font-medium transition-[background-color,border-color,scale] duration-200 ease-(--ease-out-quart) active:scale-[0.98] ${pad} ${s.shell} ${className}`}
    >
      <span className="whitespace-nowrap">{children}</span>
      <span className={`grid place-items-center rounded-[5px] ${tile} ${s.tile}`} aria-hidden="true">
        {TileIcon ? (
          <TileIcon weight="bold" className="size-4" />
        ) : (
          <ArrowUpRight
            weight="bold"
            className="size-4 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45"
          />
        )}
      </span>
    </a>
  )
}
