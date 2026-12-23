import type { ClientSurface } from 'claude-code'

const FRAMES = ['⠋', '⠙', '⠹', '⠸', '⠼', '⠴', '⠦', '⠧', '⠇', '⠏']
const STILL_FRAME = '⠿'
const FRAME_MS = 120

// drawn on the surface's own clock, and the only place that learns of reduced motion.
export default function Spinner(
  props: { count: number; color: string },
  surface: ClientSurface<{ frame: number }>,
) {
  const { Text } = surface.elements
  if (surface.state === undefined) {
    let frame = 0
    surface.setState({ frame })
    surface.every(FRAME_MS, () => {
      if (surface.isMotionReduced) return
      frame += 1
      surface.setState({ frame })
    })
  }
  const frame = surface.state?.frame ?? 0
  const glyph = surface.isMotionReduced ? STILL_FRAME : FRAMES[frame % FRAMES.length]!
  return <Text color={props.color}>{glyph.repeat(props.count)}</Text>
}
