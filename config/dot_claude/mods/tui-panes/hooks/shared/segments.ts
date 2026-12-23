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
  /** what a press asks for, and the button's key. */
  action: string
  parts: readonly TextSegment[]
}

export type SpinnerSegment = { spinner: number; color: string; id: string }

export type Segment = TextSegment | PressSegment | SpinnerSegment

/** one terminal line. */
export type Row = {
  left: readonly Segment[]
  right?: readonly Segment[]
  fill?: string
  /** the list entry the row belongs to. */
  entry?: string
  /** true on the rows a list keeps in view. */
  isFocus?: boolean
}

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

/** a rounded frame around `rows`, which fit `width` less four cells. */
export function framed(rows: readonly Row[], width: number, color: string): Row[] {
  const edge = (left: string, right: string, from: Row | undefined): Row => ({
    left: [{ text: `${left}${'─'.repeat(Math.max(0, width - 2))}${right}`, color }],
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
