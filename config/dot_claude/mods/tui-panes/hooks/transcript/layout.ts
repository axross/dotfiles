import { shortenPath } from '../shared/path'
import { cellWidth, cut } from '../shared/text'
import type { Card, Outcome, Target } from './tool-card'

const MARK_CELLS = 2
export const KIND_CELLS = 7
export const GAP_CELLS = 2
/** the most cells a long outcome must leave to the target. */
const TARGET_FLOOR_CELLS = 8
const SECOND_LINE_INDENT_CELLS = 2

export type CardLayout = {
  target: string
  /** null when the outcome stands on the second line. */
  outcome: Outcome | null
  toggle: string | null
  secondLine: string | null
}

function outcomeText(outcome: Outcome): string {
  return outcome.type === 'text' ? outcome.text : `+${outcome.added} -${outcome.removed}`
}

function targetText(target: Target): string {
  return target.head + target.path
}

function fitTarget(target: Target, cells: number): string {
  const pathCells = cells - cellWidth(target.head)
  if (target.path === '' || pathCells <= 0) return cut(targetText(target), cells)
  return target.head + shortenPath(target.path, pathCells)
}

/** true when dropping leading folders alone makes the target fit, its end kept. */
function fitsByFolders(target: Target, cells: number): boolean {
  const name = target.path.slice(Math.max(target.path.lastIndexOf('/'), target.path.lastIndexOf('\\')) + 1)
  return cellWidth(target.head + name) <= cells
}

function failedLayout(card: Card, available: number, inner: number): CardLayout {
  const outcome = outcomeText(card.outcome)
  const isOneLine =
    cellWidth(targetText(card.target)) + GAP_CELLS + cellWidth(outcome) <= available
  return {
    target: fitTarget(card.target, available),
    outcome: isOneLine ? card.outcome : null,
    toggle: null,
    secondLine: isOneLine ? null : cut(outcome, inner - SECOND_LINE_INDENT_CELLS),
  }
}

/** how a card's one line shares `inner` cells between its parts. */
export function cardLayout(card: Card, inner: number, isDiffOpen: boolean): CardLayout {
  const available = inner - MARK_CELLS - KIND_CELLS
  if (card.state === 'failed') return failedLayout(card, available, inner)

  const arrow = isDiffOpen ? '▾' : '▸'
  const hasDiff = card.diff.length > 0
  const targetFloor = Math.min(TARGET_FLOOR_CELLS, cellWidth(targetText(card.target)))
  const longOutcomeCells = available - GAP_CELLS - targetFloor
  const outcome: Outcome =
    card.outcome.type === 'text'
      ? { type: 'text', text: cut(card.outcome.text, longOutcomeCells) }
      : card.outcome
  const room = (toggle: string | null) =>
    available -
    GAP_CELLS -
    cellWidth(outcomeText(outcome)) -
    (toggle === null ? 0 : GAP_CELLS + cellWidth(toggle))

  const full = hasDiff ? `[${arrow} diff]` : null
  const toggle = full === null || fitsByFolders(card.target, room(full)) ? full : `[${arrow}]`
  return { target: fitTarget(card.target, room(toggle)), outcome, toggle, secondLine: null }
}
