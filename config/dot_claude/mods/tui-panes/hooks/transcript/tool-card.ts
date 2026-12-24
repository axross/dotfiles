import type { TuiPanesArtifactPage } from '../../types'
import { cleanLine, clean } from '../shared/clean'
import { compactNumber, counted } from '../shared/format'
import { relativePath } from '../shared/path'
import { fields, number, optional, string, type Fields } from '../shared/values'
import { pageTitle, resultPage, writingTool } from './artifact-pages'
import { backgroundTaskId, type TaskRecord } from './background'
import { changeCounts, diffRows, type DiffRow } from './diff'
import { errorText, failureLine, isDenial } from './failure'

export type ToolCall = {
  tool: string
  input: unknown
  output?: unknown
  isRunning: boolean
  isErrored: boolean
  isInterrupted: boolean
}

export type CardState =
  | 'running'
  | 'background'
  | 'done'
  | 'failed'
  | 'denied'
  | 'interrupted'
  | 'stopped'
  | 'waiting'
  | 'event'

/** the states of a call; a notice has the two others besides. */
type CallState = Exclude<CardState, 'waiting' | 'event'>

export type Target = { head: string; path: string }

export type Outcome =
  | { type: 'text'; text: string }
  | { type: 'counts'; added: number; removed: number }

export type Card = {
  state: CardState
  kind: string
  target: Target
  outcome: Outcome
  diff: readonly DiffRow[]
  link?: CardLink
}

/** the address of a finished `Page` card's page, which the card links. */
export type CardLink = {
  url: string
  /** the newest card of a page gives the address a line; an earlier one links its target. */
  isNewest: boolean
  /** false where the target is the tool's name, which the address may replace. */
  isTitled: boolean
}

export type PageContext = {
  toolUseId: string
  known: (slug: string) => TuiPanesArtifactPage | undefined
}

export type CardContext = {
  cwd: string
  taskRecord: (taskId: string) => TaskRecord | undefined
  /** given for a `Page` card alone; without it the call reads as any MCP call. */
  page?: PageContext
}

/** `hidden` has no row because the pane shows it; `engine` keeps Claude Code's own. */
type Treatment = 'card' | 'hidden' | 'engine'

const HIDDEN_TOOLS = ['TaskCreate', 'TaskUpdate', 'TodoWrite']
/** its answered or dismissed dialogs have cards of their own. */
export const DIALOG_TOOL = 'AskUserQuestion'
const ENGINE_TOOLS = [DIALOG_TOOL, 'ExitPlanMode']

export function treatmentOf(tool: string): Treatment {
  if (HIDDEN_TOOLS.includes(tool)) return 'hidden'
  return ENGINE_TOOLS.includes(tool) ? 'engine' : 'card'
}

function lineCount(text: string): number {
  const body = text.replace(/\n+$/, '')
  return body === '' ? 0 : body.split('\n').length
}

function text(value: string): Outcome {
  return { type: 'text', text: value }
}

function textTarget(value: string): Target {
  return { head: cleanLine(value), path: '' }
}

function pathTarget(value: unknown, cwd: string): Target {
  return { head: '', path: cleanLine(relativePath(string(value), cwd)) }
}

type Description = {
  kind: string
  target: Target
  outcome?: Outcome
  diff?: readonly DiffRow[]
  link?: CardLink
}

/** what stands for a read result that holds pages, not lines. */
export function documentLabel(output: Fields): string | undefined {
  if (output.type === 'pdf') return 'PDF'
  if (output.type !== 'parts') return undefined
  return counted(number(fields(output.file).count) ?? 0, 'page')
}

function readOutcome(output: Fields): Outcome | undefined {
  const file = fields(output.file)
  if (output.type === 'image') return text('image')
  const label = documentLabel(output)
  if (label !== undefined) return text(label)
  if (Array.isArray(file.cells)) return text(counted(file.cells.length, 'cell'))
  const lines = readLineCount(file)
  return lines === undefined ? undefined : text(counted(lines, 'line'))
}

