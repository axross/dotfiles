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
const QUOTA_TIMEOUT_MS = 10_000

// lost with a reload, and learned again.
let heldEffort: { model: string; level?: string; saved?: string } | undefined
let hasReplied = false
let lastBudgetAt = Number.NEGATIVE_INFINITY
let isRunningBudget = false

/** the long-context suffix, as in `[1m]`, names no other model. */
function baseModel(id: string): string {
  return id.replace(/\[[^\]]*\]$/, '')
}

async function savedEffort($: EngineInterface, model: string): Promise<string | undefined> {
  const forced = await $.env.get('CLAUDE_CODE_EFFORT_LEVEL')
  if (forced !== undefined && EFFORT_LEVELS.includes(forced)) return forced
  const settings = fields(await $.settings.read())
  const saved = fields(fields(settings.modelSettings)[model])
  return optional(saved.effortLevel) ?? optional(settings.effortLevel)
}

async function holdEffort($: EngineInterface, id: string, level: string | undefined): Promise<void> {
  const model = baseModel(id)
  heldEffort = { model, level, saved: await savedEffort($, model) }
}

async function effortOf($: EngineInterface, id: string): Promise<string | undefined> {
  const model = baseModel(id)
  const saved = await savedEffort($, model)
  // a level saved since then is the person's newer choice.
  const isHeld = heldEffort?.model === model && heldEffort.saved === saved
  return isHeld ? heldEffort?.level : saved
}

export async function requested(
  $: EngineInterface,
  model: string,
  level: string | undefined,
): Promise<void> {
  await holdEffort($, model, level)
  await $.state.set(MODEL, { id: model, effort: level })
}

export async function readModel($: EngineInterface, typedLevel = ''): Promise<void> {
  const id = await $.session.model()
  if (EFFORT_LEVELS.includes(typedLevel)) await holdEffort($, id, typedLevel)
  await $.state.set(MODEL, { id, effort: await effortOf($, id) })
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

export async function readUsage($: EngineInterface): Promise<void> {
  const usage = await $.session.usage()
  await $.state.set(USAGE, usageOf(usage, usage.startedAt))
  await checkBudget($)
}

function windowsRoot(value: string | undefined): string | undefined {
  if (value === undefined || !/^[a-z]:[\\/]/i.test(value)) return undefined
  if (/[<>:"|?*\x00-\x1f\x7f]/.test(value.slice(2))) return undefined
  const parts = value.slice(3).split(/[\\/]/)
  if (parts.some(part => /[. ]$/.test(part))) return undefined
  return value.replaceAll('/', '\\').replace(/\\+$/, '')
}

let quota: { binding?: string } = {}

async function quotaCommand($: EngineInterface): Promise<string[] | undefined> {
  const { platform } = await $.session.info()
  if (platform === 'windows') {
    const local = windowsRoot(await $.env.get('LOCALAPPDATA'))
    const home = windowsRoot(await $.env.get('USERPROFILE'))
    if (local === undefined || home === undefined) return undefined
    // an executable in the session's repository must never satisfy this lookup.
    return [`${local}\\mise\\installs\\node\\latest\\node.exe`, `${home}\\.agents\\bin\\agent-quota.mjs`]
  }
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  return home === undefined ? undefined : ['node', `${home}/.agents/bin/agent-quota.mjs`]
}

async function bindQuota($: EngineInterface, session: typeof quota): Promise<void> {
  try {
    const command = await quotaCommand($)
    if (command === undefined || session !== quota) return
    const ran = await $.process.run([...command, 'begin-claude'], { timeoutMs: QUOTA_TIMEOUT_MS })
    const binding = ran.stdout.trim()
    if (session === quota && ran.exitCode === 0 && /^[a-f0-9]{32}\.[a-f0-9]{64}$/.test(binding)) {
      session.binding = binding
    }
  } catch {
    // a failed startup binding stays unavailable until another session starts.
  }
}

export function startQuota($: EngineInterface, isInteractive: boolean): void {
  quota = {}
  if (isInteractive) void bindQuota($, quota)
}

async function writeQuota($: EngineInterface, session: typeof quota, observedAt: number): Promise<void> {
  const binding = session.binding
  if (binding === undefined) return
  try {
    const usage = await $.session.usage()
    const command = await quotaCommand($)
    if (command === undefined || session !== quota || session.binding !== binding) return
    const limits = usage.rateLimits.map(({ kind, percentUsed, resetsAt }) => ({
      kind,
      percentUsed,
      resetsAt,
    }))
    await $.process.run([...command, 'observe-claude'], {
      stdin: JSON.stringify({ binding, observedAt, limits }),
      timeoutMs: QUOTA_TIMEOUT_MS,
    })
  } catch {
    // a later response can recover from a transient command failure.
  }
}

// capture the session before deferring work, so a resume cannot reuse its response.
export function observeQuota($: EngineInterface, observedAt: number): () => void {
  const session = quota
  const binding = session.binding
  return () => {
    if (session === quota && binding !== undefined && session.binding === binding) {
      void writeQuota($, session, observedAt)
    }
  }
}

export async function measured($: EngineInterface, usage: SessionMeasureInput): Promise<void> {
  const { value: before = null } = await $.state.get(USAGE)
  await $.state.set(USAGE, usageOf(usage, before?.startedAt))
}
