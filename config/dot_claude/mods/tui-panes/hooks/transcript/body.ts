import { clean, cleanLine } from '../shared/clean'
import { counted } from '../shared/format'
import { fields, number, optional, string, type Fields } from '../shared/values'
import { backgroundTaskId } from './background'
import { hunkHeader, patchHunks, type CleanHunk } from './diff'
import { errorText } from './failure'
import { documentLabel, readLineCount, type ToolCall } from './tool-card'

/** of a tree's texts, Claude Code draws this many characters, in the order written. */
export const CARD_CHARACTER_LIMIT = 100_000
// the header, its second line, the rule and the cut note take up to this many
// rows of the card's width, and a header's link its address besides.
const ROWS_AROUND_THE_BODY = 4
const ADDRESS_CHARACTERS = 2048
const BYTES_PER_KB = 1024
// in JSON, a run this long with no space or punctuation is taken for encoded data.
const ENCODED_RUN = /(?:data:[\w.+/-]*(?:;[\w.+=-]*)*;base64,[A-Za-z0-9+/]*|[A-Za-z0-9+/]{1024,})={0,2}/g

/** an error takes the colour of the call's outcome, a warning is red on any call. */
type TextPart = { type: 'text'; text: string; tone?: 'error' | 'warning' }
type SourcePart = { type: 'source'; text: string; path: string; startLine: number }
type Part = TextPart | SourcePart | { type: 'diff'; hunks: readonly CleanHunk[]; path: string }

export type BodyPart = TextPart | SourcePart | { type: 'diff'; text: string; path: string }

/** what an expanded card holds under its rule. */
export type Body = { parts: readonly BodyPart[]; notes: readonly string[] }

function plain(text: string): string {
  return clean(text.replace(/\r\n/g, '\n')).replace(/\n+$/, '')
}

function textPart(text: string, tone?: TextPart['tone']): TextPart[] {
  const shown = plain(text)
  return shown === '' ? [] : [{ type: 'text', text: shown, ...(tone && { tone }) }]
}

function sourcePart(source: string, path: unknown, startLine: number): Part[] {
  const text = clean(source.replace(/\r\n/g, '\n'))
  if (text === '') return []
  return [{ type: 'source', text, path: cleanLine(string(path)), startLine: Math.max(1, startLine) }]
}

function decodedBytes(encoded: string): number {
  const data = encoded.slice(encoded.indexOf(',') + 1).replace(/=+$/, '')
  return Math.floor((data.length * 3) / 4)
}

function imageMark(bytes: number): string {
  return `[image, ${Math.max(1, Math.round(bytes / BYTES_PER_KB))} KB]`
}

/** the field in which an image or binary block holds its base64. */
function encodedKey(block: Fields): 'base64' | 'blob' | 'data' | undefined {
  if (typeof block.base64 === 'string') return 'base64'
  // an MCP resource names its uri beside its blob; other fields named blob are not data.
  if (typeof block.blob === 'string' && typeof block.uri === 'string') return 'blob'
  const isEncoded = block.type === 'base64' || block.type === 'image' || block.type === 'audio'
  return isEncoded && typeof block.data === 'string' ? 'data' : undefined
}

function encodedData(block: Fields): string | undefined {
  const key = encodedKey(block)
  return key === undefined ? undefined : string(block[key])
}

function masked(text: string): string {
  return text.replace(ENCODED_RUN, run => imageMark(decodedBytes(run)))
}

function json(value: unknown): string {
  const shown = JSON.stringify(
    value,
    (_, field: unknown) => {
      if (typeof field === 'string') return masked(field)
      // only the data gives way: the fields beside it say what the call did.
      const block = fields(field)
      const key = encodedKey(block)
      return key === undefined
        ? field
        : { ...block, [key]: imageMark(decodedBytes(string(block[key]))) }
    },
    2,
  )
  return shown ?? ''
}

function blockText(value: unknown): string {
  const block = fields(value)
  const data =
    encodedData(block) ?? encodedData(fields(block.source)) ?? encodedData(fields(block.resource))
  if (data !== undefined) return imageMark(decodedBytes(data))
  return block.type === 'text' && typeof block.text === 'string' ? masked(block.text) : json(value)
}

function isBlocks(value: unknown): value is unknown[] {
  return Array.isArray(value) && value.every(item => typeof fields(item).type === 'string')
}