// Claude Code counts the empty text after a file's last newline as a line.
export function readLineCount(file: Fields): number | undefined {
  const lines = number(file.numLines)
  const total = number(file.totalLines)
  if (lines === undefined || total === undefined) return lines
  const content = string(file.content)
  const reachesEnd = (number(file.startLine) ?? 1) + lines - 1 >= total
  const hasEmptyTail = content === '' || content.endsWith('\n')
  return reachesEnd && hasEmptyTail ? Math.max(0, lines - 1) : lines
}

function changeDescription(output: Fields): Pick<Description, 'outcome' | 'diff'> {
  if (!Array.isArray(output.structuredPatch)) return {}
  const diff = diffRows(output.structuredPatch)
  return { outcome: { type: 'counts', ...changeCounts(diff) }, diff }
}

function writeDescription(
  input: Fields,
  output: Fields,
): Pick<Description, 'outcome' | 'diff'> {
  if (output.type !== 'create') return changeDescription(output)
  return { outcome: text(`new, ${counted(lineCount(string(input.content)), 'line')}`) }
}

function commandTarget(command: string): Target {
  const [first = '', ...rest] = clean(command).trim().split('\n')
  const more = rest.length === 0 ? '' : `  +${counted(rest.length, 'line')}`
  return { head: first.trim() + more, path: '' }
}

function commandOutcome(output: Fields): Outcome {
  const lines = lineCount(string(output.stdout)) + lineCount(string(output.stderr))
  return text(counted(lines, 'line'))
}

function searchTarget(input: Fields, pattern: string, cwd: string): Target {
  const folder = pathTarget(input.path, cwd).path
  const head = cleanLine(pattern)
  return folder === '' ? { head, path: '' } : { head: `${head} in `, path: folder }
}

function searchOutcome(output: Fields): Outcome | undefined {
  const isByLine = output.mode === 'content' || output.mode === 'count'
  if (isByLine) {
    const matches = number(output.numMatches)
    if (matches !== undefined) return text(counted(matches, 'match', 'matches'))
    const lines = number(output.numLines)
    return lines === undefined ? undefined : text(counted(lines, 'line'))
  }
  const files = number(output.totalMatches) ?? number(output.numFiles)
  return files === undefined ? undefined : text(counted(files, 'file'))
}

function webSearchOutcome(output: Fields): Outcome | undefined {
  if (!Array.isArray(output.results)) return undefined
  const found = output.results.reduce<number>((sum, result) => {
    const content = fields(result).content
    return sum + (Array.isArray(content) ? content.length : 0)
  }, 0)
  return text(counted(found, 'result'))
}

function agentType(input: Fields, output: Fields): string {
  return cleanLine(string(output.agentType) || string(input.subagent_type) || 'agent')
}

function agentOutcome(input: Fields, output: Fields, tokens: number | undefined): Outcome {
  const used = tokens === undefined ? '' : `, ${compactNumber(tokens)} tokens`
  return text(agentType(input, output) + used)
}

function mcpDescription(tool: string): Description {
  const [, server = '', ...name] = tool.split('__')
  return { kind: 'MCP', target: textTarget(`${server}: ${name.join('__')}`) }
}

// `create_from_type` takes a type's slug, and both `publish` tools create without one.
function isCreation(name: string, slug: unknown): boolean {
  if (name === 'create_from_type') return true
  const isPublish = name === 'publish_files' || name === 'publish_version'
  return isPublish && optional(slug) === undefined
}

function pageDescription(call: ToolCall, context: PageContext): Description {
  const name = writingTool(call.tool) ?? call.tool
  const input = fields(call.input)
  const page = resultPage(call.output)
  const inputSlug = name === 'create_from_type' ? undefined : optional(input.slug)
  const slug = page?.slug ?? inputSlug
  const known = slug === undefined ? undefined : context.known(slug)
  const inputTitle = pageTitle(input.title)
  // a card with no result tells what it asked for; any other follows the page.
  const title =
    page === undefined
      ? (inputTitle ?? known?.title)
      : (known?.title ?? page.title ?? inputTitle)
  return {
    kind: 'Page',
    target: textTarget(title ?? name),
    outcome: text(isCreation(name, input.slug) ? 'created' : 'updated'),
    link: page && {
      url: page.url,
      isTitled: title !== undefined,
      isNewest: known?.newest === undefined || known.newest === context.toolUseId,
    },
  }
}

