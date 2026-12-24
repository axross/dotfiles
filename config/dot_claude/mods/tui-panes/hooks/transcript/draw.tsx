import type { Elements, RenderElement } from 'claude-code'

import { clean } from '../shared/clean'
import { FRAME_CELLS, GAP_CELLS } from '../shared/segments'
import { PALETTE, STATE_MARKS, type Colors } from '../shared/theme'
import { cellWidth, cut, padEnd } from '../shared/text'
import type { Body } from './body'
import { DIFF_LINE_LIMIT, type DiffRow } from './diff'
import { cardLayout, KIND_CELLS } from './layout'
import type { Card, CardState } from './tool-card'

type Terminal = Elements['terminal']

const PROMPT_MARK = '> '
const REPLY_MARK = '● '
// the line Claude Code puts before a paste; the one after it repeats the id.
const PASTE_OPENING = /^<pasted_content id="([^"]+)">$/

function markColor(state: CardState, colors: Colors): string {
  if (state === 'done') return colors.ok
  if (state === 'failed') return colors.error
  if (state === 'running' || state === 'background' || state === 'waiting') return colors.warning
  if (state === 'event') return colors.accent
  return colors.muted
}

function frameColor(state: CardState, colors: Colors, isDimmed: boolean): string {
  if (isDimmed) return colors.line
  if (state === 'failed') return colors.error
  if (state === 'running' || state === 'background' || state === 'waiting') return colors.activeLine
  return colors.line
}

function diffLines(
  { Text }: Pick<Terminal, 'Text'>,
  rows: readonly DiffRow[],
  inner: number,
  colors: Colors,
): RenderElement[] {
  const shown = rows.slice(0, DIFF_LINE_LIMIT)
  const numberCells = Math.max(...shown.map(row => String(row.lineNumber).length))
  const lines = shown.map(row => {
    const line = `${String(row.lineNumber).padStart(numberCells)} ${row.sign} ${row.text}`
    if (row.sign === ' ') return <Text color={colors.muted}>{cut(line, inner)}</Text>
    const fill = row.sign === '+' ? PALETTE.addedFill : PALETTE.removedFill
    return (
      <Text color={colors.text} backgroundColor={fill}>
        {padEnd(cut(line, inner), inner)}
      </Text>
    )
  })
  const hidden = rows.length - shown.length
  if (hidden > 0) {
    lines.push(<Text color={colors.muted}>{cut(`+${hidden} lines · Ctrl+O`, inner)}</Text>)
  }
  return lines
}

function bodyRows(
  { Box, Text, Code }: Pick<Terminal, 'Box' | 'Text' | 'Code'>,
  { parts, notes }: Body,
  inner: number,
  colors: Colors,
  errorColor: string,
): RenderElement[] {
  if (parts.length === 0 && notes.length === 0) return []
  const tones = { error: errorColor, warning: colors.error }
  const drawn = parts.map((part, index) => (
    <Box marginTop={index === 0 ? 0 : 1} flexDirection="column">
      {part.type === 'text' && (
        <Text color={part.tone ? tones[part.tone] : colors.text}>{part.text}</Text>
      )}
      {part.type === 'source' && (
        <Code source={part.text} path={part.path} startLine={part.startLine} />
      )}
      {part.type === 'diff' && <Code source={part.text} path={part.path} format="diff" />}
    </Box>
  ))
  return [
    <Text color={colors.line}>{'─'.repeat(inner)}</Text>,
    ...drawn,
    ...notes.map(note => <Text color={colors.muted}>{note}</Text>),
  ]
}

export type DiffToggle = { key: string; isOpen: boolean; onPress: () => unknown }

export type CardDrawing = {
  card: Card
  width: number
  colors: Colors
  isDimmed: boolean
  /** false draws the row without a frame, its words where a framed card has them. */
  isFramed?: boolean
  /** for a card with a diff. */
  diffToggle?: DiffToggle
  /** for a card that may run or be in background, whose mark then turns. */
  spinnerKey?: string
  /** the whole of an expanded card, under a rule in place of the diff and its toggle. */
  body?: Body
  /** turns the frame blue under the pointer, together with every card of the scope. */
  hoverScope?: string
}

