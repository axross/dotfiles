/** fullscreen windows this wide or wider dock the pane beside the transcript. */
export const DOCK_COLUMNS = 110
/** from this width claude code places the pane unasked. */
export const AUTO_COLUMNS = 144

const WIDTH_SHARE = 0.35
const NARROWEST_PANEL = 42
const WIDEST_PANEL = 56
const DRAWER_SHARE = 0.5

export type PaneWindow = { columns: number; rows: number; isFullscreen: boolean }

export function panelColumns(columns: number): number {
  const wanted = Math.floor(columns * WIDTH_SHARE)
  return Math.min(WIDEST_PANEL, Math.max(NARROWEST_PANEL, wanted))
}

/** the drawer's body: at most half the window. */
export function drawerRows(rows: number): number {
  return Math.max(4, Math.floor(rows * DRAWER_SHARE) - 2)
}

export function isDocked(window: PaneWindow): boolean {
  return window.isFullscreen && window.columns >= DOCK_COLUMNS
}

export type Situation = {
  window: PaneWindow
  /** absent at the first sight of the window, which is the session's start. */
  before?: PaneWindow
  isDrawn: boolean
  /** closed by the person in this session. */
  isClosed: boolean
  /** the person's last open or close on this machine was a close. */
  isStoredClosed: boolean
}

/**
 * what the mod does on its own as the window changes: `ask` for the panel,
 * `close` it, ask again at the new width to `resize` it, or nothing.
 */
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
