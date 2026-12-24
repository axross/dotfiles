import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { cellWidth } from '../hooks/shared/text'

export const PLUGIN = 'tui-panes'
export const CWD = '/repo'

/** what the mod reads from the engine while it draws. */
export function stubEngine(on: On, { isScreenReader = false } = {}): void {
  on('session.info', () => ({ value: { transcriptPath: '', isScreenReader } }))
  on('session.cwd', () => ({ value: CWD }))
}

export function openDrawer(on: On): void {
  on('state.get', { plugin: 'tui-panes', key: 'isDrawerOpen' }, () => ({
    value: { value: true, version: 1 },
  }))
}

type Node =
  | {
      type?: string
      props?: Record<string, any>
      /** a Box's hover styles, which a drawing keeps beside its props. */
      hover?: Record<string, unknown>
      children?: unknown[]
    }
  | string

export function textOf(node: unknown): string {
  if (typeof node === 'string') return node
  const element = node as Exclude<Node, string>
  if (element?.type === 'Markdown') return String(element.props?.text ?? '')
  if (element?.type === 'Link') return String(element.props?.label ?? '')
  if (element?.type === 'Code') return String(element.props?.source ?? '')
  return (element?.children ?? []).map(textOf).join('')
}

export function elements(node: unknown, type: string): Array<Exclude<Node, string>> {
  if (typeof node !== 'object' || node === null) return []
  const element = node as Exclude<Node, string>
  const nested = (element.children ?? []).flatMap(child => elements(child, type))
  return element.type === type ? [element, ...nested] : nested
}

/** the cards of a drawing, each a bordered box. */
export function cards(tree: unknown): Array<Exclude<Node, string>> {
  return elements(tree, 'Box').filter(box => box.props?.borderStyle === 'round')
}

/** stands for the spinner of a card among its words. */
export const SPINNER = '⠋'

/** the words of a card's first line, in order: mark, kind, target, outcome, toggle. */
export function line(card: unknown): string[] {
  const row = (card as { children: unknown[] }).children[0] as { children: unknown[] }
  const words = row.children.map(child =>
    elements(child, 'Client').length > 0 ? SPINNER : textOf(child),
  )
  // the blank after a spinner is no word.
  return words.filter(text => text !== '' && text !== ' ')
}

/** the lines of a card under its first one. */
export function rest(card: unknown): string[] {
  return (card as { children: unknown[] }).children.slice(1).map(textOf).filter(text => text !== '')
}

function cellsNeeded(node: unknown): number {
  if (typeof node === 'string') return cellWidth(node)
  const element = node as Exclude<Node, string>
  // the spinner, which draws one cell for each of its count.
  if (element.type === 'Client') return Number(element.props?.props?.count ?? 0)
  if (element.type !== 'Box') return cellWidth(textOf(element))
  const props = element.props ?? {}
  const parts = (element.children ?? []).map(cellsNeeded)
  const content =
    props.flexDirection === 'column'
      ? Math.max(0, ...parts)
      : parts.reduce((sum, part) => sum + part, 0)
  const frame = props.borderStyle ? 4 : 0
  return content + frame + (props.marginLeft ?? 0)
}

/** every box of a set width whose content needs more cells than it has. */
export function overflows(tree: unknown): string[] {
  return elements(tree, 'Box')
    .filter(box => typeof box.props?.width === 'number' && cellsNeeded(box) > box.props.width)
    .map(box => `${cellsNeeded(box)} > ${box.props?.width}: ${textOf(box)}`)
}

export function renderToolUse(
  $: Engine,
  props: { tool: string; input: unknown; output?: unknown; [name: string]: unknown },
  { columns = 110, id = 'toolu_1' } = {},
) {
  return $.ui.render({
    component: 'ToolUse',
    surface: 'terminal',
    requestId: id,
    props: { tool_use_id: id, isRunning: false, isErrored: false, isInterrupted: false, ...props },
    viewport: { columns, rows: 40 },
  })
}

export function renderToolResult(
  $: Engine,
  props: { tool: string; output?: unknown; [name: string]: unknown },
  { id = 'toolu_1' } = {},
) {
  return $.ui.render({
    component: 'ToolResult',
    surface: 'terminal',
    requestId: id,
    props: { tool_use_id: id, isErrored: false, output: {}, ...props },
    viewport: { columns: 110, rows: 40 },
  })
}

export function patch(...lines: string[]) {
  return [{ oldStart: 40, oldLines: lines.length, newStart: 40, newLines: lines.length, lines }]
}
