import { update } from 'claude-code'
import type { EngineInterface, On, RenderViewport } from 'claude-code'

import { colorsFor } from '../shared/theme'
import { isModDrawn } from '../shared/surface'
import { backgroundTaskId, taskNotice, type TaskRecord } from './background'
import { drawCard, drawDimmedReply, drawPrompt } from './draw'
import { toolCard, treatmentOf, type ToolCall } from './tool-card'

// the engine reads a state reference only from a const of the file that uses it.
const DIFF_OPEN = { plugin: 'tui-panes', key: 'isDiffOpen' } as const
const DRAWER_OPEN = { plugin: 'tui-panes', key: 'isDrawerOpen' } as const
const FINISHED_TASKS = { plugin: 'tui-panes', key: 'finishedTasks' } as const
const RUNNING_TASK_IDS = { plugin: 'tui-panes', key: 'runningTaskIds' } as const

const FALLBACK_COLUMNS = 80
/** the cells the transcript keeps beside a row. */
const ROW_MARGIN_CELLS = 2
const NARROWEST_ROW_CELLS = 20

function rowWidth(viewport: RenderViewport | undefined): number {
  const columns = viewport?.columns ?? FALLBACK_COLUMNS
  return Math.max(NARROWEST_ROW_CELLS, columns - ROW_MARGIN_CELLS)
}

/** a person's own typing, not a notice or a message from an agent. */
function isTypedPrompt(props: { origin: { kind: string }; from?: unknown; task?: unknown }): boolean {
  // `unclassified` covers prompts stored before claude code stamped an origin.
  const isPersons = ['composer', 'bridge', 'unclassified'].includes(props.origin.kind)
  return isPersons && props.from === undefined && props.task === undefined
}

async function isDrawerOpen($: EngineInterface): Promise<boolean> {
  const { value = false } = await $.state.get(DRAWER_OPEN)
  return value
}

async function taskRecords($: EngineInterface): Promise<(taskId: string) => TaskRecord | undefined> {
  const [{ value: running = [] }, { value: finished = {} }] = await Promise.all([
    $.state.get(RUNNING_TASK_IDS),
    $.state.get(FINISHED_TASKS),
  ])
  return taskId => finished[taskId] ?? (running.includes(taskId) ? { status: 'running' } : undefined)
}

async function drawCall(
  $: EngineInterface,
  elements: Parameters<typeof drawCard>[0],
  call: ToolCall,
  toolUseId: string,
  width: number,
) {
  const diffOpen = { ...DIFF_OPEN, id: toolUseId }
  const [isDimmed, cwd, taskRecord, { value: isDiffOpen = false }] = await Promise.all([
    isDrawerOpen($),
    $.session.cwd(),
    taskRecords($),
    $.state.get(diffOpen),
  ])
  const card = toolCard(call, { cwd, taskRecord })
  return drawCard(elements, {
    card,
    toolUseId,
    width,
    isDimmed,
    isDiffOpen,
    colors: colorsFor(isDimmed),
    onToggleDiff: () => update($, diffOpen, isOpen => !isOpen),
  })
}

export function registerTranscript(on: On): void {
  // the results of these calls stay visible, since their card could not be drawn.
  const failedCards = new Set<string>()

  on('tool.call', async ($, e, next) => {
    const ran = await next(e)
    const taskId = backgroundTaskId(e.tool, ran.result)
    if (taskId !== undefined) {
      await update($, RUNNING_TASK_IDS, ids => [...(ids ?? []), taskId])
    }
    return ran
  }).catch(($, e, next) => next(e))

  on('session.append', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    const stored = await next(e)
    const body = e.message.content.map(block => (block.type === 'text' ? block.text : '')).join('\n')
    const notice = taskNotice(body)
    if (notice !== undefined) {
      const { taskId, ...record } = notice
      await update($, FINISHED_TASKS, tasks => ({ ...tasks, [taskId]: record }), { lasts: 'transcript' })
    }
    return stored
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (!isTypedPrompt(e.props) || !(await isModDrawn($, e))) return next(e)
    const colors = colorsFor(await isDrawerOpen($))
    return drawPrompt($.ui.resolve(e), e.props.text, rowWidth(e.viewport), colors)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'AssistantMessage' }, async ($, e, next) => {
    if (!(await isModDrawn($, e)) || !(await isDrawerOpen($))) return next(e)
    return drawDimmedReply($.ui.resolve(e), e.props, rowWidth(e.viewport), colorsFor(true))
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolUse' }, async ($, e, next) => {
    const treatment = treatmentOf(e.props.tool)
    if (e.props.isExpanded || treatment === 'engine' || !(await isModDrawn($, e))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    if (treatment === 'hidden') return <Box />
    const id = e.props.tool_use_id
    const card = await drawCall($, elements, e.props, id, rowWidth(e.viewport))
    if (failedCards.delete(id)) $.ui.invalidate('ui.render')
    return card
  }).catch(($, e, next) => {
    const id = e.props.tool_use_id
    // the result row may be drawn already, so a first failure asks for it again.
    if (!failedCards.has(id)) {
      failedCards.add(id)
      $.ui.invalidate('ui.render')
    }
    return next(e)
  })

  on('ui.render', { component: 'ToolResult' }, async ($, e, next) => {
    const isKept =
      e.props.isExpanded ||
      treatmentOf(e.props.tool) === 'engine' ||
      failedCards.has(e.props.tool_use_id)
    if (isKept || !(await isModDrawn($, e))) return next(e)
    const { Box } = $.ui.resolve(e)
    return <Box />
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls, isExpanded, isCallsOnly } = e.props
    const hasEngineRow = calls.some(call => treatmentOf(call.tool) === 'engine')
    if (isExpanded || hasEngineRow || !(await isModDrawn($, e))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    const cards = await Promise.all(
      calls.flatMap((call, index) => {
        if (treatmentOf(call.tool) !== 'card') return []
        const id = call.tool_use_id ?? `${e.requestId}:${index}`
        return [drawCall($, elements, call, id, rowWidth(e.viewport))]
      }),
    )
    const hasFailure = calls.some(call => call.isErrored || call.isInterrupted)
    return (
      <Box flexDirection="column">
        {cards}
        {(isCallsOnly === false || hasFailure) && (await next(e))}
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
