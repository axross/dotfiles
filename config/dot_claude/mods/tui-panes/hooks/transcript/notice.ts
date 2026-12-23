import { cleanLine } from '../shared/clean'
import { elapsed } from '../shared/format'
import type { Card } from './tool-card'

/** what a background task's notice says, read from its summary's wording. */
export type Notice = {
  kind: 'Run' | 'Agent' | 'Watch'
  state: 'done' | 'failed' | 'waiting' | 'stopped' | 'event'
  outcome: string
  /** what the summary calls the task; some wordings name none. */
  title?: string
  /** true where the task's duration follows the outcome. */
  isTimed?: true
  /** a success that the launch card may show, so that its row may be left out. */
  isOmissible?: true
  /** true where only the recorded launch tells that the task is a command. */
  isLaunchNeeded?: true
  /** how many commands a folded row stands for. */
  folded?: number
}

type Wording = readonly [RegExp, (first: string, second: string) => Notice]

// the summaries are English and undocumented; any other wording keeps Claude
// Code's row. a title may hold quotes and line breaks.
const WORDINGS: readonly Wording[] = [
  [
    /^Background command "([\s\S]*)" completed \(exit code 0\)$/,
    title => ({ kind: 'Run', state: 'done', outcome: 'background · done', title, isOmissible: true }),
  ],
  [
    /^Background command "([\s\S]*)" completed \(exit code (\d+(?:: [\s\S]*)?)\)$/,
    (title, exit) => ({ kind: 'Run', state: 'done', outcome: `background · exit ${exit}`, title }),
  ],
  [
    /^Background command "([\s\S]*)" failed with exit code (\d+)$/,
    (title, code) => ({ kind: 'Run', state: 'failed', outcome: `background · exit ${code}`, title }),
  ],
  [
    /^Agent "([\s\S]*)" finished$/,
    title => ({ kind: 'Agent', state: 'done', outcome: 'finished', title, isTimed: true, isOmissible: true }),
  ],
  [
    /^Agent "([\s\S]*)" is waiting on its own background work$/,
    title => ({ kind: 'Agent', state: 'waiting', outcome: 'waiting', title, isTimed: true }),
  ],
  [
    /^Agent "([\s\S]*?)" failed: ([\s\S]+)$/,
    (title, reason) => ({ kind: 'Agent', state: 'failed', outcome: reason, title }),
  ],
  [
    /^Agent "([\s\S]*)" was stopped by ([\s\S]+)$/,
    (title, who) => ({ kind: 'Agent', state: 'stopped', outcome: `stopped by ${who}`, title }),
  ],
  [
    /^Task "([\s\S]*)" was stopped by the user$/,
    title => ({ kind: 'Run', state: 'stopped', outcome: 'stopped by the user', title, isLaunchNeeded: true }),
  ],
  [
    /^Background shell command was stopped by the user or by the app connected to this session$/,
    () => ({ kind: 'Run', state: 'stopped', outcome: 'stopped' }),
  ],
  [
    /^Background shell command didn't finish before the previous session ended$/,
    () => ({ kind: 'Run', state: 'stopped', outcome: 'session ended' }),
  ],
  [
    /^(\d+) background commands completed$/,
    count => ({ kind: 'Run', state: 'done', outcome: 'background · done', folded: Number(count), isOmissible: true }),
  ],
  [/^Monitor event: "([\s\S]*)"$/, title => ({ kind: 'Watch', state: 'event', outcome: 'event', title })],
  [/^Monitor "([\s\S]*)" stream ended$/, title => ({ kind: 'Watch', state: 'event', outcome: 'ended', title })],
  [
    /^Monitor "([\s\S]*)" script failed \(exit (\d+)\)$/,
    (title, code) => ({ kind: 'Watch', state: 'failed', outcome: `exit ${code}`, title }),
  ],
]

/** `status` settles a title or a reason that holds another wording. */
export function parseNotice(summary: string, status?: string): Notice | undefined {
  const isStopped = status === 'killed' || status === 'stopped'
  const ended = status === 'failed' ? 'failed' : isStopped ? 'stopped' : undefined
  for (const [pattern, read] of WORDINGS) {
    const [match, first = '', second = ''] = pattern.exec(summary) ?? []
    if (match === undefined) continue
    const notice = read(first, second)
    if (ended === undefined || notice.state === ended) return notice
  }
  return undefined
}

export function isCommandSummary(summary: string): boolean {
  return summary.startsWith('Background command "')
}

/** a success and a monitor's report take one line; what needs a look is framed. */
export function isFramedNotice(notice: Notice): boolean {
  return notice.state !== 'done' && notice.state !== 'event'
}

export function noticeCard(notice: Notice, target: string, durationMs: number | undefined): Card {
  const isShown = notice.isTimed === true && durationMs !== undefined
  const duration = isShown ? ` · ${elapsed(durationMs)}` : ''
  return {
    state: notice.state,
    kind: notice.kind,
    target: { head: cleanLine(target), path: '' },
    outcome: { type: 'text', text: cleanLine(notice.outcome) + duration },
    diff: [],
  }
}
