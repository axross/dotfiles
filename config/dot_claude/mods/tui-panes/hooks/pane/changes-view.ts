import { cleanLine } from '../shared/clean'
import { shortenPath } from '../shared/path'
import { BLANK_ROW, framed, segmentsCells, type Row, type Segment } from '../shared/segments'
import { cellWidth, cut, wrapLines } from '../shared/text'
import { END_CAPS, endCapStyle, PALETTE, STATE_MARKS } from '../shared/theme'
import type { TuiPanesChanges, TuiPanesChecks, TuiPanesFile, TuiPanesPull } from '../../types'

export type ChangesView = {
  changes: TuiPanesChanges | null
  pulls: readonly TuiPanesPull[]
  width: number
  isDrawer: boolean
}

const EMPTY_TEXT = 'No changed files'
const UNREAD_TEXT = 'Changed files not read yet'
const OUTSIDE_TEXT = 'Not a Git repository'
const MARK_CELLS = 2
const GAP_CELLS = 2
const FRAME_CELLS = 4
const TITLE_LINES = 2
const CHECK_DOT = '•'

const STATE_LABELS: Record<TuiPanesPull['state'], { label: string; color: string }> = {
  draft: { label: 'Draft', color: PALETTE.muted },
  review: { label: 'In review', color: PALETTE.text },
  changes: { label: 'Changes requested', color: PALETTE.error },
  approved: { label: `${STATE_MARKS.done} Approved`, color: PALETTE.ok },
  merged: { label: 'Merged', color: PALETTE.muted },
  closed: { label: 'Closed', color: PALETTE.muted },
}

function chip(state: TuiPanesPull['state']): Segment[] {
  const { label, color } = STATE_LABELS[state]
  const cap = endCapStyle(PALETTE.pillFill)
  const ends = { color: cap.color, fill: cap.backgroundColor }
  return [
    { text: END_CAPS.left, ...ends },
    { text: label, color, fill: PALETTE.pillFill, bold: true },
    { text: END_CAPS.right, ...ends },
  ]
}

type Mark = { mark: string; color: string; frame: string }

/** the first that applies. */
export function pullMark(pull: TuiPanesPull): Mark {
  if (pull.state === 'merged') return { mark: STATE_MARKS.done, color: PALETTE.ok, frame: PALETTE.line }
  if (pull.state === 'closed') return { mark: STATE_MARKS.stopped, color: PALETTE.muted, frame: PALETTE.line }
  if (pull.checks.failed > 0 || pull.state === 'changes') {
    return { mark: STATE_MARKS.failed, color: PALETTE.error, frame: PALETTE.error }
  }
  if (pull.checks.running > 0) {
    return { mark: STATE_MARKS.running, color: PALETTE.warning, frame: PALETTE.warning }
  }
  if (pull.state === 'approved') return { mark: STATE_MARKS.done, color: PALETTE.ok, frame: PALETTE.line }
  return { mark: STATE_MARKS.pending, color: PALETTE.muted, frame: PALETTE.line }
}

function checkDots(pull: TuiPanesPull): Segment[] {
  const { failed, passed, running } = pull.checks
  const dots: Segment[] = []
  if (failed > 0) dots.push({ text: CHECK_DOT.repeat(failed), color: PALETTE.error })
  if (passed > 0) dots.push({ text: CHECK_DOT.repeat(passed), color: PALETTE.ok })
  if (running > 0) {
    dots.push({ spinner: running, color: PALETTE.warning, id: `checks:${pull.url}` })
  }
  return dots
}

function checkCount(checks: TuiPanesChecks): Segment {
  if (checks.failed > 0) return { text: `${checks.failed} failed`, color: PALETTE.error }
  const total = checks.passed + checks.running
  return { text: `${checks.passed}/${total}`, color: PALETTE.muted }
}

/** without checks there is no row. */
export function checksRow(pull: TuiPanesPull, width: number): Segment[] | null {
  const { failed, passed, running, name } = pull.checks
  const total = failed + passed + running
  if (total === 0) return null
  const count = checkCount(pull.checks)
  const countCells = segmentsCells([count])
  const hasDots = total + 1 + countCells <= width
  const segments: Segment[] = hasDots ? [...checkDots(pull), { text: ' ' }, count] : [count]
  const room = width - segmentsCells(segments) - GAP_CELLS
  if (hasDots && name !== undefined && room > 0) {
    segments.push({ text: '  ' }, { text: cut(cleanLine(name), room), color: PALETTE.muted })
  }
  return segments
}

function numberSegment(pull: TuiPanesPull): Segment {
  return { text: `#${pull.number}`, color: PALETTE.accent, href: pull.url, bold: true }
}

function settledRow(pull: TuiPanesPull, width: number): Row {
  const { mark, color } = pullMark(pull)
  const label = chip(pull.state)
  const number = numberSegment(pull)
  const room = width - MARK_CELLS - segmentsCells([number]) - segmentsCells(label) - GAP_CELLS - 1
  return {
    left: [
      { text: `${mark} `, color },
      number,
      { text: `  ${cut(cleanLine(pull.title), room)}`, color: PALETTE.muted },
    ],
    right: label,
    entry: pull.url,
  }
}

