import { PALETTE } from '../shared/theme'
import type { Row } from '../shared/segments'

/** the part of a list that the pane shows under its tabs. */
export type Window = {
  rows: readonly Row[]
  offset: number
  maxOffset: number
}

/** the lowest offset that keeps the first focused entry in view above the last row. */
function followOffset(rows: readonly Row[], height: number): number {
  const first = rows.findIndex(row => row.isFocus)
  if (first < 0) return 0
  let last = first
  while (rows[last + 1]?.isFocus && rows[last + 1]?.entry === rows[first]?.entry) last += 1
  return Math.max(0, Math.min(first, last - height + 2))
}

/** entries with a row from `end` on; rows of no entry count where there are none. */
function hiddenCount(rows: readonly Row[], end: number): number {
  const hidden = rows.slice(end)
  const entries = new Set(hidden.flatMap(row => (row.entry === undefined ? [] : [row.entry])))
  return entries.size > 0 ? entries.size : hidden.length
}

/** `offset` is the person's; left out, the list follows its focused rows. */
export function listWindow(rows: readonly Row[], height: number, offset?: number): Window {
  const maxOffset = Math.max(0, rows.length - height)
  const start = Math.min(maxOffset, Math.max(0, offset ?? followOffset(rows, height)))
  if (rows.length - start <= height) return { rows: rows.slice(start), offset: start, maxOffset }
  const end = start + Math.max(0, height - 1)
  const more: Row = {
    left: [{ text: `+${hiddenCount(rows, end)} more`, color: PALETTE.muted }],
  }
  return { rows: [...rows.slice(start, end), more], offset: start, maxOffset }
}
