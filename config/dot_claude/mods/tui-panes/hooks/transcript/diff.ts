import { clean } from '../shared/clean'

type DiffSign = ' ' | '+' | '-'
export type DiffRow = { sign: DiffSign; lineNumber: number; text: string }

export const DIFF_LINE_LIMIT = 20

type Hunk = { oldStart: number; newStart: number; lines: readonly unknown[] }

function isHunk(value: unknown): value is Hunk {
  const hunk = value as Partial<Hunk> | null
  return (
    typeof hunk?.oldStart === 'number' &&
    typeof hunk.newStart === 'number' &&
    Array.isArray(hunk.lines)
  )
}

function hunkRows(hunk: Hunk): DiffRow[] {
  const rows: DiffRow[] = []
  let oldLine = hunk.oldStart
  let newLine = hunk.newStart
  for (const line of hunk.lines) {
    if (typeof line !== 'string') continue
    const sign = line.charAt(0)
    // anything else is git's "no newline at end of file" marker.
    if (sign !== ' ' && sign !== '+' && sign !== '-') continue
    rows.push({
      sign,
      lineNumber: sign === '-' ? oldLine : newLine,
      text: clean(line.slice(1)).trimEnd(),
    })
    if (sign !== '+') oldLine += 1
    if (sign !== '-') newLine += 1
  }
  return rows
}

/** the rows of a tool result's `structuredPatch`; none for any other shape. */
export function diffRows(structuredPatch: unknown): DiffRow[] {
  if (!Array.isArray(structuredPatch)) return []
  return structuredPatch.filter(isHunk).flatMap(hunkRows)
}

export function changeCounts(rows: readonly DiffRow[]): { added: number; removed: number } {
  return {
    added: rows.filter(row => row.sign === '+').length,
    removed: rows.filter(row => row.sign === '-').length,
  }
}
