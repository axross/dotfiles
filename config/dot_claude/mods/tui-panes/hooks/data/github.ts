import type { TuiPanesChecks, TuiPanesPull, TuiPanesPullRef } from '../../types'

export const GH_TIMEOUT_MS = 10_000
export const PULL_LIMIT = 10
/** no two asks start closer than this. */
export const GH_SPACING_MS = 30_000
/** while open pull requests are in view. */
export const GH_REFRESH_MS = 60_000

export const PULL_FIELDS =
  'number,title,url,state,isDraft,reviewDecision,latestReviews,statusCheckRollup'

type Fields = Record<string, unknown>

function fields(value: unknown): Fields {
  return typeof value === 'object' && value !== null ? (value as Fields) : {}
}

function list(value: unknown): Fields[] {
  return Array.isArray(value) ? value.map(fields) : []
}

function string(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function reviewState(pull: Fields): 'review' | 'changes' | 'approved' {
  if (pull.reviewDecision === 'APPROVED') return 'approved'
  if (pull.reviewDecision === 'CHANGES_REQUESTED') return 'changes'
  if (string(pull.reviewDecision) !== '') return 'review'
  // without a decision, each reviewer's latest approval or request for changes counts.
  const latest = new Map<string, string>()
  for (const review of list(pull.latestReviews)) {
    const state = string(review.state)
    if (state === 'APPROVED' || state === 'CHANGES_REQUESTED') {
      latest.set(string(fields(review.author).login), state)
    }
  }
  const states = [...latest.values()]
  if (states.includes('CHANGES_REQUESTED')) return 'changes'
  return states.length > 0 ? 'approved' : 'review'
}

export function pullState(pull: Fields): TuiPanesPull['state'] {
  if (pull.state === 'MERGED') return 'merged'
  if (pull.state === 'CLOSED') return 'closed'
  return pull.isDraft === true ? 'draft' : reviewState(pull)
}

type CheckResult = 'passed' | 'failed' | 'running' | 'skipped'

function checkResult(check: Fields): CheckResult {
  // a commit status has a state; a check run a status and a conclusion.
  if (check.__typename === 'StatusContext' || check.status === undefined) {
    if (check.state === 'SUCCESS') return 'passed'
    return check.state === 'PENDING' || check.state === 'EXPECTED' ? 'running' : 'failed'
  }
  if (check.status !== 'COMPLETED') return 'running'
  if (check.conclusion === 'SUCCESS') return 'passed'
  return check.conclusion === 'NEUTRAL' || check.conclusion === 'SKIPPED' ? 'skipped' : 'failed'
}

export function checksOf(rollup: unknown): TuiPanesChecks {
  const checks = list(rollup).map(check => ({
    name: string(check.name) || string(check.context),
    result: checkResult(check),
  }))
  const count = (result: CheckResult) => checks.filter(check => check.result === result).length
  const named =
    checks.find(check => check.result === 'failed') ??
    checks.find(check => check.result === 'running')
  return {
    failed: count('failed'),
    passed: count('passed'),
    running: count('running'),
    ...(named !== undefined && named.name !== '' && { name: named.name.slice(0, 100) }),
  }
}

export function pullOf(value: unknown): TuiPanesPull | undefined {
  const pull = fields(value)
  const url = string(pull.url)
  if (typeof pull.number !== 'number' || !url.startsWith('https://')) return undefined
  return {
    number: pull.number,
    title: string(pull.title).slice(0, 300),
    url,
    state: pullState(pull),
    checks: checksOf(pull.statusCheckRollup),
  }
}

export function pullUrlArgv(target: string): string[] {
  return ['gh', 'pr', 'view', target, '--json', PULL_FIELDS]
}

export function branchPullsArgv(branch: string): string[] {
  return ['gh', 'pr', 'list', '--head', branch, '--state', 'all', '--limit', '5', '--json', PULL_FIELDS]
}

const PULL_URL = /https:\/\/[\w.-]+\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g

export function printedPulls(text: string): TuiPanesPullRef[] {
  return [...text.matchAll(PULL_URL)].map(match => ({ number: Number(match[1]), url: match[0] }))
}

/** the newest last, one entry a pull request, at most ten. */
export function withPulls(
  refs: readonly TuiPanesPullRef[],
  found: readonly TuiPanesPullRef[],
): TuiPanesPullRef[] {
  const same = (a: TuiPanesPullRef, b: TuiPanesPullRef) =>
    a.url !== undefined && b.url !== undefined ? a.url === b.url : a.number === b.number
  const merged = found.reduce<TuiPanesPullRef[]>(
    (all, ref) => [
      ...all.filter(other => !same(other, ref)),
      { ...all.find(other => same(other, ref)), ...ref },
    ],
    [...refs],
  )
  return merged.slice(-PULL_LIMIT)
}
