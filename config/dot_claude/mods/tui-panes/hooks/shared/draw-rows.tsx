import type { Elements, RenderElement } from 'claude-code'

import type { Row, Segment, TextSegment } from './segments'

type Terminal = Elements['terminal']
export type RowElements = Pick<Terminal, 'Box' | 'Text' | 'Button' | 'Link' | 'Client'>
export type Press = (action: string) => unknown

function drawText({ Text, Link }: RowElements, segment: TextSegment): RenderElement {
  return (
    <Text
      color={segment.color}
      backgroundColor={segment.fill}
      bold={segment.bold}
      wrap="truncate-end"
    >
      {segment.href === undefined ? segment.text : <Link href={segment.href} label={segment.text} />}
    </Text>
  )
}

function drawSegment(elements: RowElements, segment: Segment, onPress: Press): RenderElement {
  if ('parts' in segment) {
    const { Button } = elements
    return (
      <Button key={segment.action} plain onPress={() => onPress(segment.action)}>
        {segment.parts.map(part => drawText(elements, part))}
      </Button>
    )
  }
  if ('spinner' in segment) {
    const { Client } = elements
    return (
      <Client
        key={segment.id}
        module="../client/spinner.tsx"
        props={{ count: segment.spinner, color: segment.color }}
      />
    )
  }
  return drawText(elements, segment)
}

export function drawRow(
  elements: RowElements,
  row: Row,
  width: number,
  onPress: Press,
): RenderElement {
  const { Box, Text } = elements
  const draw = (segment: Segment) => drawSegment(elements, segment, onPress)
  return (
    <Box width={width} backgroundColor={row.fill}>
      {row.left.length === 0 && row.right === undefined && <Text> </Text>}
      {row.left.map(draw)}
      {row.right !== undefined && <Box flexGrow={1} />}
      {row.right?.map(draw)}
    </Box>
  )
}
