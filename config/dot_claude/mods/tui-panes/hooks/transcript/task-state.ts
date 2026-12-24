import { update } from 'claude-code'
import type { EngineInterface, SessionAppendInput } from 'claude-code'

import { fields, optional } from '../shared/values'
import type { TuiPanesLaunch } from '../../types'
import { backgroundTaskId, taskReport, type TaskRecord, type TaskReport } from './background'
import { isCommandSummary, parseNotice, type Notice } from './notice'
import { cardsLost, decided, isRowLeftOut, isShownByCard, launched, noticed } from './notice-ledger'
import { launchTarget } from './tool-card'

// what the mod keeps of background tasks, to draw their cards and notices.

const AGENTS = { plugin: 'tui-panes', key: 'agents' } as const
const FINISHED_TASKS = { plugin: 'tui-panes', key: 'finishedTasks' } as const
const NOTICE_ROWS = { plugin: 'tui-panes', key: 'noticeRows' } as const
const RUNNING_TASK_IDS = { plugin: 'tui-panes', key: 'runningTaskIds' } as const
const TASK_LAUNCHES = { plugin: 'tui-panes', key: 'taskLaunches' } as const

const TARGET_CHARACTERS = 200
const LAUNCH_KINDS: Readonly<Record<string, TuiPanesLaunch['kind']>> = {
  Bash: 'Run',
  PowerShell: 'Run',
  Agent: 'Agent',
}

/** how launch cards stand, by task id. */
export async function taskRecords(
  $: EngineInterface,
  { isAgent }: { isAgent: boolean },
): Promise<(taskId: string) => TaskRecord | undefined> {
  const [{ value: running = [] }, { value: finished = {} }] = await Promise.all([
    $.state.get(RUNNING_TASK_IDS),
    $.state.get(FINISHED_TASKS),
  ])
  // an agent stopped in `/tasks` may raise no notice, only its record in the pane.
  // only an agent's card reads it, since that record changes with every call.
  const { value: agents = [] } = isAgent ? await $.state.get(AGENTS) : {}
  return taskId => {
    const record =
      finished[taskId] ?? (running.includes(taskId) ? { status: 'running' as const } : undefined)
    const isStopped = agents.some(agent => agent.id === taskId && agent.status === 'stopped')
    return isStopped && record?.status !== 'failed' ? { status: 'stopped' } : record
  }
}

async function recordStop($: EngineInterface, taskId: string): Promise<void> {
  await update($, FINISHED_TASKS, tasks => ({ ...tasks, [taskId]: { status: 'stopped' as const } }), {
    lasts: 'transcript',
  })
}

async function recordRunning($: EngineInterface, taskId: string): Promise<void> {
  await update($, RUNNING_TASK_IDS, ids => [...(ids ?? []).filter(id => id !== taskId), taskId])
}

export type RanCall = {
  tool: string
  id: string
  input: unknown
  /** the model request that asked for it, where one was seen. */
  step?: string
  /** absent in the main conversation. */
  agentId?: string
  result?: unknown
  isFailed: boolean
}

/** notes what a finished call launched or stopped. */
export async function recordCall($: EngineInterface, call: RanCall): Promise<void> {
  if (call.tool === 'TaskStop' && !call.isFailed) {
    const input = fields(call.input)
    const taskId =
      optional(fields(call.result).task_id) ?? optional(input.task_id) ?? optional(input.shell_id)
    if (taskId !== undefined) await recordStop($, taskId)
  }
  const taskId = backgroundTaskId(call.tool, call.result)
  if (taskId !== undefined) await recordRunning($, taskId)
  const kind = LAUNCH_KINDS[call.tool]
  const isAgent = kind === 'Agent'
  // an agent in the foreground, or a remote one, is kept under its call's id: it
  // can take away the card of one asked for beside it.
  const isRemote = fields(call.result).status === 'remote_launched'
  const id = isAgent && (taskId === undefined || isRemote) ? call.id : taskId
  if (kind === undefined || id === undefined || call.agentId !== undefined) return
  const target = launchTarget(call.tool, call.input).slice(0, TARGET_CHARACTERS)
  await update(
    $,
    TASK_LAUNCHES,
    launches => launched(launches ?? [], { id, kind, target, ...(isAgent && { step: call.step }) }),
    { lasts: 'transcript' },
  )
}

