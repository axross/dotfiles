// the mod draws on the terminal's own background. the fills of the pinned header
// and of hovered and expanded rows live in themes/dark.json, which cannot import
// from here.

export const PALETTE = {
  text: '#dfe1e6',
  muted: '#979ba6',
  line: '#383b44',
  // the frame of a card whose work goes on, a little lighter than `line`.
  activeLine: '#5c606c',
  accent: '#9db8ff',
  ok: '#8fd3a0',
  error: '#ff9b93',
  warning: '#ecca7c',
  selectedTabFill: '#9db8ff',
  selectedTabText: '#14161c',
  pillFill: '#33384a',
  addedFill: '#1d3326',
  removedFill: '#3a2224',
  gaugeTrack: '#3b3f4a',
  dimmedText: '#6b6e78',
  dimmedLine: '#33363f',
} as const

export type Colors = {
  text: string
  muted: string
  line: string
  activeLine: string
  promptFrame: string
  accent: string
  ok: string
  error: string
  warning: string
}

const BRIGHT: Colors = {
  text: PALETTE.text,
  muted: PALETTE.muted,
  line: PALETTE.line,
  activeLine: PALETTE.activeLine,
  promptFrame: PALETTE.accent,
  accent: PALETTE.accent,
  ok: PALETTE.ok,
  error: PALETTE.error,
  warning: PALETTE.warning,
}

const DIMMED: Colors = {
  text: PALETTE.dimmedText,
  muted: PALETTE.dimmedText,
  line: PALETTE.dimmedLine,
  activeLine: PALETTE.dimmedLine,
  promptFrame: PALETTE.dimmedLine,
  accent: PALETTE.dimmedText,
  ok: PALETTE.dimmedText,
  error: PALETTE.dimmedText,
  warning: PALETTE.dimmedText,
}

export function colorsFor(isDimmed: boolean): Colors {
  return isDimmed ? DIMMED : BRIGHT
}

export const STATE_MARKS = {
  running: '▶',
  background: '▶',
  done: '✓',
  failed: '✗',
  interrupted: '■',
  stopped: '■',
  denied: '⊘',
  pending: '○',
  waiting: '◆',
  idle: '◇',
  event: '•',
} as const

/** false gives the selected tab and the pill square ends, where the terminal lacks Powerline glyphs. */
export const HAS_ROUNDED_ENDS = true

export const END_CAPS = HAS_ROUNDED_ENDS
  ? { left: '\uE0B6', right: '\uE0B4' }
  : { left: ' ', right: ' ' }

export function endCapStyle(fill: string): { color?: string; backgroundColor?: string } {
  return HAS_ROUNDED_ENDS ? { color: fill } : { backgroundColor: fill }
}
