import { cleanLine } from '../shared/clean'
import { elapsed } from '../shared/format'
import { framed, BLANK_ROW, type Row, type Segment } from '../shared/segments'
import { cellWidth, cut } from '../shared/text'
import { PALETTE, STATE_MARKS } from '../shared/theme'
import type { TuiPanesIssue, TuiPanesTask } from '../../types'

export type TasksView = {
  tasks: readonly TuiPanesTask[]
  issue: TuiPanesIssue | null
  isEarlierOpen: boolean
  now: number
  width: number
  isDrawer: boolean
}

const EMPTY_TEXT = 'No tasks in this session'
const MARK_CELLS = 2
const GAP_CELLS = 2
const FRAME_CELLS = 4

function issueRows(issue: TuiPanesIssue | null, width: number): Row[] {
  if (issue === null) return []
  const href = issue.url
  const number = `#${issue.number}`
  const left: Segment[] = [{ text: number, color: PALETTE.accent, href, bold: true }]
  const title = cut(cleanLine(issue.title ?? ''), width - cellWidth(number) - GAP_CELLS)
  if (title !== '') left.push({ text: '  ' }, { text: title, color: PALETTE.muted, href })
  return [{ left }, BLANK_ROW]
}

function duration(task: TuiPanesTask, now: number): string | undefined {
  if (task.startedAt === undefined) return undefined
  if (task.status === 'in_progress') return elapsed(now - task.startedAt)
  return task.finishedAt === undefined ? undefined : elapsed(task.finishedAt - task.startedAt)
}

function lineRow(
  mark: Segment,
  title: string,
  time: string | undefined,
  width: number,
  color: string,
  bold?: boolean,
): Row {
  const timeCells = time === undefined ? 0 : cellWidth(time) + GAP_CELLS
  const text = cut(cleanLine(title), width - MARK_CELLS - timeCells)
  return {
    left: [mark, { text, color, bold }],
    right: time === undefined ? [] : [{ text: time, color: bold ? PALETTE.text : PALETTE.muted }],
  }
}

function markOf(state: 'done' | 'pending' | 'running'): Segment {
  const color = state === 'done' ? PALETTE.ok : state === 'running' ? PALETTE.warning : PALETTE.muted
  return { text: `${STATE_MARKS[state]} `, color }
}

function runningRows(task: TuiPanesTask, view: TasksView): Row[] {
  const width = view.isDrawer ? view.width : view.width - FRAME_CELLS
  const activity = cleanLine(task.activeForm ?? '')
  const rows: Row[] = [
    lineRow(markOf('running'), task.subject, duration(task, view.now), width, PALETTE.text, true),
  ]
  if (activity !== '') {
    rows.push({
      left: [{ text: `  ${cut(activity, width - MARK_CELLS)}`, color: PALETTE.muted }],
    })
  }
  const marked = rows.map(row => ({ ...row, entry: task.id, isFocus: true }))
  return view.isDrawer
    ? marked.map(row => ({ ...row, fill: PALETTE.pillFill }))
    : framed(marked, view.width, PALETTE.warning)
}

function taskRows(task: TuiPanesTask, view: TasksView): Row[] {
  if (task.status === 'in_progress') return runningRows(task, view)
  const isDone = task.status === 'completed'
  const row = lineRow(
    markOf(isDone ? 'done' : 'pending'),
    task.subject,
    isDone ? duration(task, view.now) : undefined,
    view.width,
    isDone ? PALETTE.muted : PALETTE.text,
  )
  return [{ ...row, entry: task.id }]
}

function toggleRow(earlier: readonly TuiPanesTask[], view: TasksView): Row {
  const total = earlier.reduce((sum, task) => {
    const spent = (task.finishedAt ?? 0) - (task.startedAt ?? task.finishedAt ?? 0)
    return sum + spent
  }, 0)
  const arrow = view.isEarlierOpen ? '▾' : '▸'
  const time = total > 0 ? elapsed(total) : ''
  const label = `${arrow} ${earlier.length} earlier`
  return {
    left: [{ action: 'earlier', parts: [{ text: label, color: PALETTE.accent }] }],
    right: time === '' ? [] : [{ text: time, color: PALETTE.muted }],
  }
}

/** solid under what is done, dashed under what is not. */
function connector(isAfterDone: boolean): Row {
  return {
    left: [
      isAfterDone
        ? { text: '│', color: PALETTE.ok }
        : { text: '┆', color: PALETTE.line },
    ],
  }
}

export function tasksRows(view: TasksView): Row[] {
  const head = issueRows(view.issue, view.width)
  if (view.tasks.length === 0) {
    return [...head, { left: [{ text: EMPTY_TEXT, color: PALETTE.muted }] }]
  }
  const done = view.tasks
    .filter(task => task.status === 'completed')
    .sort((a, b) => (a.finishedAt ?? 0) - (b.finishedAt ?? 0))
  const earlier = done.slice(0, -1)
  const shown = [
    ...(view.isEarlierOpen ? done : done.slice(-1)),
    ...view.tasks.filter(task => task.status === 'in_progress'),
    ...view.tasks.filter(task => task.status === 'pending'),
  ]
  const blocks = shown.map(task => ({ isDone: task.status === 'completed', rows: taskRows(task, view) }))
  if (earlier.length > 0) blocks.unshift({ isDone: true, rows: [toggleRow(earlier, view)] })
  return [
    ...head,
    ...blocks.flatMap((block, index) =>
      index === 0 ? block.rows : [connector(blocks[index - 1]!.isDone), ...block.rows],
    ),
  ]
}