/** `gutter` stands under the mark, on every row but the first. */
function openRows(pull: TuiPanesPull, width: number, gutter: Segment): Row[] {
  const { mark, color } = pullMark(pull)
  const head: Row = {
    left: [{ text: `${mark} `, color }, numberSegment(pull)],
    right: chip(pull.state),
  }
  const title: Row[] = wrapLines(cleanLine(pull.title), width - MARK_CELLS, TITLE_LINES).map(line => ({
    left: [gutter, { text: line, color: PALETTE.text }],
  }))
  const checks = checksRow(pull, width - MARK_CELLS)
  const rows = [head, ...title, ...(checks === null ? [] : [{ left: [gutter, ...checks] }])]
  return rows.map(row => ({ ...row, entry: pull.url }))
}

function isSettled(pull: TuiPanesPull): boolean {
  return pull.state === 'merged' || pull.state === 'closed'
}

function pullRows(view: ChangesView): Row[] {
  return view.pulls.flatMap((pull, index) => {
    const separator: Row = view.isDrawer ? { left: [{ text: '│', color: PALETTE.line }] } : BLANK_ROW
    let rows: Row[]
    if (isSettled(pull)) rows = [settledRow(pull, view.width)]
    else if (view.isDrawer) {
      rows = openRows(pull, view.width, { text: '│ ', color: pullMark(pull).color })
    } else {
      rows = framed(openRows(pull, view.width - FRAME_CELLS, { text: '  ' }), view.width, pullMark(pull).frame)
    }
    return index === 0 ? rows : [separator, ...rows]
  })
}

const STATUS_COLORS: Record<TuiPanesFile['status'], string> = {
  M: PALETTE.warning,
  A: PALETTE.ok,
  D: PALETTE.error,
  R: PALETTE.accent,
  T: PALETTE.accent,
  U: PALETTE.error,
}

/** the cells of the added and removed columns, sized by the widest figure. */
type Columns = { added: number; removed: number }

function counts(file: TuiPanesFile, columns: Columns): Segment[] {
  const width = columns.added + 1 + columns.removed
  if (file.note !== undefined) {
    return [{ text: file.note.padStart(width), color: PALETTE.muted }]
  }
  const added = file.added ?? 0
  const removed = file.removed ?? 0
  return [
    {
      text: `+${added}`.padStart(columns.added),
      color: added > 0 ? PALETTE.ok : PALETTE.muted,
    },
    { text: ' ' },
    {
      text: `-${removed}`.padStart(columns.removed),
      color: removed > 0 ? PALETTE.error : PALETTE.muted,
    },
  ]
}

function fileRow(file: TuiPanesFile, width: number, columns: Columns): Row {
  const figures = counts(file, columns)
  const room = width - MARK_CELLS - segmentsCells(figures) - 1
  const path = shortenPath(cleanLine(file.path), room, '…/')
  const slash = path.lastIndexOf('/')
  const folder = path.slice(0, slash + 1)
  const left: Segment[] = [{ text: `${file.status} `, color: STATUS_COLORS[file.status] }]
  if (folder !== '') left.push({ text: folder, color: PALETTE.muted })
  left.push({ text: path.slice(slash + 1), color: PALETTE.text })
  return { left, right: figures, entry: file.path }
}

function heading(changes: TuiPanesChanges, width: number): Row {
  const label = `Files ${changes.total} `
  const added = ` +${changes.added}`
  const removed = ` -${changes.removed}`
  const rule = width - cellWidth(label) - cellWidth(added) - cellWidth(removed)
  return {
    left: [
      { text: label, color: PALETTE.muted, bold: true },
      { text: '─'.repeat(Math.max(0, rule)), color: PALETTE.line },
    ],
    right: [
      { text: added, color: PALETTE.ok, bold: true },
      { text: removed, color: PALETTE.error, bold: true },
    ],
  }
}

function fileRows(changes: TuiPanesChanges | null, width: number): Row[] {
  const empty = (text: string): Row[] => [{ left: [{ text, color: PALETTE.muted }] }]
  if (changes === null) return empty(UNREAD_TEXT)
  if (changes.repo === 'outside') return empty(OUTSIDE_TEXT)
  if (changes.files.length === 0) return empty(EMPTY_TEXT)
  const columns: Columns = {
    added: Math.max(...changes.files.map(file => `+${file.added ?? 0}`.length)),
    removed: Math.max(...changes.files.map(file => `-${file.removed ?? 0}`.length)),
  }
  return [heading(changes, width), ...changes.files.map(file => fileRow(file, width, columns))]
}

export function changesRows(view: ChangesView): Row[] {
  const pulls = pullRows(view)
  const files = fileRows(view.changes, view.width)
  return pulls.length === 0 ? files : [...pulls, BLANK_ROW, ...files]
}
