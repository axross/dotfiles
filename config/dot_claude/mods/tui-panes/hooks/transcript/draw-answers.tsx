import type { Elements, RenderElement } from 'claude-code'

import { FRAME_CELLS, MARK_CELLS } from '../shared/segments'
import { STATE_MARKS, type Colors } from '../shared/theme'
import { padEnd } from '../shared/text'
import { answerLines, DIALOG_KIND, type Answer } from './answers'
import { KIND_CELLS } from './layout'

type Terminal = Elements['terminal']

export function drawAnswers(
  { Box, Text }: Pick<Terminal, 'Box' | 'Text'>,
  answers: readonly Answer[],
  width: number,
  colors: Colors,
): RenderElement {
  const inner = width - FRAME_CELLS
  const lines = answerLines(answers, inner - MARK_CELLS - KIND_CELLS)
  return (
    <Box
      marginTop={1}
      width={width}
      flexDirection="column"
      borderStyle="round"
      borderColor={colors.line}
      paddingX={1}
    >
      {lines.map((line, index) => (
        <Box width={inner}>
          <Text color={colors.ok}>{padEnd(index === 0 ? STATE_MARKS.done : '', MARK_CELLS)}</Text>
          <Text color={colors.muted}>{padEnd(index === 0 ? DIALOG_KIND : '', KIND_CELLS)}</Text>
          {line.header !== '' && <Text color={colors.muted}>{line.header}</Text>}
          {line.text !== '' && (
            <Text color={line.isNote ? colors.muted : colors.text}>{line.text}</Text>
          )}
        </Box>
      ))}
    </Box>
  )
}
