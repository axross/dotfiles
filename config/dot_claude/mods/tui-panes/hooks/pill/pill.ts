import { counted } from '../shared/format'
import { cellWidth } from '../shared/text'
import { PALETTE, STATE_MARKS } from '../shared/theme'
import type { TuiPanesAgent, TuiPanesTask } from '../../types'

export type Pill = {
  mark?: { text: string; color: string }
  tasks?: string
  agents?: string
}

/** the first that applies: waiting, failed, running, pending, done. */
function pillMark(
  tasks: readonly TuiPanesTask[],
  agents: readonly TuiPanesAgent[],
  failureClearedAt: number,
): Pill['mark'] {
  const isTask = (status: TuiPanesTask['status']) => tasks.some(task => task.status === status)
  const isAgent = (status: TuiPanesAgent['status']) => agents.some(agent => agent.status === status)
  if (isAgent('waiting')) return { text: STATE_MARKS.waiting, color: PALETTE.warning }
  const hasNewFailure = agents.some(
    agent => agent.status === 'failed' && (agent.endedAt ?? 0) > failureClearedAt,
  )
  if (hasNewFailure) return { text: STATE_MARKS.failed, color: PALETTE.error }
  if (isTask('in_progress') || isAgent('running')) {
    return { text: STATE_MARKS.running, color: PALETTE.warning }
  }
  if (isTask('pending') || isAgent('pending')) {
    return { text: STATE_MARKS.pending, color: PALETTE.muted }
  }
  if (isTask('completed') || isAgent('completed')) {
    return { text: STATE_MARKS.done, color: PALETTE.ok }
  }
  return undefined
}

export function pillOf(
  tasks: readonly TuiPanesTask[],
  agents: readonly TuiPanesAgent[],
  failureClearedAt: number,
): Pill {
  const done = tasks.filter(task => task.status === 'completed').length
  const busy = agents.filter(agent => agent.status === 'running' || agent.status === 'waiting').length
  return {
    mark: pillMark(tasks, agents, failureClearedAt),
    ...(tasks.length > 0 && { tasks: `${done}/${tasks.length}` }),
    ...(busy > 0 && { agents: counted(busy, 'agent') }),
  }
}

export const OPEN_MARK = '▴'
const CAP_CELLS = 2
const SEPARATOR = ' · '

/** the words between the pill's caps, after its mark. */
export function pillWords(pill: Pill): string {
  const counts = [pill.tasks, pill.agents].filter(Boolean).join(SEPARATOR)
  return counts === '' ? 'Panel' : counts
}

function pillCells(pill: Pill): number {
  const mark = pill.mark === undefined ? 0 : cellWidth(pill.mark.text) + 1
  return CAP_CELLS + mark + cellWidth(pillWords(pill)) + 1 + cellWidth(OPEN_MARK)
}

/**
 * claude code's count of background work, read from the line it hands the hook.
 * `← 1 agent` on that line counts other sessions, not work of this one.
 */
export function backgroundCount(hint: string): string | undefined {
  const counts = hint
    .split(SEPARATOR)
    .map(part => /^(\d+ [a-z]+(?: [a-z]+)*(?:, \d+ [a-z]+(?: [a-z]+)*)*)(?: ↓)?$/i.exec(part.trim())?.[1])
  return counts.find(count => count !== undefined)
}

export type HintLine = { background?: string; pill: Pill }

function lineCells(line: HintLine): number {
  const before = line.background === undefined ? 0 : cellWidth(line.background) + cellWidth(SEPARATOR)
  return before + pillCells(line.pill)
}

/**
 * the background text shortens, then the agent count goes, then the background
 * count, then the task count.
 */
export function fitHint(pill: Pill, count: string | undefined, room: number): HintLine {
  const long = count === undefined ? undefined : `${count} · ↓ to manage`
  const short = count === undefined ? undefined : `${count} ↓`
  const { agents: _agents, ...withoutAgents } = pill
  const { tasks: _tasks, ...bare } = withoutAgents
  const forms: HintLine[] = [
    { background: long, pill },
    { background: short, pill },
    { background: short, pill: withoutAgents },
    { pill: withoutAgents },
  ]
  return forms.find(form => lineCells(form) <= room) ?? { pill: bare }
}

// the cells claude code's mode label takes, by the mode's settings name.
const MODE_CELLS: Record<string, number> = {
  default: 16,
  acceptEdits: 18,
  plan: 14,
  auto: 15,
  dontAsk: 16,
  bypassPermissions: 24,
}
const WIDEST_MODE_CELLS = 24
/** the line's indent on both sides, and the separator after the mode. */
const LINE_OVERHEAD_CELLS = 7

export function hintRoom(columns: number, mode: string | undefined): number {
  const modeCells = MODE_CELLS[mode ?? 'default'] ?? WIDEST_MODE_CELLS
  return columns - modeCells - LINE_OVERHEAD_CELLS
}
