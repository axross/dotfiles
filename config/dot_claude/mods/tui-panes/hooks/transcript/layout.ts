import { shortenPath } from '../shared/path'
import { GAP_CELLS, MARK_CELLS } from '../shared/segments'
import { cellWidth, cut } from '../shared/text'
import type { Card, CardLink, Outcome, Target } from './tool-card'

export const KIND_CELLS = 7
const TARGET_FLOOR_CELLS = 8
const SECOND_LINE_INDENT_CELLS = 2
const SCHEME = 'https://'

export type SecondLine = { indent: number; text: string; href?: string }

export type CardLayout = {
  target: string
  /** where the target is a link. */
  targetHref?: string
  outcome: Outcome | null
  toggle: string | null
  secondLine: SecondLine | null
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
    secondLine: isOneLine
      ? null
      : { indent: SECOND_LINE_INDENT_CELLS, text: cut(outcome, inner - SECOND_LINE_INDENT_CELLS) },
  }
}

// an `https:` address loses its scheme before anything else.
function fittedAddress(url: string, cells: number): string | undefined {
  return [url, url.slice(SCHEME.length)].find(address => cellWidth(address) <= cells)
}

function addressLine(url: string, inner: number): SecondLine {
  const indented = fittedAddress(url, inner - SECOND_LINE_INDENT_CELLS)
  if (indented !== undefined) return { indent: SECOND_LINE_INDENT_CELLS, text: indented, href: url }
  return { indent: 0, text: cut(url.slice(SCHEME.length), inner), href: url }
}

function linkedLayout(
  target: Target,
  link: CardLink,
  outcome: Outcome,
  cells: number,
  inner: number,
): CardLayout {
  const inPlace = link.isTitled ? undefined : fittedAddress(link.url, cells)
  if (inPlace !== undefined) {
    return { target: inPlace, targetHref: link.url, outcome, toggle: null, secondLine: null }
  }
  return {
    target: fitTarget(target, cells),
    targetHref: link.isNewest ? undefined : link.url,
    outcome,
    toggle: null,
    secondLine: link.isNewest ? addressLine(link.url, inner) : null,
  }
}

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
  if (card.link !== undefined) {
    return linkedLayout(card.target, card.link, outcome, room(null), inner)
  }

  const full = hasDiff ? `[${arrow} diff]` : null
  const toggle = full === null || fitsByFolders(card.target, room(full)) ? full : `[${arrow}]`
  return { target: fitTarget(card.target, room(toggle)), outcome, toggle, secondLine: null }
}
