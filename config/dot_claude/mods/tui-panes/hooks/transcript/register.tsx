import { update } from 'claude-code'
import type { EngineInterface, On, RenderInput, RenderViewport } from 'claude-code'

import { UNSEEN_WINDOW } from '../pane/situation'
import { colorsFor } from '../shared/theme'
import { latestStep } from '../shared/step'
import { isModDrawn } from '../shared/surface'
import { fields } from '../shared/values'
import { answersOf, declinedCard, dialogOf, type Dialog } from './answers'
import { isPageCall, knownPages, notePage } from './artifact-pages'
import { callBody, noticeBody } from './body'
import { drawAnswers } from './draw-answers'
import { drawCard, drawDimmedReply, drawPrompt } from './draw'
import { isFramedNotice, noticeCard, parseNotice } from './notice'
import {
  isNoticeLeftOut,
  launchOf,
  loseCards,
  recordCall,
  recordNotice,
  recordQueuedStop,
  taskRecords,
} from './task-state'
import { DIALOG_TOOL, toolCard, treatmentOf, type ToolCall } from './tool-card'

// the engine reads a state reference only from a const of the file that uses it.
const DIFF_OPEN = { plugin: 'tui-panes', key: 'isDiffOpen' } as const
const DRAWER_OPEN = { plugin: 'tui-panes', key: 'isDrawerOpen' } as const

/** the cells the transcript keeps beside a row. */
const ROW_MARGIN_CELLS = 2
const NARROWEST_ROW_CELLS = 20
/** the longest hover scope that Claude Code takes. */
const SCOPE_CHARACTERS = 64

function rowWidth(viewport: RenderViewport | undefined): number {
  const columns = viewport?.columns ?? UNSEEN_WINDOW.columns
  return Math.max(NARROWEST_ROW_CELLS, columns - ROW_MARGIN_CELLS)
}

function isTypedPrompt(props: { origin: { kind: string }; from?: unknown; task?: unknown }): boolean {
  // `unclassified` covers prompts stored before Claude Code stamped an origin.
  const isPersons = ['composer', 'bridge', 'unclassified'].includes(props.origin.kind)
  return isPersons && props.from === undefined && props.task === undefined
}

async function isDrawerOpen($: EngineInterface): Promise<boolean> {
  const { value = false } = await $.state.get(DRAWER_OPEN)
  return value
}

/** the cards that light together: a folded group's, or one expanded call's. */
function hoverScope(kind: 'group' | 'call', id: string): string {
  return `${kind}:${id}`.slice(0, SCOPE_CHARACTERS)
}

async function drawCall(
  $: EngineInterface,
  elements: Parameters<typeof drawCard>[0],
  call: ToolCall,
  toolUseId: string,
  width: number,
  { scope, isExpanded = false }: { scope?: string; isExpanded?: boolean } = {},
) {
  const diffOpen = { ...DIFF_OPEN, id: toolUseId }
  const [isDimmed, cwd, taskRecord, { value: isDiffOpen = false }, known] = await Promise.all([
    isDrawerOpen($),
    $.session.cwd(),
    taskRecords($, { isAgent: call.tool === 'Agent' }),
    $.state.get(diffOpen),
    // only a `Page` card reads the pages, so that no other card redraws with them.
    isPageCall(call) ? knownPages($) : undefined,
  ])
  const page = known && { toolUseId, known }
  const card = toolCard(call, { cwd, taskRecord, page })
  return drawCard(elements, {
    card,
    width,
    isDimmed,
    colors: colorsFor(isDimmed),
    spinnerKey: `spinner:${toolUseId}`,
    hoverScope: scope,
    ...(isExpanded
      ? { body: callBody(call, width) }
      : {
          diffToggle: {
            key: `diff:${toolUseId}`,
            isOpen: isDiffOpen,
            onPress: () => update($, diffOpen, isOpen => !isOpen),
          },
        }),
  })
}

async function drawDialog(
  $: EngineInterface,
  elements: Parameters<typeof drawCard>[0],
  dialog: Dialog,
  width: number,
) {
  const isDimmed = await isDrawerOpen($)
  const colors = colorsFor(isDimmed)
  return dialog.type === 'answered'
    ? drawAnswers(elements, dialog.answers, width, colors)
    : drawCard(elements, { card: declinedCard(dialog.headers), width, isDimmed, colors })
}

/** undefined where the row stays Claude Code's. */
async function drawNotice(
  $: EngineInterface,
  elements: Parameters<typeof drawCard>[0],
  e: RenderInput<'UserMessage'>,
) {
  const notice = parseNotice(e.props.text, e.props.task?.status)
  if (notice === undefined) return undefined
  const { Box } = elements
  // expanded, a notice is a card also where its collapsed row is left out.
  const { isExpanded } = e.props
  const isOmissible = !isExpanded && notice.isOmissible === true
  if (isOmissible && (await isNoticeLeftOut($, e.requestId, notice.folded))) return <Box />

  const taskId = notice.kind === 'Watch' ? undefined : e.props.task?.id
  const launch = taskId === undefined ? undefined : await launchOf($, taskId)
  if (notice.isLaunchNeeded && launch?.kind !== notice.kind) return undefined
  const target =
    notice.folded === undefined ? launch?.target || notice.title : `${notice.folded} commands`
  if (!target) return undefined
  const isDimmed = await isDrawerOpen($)
  const width = rowWidth(e.viewport)
  return drawCard(elements, {
    card: noticeCard(notice, target, e.props.task?.durationMs),
    width,
    isDimmed,
    isFramed: isExpanded || isFramedNotice(notice),
    colors: colorsFor(isDimmed),
    ...(isExpanded && { body: noticeBody(e.props.text, width) }),
  })
}

