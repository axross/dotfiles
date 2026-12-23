import { END_CAPS, endCapStyle, PALETTE } from '../shared/theme'
import { segmentsCells, type PressSegment, type Row, type TextSegment } from '../shared/segments'
import type { TuiPanesAgent, TuiPanesChanges, TuiPanesTab, TuiPanesTask } from '../../types'

export const TABS: readonly TuiPanesTab[] = ['tasks', 'changes', 'agents', 'session']

const LABELS: Record<TuiPanesTab, string> = {
  tasks: 'Tasks',
  changes: 'Changes',
  agents: 'Agents',
  session: 'Session',
}

export type TabCounts = Partial<Record<TuiPanesTab, string>>

export function tabCounts(
  tasks: readonly TuiPanesTask[],
  agents: readonly TuiPanesAgent[],
  changes: TuiPanesChanges | null,
): TabCounts {
  const done = tasks.filter(task => task.status === 'completed').length
  const busy = agents.filter(agent => agent.status === 'running' || agent.status === 'waiting').length
  return {
    ...(tasks.length > 0 && { tasks: `${done}/${tasks.length}` }),
    ...(busy > 0 && { agents: String(busy) }),
    ...(changes !== null && changes.total > 0 && { changes: String(changes.total) }),
  }
}

function tab(name: TuiPanesTab, count: string | undefined, isSelected: boolean): PressSegment {
  const label = count === undefined ? LABELS[name] : `${LABELS[name]} ${count}`
  const parts: TextSegment[] = isSelected
    ? [
        { text: END_CAPS.left, ...endCapColors() },
        { text: label, color: PALETTE.selectedTabText, fill: PALETTE.selectedTabFill, bold: true },
        { text: END_CAPS.right, ...endCapColors() },
      ]
    : [{ text: ` ${label} `, color: PALETTE.muted }]
  return { action: `tab:${name}`, parts }
}

function endCapColors(): Pick<TextSegment, 'color' | 'fill'> {
  const style = endCapStyle(PALETTE.selectedTabFill)
  return { color: style.color, fill: style.backgroundColor }
}

/** counts go first when the row does not fit. */
export function tabsRow(width: number, counts: TabCounts, selected: TuiPanesTab): Row {
  const full = TABS.map(name => tab(name, counts[name], name === selected))
  if (segmentsCells(full) <= width) return { left: full }
  return { left: TABS.map(name => tab(name, undefined, name === selected)) }
}
