import { cleanLine } from '../shared/clean'
import { modelFamily, modelName } from '../shared/format'
import { gauge } from '../shared/gauge'
import { dollars } from '../shared/limits'
import { segmentCells, segmentsCells, type Segment, type TextSegment } from '../shared/segments'
import { cellWidth, cut } from '../shared/text'
import { PALETTE } from '../shared/theme'
import type { TuiPanesBudget, TuiPanesIssue } from '../../types'
import type { CacheView } from './cache'

export type StatusInput = {
  model?: string
  effort?: string
  branch: string | null
  issue: TuiPanesIssue | null
  cache: CacheView | null
  context?: number
  fiveHour?: number
  weekly?: number
  budget: TuiPanesBudget | null
}

export type StatusBar = { left: Segment[]; right: Segment[] }

/**
 * how far the bar has shrunk, in the order parts go: gauges for context and
 * plan usage; the version and effort, with the cache gauge becoming its dot;
 * part of the branch name; all of it; the model; the cache dot; `month`.
 */
const enum Level {
  full,
  noGauges,
  noVersion,
  cutBranch,
  noBranch,
  noModel,
  noDot,
  noMonth,
}

const CACHE_GAUGE_CELLS = 6
const CONTEXT_GAUGE_CELLS = 10
const LIMIT_GAUGE_CELLS = 6
const SHORTEST_BRANCH_CELLS = 8
const MIN_GAP_CELLS = 2
const PERCENT = 100

function spaces(cells: number): TextSegment {
  return { text: ' '.repeat(cells) }
}

function joined(groups: readonly Segment[][], gap: number): Segment[] {
  return groups
    .filter(group => group.length > 0)
    .flatMap((group, index) => (index === 0 ? group : [spaces(gap), ...group]))
}

function leftParts(input: StatusInput, level: Level, branch: string): Segment[] {
  const groups: Segment[][] = []
  if (input.model !== undefined && level < Level.noModel) {
    const isShort = level >= Level.noVersion
    const name = cleanLine(isShort ? shortModel(input.model) : modelName(input.model))
    const group: Segment[] = [{ text: name, color: PALETTE.text, bold: true }]
    if (!isShort && input.effort !== undefined) {
      group.push({ text: ` ${cleanLine(input.effort)}`, color: PALETTE.muted })
    }
    groups.push(group)
  }
  if (branch !== '') groups.push([{ text: branch, color: PALETTE.muted }])
  if (input.issue !== null) {
    groups.push([{ text: `#${input.issue.number}`, color: PALETTE.accent, href: input.issue.url }])
  }
  return joined(groups, level >= Level.noVersion ? MIN_GAP_CELLS : MIN_GAP_CELLS + 1)
}

function shortModel(id: string): string {
  const family = modelFamily(id)
  return family === id ? id : `${family.charAt(0).toUpperCase()}${family.slice(1)}`
}

function meter(
  label: string,
  value: string,
  share: number,
  gaugeCells: number,
  color: string,
): Segment[] {
  const line = gaugeCells === 0 ? [] : [...gauge(share, gaugeCells, color), spaces(1)]
  return [
    { text: `${label} `, color: PALETTE.muted },
    ...line,
    { text: value, color: PALETTE.text, bold: true },
  ]
}

function cacheParts(cache: CacheView, level: Level): Segment[] {
  if (level < Level.noVersion) {
    return meter('cache', cache.text, cache.left, CACHE_GAUGE_CELLS, cache.color)
  }
  const value: TextSegment = { text: cache.text, color: PALETTE.text, bold: true }
  if (level >= Level.noDot) return [value]
  return [{ text: cache.isCold ? '○ ' : '● ', color: cache.color }, value]
}

function rightParts(input: StatusInput, level: Level): Segment[] {
  const hasGauges = level < Level.noGauges
  const percent = (label: string, value: number | undefined, cells: number) =>
    value === undefined
      ? []
      : meter(label, `${Math.round(value)}%`, value / PERCENT, hasGauges ? cells : 0, PALETTE.accent)
  const month: Segment[] = []
  if (input.budget !== null && input.weekly === undefined) {
    if (level < Level.noMonth) month.push({ text: 'month ', color: PALETTE.muted })
    month.push(
      { text: dollars(input.budget.used), color: PALETTE.text, bold: true },
      { text: `/${dollars(input.budget.limit)}`, color: PALETTE.muted },
    )
  }
  const groups = [
    input.cache === null ? [] : cacheParts(input.cache, level),
    percent('ctx', input.context, CONTEXT_GAUGE_CELLS),
    percent('5h', input.fiveHour, LIMIT_GAUGE_CELLS),
    percent('wk', input.weekly, LIMIT_GAUGE_CELLS),
    month,
  ]
  return joined(groups, hasGauges ? MIN_GAP_CELLS * 2 : MIN_GAP_CELLS)
}

function barCells(left: Segment[], right: Segment[]): number {
  const gap = left.length > 0 && right.length > 0 ? MIN_GAP_CELLS : 0
  return segmentsCells(left) + gap + segmentsCells(right)
}

function cutSegments(segments: readonly Segment[], width: number): Segment[] {
  const kept: Segment[] = []
  let room = width
  for (const segment of segments) {
    const cells = segmentCells(segment)
    if (cells > room) {
      if (room > 0 && 'text' in segment) kept.push({ ...segment, text: cut(segment.text, room) })
      break
    }
    kept.push(segment)
    room -= cells
  }
  return kept
}

export function statusBar(input: StatusInput, width: number): StatusBar {
  const branch = cleanLine(input.branch ?? '')
  for (let level = Level.full; level <= Level.noMonth; level += 1) {
    let shown = level < Level.noBranch ? branch : ''
    const right = rightParts(input, level)
    if (level === Level.cutBranch && shown !== '') {
      const others = barCells(leftParts(input, level, ''), right)
      const room = width - others - MIN_GAP_CELLS
      if (room < Math.min(SHORTEST_BRANCH_CELLS, cellWidth(shown))) continue
      shown = cut(shown, room)
    }
    const left = leftParts(input, level, shown)
    if (barCells(left, right) <= width) return { left, right }
  }
  const all = [...leftParts(input, Level.noMonth, ''), spaces(MIN_GAP_CELLS), ...rightParts(input, Level.noMonth)]
  return { left: cutSegments(all, width), right: [] }
}
