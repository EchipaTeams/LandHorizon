import { useLayoutEffect, type RefObject } from 'react'

/** Max width of the floating nav bar (Nav.tsx `max-w-[1240px]`). Keep in sync. */
const NAV_MAX_WIDTH = 1240

/**
 * Right edge of the nav as the floating bar it becomes after scrolling. At the very top of the page the nav
 * is flat and wider, so measuring the live element there would push paragraphs too far right.
 */
function floatingNavRight() {
  const header = document.querySelector('nav[aria-label="Main"]')?.parentElement
  if (!header) return null
  const cs = getComputedStyle(header)
  const pl = parseFloat(cs.paddingLeft)
  const inner = header.clientWidth - pl - parseFloat(cs.paddingRight)
  const width = Math.min(inner, NAV_MAX_WIDTH)
  return header.getBoundingClientRect().left + pl + (inner + width) / 2
}

/**
 * Desktop only: makes a left-aligned paragraph exactly as wide as its longest line, then pushes it so that
 * line ends where the main nav bar ends. Use with `justify-self-end` in a grid.
 * Re-measures on resize and once the web font has loaded, because line breaks change with both.
 */
export function useAlignToNavEnd(ref: RefObject<HTMLElement | null>) {
  useLayoutEffect(() => {
    const el = ref.current
    const parent = el?.parentElement
    if (!el || !parent) return
    const desktop = window.matchMedia('(min-width: 1024px)')

    const measure = () => {
      el.style.width = ''
      el.style.marginRight = ''
      if (!desktop.matches) return
      const range = document.createRange()
      range.selectNodeContents(el)
      const rects = Array.from(range.getClientRects())
      if (!rects.length) return
      const left = Math.min(...rects.map((r) => r.left))
      const right = Math.max(...rects.map((r) => r.right))
      el.style.width = `${Math.ceil(right - left) + 1}px`
      const navRight = floatingNavRight()
      if (navRight !== null) {
        const gap = navRight - parent.getBoundingClientRect().right
        if (gap > 0) el.style.marginRight = `${-gap}px`
      }
    }

    measure()
    document.fonts?.ready.then(measure)
    const ro = new ResizeObserver(measure)
    ro.observe(parent)
    desktop.addEventListener('change', measure)
    return () => {
      ro.disconnect()
      desktop.removeEventListener('change', measure)
    }
  }, [ref])
}
