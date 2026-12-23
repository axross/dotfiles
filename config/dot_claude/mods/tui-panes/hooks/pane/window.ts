import { PALETTE } from '../shared/theme'
import type { Row } from '../shared/segments'

const MORE_ROWS = 1

export type Window = {
  rows: readonly Row[]
  offset: number
  maxOffset: number
}

function followOffset(rows: readonly Row[], height: number): number {
  const first = rows.findIndex(row => row.isFocus)
  if (first < 0) return 0
  let last = first
  while (rows[last + 1]?.isFocus && rows[last + 1]?.entry === rows[first]?.entry) last += 1
  return Math.max(0, Math.min(first, last + 1 + MORE_ROWS - height))
}

function hiddenCount(rows: readonly Row[], end: number): number {
  const hidden = rows.slice(end)
  const entries = new Set(hidden.flatMap(row => (row.entry === undefined ? [] : [row.entry])))
  return entries.size > 0 ? entries.size : hidden.length
}

export function listWindow(rows: readonly Row[], height: number, offset?: number): Window {
  const maxOffset = Math.max(0, rows.length - height)
  const start = Math.min(maxOffset, Math.max(0, offset ?? followOffset(rows, height)))
  if (rows.length - start <= height) return { rows: rows.slice(start), offset: start, maxOffset }
  const end = start + Math.max(0, height - MORE_ROWS)
  const more: Row = {
    left: [{ text: `+${hiddenCount(rows, end)} more`, color: PALETTE.muted }],
  }
  return { rows: [...rows.slice(start, end), more], offset: start, maxOffset }
}