export function drawCard(
  elements: Pick<Terminal, 'Box' | 'Text' | 'Button' | 'Link' | 'Client' | 'Code'>,
  drawing: CardDrawing,
): RenderElement {
  const {
    card,
    width,
    colors,
    isDimmed,
    isFramed = true,
    diffToggle,
    spinnerKey,
    body,
    hoverScope,
  } = drawing
  const { Box, Text, Button, Link, Client } = elements
  const inner = width - FRAME_CELLS
  const isDiffOpen = diffToggle?.isOpen ?? false
  // without its diff, the header of an expanded card keeps no room for a toggle.
  const header = body === undefined ? card : { ...card, diff: [] }
  const { target, targetHref, outcome, toggle, secondLine } = cardLayout(header, inner, isDiffOpen)
  const outcomeColor = card.state === 'failed' ? colors.error : colors.muted
  const isUnfinished = card.state === 'running' || card.state === 'background'
  const turning = isUnfinished ? spinnerKey : undefined
  const linked = (words: string, href: string | undefined) =>
    href === undefined ? words : <Link href={href} label={words} />
  return (
    <Box
      marginTop={1}
      width={width}
      flexDirection="column"
      {...(isFramed
        ? {
            borderStyle: 'round' as const,
            borderColor: frameColor(card.state, colors, isDimmed),
            paddingX: 1,
            ...(hoverScope !== undefined && {
              hover: { scope: hoverScope, borderColor: colors.accent },
            }),
          }
        : { paddingX: FRAME_CELLS / 2 })}
    >
      <Box width={inner}>
        {turning !== undefined && (
          <Client
            key={turning}
            module="../client/spinner.tsx"
            props={{ count: 1, color: markColor(card.state, colors) }}
            width={1}
          />
        )}
        <Text color={markColor(card.state, colors)}>
          {turning === undefined ? `${STATE_MARKS[card.state]} ` : ' '}
        </Text>
        <Text color={colors.muted}>{padEnd(card.kind, KIND_CELLS)}</Text>
        <Text color={targetHref === undefined ? colors.text : colors.accent} wrap="truncate-end">
          {linked(target, targetHref)}
        </Text>
        <Box flexGrow={1} />
        {outcome?.type === 'text' && <Text color={outcomeColor}>{outcome.text}</Text>}
        {outcome?.type === 'counts' && (
          <Text color={colors.ok}>
            {`+${outcome.added} `}
            <Text color={colors.error}>{`-${outcome.removed}`}</Text>
          </Text>
        )}
        {toggle !== null && diffToggle !== undefined && (
          <Box marginLeft={GAP_CELLS}>
            <Button key={diffToggle.key} plain onPress={diffToggle.onPress}>
              <Text color={colors.accent}>{toggle}</Text>
            </Button>
          </Box>
        )}
      </Box>
      {secondLine !== null && (
        <Text color={secondLine.href === undefined ? outcomeColor : colors.accent}>
          {' '.repeat(secondLine.indent)}
          {linked(secondLine.text, secondLine.href)}
        </Text>
      )}
      {isDiffOpen && card.diff.length > 0 && diffLines(elements, card.diff, inner, colors)}
      {body !== undefined && bodyRows(elements, body, inner, colors, outcomeColor)}
    </Box>
  )
}

function withoutPasteTags(text: string): string {
  const lines = text.split('\n')
  const dropped = new Set<number>()
  for (let at = 0; at < lines.length; at += 1) {
    const id = PASTE_OPENING.exec(lines[at] ?? '')?.[1]
    const end = id === undefined ? -1 : lines.indexOf(`</pasted_content id="${id}">`, at + 1)
    if (end === -1) continue
    // Claude Code starts a prompt that begins with a paste with blank lines.
    const isAtStart = lines.slice(0, at).every(line => line.trim() === '')
    if (isAtStart) for (let above = 0; above < at; above += 1) dropped.add(above)
    dropped.add(at).add(end)
    at = end
  }
  return lines.filter((_, index) => !dropped.has(index)).join('\n')
}

export function drawPrompt(
  { Box, Text }: Pick<Terminal, 'Box' | 'Text'>,
  prompt: string,
  width: number,
  colors: Colors,
): RenderElement {
  return (
    <Box
      marginTop={1}
      width={width}
      borderStyle="round"
      borderColor={colors.promptFrame}
      paddingX={1}
    >
      <Text color={colors.accent}>{PROMPT_MARK}</Text>
      <Box width={width - FRAME_CELLS - cellWidth(PROMPT_MARK)}>
        <Text color={colors.text}>{withoutPasteTags(clean(prompt)).trimEnd()}</Text>
      </Box>
    </Box>
  )
}

export function drawDimmedReply(
  { Box, Text, Markdown }: Pick<Terminal, 'Box' | 'Text' | 'Markdown'>,
  reply: { text: string; isFirstOfReply: boolean },
  width: number,
  colors: Colors,
): RenderElement {
  const markCells = cellWidth(REPLY_MARK)
  return (
    <Box marginTop={1} width={width}>
      <Text color={colors.muted}>{reply.isFirstOfReply ? REPLY_MARK : ' '.repeat(markCells)}</Text>
      <Box width={width - markCells} flexDirection="column">
        <Markdown text={clean(reply.text)} dimColor />
      </Box>
    </Box>
  )
}
