import { PALETTE } from './theme'
import type { TextSegment } from './segments'

const GAUGE_CELL = '─'

/** a thin line of `cells`, `share` of it in `color`; 0 to 1. */
export function gauge(share: number, cells: number, color: string): TextSegment[] {
  const filled = Math.round(Math.min(1, Math.max(0, share)) * cells)
  return [
    { text: GAUGE_CELL.repeat(filled), color },
    { text: GAUGE_CELL.repeat(cells - filled), color: PALETTE.gaugeTrack },
  ].filter(part => part.text !== '')
}
