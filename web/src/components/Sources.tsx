import { Broadcast, Mountains, ArrowsVertical } from '@phosphor-icons/react'

/* Radar (flood, via Copernicus GFM), EGMS (vertical ground movement), Copernicus DEM (height above the nearest stream or drainage channel) */
const ICONS = [Broadcast, ArrowsVertical, Mountains]

/** Directly under the hero: where the answers come from, in one line. */
export function Sources() {
  return (
    <section aria-label="Data sources" className="px-5 py-10 sm:px-8 lg:px-12">
      <div className="mx-auto flex max-w-[1240px] flex-col items-center justify-center gap-4 text-center sm:flex-row sm:gap-5 sm:text-left">
        <span className="flex shrink-0" aria-hidden="true">
          {ICONS.map((Icon, i) => (
            <span
              key={i}
              className={`grid size-11 place-items-center rounded-full border-[3px] border-cream bg-forest text-lime ${i ? '-ml-3' : ''}`}
            >
              <Icon weight="regular" className="size-5" />
            </span>
          ))}
        </span>
        <p className="text-[1.0625rem] text-ink-soft">
          Every answer is read from <span className="font-medium text-forest">Sentinel-1 radar</span>,{' '}
          <span className="font-medium text-forest">EGMS ground motion</span> and the{' '}
          <span className="font-medium text-forest">Copernicus DEM</span>, all part of the EU's open Copernicus
          programme.
        </p>
      </div>
    </section>
  )
}
