import type { Tool } from './PlotMap'

/** One-line help for the active tool, shown in the panel */
export const HINTS: Record<Tool, string> = {
  polygon: 'Click each corner. Click the first corner or press Enter to finish.',
  rectangle: 'Click one corner, then the opposite corner.',
  circle: 'Click the centre, then click again to set the size.',
  freehand: 'Click, trace around your plot, then click again to finish.',
  text: 'Click the map to add a note. Click a note to remove it.',
  edit: 'Drag a corner to move it, or the middle of an edge to add one. Drag inside to move the plot.',
}

/** The same help for a finger: taps, and no Enter key */
export const TOUCH_HINTS: Record<Tool, string> = {
  polygon: 'Tap each corner of your plot. Tap the first corner again to finish.',
  rectangle: 'Tap one corner, then the opposite corner.',
  circle: 'Tap the centre, then tap again to set the size.',
  freehand: 'Tap, trace around your plot, then tap again to finish.',
  text: 'Tap the map to add a note. Tap a note to remove it.',
  edit: 'Drag a corner to move it, or the middle of an edge to add one. Drag inside to move the plot.',
}
