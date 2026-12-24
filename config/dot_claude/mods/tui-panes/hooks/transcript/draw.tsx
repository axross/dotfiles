import type { Elements, RenderElement } from 'claude-code'

import { clean } from '../shared/clean'
import { FRAME_CELLS, GAP_CELLS } from '../shared/segments'
import { PALETTE, STATE_MARKS, type Colors } from '../shared/theme'
import { cellWidth, cut, padEnd } from '../shared/text'
import { DIFF_LINE_LIMIT, type DiffRow } from './diff'
import { cardLayout, KIND_CELLS } from './layout'
import type { Card, CardState } from './tool-card'

type Terminal = Elements['terminal']

const PROMPT_MARK = '> '
const REPLY_MARK = '● '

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
  if (state === 'running' || state === 'background' || state === 'waiting') return colors.warning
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
}

export function drawCard(
  elements: Pick<Terminal, 'Box' | 'Text' | 'Button'>,
  { card, width, colors, isDimmed, isFramed = true, diffToggle }: CardDrawing,
): RenderElement {
  const { Box, Text, Button } = elements
  const inner = width - FRAME_CELLS
  const isDiffOpen = diffToggle?.isOpen ?? false
  const { target, outcome, toggle, secondLine } = cardLayout(card, inner, isDiffOpen)
  const outcomeColor = card.state === 'failed' ? colors.error : colors.muted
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
          }
        : { paddingX: FRAME_CELLS / 2 })}
    >
      <Box width={inner}>
        <Text color={markColor(card.state, colors)}>{`${STATE_MARKS[card.state]} `}</Text>
        <Text color={colors.muted}>{padEnd(card.kind, KIND_CELLS)}</Text>
        <Text color={colors.text} wrap="truncate-end">
          {target}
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
      {secondLine !== null && <Text color={outcomeColor}>{`  ${secondLine}`}</Text>}
      {isDiffOpen && card.diff.length > 0 && diffLines(elements, card.diff, inner, colors)}
    </Box>
  )
}

export function drawPrompt(
  { Box, Text }: Pick<Terminal, 'Box' | 'Text'>,
  prompt: string,
  width: number,
  colors: Colors,
): RenderElement {
  return (
    <Box marginTop={1} width={width} borderStyle="round" borderColor={colors.line} paddingX={1}>
      <Text color={colors.accent}>{PROMPT_MARK}</Text>
      <Box width={width - FRAME_CELLS - cellWidth(PROMPT_MARK)}>
        <Text color={colors.text}>{clean(prompt).trimEnd()}</Text>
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
