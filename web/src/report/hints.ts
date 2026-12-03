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
