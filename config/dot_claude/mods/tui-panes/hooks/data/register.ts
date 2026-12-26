import { update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { isActiveAgent } from '../pane/agents-view'
import { MINUTE_SECONDS, SECOND_MS } from '../shared/format'
import { noteStep } from '../shared/step'
import { fields, optional, string } from '../shared/values'
import { cacheView } from '../status/cache'
import { toolCard, treatmentOf } from '../transcript/tool-card'
import type { TuiPanesAgent, TuiPanesTab } from '../../types'
import { acted, ended, spawned, synced } from './agents'
import { touchesGitHub } from './commands'
import { forgetBranchName, readBranch, readChanges } from './git-read'
import { askGitHub, askIfStale, forgetAsks, noteCommand, refreshWhileInView } from './github-read'
import { compacted, forgetSession, readCompactions, readName } from './session-read'
import { created, replaced, updated, type Todo } from './tasks'
import {
  checkBudget,
  forgetBudget,
  measured,
  observeQuota,
  readModel,
  readUsage,
  requested,
  setReplied,
  startQuota,
} from './usage-read'

const AGENTS = { plugin: 'tui-panes', key: 'agents' } as const
const COMPACTIONS = { plugin: 'tui-panes', key: 'compactions' } as const
const FAILURE_CLEARED_AT = { plugin: 'tui-panes', key: 'failureClearedAt' } as const
const PANE_DRAWN = { plugin: 'tui-panes', key: 'isPaneDrawn' } as const
const TAB = { plugin: 'tui-panes', key: 'tab' } as const
const TASKS = { plugin: 'tui-panes', key: 'tasks' } as const
const TICK = { plugin: 'tui-panes', key: 'tick' } as const
const USAGE = { plugin: 'tui-panes', key: 'usage' } as const

const TICK_MS = 1000
const BRANCH_MS = 10_000
const AGENTS_MS = 5000
const FILE_TOOLS = ['Edit', 'Write', 'NotebookEdit', 'Bash', 'PowerShell']
const SHELL_TOOLS = ['Bash', 'PowerShell']

// none of this is drawn, and a reload may start it over.
let isCollecting = false
let loadedAt = 0
let isListing = false
const listedIds = new Set<string>()
let signature = ''

async function listAgents($: EngineInterface): Promise<void> {
  if (isListing) return
  isListing = true
  try {
    const askedAt = await $.clock.now()
    const listed = await $.agent.list()
    const now = await $.clock.now()
    for (const info of listed) listedIds.add(info.id)
    // one Claude Code never listed may still run; one from before this process does not.
    const isExpected = (agent: TuiPanesAgent) =>
      listedIds.has(agent.id) || agent.startedAt < loadedAt
    await update(
      $,
      AGENTS,
      agents => synced(agents ?? [], { listed, askedAt, now, isExpected }),
      { lasts: 'transcript' },
    )
  } finally {
    isListing = false
  }
}

async function redrawForTime($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const { value: usage = null } = await $.state.get(USAGE)
  const { value: isDrawn = false } = await $.state.get(PANE_DRAWN)
  const { value: tab = 'tasks' } = await $.state.get(TAB)
  const second = Math.floor(now / SECOND_MS)
  const cache = cacheView(usage?.cache, now)
  const parts = [cache?.text, cache?.color]
  if (isDrawn && tab === 'tasks') {
    const { value: tasks = [] } = await $.state.get(TASKS)
    if (tasks.some(task => task.status === 'in_progress')) parts.push(String(second))
  }
  if (isDrawn && tab === 'agents') {
    const { value: agents = [] } = await $.state.get(AGENTS)
    if (agents.some(isActiveAgent)) parts.push(String(second))
  }
  if (isDrawn && tab === 'session') parts.push(String(Math.floor(second / MINUTE_SECONDS)))
  const next = parts.join('|')
  if (next === signature) return
  signature = next
  await update($, TICK, count => (count ?? 0) + 1)
}

async function startCollecting($: EngineInterface): Promise<void> {
  await readModel($)
  await readUsage($)
  await Promise.all([
    readName($),
    readCompactions($),
    readChanges($),
    readBranch($).catch(() => {}),
    listAgents($),
  ])
}

export async function shown($: EngineInterface, tab: TuiPanesTab): Promise<void> {
  if (!isCollecting) return
  if (tab === 'session') {
    await $.clock.after(0, () => void readName($))
  }
  if (tab === 'changes') await $.clock.after(0, () => void askIfStale($))
}

export function registerData(on: On): void {
  on('session.start', async ($, e, next) => {
    isCollecting = e.surface === 'terminal' && e.isInteractive !== false
    startQuota($, isCollecting)
    if (!isCollecting) return next(e)
    loadedAt = await $.clock.now()
    await $.clock.every(TICK_MS, () => {
      void redrawForTime($)
      void checkBudget($)
      void refreshWhileInView($)
    })
    await $.clock.every(BRANCH_MS, () => void readBranch($).catch(() => {}))
    await $.clock.every(AGENTS_MS, async () => {
      const { value: agents = [] } = await $.state.get(AGENTS)
      if (agents.some(isActiveAgent)) await listAgents($)
    })
    // the session does not wait for git, gh or the budget script.
    await $.clock.after(0, () => void startCollecting($))
    return next(e)
  }).catch(($, e, next) => next(e))

  // another conversation from here on: `/clear`, `/branch`, or a resume inside this
  // process. each starts the state over but for what lasts with the transcript.
  on('classic.SessionStart', { source: ['clear', 'resume', 'fork'] }, async ($, e, next) => {
    if (isCollecting) {
      startQuota($, true)
      forgetAsks()
      if (e.source === 'clear') {
        await update($, AGENTS, agents => (agents ?? []).filter(isActiveAgent), { lasts: 'transcript' })
        await $.state.set(TASKS, [], { lasts: 'transcript' })
      } else {
        loadedAt = await $.clock.now()
      }
      forgetSession()
      forgetBranchName()
      setReplied(false)
      forgetBudget()
      await $.state.set(COMPACTIONS, 0)
      await $.clock.after(0, async () => {
        await startCollecting($)
        await askGitHub($)
      })
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // the transcript part hooks every call too; a matcher keeps the two apart.
  on('tool.call', { tool: /./ }, async ($, e, next) => {
    if (!isCollecting) return next(e)
    const { agentId } = e
    if (agentId !== undefined && treatmentOf(e.tool) !== 'hidden') {
      const call = { tool: e.tool, input: e, isRunning: true, isErrored: false, isInterrupted: false }
      const cwd = await $.session.cwd()
      const card = toolCard(call, { cwd, taskRecord: () => undefined })
      const activity = `${card.kind} ${card.target.head}${card.target.path}`
      await update($, AGENTS, agents => acted(agents ?? [], agentId, activity), {
        lasts: 'transcript',
      })
      await $.clock.after(0, () => void listAgents($))
    }
    const ran = await next(e)

    if (FILE_TOOLS.includes(e.tool)) await $.clock.after(0, () => void readChanges($))
    if (ran.deny !== undefined) return ran
    if (ran.isError) {
      // `git push && gh pr checks` fails while a check runs, after the push went through.
      if (SHELL_TOOLS.includes(e.tool) && touchesGitHub(string(fields(e).command))) {
        await $.clock.after(0, () => void askGitHub($))
      }
      return ran
    }
    const input = fields(e)
    const result = fields(ran.result)

    if (e.tool === 'TaskCreate') {
      const id = optional(fields(result.task).id)
      if (id !== undefined) {
        const subject = string(input.subject)
        await update(
          $,
          TASKS,
          tasks => created(tasks ?? [], id, subject, optional(input.activeForm)),
          { lasts: 'transcript' },
        )
      }
    }
    if (e.tool === 'TaskUpdate' && result.success !== false) {
      const now = await $.clock.now()
      const change = {
        taskId: string(input.taskId),
        subject: optional(input.subject),
        activeForm: optional(input.activeForm),
        status: optional(input.status),
      }
      await update($, TASKS, tasks => updated(tasks ?? [], change, now), { lasts: 'transcript' })
    }
    if (e.tool === 'TodoWrite' && agentId === undefined && Array.isArray(input.todos)) {
      const now = await $.clock.now()
      const todos = input.todos as Todo[]
      await update($, TASKS, tasks => replaced(tasks ?? [], todos, now), { lasts: 'transcript' })
    }
    if (SHELL_TOOLS.includes(e.tool)) await noteCommand($, string(input.command), result)
    return ran
  }).catch(($, e, next) => next(e))

  // the agents tab lists them; `/tasks` still opens and stops them.
  on('ui.render', { component: 'AgentRow' }, ($, e, next) =>
    e.surface === 'terminal' ? next({ ...e, props: { ...e.props, isHidden: true } }) : next(e),
  ).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const started = await next(e)
    if (!isCollecting || started.deny !== undefined || started.agentId === undefined) return started
    const spawn = {
      id: started.agentId,
      type: e.subagentType ?? 'agent',
      description: e.description ?? '',
      model: started.model,
    }
    const now = await $.clock.now()
    await update($, AGENTS, agents => spawned(agents ?? [], spawn, now), { lasts: 'transcript' })
    await $.clock.after(0, () => void listAgents($))
    return started
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    const done = await next(e)
    if (!isCollecting) return done
    const { agentId } = e
    if (agentId === undefined) {
      await $.clock.after(0, async () => {
        await readUsage($)
        setReplied(true)
        await checkBudget($)
        await Promise.all([readName($), readChanges($), readCompactions($)])
      })
    } else {
      const now = await $.clock.now()
      await update($, AGENTS, agents => ended(agents ?? [], agentId, e, now), {
        lasts: 'transcript',
      })
      await $.clock.after(0, () => void listAgents($))
    }
    return done
  }).catch(($, e, next) => next(e))

  on('turn.step', async function* ($, e, next) {
    if (e.agentId === undefined) noteStep(e)
    if (isCollecting && e.agentId === undefined) {
      // absent for a model that takes none.
      await requested($, e.model, e.effort === undefined ? undefined : String(e.effort))
    }
    const result = yield* next(e)
    if (isCollecting && e.agentId === undefined) {
      await $.clock.after(0, () => void readUsage($))
      if (result.usage != null && result.stopReason != null) {
        const observedAt = await $.clock.now()
        await $.clock.after(0, observeQuota($, observedAt))
      }
    }
    return result
  }).catch(async function* ($, e, next) {
    return yield* next(e)
  })

  on('session.measure', async ($, e, next) => {
    const passed = await next(e)
    if (!isCollecting) return passed
    await measured($, e)
    await $.clock.after(0, () => void checkBudget($))
    return passed
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    const { kind } = e.origin
    if (isCollecting && (kind === 'composer' || kind === 'bridge')) {
      await $.state.set(FAILURE_CLEARED_AT, await $.clock.now(), { lasts: 'transcript' })
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // the picker's key, `/config`, fast mode and a remote switch run no command.
  on('classic.PostModelSwitch', async ($, e, next) => {
    const passed = await next(e)
    if (isCollecting) await $.clock.after(0, () => void readModel($))
    return passed
  }).catch(($, e, next) => next(e))

  on('classic.PostCompact', async ($, e, next) => {
    const passed = await next(e)
    if (isCollecting) {
      await $.clock.after(0, () => void readUsage($))
    }
    return passed
  }).catch(($, e, next) => next(e))

  // `classic.PostCompact` comes before this record, and the transcript file has it only later.
  on('session.append', { door: 'compaction' }, async ($, e, next) => {
    const kept = await next(e)
    if (isCollecting && e.agentId === undefined && e.message.name === 'compact_boundary') {
      await compacted($, e.uuid)
    }
    return kept
  }).catch(($, e, next) => next(e))

  on('command.run', { command: ['rename', 'model', 'effort'] }, async ($, e, next) => {
    const ran = await next(e)
    if (!isCollecting) return ran
    const level = e.command === 'effort' ? e.args.trim() : undefined
    const isRename = e.command === 'rename'
    await $.clock.after(0, () => void (isRename ? readName($) : readModel($, level)))
    return ran
  }).catch(($, e, next) => next(e))
}