function rowBody(e: SessionAppendInput): string {
  return e.message.content.map(block => (block.type === 'text' ? block.text : '')).join('\n')
}

async function recordEnd(
  $: EngineInterface,
  { taskId, status, tokens }: TaskReport,
  isWaiting: boolean,
): Promise<void> {
  if (isWaiting) {
    // its status says completed, yet the task goes on, also after an earlier finish.
    await update(
      $,
      FINISHED_TASKS,
      tasks => {
        const { [taskId]: _earlier, ...others } = tasks ?? {}
        return others
      },
      { lasts: 'transcript' },
    )
    await recordRunning($, taskId)
  } else if (status !== undefined) {
    const record = { status, ...(tokens !== undefined && { tokens }) }
    await update($, FINISHED_TASKS, tasks => ({ ...tasks, [taskId]: record }), {
      lasts: 'transcript',
    })
  }
}

/** decides, once, how a notice's row of the main conversation is drawn. */
async function decideRow(
  $: EngineInterface,
  row: string,
  report: TaskReport,
  notice: Notice | undefined,
): Promise<void> {
  const { value: rows = [] } = await $.state.get(NOTICE_ROWS)
  if (rows.some(other => other.row === row)) return

  const { value: launches = [] } = await $.state.get(TASK_LAUNCHES)
  const launch = launches.find(other => other.id === report.taskId)
  if (launch !== undefined) {
    await update($, TASK_LAUNCHES, list => noticed(list ?? [], report.taskId), {
      lasts: 'transcript',
    })
  }

  const records = await taskRecords($, { isAgent: launch?.kind === 'Agent' })
  const isDone = records(report.taskId)?.status === 'done'
  const isLeftOut = notice?.isOmissible === true && isShownByCard(launches, launch, isDone)
  const isCommand = report.status === 'done' && isCommandSummary(report.summary)
  if (!isLeftOut && !isCommand) return
  const decision = {
    row,
    ...(isCommand && { isCommand }),
    ...(isLeftOut && { isLeftOut }),
  }
  await update($, NOTICE_ROWS, list => decided(list ?? [], decision), { lasts: 'transcript' })
}

/** a notice that joins a conversation; a queued one is no row of any. */
export async function recordNotice($: EngineInterface, e: SessionAppendInput): Promise<void> {
  if (e.door === 'queue') return
  const report = taskReport(rowBody(e))
  if (report === undefined) return
  const notice = parseNotice(report.summary, report.status)
  await recordEnd($, report, notice?.state === 'waiting')
  if (e.agentId === undefined) await decideRow($, e.uuid, report, notice)
}

/** a stop by the person in `/tasks` is reported in the queue alone. */
export async function recordQueuedStop($: EngineInterface, e: SessionAppendInput): Promise<void> {
  // what a person queued is theirs to write, whatever it holds.
  const isEngines = e.origin.kind === 'engine' || e.origin.kind === 'task-notification'
  const body = rowBody(e).trimStart()
  if (!isEngines || !body.startsWith('<task-notification>')) return
  const report = taskReport(body)
  if (report?.status === 'stopped') await recordStop($, report.taskId)
}

/** after `/clear` or a compaction no launch card is sure to be there. */
export async function loseCards($: EngineInterface): Promise<void> {
  const { value: launches = [] } = await $.state.get(TASK_LAUNCHES)
  if (launches.length === 0) return
  await update($, TASK_LAUNCHES, list => cardsLost(list ?? []), { lasts: 'transcript' })
}

export async function launchOf(
  $: EngineInterface,
  taskId: string,
): Promise<TuiPanesLaunch | undefined> {
  const { value: launches = [] } = await $.state.get(TASK_LAUNCHES)
  return launches.find(launch => launch.id === taskId)
}

export async function isNoticeLeftOut(
  $: EngineInterface,
  row: string,
  folded: number | undefined,
): Promise<boolean> {
  const { value: rows = [] } = await $.state.get(NOTICE_ROWS)
  return isRowLeftOut(rows, row, folded)
}
