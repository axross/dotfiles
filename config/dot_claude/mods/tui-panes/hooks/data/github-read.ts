import { update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { TuiPanesIssue, TuiPanesPull, TuiPanesPullRef } from '../../types'
import { branchIssue, commandIssue, runsPullCommand, touchesGitHub } from './commands'
import {
  branchPullsArgv,
  GH_REFRESH_MS,
  GH_SPACING_MS,
  GH_TIMEOUT_MS,
  printedPulls,
  PULL_LIMIT,
  pullOf,
  pullUrlArgv,
  withPulls,
} from './github'
import { fields, optional, string, type Fields } from '../shared/values'

const BRANCH = { plugin: 'tui-panes', key: 'branch' } as const
const COMMAND_ISSUE = { plugin: 'tui-panes', key: 'commandIssue' } as const
const ISSUE = { plugin: 'tui-panes', key: 'issue' } as const
const PANE_DRAWN = { plugin: 'tui-panes', key: 'isPaneDrawn' } as const
const PULL_REFS = { plugin: 'tui-panes', key: 'pullRefs' } as const
const PULLS = { plugin: 'tui-panes', key: 'pulls' } as const
const TAB = { plugin: 'tui-panes', key: 'tab' } as const

const PROTECTED_BRANCHES = ['main', 'master']

// lost with a reload, which asks anew.
let lastAskAt = Number.NEGATIVE_INFINITY
let lastAnswerAt = Number.NEGATIVE_INFINITY
let isAsking = false
let isAskQueued = false
/** rises with each other branch or conversation, so that an answer asked before it is dropped. */
let askTurn = 0
/** the pull requests of the branch itself, as last listed. */
let branchPullUrls: string[] = []

/** what belonged to another branch must not stand if gh fails now. */
export async function forgetBranch($: EngineInterface): Promise<void> {
  const stale = branchPullUrls
  forgetAsks()
  await update($, PULLS, pulls => (pulls ?? []).filter(pull => !stale.includes(pull.url)))
  await $.state.set(ISSUE, null)
}

/** drops the answer of an ask that still runs, and lets the next one start without spacing. */
export function forgetAsks(): void {
  askTurn += 1
  branchPullUrls = []
  lastAskAt = Number.NEGATIVE_INFINITY
}

function byStanding(a: TuiPanesPull, b: TuiPanesPull): number {
  const settled = (pull: TuiPanesPull) => (pull.state === 'merged' || pull.state === 'closed' ? 1 : 0)
  return settled(a) - settled(b) || b.number - a.number
}

async function gh($: EngineInterface, argv: string[]): Promise<unknown> {
  try {
    const cwd = await $.session.cwd()
    const ran = await $.process.run(argv, { cwd, timeoutMs: GH_TIMEOUT_MS })
    return ran.exitCode === 0 ? JSON.parse(ran.stdout) : undefined
  } catch {
    return undefined
  }
}

async function askIssue($: EngineInterface): Promise<void> {
  const turn = askTurn
  const { value: branch = null } = await $.state.get(BRANCH)
  const fromBranch = branchIssue(branch ?? '')
  const { value: fromCommand = null } = await $.state.get(COMMAND_ISSUE)
  const wanted: TuiPanesIssue | null =
    fromBranch === undefined ? fromCommand : { number: fromBranch }
  if (wanted === null) {
    await $.state.set(ISSUE, null)
    return
  }
  const repo = wanted.repo === undefined ? [] : ['--repo', wanted.repo]
  const argv = ['gh', 'issue', 'view', String(wanted.number), ...repo, '--json', 'title,url']
  const answer = await gh($, argv)
  const { value: before = null } = await $.state.get(ISSUE)
  if (turn !== askTurn) return
  const isSame = before?.number === wanted.number && before.repo === wanted.repo
  const known = isSame ? { ...before, ...wanted } : wanted
  const { title, url } = fields(answer)
  await $.state.set(ISSUE, {
    ...known,
    ...(typeof title === 'string' && { title: title.slice(0, 300) }),
    ...(string(url).startsWith('https://') && { url: string(url) }),
  })
}

async function askPulls($: EngineInterface): Promise<void> {
  const turn = askTurn
  const { value: refs = [] } = await $.state.get(PULL_REFS)
  const { value: before = [] } = await $.state.get(PULLS)
  const { value: branch = null } = await $.state.get(BRANCH)
  const found = new Map<string, TuiPanesPull>()
  const keep = (pull: TuiPanesPull) => found.set(pull.url, pull)

  if (branch && !PROTECTED_BRANCHES.includes(branch)) {
    const answer = await gh($, branchPullsArgv(branch))
    if (turn !== askTurn) return
    if (Array.isArray(answer)) {
      const own = answer.flatMap(entry => pullOf(entry) ?? [])
      branchPullUrls = own.map(pull => pull.url)
      own.forEach(keep)
    } else {
      before.filter(pull => branchPullUrls.includes(pull.url)).forEach(keep)
    }
  }
  for (const ref of refs) {
    const isRef = (pull: TuiPanesPull) =>
      ref.url === undefined ? pull.number === ref.number : pull.url === ref.url
    if ([...found.values()].some(isRef)) continue
    const pull = pullOf(await gh($, pullUrlArgv(ref.url ?? String(ref.number)))) ?? before.find(isRef)
    if (pull !== undefined) keep(pull)
  }
  if (turn !== askTurn) return
  await $.state.set(PULLS, [...found.values()].sort(byStanding).slice(0, PULL_LIMIT))
}

/** at most one ask in thirty seconds; one that falls inside runs when they end. */
export async function askGitHub($: EngineInterface): Promise<void> {
  const now = await $.clock.now()
  const wait = isAsking ? GH_SPACING_MS : lastAskAt + GH_SPACING_MS - now
  if (wait > 0) {
    if (isAskQueued) return
    isAskQueued = true
    await $.clock.after(wait, () => {
      isAskQueued = false
      void askGitHub($)
    })
    return
  }
  isAsking = true
  lastAskAt = now
  const turn = askTurn
  try {
    await askIssue($)
    if (turn === askTurn) await askPulls($)
    lastAnswerAt = await $.clock.now()
  } finally {
    isAsking = false
  }
  if (turn !== askTurn) await askGitHub($)
}

/** asks on the tab's arrival when the answer is over a minute old. */
export async function askIfStale($: EngineInterface): Promise<void> {
  if ((await $.clock.now()) - lastAnswerAt > GH_REFRESH_MS) await askGitHub($)
}

export async function refreshWhileInView($: EngineInterface): Promise<void> {
  const { value: isDrawn = false } = await $.state.get(PANE_DRAWN)
  const { value: tab = 'tasks' } = await $.state.get(TAB)
  if (!isDrawn || tab !== 'changes') return
  const { value: pulls = [] } = await $.state.get(PULLS)
  const isOpen = pulls.some(pull => pull.state !== 'merged' && pull.state !== 'closed')
  const now = await $.clock.now()
  if (isOpen && now - lastAskAt >= GH_REFRESH_MS) await askGitHub($)
}

/** what a shell command did on github, from its words and its result. */
export async function noteCommand($: EngineInterface, command: string, result: Fields): Promise<void> {
  const printed = `${string(result.stdout)}\n${string(result.stderr)}`
  const operation = fields(result.gitOperation)
  const issue = commandIssue(command, printed)
  if (issue !== undefined) await $.state.set(COMMAND_ISSUE, issue, { lasts: 'transcript' })

  const pull = fields(operation.pr)
  const found: TuiPanesPullRef[] = []
  if (typeof pull.number === 'number') {
    found.push({ number: pull.number, ...(optional(pull.url) && { url: string(pull.url) }) })
  } else if (result.gitOperation === undefined && runsPullCommand(command)) {
    found.push(...printedPulls(printed))
  }
  if (found.length > 0) {
    await update($, PULL_REFS, refs => withPulls(refs ?? [], found), { lasts: 'transcript' })
  }
  const isShown = found.length > 0 || issue !== undefined || operation.push !== undefined
  if (isShown || touchesGitHub(command)) await $.clock.after(0, () => void askGitHub($))
}
