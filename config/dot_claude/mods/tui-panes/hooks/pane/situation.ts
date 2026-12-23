export const DOCK_COLUMNS = 110
/** from this width Claude Code places the pane unasked. */
export const AUTO_COLUMNS = 144

const WIDTH_SHARE = 0.35
const NARROWEST_PANEL = 42
const WIDEST_PANEL = 56
const DRAWER_SHARE = 0.5
const FEWEST_DRAWER_ROWS = 4
const DRAWER_FRAME_ROWS = 2

export type PaneWindow = { columns: number; rows: number; isFullscreen: boolean }

export const UNSEEN_WINDOW: PaneWindow = { columns: 80, rows: 24, isFullscreen: false }

export function panelColumns(columns: number): number {
  const wanted = Math.floor(columns * WIDTH_SHARE)
  return Math.min(WIDEST_PANEL, Math.max(NARROWEST_PANEL, wanted))
}

export function drawerRows(rows: number): number {
  return Math.max(FEWEST_DRAWER_ROWS, Math.floor(rows * DRAWER_SHARE) - DRAWER_FRAME_ROWS)
}

export function isDocked(window: PaneWindow): boolean {
  return window.isFullscreen && window.columns >= DOCK_COLUMNS
}

export type Situation = {
  window: PaneWindow
  before?: PaneWindow
  isDrawn: boolean
  isClosed: boolean
  isStoredClosed: boolean
}

export function paneMove(situation: Situation): 'ask' | 'close' | 'resize' | null {
  const { window, before, isDrawn, isClosed, isStoredClosed } = situation
  const wasDocked = before !== undefined && isDocked(before)
  if (isDrawn) {
    if (window.isFullscreen && wasDocked && window.columns < DOCK_COLUMNS) return 'close'
    const isNewWidth = before !== undefined && before.columns !== window.columns
    return isNewWidth && isDocked(window) ? 'resize' : null
  }
  const hasGrown =
    before === undefined ||
    !isDocked(before) ||
    (before.columns < AUTO_COLUMNS && window.columns >= AUTO_COLUMNS)
  if (!isDocked(window) || !hasGrown || isClosed) return null
  return window.columns >= AUTO_COLUMNS || !isStoredClosed ? 'ask' : null
}
