import { cleanLine } from '../shared/clean'
import { compactNumber, elapsed, modelFamily } from '../shared/format'
import { BLANK_ROW, framed, type Row, type Segment } from '../shared/segments'
import { cellWidth, cut, padEnd } from '../shared/text'
import { PALETTE, STATE_MARKS } from '../shared/theme'
import type { TuiPanesAgent, TuiPanesAgentStatus } from '../../types'

export type AgentsView = {
  agents: readonly TuiPanesAgent[]
  now: number
  width: number
  isDrawer: boolean
}

const EMPTY_TEXT = 'No agents in this session'
const MARK_CELLS = 2
const GAP_CELLS = 2
const FRAME_CELLS = 4
const TYPE_CELLS = 12
const INDENT: Segment = { text: '  ' }
const ACTIVE: readonly TuiPanesAgentStatus[] = ['running', 'waiting', 'pending', 'idle']

export function isActiveAgent(agent: TuiPanesAgent): boolean {
  return ACTIVE.includes(agent.status)
}

/** active ones first, then the rest, each newest first. */
export function orderedAgents(agents: readonly TuiPanesAgent[]): TuiPanesAgent[] {
  const newest = [...agents].sort((a, b) => b.startedAt - a.startedAt)
  return [...newest.filter(isActiveAgent), ...newest.filter(agent => !isActiveAgent(agent))]
}

const STATUS_MARKS: Record<TuiPanesAgentStatus, { mark: string; color: string }> = {
  pending: { mark: STATE_MARKS.pending, color: PALETTE.muted },
  running: { mark: STATE_MARKS.running, color: PALETTE.warning },
  waiting: { mark: STATE_MARKS.waiting, color: PALETTE.warning },
  idle: { mark: STATE_MARKS.idle, color: PALETTE.muted },
  completed: { mark: STATE_MARKS.done, color: PALETTE.ok },
  failed: { mark: STATE_MARKS.failed, color: PALETTE.error },
  stopped: { mark: STATE_MARKS.stopped, color: PALETTE.muted },
}

/** running and done are told by their marks alone. */
function stateWord(status: TuiPanesAgentStatus): string {
  return status === 'running' || status === 'completed' ? '' : status
}

function frameColor(status: TuiPanesAgentStatus): string {
  if (status === 'running' || status === 'waiting') return PALETTE.warning
  return PALETTE.line
}

function time(agent: TuiPanesAgent, now: number): string {
  return elapsed((agent.endedAt ?? now) - agent.startedAt)
}

function split(left: string, right: string, width: number): [string, string] {
  const rightCells = right === '' ? 0 : cellWidth(right) + GAP_CELLS
  return [cut(left, width - rightCells), right]
}

/** `gutter` stands under the mark, on the second and third row. */
function activeRows(agent: TuiPanesAgent, now: number, width: number, gutter = INDENT): Row[] {
  const { mark, color } = STATUS_MARKS[agent.status]
  const spent = time(agent, now)
  const room = width - MARK_CELLS - cellWidth(spent) - GAP_CELLS
  const type = cut(cleanLine(agent.type), room)
  const word = stateWord(agent.status)
  const note = word || (agent.model === undefined ? '' : modelFamily(agent.model))
  const tail = cut(cleanLine(note), room - cellWidth(type) - GAP_CELLS)
  const name: Segment[] = [
    { text: `${mark} `, color },
    { text: type, color: PALETTE.text, bold: true },
  ]
  if (tail !== '') name.push({ text: `  ${tail}`, color: word === '' ? PALETTE.muted : color })

  const activity = cleanLine(agent.summary ?? agent.activity ?? '')
  const tokens = agent.tokens ? compactNumber(agent.tokens) : ''
  const [doing] = split(activity, tokens, width - MARK_CELLS)
  return [
    { left: name, right: [{ text: spent, color: PALETTE.text }] },
    { left: [gutter, { text: cut(cleanLine(agent.description), width - MARK_CELLS), color: PALETTE.text }] },
    {
      left: [gutter, { text: doing, color: agent.status === 'waiting' ? PALETTE.warning : PALETTE.muted }],
      right: [{ text: tokens, color: PALETTE.muted }],
    },
  ].map(row => ({ ...row, entry: agent.id }))
}

function finishedRow(agent: TuiPanesAgent, now: number, width: number, typeCells: number): Row {
  const { mark, color } = STATUS_MARKS[agent.status]
  const spent = time(agent, now)
  const word = stateWord(agent.status)
  const tail: Segment[] = [{ text: spent, color: PALETTE.muted }]
  if (word !== '') tail.unshift({ text: `${word}  `, color: agent.status === 'failed' ? color : PALETTE.muted })
  const type = padEnd(cut(cleanLine(agent.type), typeCells), typeCells)
  const tailCells = cellWidth(spent) + (word === '' ? 0 : cellWidth(word) + GAP_CELLS)
  const room = width - MARK_CELLS - typeCells - GAP_CELLS - tailCells - 1
  const description = cut(cleanLine(agent.description), room)
  return {
    left: [
      { text: `${mark} `, color },
      { text: type, color: PALETTE.muted },
      { text: `  ${description}`, color: PALETTE.muted },
    ],
    right: tail,
    entry: agent.id,
  }
}

function typeColumn(agents: readonly TuiPanesAgent[]): number {
  return Math.min(TYPE_CELLS, Math.max(0, ...agents.map(agent => cellWidth(cleanLine(agent.type)))))
}

function focused(rows: Row[]): Row[] {
  return rows.map(row => ({ ...row, isFocus: true }))
}

/** the drawer joins every agent with a vertical line. */
function joinedRows(agents: readonly TuiPanesAgent[], view: AgentsView): Row[] {
  const typeCells = typeColumn(agents.filter(agent => !isActiveAgent(agent)))
  return agents.flatMap((agent, index) => {
    const rows = isActiveAgent(agent)
      ? activeRows(agent, view.now, view.width, { text: '│ ', color: STATUS_MARKS[agent.status].color })
      : [finishedRow(agent, view.now, view.width, typeCells)]
    const marked = index === 0 && isActiveAgent(agent) ? focused(rows) : rows
    return index === 0 ? marked : [{ left: [{ text: '│', color: PALETTE.line }] }, ...marked]
  })
}

function cardRows(agents: readonly TuiPanesAgent[], view: AgentsView): Row[] {
  const active = agents.filter(isActiveAgent)
  const finished = agents.filter(agent => !isActiveAgent(agent))
  const cards = active.flatMap((agent, index) => {
    const rows = activeRows(agent, view.now, view.width - FRAME_CELLS)
    const card = framed(index === 0 ? focused(rows) : rows, view.width, frameColor(agent.status))
    return index === 0 ? card : [BLANK_ROW, ...card]
  })
  if (finished.length === 0) return cards
  const heading = `Finished ${finished.length} `
  const typeCells = typeColumn(finished)
  return [
    ...cards,
    ...(cards.length === 0 ? [] : [BLANK_ROW]),
    {
      left: [
        { text: heading, color: PALETTE.muted, bold: true },
        { text: '─'.repeat(Math.max(0, view.width - cellWidth(heading))), color: PALETTE.line },
      ],
    },
    ...finished.map(agent => finishedRow(agent, view.now, view.width, typeCells)),
  ]
}

export function agentsRows(view: AgentsView): Row[] {
  if (view.agents.length === 0) return [{ left: [{ text: EMPTY_TEXT, color: PALETTE.muted }] }]
  const ordered = orderedAgents(view.agents)
  return view.isDrawer ? joinedRows(ordered, view) : cardRows(ordered, view)
}