/** a string as it is, the text of its text blocks or of `result`, else JSON. */
function resultText(output: unknown): string {
  if (typeof output === 'string') return masked(output)
  const { content, result } = fields(output)
  const blocks = Array.isArray(output) ? output : content
  if (isBlocks(blocks)) return blocks.map(blockText).join('\n')
  return typeof result === 'string' ? masked(result) : json(output)
}

function writtenPart(content: string, path: unknown): Part[] {
  return sourcePart(content.replace(/\r?\n$/, ''), path, 1)
}

function inputParts({ tool, input }: ToolCall): Part[] {
  const { command, content, file_path: path, prompt } = fields(input)
  const isShell = tool === 'Bash' || tool === 'PowerShell'
  if (isShell && typeof command === 'string') return textPart(`$ ${command}`)
  if (tool === 'Write' && typeof content === 'string') return writtenPart(content, path)
  if (tool === 'Agent' && typeof prompt === 'string') return textPart(prompt)
  return textPart(json(input))
}

function cellSource(cell: unknown): string {
  const { source } = fields(cell)
  if (typeof source === 'string') return source
  return Array.isArray(source) ? source.join('') : json(cell)
}

function readParts(output: Fields, path: unknown): Part[] | undefined {
  const file = fields(output.file)
  if (output.type === 'image') {
    return textPart(imageMark(number(file.originalSize) ?? decodedBytes(string(file.base64))))
  }
  const label = documentLabel(output)
  if (label !== undefined) return textPart(label)
  if (Array.isArray(file.cells)) return file.cells.flatMap(cell => textPart(cellSource(cell)))
  if (typeof file.content !== 'string') return undefined
  const lines = readLineCount(file)
  const read =
    lines === undefined ? file.content : file.content.split('\n').slice(0, lines).join('\n')
  return sourcePart(read, path, number(file.startLine) ?? 1)
}

// the person may have changed a file's content before allowing the write.
function landedParts(call: ToolCall, output: Fields): Part[] {
  const { content } = output
  if (call.tool !== 'Write' || typeof content !== 'string') return inputParts(call)
  return writtenPart(content, fields(call.input).file_path)
}

// a result with no diff, as when the diff timed out, leaves what was written or asked.
function changeParts(call: ToolCall, output: Fields): Part[] | undefined {
  if (call.tool === 'Write' && output.type === 'create') return landedParts(call, output)
  if (!Array.isArray(output.structuredPatch)) return undefined
  const hunks = patchHunks(output.structuredPatch)
  if (hunks.length === 0) return landedParts(call, output)
  return [{ type: 'diff', hunks, path: cleanLine(string(fields(call.input).file_path)) }]
}

function commandParts(call: ToolCall, output: Fields): Part[] | undefined {
  const { stdout, stderr, isImage } = output
  if (typeof stdout !== 'string' && typeof stderr !== 'string') return undefined
  const shown = isImage === true ? imageMark(decodedBytes(string(stdout))) : string(stdout)
  const streams = [shown, string(stderr)].map(plain).filter(stream => stream !== '')
  return [...inputParts(call), ...textPart(streams.join('\n'))]
}

function matches(output: Fields): string | undefined {
  if (output.mode === 'content' || output.mode === 'count') {
    return typeof output.content === 'string' ? output.content : undefined
  }
  return Array.isArray(output.filenames) ? output.filenames.join('\n') : undefined
}

// the header may cut a long pattern and never names the other options.
function searchParts(call: ToolCall, output: Fields): Part[] | undefined {
  const found = matches(output)
  return found === undefined ? undefined : [...inputParts(call), ...textPart(found)]
}

function reportText(output: Fields): string | undefined {
  const handedBack = fields(output.handbackReport).text
  if (typeof handedBack === 'string') return masked(handedBack)
  return isBlocks(output.content) ? output.content.map(blockText).join('\n') : undefined
}

function agentParts(call: ToolCall, output: Fields): Part[] | undefined {
  const report = reportText(output)
  const warning = textPart(string(fields(output.handbackReport).warning), 'warning')
  if (report === undefined && warning.length === 0) return undefined
  return [...inputParts(call), ...warning, ...textPart(report ?? resultText(output))]
}