function describe(call: ToolCall, cwd: string): Description {
  const input = fields(call.input)
  const output = fields(call.output)
  switch (call.tool) {
    case 'Read':
      return { kind: 'Read', target: pathTarget(input.file_path, cwd), outcome: readOutcome(output) }
    case 'Write':
      return { kind: 'Write', target: pathTarget(input.file_path, cwd), ...writeDescription(input, output) }
    case 'Edit':
      return { kind: 'Edit', target: pathTarget(input.file_path, cwd), ...changeDescription(output) }
    case 'Bash':
    case 'PowerShell':
      return { kind: 'Run', target: commandTarget(string(input.command)), outcome: commandOutcome(output) }
    case 'Grep':
      return {
        kind: 'Search',
        target: searchTarget(input, `"${string(input.pattern)}"`, cwd),
        outcome: searchOutcome(output),
      }
    case 'Glob':
      return { kind: 'Find', target: searchTarget(input, string(input.pattern), cwd), outcome: searchOutcome(output) }
    case 'WebFetch': {
      const code = number(output.code)
      return {
        kind: 'Web',
        target: textTarget(string(input.url).replace(/^https?:\/\//, '')),
        outcome: code === undefined ? undefined : text(String(code)),
      }
    }
    case 'WebSearch':
      return { kind: 'Web', target: textTarget(string(input.query)), outcome: webSearchOutcome(output) }
    case 'Agent':
      return {
        kind: 'Agent',
        target: textTarget(string(input.description)),
        outcome: agentOutcome(input, output, number(output.totalTokens)),
      }
    case 'Skill':
      return { kind: 'Skill', target: textTarget(string(input.skill)), outcome: text('loaded') }
    default:
      return call.tool.startsWith('mcp__')
        ? mcpDescription(call.tool)
        : { kind: 'Tool', target: textTarget(call.tool) }
  }
}

function stateOf(call: ToolCall, record: TaskRecord | undefined): CallState {
  if (call.isRunning) return 'running'
  if (call.isInterrupted || fields(call.output).interrupted === true) return 'interrupted'
  if (call.isErrored) return isDenial(errorText(call.output)) ? 'denied' : 'failed'
  if (record === undefined) return 'done'
  return record.status === 'running' ? 'background' : record.status
}

// no record of a background task means it was launched before a resume and never reported.
function recordOf(call: ToolCall, context: CardContext): TaskRecord | undefined {
  const taskId = backgroundTaskId(call.tool, call.output)
  if (taskId === undefined) return undefined
  return context.taskRecord(taskId) ?? { status: 'stopped' }
}

const STATE_WORDS = {
  running: 'running',
  background: 'in background',
  denied: 'denied',
  interrupted: 'interrupted',
  stopped: 'stopped',
} as const

function outcomeOf(
  call: ToolCall,
  state: CallState,
  record: TaskRecord | undefined,
  described: Description,
): Outcome {
  if (state === 'failed') {
    return text(call.isErrored ? failureLine(errorText(call.output)) : 'failed')
  }
  if (state !== 'done') return text(STATE_WORDS[state])
  if (record === undefined) return described.outcome ?? text('done')
  // a background launch result holds no counts; only the task's notice may.
  return call.tool === 'Agent'
    ? agentOutcome(fields(call.input), fields(call.output), record.tokens)
    : text('done')
}

/** what a launch card shows as its target, to keep for the task's notices. */
export function launchTarget(tool: string, input: unknown): string {
  const call = { tool, input, isRunning: true, isErrored: false, isInterrupted: false }
  return describe(call, '').target.head
}

export function toolCard(call: ToolCall, context: CardContext): Card {
  const described =
    context.page === undefined ? describe(call, context.cwd) : pageDescription(call, context.page)
  const record = recordOf(call, context)
  const state = stateOf(call, record)
  return {
    state,
    kind: described.kind,
    target: described.target,
    outcome: outcomeOf(call, state, record, described),
    diff: state === 'done' ? (described.diff ?? []) : [],
    ...(state === 'done' && { link: described.link }),
  }
}
