import { clean } from '../shared/clean'

type DiffSign = ' ' | '+' | '-'
export type DiffRow = { sign: DiffSign; lineNumber: number; text: string }

export const DIFF_LINE_LIMIT = 20

type Hunk = { oldStart: number; newStart: number; lines: readonly unknown[] }

/** a hunk whose lines are cleaned, each behind its sign. */
export type CleanHunk = { oldStart: number; newStart: number; lines: readonly string[] }

function isHunk(value: unknown): value is Hunk {
  const hunk = value as Partial<Hunk> | null
  return (
    typeof hunk?.oldStart === 'number' &&
    typeof hunk.newStart === 'number' &&
    Array.isArray(hunk.lines)
  )
}

function signedLines(lines: readonly unknown[]): Array<{ sign: DiffSign; text: string }> {
  return lines.flatMap(line => {
    if (typeof line !== 'string') return []
    const sign = line.charAt(0)
    // anything else is Git's "no newline at end of file" marker.
    if (sign !== ' ' && sign !== '+' && sign !== '-') return []
    return [{ sign, text: clean(line.slice(1)).trimEnd() }]
  })
}

function hunkRows(hunk: Hunk): DiffRow[] {
  let oldLine = hunk.oldStart
  let newLine = hunk.newStart
  return signedLines(hunk.lines).map(({ sign, text }) => {
    const row = { sign, lineNumber: sign === '-' ? oldLine : newLine, text }
    if (sign !== '+') oldLine += 1
    if (sign !== '-') newLine += 1
    return row
  })
}

export function diffRows(structuredPatch: unknown): DiffRow[] {
  if (!Array.isArray(structuredPatch)) return []
  return structuredPatch.filter(isHunk).flatMap(hunkRows)
}

export function patchHunks(structuredPatch: unknown): CleanHunk[] {
  if (!Array.isArray(structuredPatch)) return []
  return structuredPatch.filter(isHunk).flatMap(({ oldStart, newStart, lines }) => {
    const cleaned = signedLines(lines).map(({ sign, text }) => sign + text)
    return cleaned.length === 0 ? [] : [{ oldStart, newStart, lines: cleaned }]
  })
}

/** the header of a unified-diff hunk, counted from the lines it holds. */
export function hunkHeader({ oldStart, newStart, lines }: CleanHunk): string {
  const oldLines = lines.filter(line => !line.startsWith('+')).length
  const newLines = lines.filter(line => !line.startsWith('-')).length
  return `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`
}

export function changeCounts(rows: readonly DiffRow[]): { added: number; removed: number } {
  return {
    added: rows.filter(row => row.sign === '+').length,
    removed: rows.filter(row => row.sign === '-').length,
  }
}
