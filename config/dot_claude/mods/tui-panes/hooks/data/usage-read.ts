import type { EngineInterface, SessionMeasureInput, SessionUsage } from 'claude-code'

import { limitOf, WEEKLY } from '../shared/limits'
import type { TuiPanesBudget, TuiPanesUsage } from '../../types'
import { fields, optional } from '../shared/values'

const BUDGET = { plugin: 'tui-panes', key: 'budget' } as const
const MODEL = { plugin: 'tui-panes', key: 'model' } as const
const USAGE = { plugin: 'tui-panes', key: 'usage' } as const

const EFFORT_LEVELS = ['low', 'medium', 'high', 'xhigh', 'max']

const BUDGET_MS = 120_000
/** `security`, then `curl` with its own five seconds. */
const BUDGET_TIMEOUT_MS = 15_000

// lost with a reload, and learned again.
let heldEffort: { model: string; level: string | undefined } | undefined
let hasReplied = false
let lastBudgetAt = Number.NEGATIVE_INFINITY
let isRunningBudget = false

/** the long-context suffix, as in `[1m]`, names no other model. */
function baseModel(id: string): string {
  return id.replace(/\[[^\]]*\]$/, '')
}

export function holdEffort(model: string, level: string | undefined): void {
  heldEffort = { model: baseModel(model), level }
}

/** `/model` and `/effort` can save another level, so what was held may be out of date. */
export async function effortCommanded($: EngineInterface, level?: string): Promise<void> {
  heldEffort = undefined
  const model = await $.session.model()
  if (level !== undefined && EFFORT_LEVELS.includes(level)) holdEffort(model, level)
  await readModel($)
}

async function effortOf($: EngineInterface, id: string): Promise<string | undefined> {
  const model = baseModel(id)
  if (heldEffort?.model === model) return heldEffort.level
  const forced = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  if (forced !== undefined && EFFORT_LEVELS.includes(forced)) return forced
  const settings = fields(await $.settings.read())
  const saved = fields(fields(settings.modelSettings)[model])
  return optional(saved.effortLevel) ?? optional(settings.effortLevel)
}

/** the first reply is what brings the plan's limits, if any. */
export function setReplied(value: boolean): void {
  hasReplied = value
}

export function forgetBudget(): void {
  lastBudgetAt = Number.NEGATIVE_INFINITY
}

function usageOf(
  usage: SessionUsage | SessionMeasureInput,
  startedAt: number | undefined,
): TuiPanesUsage {
  const { tokens, window, percent } = usage.context
  const cache = usage.promptCache
  return {
    startedAt,
    context: { tokens, window, percent },
    limits: usage.rateLimits.map(({ kind, percentUsed, resetsAt }) => ({
      kind,
      percentUsed,
      resetsAt,
    })),
    costUsd: usage.cost?.usd,
    cache: cache && {
      isWarm: cache.isWarm,
      expiresAt: cache.expiresAt,
      ttl: cache.ttl,
      recacheTokens: cache.recacheTokens,
    },
  }
}

export function budgetOf(printed: string): TuiPanesBudget | null {
  try {
    const { used, limit } = fields(JSON.parse(printed))
    const isShown = Number.isFinite(used) && Number.isFinite(limit) && (limit as number) > 0
    return isShown ? { used: used as number, limit: limit as number } : null
  } catch {
    return null
  }
}

export async function checkBudget($: EngineInterface): Promise<void> {
  const { value: usage = null } = await $.state.get(USAGE)
  const limits = usage?.limits ?? []
  const isWanted = limits.length > 0 ? limitOf(limits, WEEKLY) === undefined : hasReplied
  const { value: shown = null } = await $.state.get(BUDGET)
  if (!isWanted) {
    if (shown !== null) await $.state.set(BUDGET, null)
    return
  }
  const now = await $.clock.now()
  if (isRunningBudget || now - lastBudgetAt < BUDGET_MS) return
  isRunningBudget = true
  lastBudgetAt = now
  try {
    const { platform } = await $.session.info()
    const home = await $.env.get('HOME')
    if (platform !== 'macos' || home === undefined) return
    const ran = await $.process.run([`${home}/.claude/monthly-budget.sh`], {
      timeoutMs: BUDGET_TIMEOUT_MS,
    })
    await $.state.set(BUDGET, budgetOf(ran.stdout))
  } catch {
    // the script is missing or too slow: the last known values stay.
  } finally {
    isRunningBudget = false
  }
}

export async function readModel($: EngineInterface, id?: string): Promise<void> {
  const model = id ?? (await $.session.model())
  await $.state.set(MODEL, { id: model, effort: await effortOf($, model) })
}

export async function readUsage($: EngineInterface): Promise<void> {
  const usage = await $.session.usage()
  await $.state.set(USAGE, usageOf(usage, usage.startedAt))
  await checkBudget($)
}

export async function measured($: EngineInterface, usage: SessionMeasureInput): Promise<void> {
  const { value: before = null } = await $.state.get(USAGE)
  await $.state.set(USAGE, usageOf(usage, before?.startedAt))
}
