import { cellWidth } from './text'

// every string from outside the mod goes through here before it is fitted or
// drawn: Claude Code refuses a drawing that holds a control character.

const ANSI_SEQUENCE =
  /\x1B(?:\[[0-?]*[ -/]*[@-~]|\][\s\S]*?(?:\x07|\x1B\\)|[P_^X][\s\S]*?\x1B\\|[ -/]*[0-~])|\x9B[0-?]*[ -/]*[@-~]/g
const CONTROL_EXCEPT_NEWLINE = /[\x00-\x09\x0B-\x1F\x7F-\x9F\u2028\u2029]/g
const TAB_STOP = 4

function expandTabs(line: string): string {
  const [first = '', ...parts] = line.split('\t')
  // measuring is slow, and most lines hold no tab.
  if (parts.length === 0) return first
  let expanded = first
  // each part is measured once: a whole output can hold thousands of tabs.
  let cells = cellWidth(first)
  for (const part of parts) {
    const toNextStop = TAB_STOP - (cells % TAB_STOP)
    expanded += ' '.repeat(toNextStop) + part
    cells += toNextStop + cellWidth(part)
  }
  return expanded
}

export function clean(text: string): string {
  return text
    .replace(ANSI_SEQUENCE, '')
    .split('\n')
    .map(expandTabs)
    .join('\n')
    .replace(CONTROL_EXCEPT_NEWLINE, ' ')
}

export function cleanLine(text: string): string {
  return clean(text)
    .replace(/\s*\n\s*/g, ' ')
    .trim()
}
