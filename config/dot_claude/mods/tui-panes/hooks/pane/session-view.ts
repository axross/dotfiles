import { cleanLine } from '../shared/clean'
import { compactNumber, minutesLong, modelName } from '../shared/format'
import { gauge } from '../shared/gauge'
import { dollars, FIVE_HOUR, limitOf, WEEKLY } from '../shared/limits'
import { BLANK_ROW, segmentsCells, type Row, type Segment } from '../shared/segments'
import { cellWidth, cut } from '../shared/text'
import { PALETTE } from '../shared/theme'
import { cacheView } from '../status/cache'
import type { TuiPanesBudget, TuiPanesModel, TuiPanesUsage } from '../../types'

export type SessionView = {
  name: string | null
  /** shown in the docked panel only. */
  id: string | null
  usage: TuiPanesUsage | null
  budget: TuiPanesBudget | null
  model: TuiPanesModel
  branch: string | null
  compactions: number
  now: number
  width: number
  isDrawer: boolean
}

const EMPTY_TEXT = 'Nothing to show for this session yet'
const GAP_CELLS = 2
const PERCENT = 100
const WEEK_MS = 7 * 24 * 3_600_000
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** `18:00` for today, `Mon 09:00` within a week, else `Jan 4 09:00`; local time. */
export function resetTime(iso: string, now: number): string | undefined {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return undefined
  const clock = [at.getHours(), at.getMinutes()].map(part => String(part).padStart(2, '0')).join(':')
  if (at.toDateString() === new Date(now).toDateString()) return clock
  if (at.getTime() - now < WEEK_MS) return `${WEEKDAYS[at.getDay()]} ${clock}`
  return `${MONTHS[at.getMonth()]} ${at.getDate()} ${clock}`
}

type Meter = {
  label: string
  note?: string
  figure: string
  /** the reset time or the total, dropped first. */
  extra?: string
  share: number
  color: string
}

function meterRows(meter: Meter, width: number): Row[] {
  const left: Segment[] = [{ text: meter.label, color: PALETTE.text }]
  const figure: Segment = { text: meter.figure, color: PALETTE.text, bold: true }
  const room = width - cellWidth(meter.label) - cellWidth(meter.figure) - GAP_CELLS
  if (meter.note !== undefined && cellWidth(meter.note) + GAP_CELLS <= room) {
    left.push({ text: `  ${meter.note}`, color: PALETTE.muted })
  }
  const right: Segment[] = [figure]
  if (meter.extra !== undefined) {
    const extra: Segment = { text: `  ${meter.extra}`, color: PALETTE.muted }
    if (segmentsCells([...left, figure, extra]) + GAP_CELLS <= width) right.push(extra)
  }
  return [{ left, right }, { left: gauge(meter.share, width, meter.color) }]
}

function contextMeter(view: SessionView): Meter | null {
  const context = view.usage?.context
  const note = view.compactions > 0 ? `compacted ${view.compactions}×` : undefined
  const percent = context?.percent
  if (percent === undefined && note === undefined) return null
  return {
    label: 'Context',
    note,
    figure: percent === undefined ? '' : `${Math.round(percent)}%`,
    extra:
      context?.tokens === undefined
        ? undefined
        : `${compactNumber(context.tokens)} of ${compactNumber(context.window)}`,
    share: (percent ?? 0) / PERCENT,
    color: PALETTE.accent,
  }
}

function cacheMeter(view: SessionView): Meter | null {
  const cache = view.usage?.cache
  const shown = cacheView(cache, view.now)
  if (shown === null) return null
  const recache = cache?.recacheTokens
  const toCache = recache === undefined ? undefined : `${compactNumber(recache)} to cache again`
  return {
    label: 'Prompt cache',
    figure: shown.isCold ? 'Cold' : `${shown.text} left`,
    extra: shown.isCold ? toCache : `of ${cache?.ttl}`,
    share: shown.left,
    color: shown.color,
  }
}

function limitMeters(view: SessionView): Meter[] {
  const limits = view.usage?.limits ?? []
  const meters: Meter[] = []
  for (const [kind, label] of [
    [FIVE_HOUR, '5-hour limit'],
    [WEEKLY, 'Weekly limit'],
  ] as const) {
    const limit = limitOf(limits, kind)
    if (limit === undefined) continue
    const reset = limit.resetsAt === undefined ? undefined : resetTime(limit.resetsAt, view.now)
    meters.push({
      label,
      figure: `${Math.round(limit.percentUsed)}%`,
      extra: reset === undefined ? undefined : `resets ${reset}`,
      share: limit.percentUsed / PERCENT,
      color: PALETTE.accent,
    })
  }
  const { budget } = view
  if (budget !== null && limitOf(limits, WEEKLY) === undefined) {
    const share = budget.used / budget.limit
    meters.push({
      label: 'Monthly budget',
      figure: `${Math.round(share * PERCENT)}%`,
      extra: `${dollars(budget.used)} of ${dollars(budget.limit)}`,
      share,
      color: PALETTE.accent,
    })
  }
  return meters
}

function factRows(view: SessionView): Row[] {
  const startedAt = view.usage?.startedAt
  const cost = view.usage?.costUsd
  const { id, effort } = view.model
  const facts: ReadonlyArray<readonly [string, string | undefined, string]> = [
    ['Cost (estimate)', cost === undefined ? undefined : `$${cost.toFixed(2)}`, PALETTE.text],
    [
      'Session time',
      startedAt === undefined ? undefined : minutesLong(view.now - startedAt),
      PALETTE.text,
    ],
    [
      'Model',
      id === undefined ? undefined : cleanLine([modelName(id), effort].filter(Boolean).join(', ')),
      PALETTE.text,
    ],
    ['Branch', view.branch === null ? undefined : cleanLine(view.branch), PALETTE.accent],
  ]
  return facts.flatMap(([label, value, color]) => {
    if (value === undefined) return []
    const shown = cut(value, view.width - cellWidth(label) - GAP_CELLS)
    return [
      {
        left: [{ text: label, color: PALETTE.text }],
        right: [{ text: shown, color, bold: true }],
      },
    ]
  })
}

function headRows(view: SessionView): Row[] {
  const rows: Row[] = []
  const name = cleanLine(view.name ?? '')
  if (name !== '') {
    rows.push({ left: [{ text: cut(name, view.width), color: PALETTE.text, bold: true }] })
  }
  if (!view.isDrawer && view.id !== null) {
    rows.push({ left: [{ text: cut(cleanLine(view.id), view.width), color: PALETTE.muted }] })
  }
  return rows
}

export function sessionRows(view: SessionView): Row[] {
  const meters = [contextMeter(view), cacheMeter(view), ...limitMeters(view)]
  const groups = [
    headRows(view),
    ...meters.map(meter => (meter === null ? [] : meterRows(meter, view.width))),
    factRows(view),
  ].filter(group => group.length > 0)
  if (groups.length === 0) return [{ left: [{ text: EMPTY_TEXT, color: PALETTE.muted }] }]
  return groups.flatMap((group, index) => (index === 0 ? group : [BLANK_ROW, ...group]))
}
