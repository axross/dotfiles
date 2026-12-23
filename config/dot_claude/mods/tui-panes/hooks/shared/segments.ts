import { cellWidth } from './text'

/** what a drawing is made of, kept as data so that fitting is plain logic. */
export type TextSegment = {
  text: string
  color?: string
  fill?: string
  bold?: boolean
  href?: string
}

export type PressSegment = {
  action: string
  parts: readonly TextSegment[]
}

export type SpinnerSegment = { spinner: number; color: string; id: string }

export type Segment = TextSegment | PressSegment | SpinnerSegment

export type Row = {
  left: readonly Segment[]
  right?: readonly Segment[]
  fill?: string
  entry?: string
  isFocus?: boolean
}

const BORDER_CELLS = 2

export const FRAME_CELLS = 4
export const MARK_CELLS = 2
export const GAP_CELLS = 2

export const BLANK_ROW: Row = { left: [] }

export function segmentCells(segment: Segment): number {
  if ('parts' in segment) return segmentsCells(segment.parts)
  if ('spinner' in segment) return segment.spinner
  return cellWidth(segment.text)
}

export function segmentsCells(segments: readonly Segment[]): number {
  return segments.reduce((sum, segment) => sum + segmentCells(segment), 0)
}

export function rowCells(row: Row): number {
  return segmentsCells(row.left) + segmentsCells(row.right ?? [])
}

export function rowText(row: Row): string {
  const words = (segment: Segment): string => {
    if ('parts' in segment) return segment.parts.map(part => part.text).join('')
    return 'spinner' in segment ? '*'.repeat(segment.spinner) : segment.text
  }
  const left = row.left.map(words).join('')
  const right = (row.right ?? []).map(words).join('')
  return right === '' ? left : `${left} | ${right}`
}

export function framed(rows: readonly Row[], width: number, color: string): Row[] {
  const edge = (left: string, right: string, from: Row | undefined): Row => ({
    left: [{ text: `${left}${'─'.repeat(Math.max(0, width - BORDER_CELLS))}${right}`, color }],
    entry: from?.entry,
    isFocus: from?.isFocus,
  })
  return [
    edge('╭', '╮', rows[0]),
    ...rows.map(row => ({
      ...row,
      left: [{ text: '│ ', color }, ...row.left],
      right: [...(row.right ?? []), { text: ' │', color }],
    })),
    edge('╰', '╯', rows[rows.length - 1]),
  ]
}
