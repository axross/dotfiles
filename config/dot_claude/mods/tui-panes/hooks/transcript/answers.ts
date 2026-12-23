import { clean, cleanLine } from '../shared/clean'
import { GAP_CELLS } from '../shared/segments'
import { cellWidth, padEnd, wrapLines } from '../shared/text'
import { fields, list, string } from '../shared/values'
import type { Card } from './tool-card'

export const DIALOG_TOOL = 'AskUserQuestion'
export const DIALOG_KIND = 'Asked'
/** the output of a dialog closed with Esc. */
const DECLINED_OUTPUT = 'User rejected tool use'
/** narrower than this, an answer goes under its header. */
const NARROWEST_ANSWER_CELLS = 16

export type Answer = { header: string; answer: string; note?: string }

export type Dialog =
  | { type: 'answered'; answers: readonly Answer[] }
  | { type: 'declined'; headers: readonly string[] }

/**
 * the answers of a dialog that the person finished. one that resolved itself,
 * asked for another round, got a free response or left a question open has none.
 */
export function answersOf(output: unknown): Answer[] | undefined {
  const { questions, answers, annotations, response, afkTimeoutMs, followUp } = fields(output)
  if (afkTimeoutMs !== undefined || followUp || string(response).trim() !== '') return undefined
  const found: Answer[] = []
  for (const asked of list(questions)) {
    const question = string(asked.question)
    const header = cleanLine(string(asked.header))
    const answer = clean(string(fields(answers)[question])).trim()
    if (header === '' || answer === '') return undefined
    const note = clean(string(fields(fields(annotations)[question]).notes)).trim()
    found.push({ header, answer, ...(note !== '' && { note }) })
  }
  return found.length === 0 ? undefined : found
}

export type DialogCall = {
  input: unknown
  output?: unknown
  isRunning: boolean
  isErrored: boolean
  isInterrupted: boolean
}

function declinedHeaders(call: DialogCall): string[] | undefined {
  if (!call.isInterrupted || call.output !== DECLINED_OUTPUT) return undefined
  const headers = list(fields(call.input).questions).map(asked => cleanLine(string(asked.header)))
  return headers.length === 0 || headers.includes('') ? undefined : headers
}

/** undefined leaves the call to Claude Code's drawing. */
export function dialogOf(call: DialogCall): Dialog | undefined {
  if (call.isRunning) return undefined
  if (call.isErrored) {
    const headers = declinedHeaders(call)
    return headers && { type: 'declined', headers }
  }
  const answers = answersOf(call.output)
  return answers && { type: 'answered', answers }
}

export function declinedCard(headers: readonly string[]): Card {
  return {
    state: 'denied',
    kind: DIALOG_KIND,
    target: { head: headers.join(', '), path: '' },
    outcome: { type: 'text', text: 'declined' },
    diff: [],
  }
}

/** a line of the answers' card, after its mark and kind. */
export type AnswerLine = { header: string; text: string; isNote: boolean }

function wrapped(text: string, cells: number): string[] {
  return text.split('\n').flatMap(line => wrapLines(line, cells, Infinity))
}

function answerTexts({ answer, note }: Answer, cells: number): Array<Omit<AnswerLine, 'header'>> {
  const answerLines = wrapped(answer, cells).map(text => ({ text, isNote: false }))
  const noteLines = note === undefined ? [] : wrapped(`note: ${note}`, cells)
  return [...answerLines, ...noteLines.map(text => ({ text, isNote: true }))]
}

/** headers in a column beside the answers, or each above its answer in `cells`. */
export function answerLines(answers: readonly Answer[], cells: number): AnswerLine[] {
  const headerCells = Math.max(...answers.map(({ header }) => cellWidth(header)))
  const besideCells = cells - headerCells - GAP_CELLS
  if (besideCells < NARROWEST_ANSWER_CELLS) {
    return answers.flatMap(answer => [
      ...wrapped(answer.header, cells).map(header => ({ header, text: '', isNote: false })),
      ...answerTexts(answer, cells).map(line => ({ header: '', ...line })),
    ])
  }
  return answers.flatMap(answer =>
    answerTexts(answer, besideCells).map((line, index) => ({
      header: padEnd(index === 0 ? answer.header : '', headerCells + GAP_CELLS),
      ...line,
    })),
  )
}