/** undefined for a shape the tool's own reader does not know. */
function toolParts(call: ToolCall): Part[] | undefined {
  const output = fields(call.output)
  switch (call.tool) {
    case 'Bash':
    case 'PowerShell':
      return commandParts(call, output)
    case 'Read':
      return readParts(output, fields(call.input).file_path)
    case 'Write':
    case 'Edit':
      return changeParts(call, output)
    case 'Grep':
    case 'Glob':
      return searchParts(call, output)
    case 'Agent':
      return agentParts(call, output)
    default:
      return undefined
  }
}

function callParts(call: ToolCall): Part[] {
  if (call.isRunning || call.output === undefined) return inputParts(call)
  if (call.isErrored || call.isInterrupted) {
    return [...inputParts(call), ...textPart(masked(errorText(call.output)), 'error')]
  }
  // an agent's launch result only names the launch.
  if (call.tool === 'Agent' && backgroundTaskId(call.tool, call.output) !== undefined) {
    return inputParts(call)
  }
  return toolParts(call) ?? [...inputParts(call), ...textPart(resultText(call.output))]
}

// a cut between the two halves of a character would leave neither.
function cutWithin(line: string, length: number): string {
  const isHalved = /[\uD800-\uDBFF]/.test(line.charAt(length - 1))
  return line.slice(0, isHalved ? length - 1 : length)
}

function cutNotes(lines: number, isLineCut: boolean): string[] {
  const rest = isLineCut ? 'the rest of a line' : ''
  const whole = lines > 0 ? counted(lines, isLineCut ? 'more line' : 'line') : ''
  const leftOut = [rest, whole].filter(words => words !== '').join(' and ')
  return leftOut === '' ? [] : [`cut: ${leftOut} left out`]
}

function isWarning(part: Part): part is TextPart & { tone: 'warning' } {
  return part.type === 'text' && part.tone === 'warning'
}

/** keeps whole lines while they fit, and counts the ones that do not. */
function fitted(parts: readonly Part[], limit: number): Body {
  // a warning's room is taken first, so it is never what a cut leaves out.
  const warned = parts.filter(isWarning).reduce((sum, part) => sum + part.text.length + 1, 0)
  const budget = limit - warned
  let room = budget
  let leftOut = 0
  let isFull = false
  let isLineCut = false

  // a diff is cut at line ends; other parts show a start of their first line.
  const keep = (lines: readonly string[], isDiff = false): string[] => {
    const kept: string[] = []
    for (const line of lines) {
      if (!isFull && line.length <= room) {
        kept.push(line)
        room -= line.length + 1
        continue
      }
      // a line no card could hold, or one that would leave its part empty.
      const isCutWithin = line.length > budget || (!isDiff && !kept.some(Boolean))
      if (!isFull && isCutWithin && room > 0) {
        kept.push(cutWithin(line, room))
        isLineCut = true
      } else leftOut += 1
      isFull = true
    }
    return kept
  }

  const drawn: BodyPart[] = []
  for (const part of parts) {
    if (isWarning(part)) {
      drawn.push(part)
      continue
    }
    if (part.type !== 'diff') {
      const text = keep(part.text.split('\n')).join('\n')
      if (text !== '') drawn.push({ ...part, text })
      continue
    }
    const hunks = part.hunks.flatMap(hunk => {
      // a cut hunk's header is no longer than the whole one's.
      if (!isFull) room -= hunkHeader(hunk).length + 1
      const lines = keep(hunk.lines, true)
      return lines.length === 0 ? [] : [{ ...hunk, lines }]
    })
    const text = hunks.map(hunk => [hunkHeader(hunk), ...hunk.lines].join('\n')).join('\n')
    if (text !== '') drawn.push({ type: 'diff', text, path: part.path })
  }
  return { parts: drawn, notes: cutNotes(leftOut, isLineCut) }
}

function bodyOf(parts: readonly Part[], notes: readonly string[], width: number): Body {
  const around = width * ROWS_AROUND_THE_BODY + ADDRESS_CHARACTERS + notes.join('').length
  const body = fitted(parts, CARD_CHARACTER_LIMIT - around)
  return { parts: body.parts, notes: [...notes, ...body.notes] }
}

function savedNotes(output: Fields): string[] {
  const path = optional(output.persistedOutputPath) ?? optional(output.rawOutputPath)
  return path === undefined ? [] : [`part of the output · all of it is in ${cleanLine(path)}`]
}

export function callBody(call: ToolCall, width: number): Body {
  return bodyOf(callParts(call), savedNotes(fields(call.output)), width)
}

export function noticeBody(summary: string, width: number): Body {
  return bodyOf(textPart(summary), [], width)
}