// `isModDrawn` checks the surface too, but only a check in the hook itself tells
// the type checker that the terminal's elements, such as `Client`, are there.
export function registerTranscript(on: On): void {
  // the results of these calls stay visible, since their card could not be drawn.
  const failedCards = new Set<string>()
  // a dismissed dialog's result row has no questions; its call row shows them.
  const declinedCards = new Set<string>()

  on('tool.call', async ($, e, next) => {
    const step = latestStep()
    const ran = await next(e)
    const call = {
      tool: e.tool,
      id: e.tool_use_id,
      step,
      input: fields(e),
      agentId: e.agentId,
      result: ran.result,
      isFailed: ran.deny !== undefined || ran.isError === true,
    }
    await recordCall($, call)
    await notePage($, call)
    return ran
  }).catch(($, e, next) => next(e))

  on('session.append', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    // ahead of `next`, so that the row is mostly decided before it is first drawn.
    await recordNotice($, e)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.append', { door: 'queue' }, async ($, e, next) => {
    await recordQueuedStop($, e)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.compact', async ($, e, next) => {
    const compacted = await next(e)
    const isMain = e.agentId === undefined && e.trigger !== 'precompute'
    if (isMain && compacted.skip === undefined) await loseCards($)
    return compacted
  }).catch(($, e, next) => next(e))

  on('classic.SessionStart', { source: 'clear' }, async ($, e, next) => {
    await loseCards($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'UserMessage' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    if (e.props.origin.kind === 'task-notification') {
      if (!(await isModDrawn($, e))) return next(e)
      return (await drawNotice($, $.ui.resolve(e), e)) ?? next(e)
    }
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
    const dialog = e.props.tool === DIALOG_TOOL ? dialogOf(e.props) : undefined
    const isEngines = treatment === 'engine' && dialog === undefined
    const isExpanded = e.props.isExpanded === true
    // expanded, only a card's call is the mod's to draw.
    const isLeft = isEngines || (isExpanded && treatment !== 'card')
    if (e.surface !== 'terminal' || isLeft) return next(e)
    if (!(await isModDrawn($, e))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    if (treatment === 'hidden') return <Box />
    const id = e.props.tool_use_id
    const width = rowWidth(e.viewport)
    let card
    if (dialog === undefined) {
      const expanded = isExpanded ? { isExpanded, scope: hoverScope('call', id) } : undefined
      card = await drawCall($, elements, e.props, id, width, expanded)
    }
    // an answered dialog's card is its result row.
    else if (dialog.type === 'answered') card = <Box />
    else card = await drawDialog($, elements, dialog, width)
    const isNewlyDeclined = dialog?.type === 'declined' && !declinedCards.has(id)
    if (isNewlyDeclined) declinedCards.add(id)
    // the result row may be drawn already, so it is asked for again.
    if (failedCards.delete(id) || isNewlyDeclined) $.ui.invalidate('ui.render')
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
    const { tool, tool_use_id: id, isExpanded, isErrored } = e.props
    if (e.surface !== 'terminal' || failedCards.has(id)) return next(e)
    // expanded, only a card holds its own result.
    if (isExpanded && treatmentOf(tool) !== 'card') return next(e)
    if (!(await isModDrawn($, e))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    if (tool === DIALOG_TOOL) {
      if (isErrored) return declinedCards.has(id) ? <Box /> : next(e)
      const answers = answersOf(e.props.output)
      if (answers === undefined) return next(e)
      return drawDialog($, elements, { type: 'answered', answers }, rowWidth(e.viewport))
    }
    return treatmentOf(tool) === 'engine' ? next(e) : <Box />
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'ToolGroup' }, async ($, e, next) => {
    const { calls, isExpanded, isCallsOnly } = e.props
    const grouped = calls.map(call => ({
      call,
      dialog: call.tool === DIALOG_TOOL ? dialogOf(call) : undefined,
    }))
    const hasEngineRow = grouped.some(
      ({ call, dialog }) => treatmentOf(call.tool) === 'engine' && dialog === undefined,
    )
    if (e.surface !== 'terminal' || isExpanded || hasEngineRow) return next(e)
    if (!(await isModDrawn($, e))) return next(e)
    const elements = $.ui.resolve(e)
    const { Box } = elements
    const width = rowWidth(e.viewport)
    const scope = hoverScope('group', e.requestId)
    const cards = await Promise.all(
      grouped.flatMap(({ call, dialog }, index) => {
        if (dialog !== undefined) return [drawDialog($, elements, dialog, width)]
        if (treatmentOf(call.tool) !== 'card') return []
        const id = call.tool_use_id ?? `${e.requestId}:${index}`
        return [drawCall($, elements, call, id, width, { scope })]
      }),
    )
    // the line of a failed group says only what its cards already do.
    const hasFailure = calls.some(call => call.isErrored || call.isInterrupted)
    return (
      <Box flexDirection="column">
        {cards}
        {isCallsOnly === false && !hasFailure && (await next(e))}
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
