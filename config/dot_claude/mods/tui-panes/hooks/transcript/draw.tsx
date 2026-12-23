import type { Elements, RenderElement } from 'claude-code'

import { clean } from '../shared/clean'
import { PALETTE, STATE_MARKS, type Colors } from '../shared/theme'
import { cellWidth, cut, padEnd } from '../shared/text'
import { DIFF_LINE_LIMIT, type DiffRow } from './diff'
import { cardLayout, GAP_CELLS, KIND_CELLS } from './layout'
import type { Card, CardState } from './tool-card'

type Terminal = Elements['terminal']

/** border and padding, both sides. */
const FRAME_CELLS = 4
const PROMPT_MARK = '> '
const REPLY_MARK = '● '

function markColor(state: CardState, colors: Colors): string {
  if (state === 'done') return colors.ok
  if (state === 'failed') return colors.error
  if (state === 'running' || state === 'background') return colors.warning
  return colors.muted
}

function frameColor(state: CardState, colors: Colors, isDimmed: boolean): string {
  if (isDimmed) return colors.line
  if (state === 'failed') return colors.error
  if (state === 'running' || state === 'background') return colors.warning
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

export type CardDrawing = {
  card: Card
  toolUseId: string
  width: number
  colors: Colors
  isDimmed: boolean
  isDiffOpen: boolean
  onToggleDiff: () => unknown
}

export function drawCard(
  elements: Pick<Terminal, 'Box' | 'Text' | 'Button'>,
  { card, toolUseId, width, colors, isDimmed, isDiffOpen, onToggleDiff }: CardDrawing,
): RenderElement {
  const { Box, Text, Button } = elements
  const inner = width - FRAME_CELLS
  const { target, outcome, toggle, secondLine } = cardLayout(card, inner, isDiffOpen)
  const outcomeColor = card.state === 'failed' ? colors.error : colors.muted
  return (
    <Box
      marginTop={1}
      width={width}
      flexDirection="column"
      borderStyle="round"
      borderColor={frameColor(card.state, colors, isDimmed)}
      paddingX={1}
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
        {toggle !== null && (
          <Box marginLeft={GAP_CELLS}>
            <Button key={`diff:${toolUseId}`} plain onPress={onToggleDiff}>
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
