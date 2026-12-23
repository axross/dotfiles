import type { TuiPanesChecks, TuiPanesPull, TuiPanesPullRef } from '../../types'
import { fields, list, string, type Fields } from '../shared/values'

export const GH_TIMEOUT_MS = 10_000
export const PULL_LIMIT = 10
export const TITLE_LIMIT = 300
const CHECK_NAME_LIMIT = 100
const BRANCH_PULL_LIMIT = 5
export const GH_SPACING_MS = 30_000
export const GH_REFRESH_MS = 60_000

export const PULL_FIELDS =
  'number,title,url,state,isDraft,reviewDecision,reviews,statusCheckRollup'

function reviewState(pull: Fields): 'review' | 'changes' | 'approved' {
  if (pull.reviewDecision === 'APPROVED') return 'approved'
  if (pull.reviewDecision === 'CHANGES_REQUESTED') return 'changes'
  if (string(pull.reviewDecision) !== '') return 'review'
  const latest = new Map<string, string>()
  for (const review of list(pull.reviews)) {
    const state = string(review.state)
    const author = string(fields(review.author).login)
    if (state === 'APPROVED' || state === 'CHANGES_REQUESTED') latest.set(author, state)
    if (state === 'DISMISSED') latest.delete(author)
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

/** GitHub keeps a cancelled run beside the newer one that took its place. */
function isReplaced(check: Fields, all: readonly Fields[]): boolean {
  return (
    check.conclusion === 'CANCELLED' &&
    all.some(
      other =>
        other.name === check.name &&
        other.workflowName === check.workflowName &&
        string(other.startedAt) > string(check.startedAt),
    )
  )
}

export function checksOf(rollup: unknown): TuiPanesChecks {
  const all = list(rollup)
  const checks = all.filter(check => !isReplaced(check, all)).map(check => ({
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
    ...(named !== undefined && named.name !== '' && { name: named.name.slice(0, CHECK_NAME_LIMIT) }),
  }
}

export function isSettled(pull: TuiPanesPull): boolean {
  return pull.state === 'merged' || pull.state === 'closed'
}

export function pullOf(value: unknown): TuiPanesPull | undefined {
  const pull = fields(value)
  const url = string(pull.url)
  if (typeof pull.number !== 'number' || !url.startsWith('https://')) return undefined
  return {
    number: pull.number,
    title: string(pull.title).slice(0, TITLE_LIMIT),
    url,
    state: pullState(pull),
    checks: checksOf(pull.statusCheckRollup),
  }
}

export function pullUrlArgv(target: string): string[] {
  return ['gh', 'pr', 'view', target, '--json', PULL_FIELDS]
}

export function branchPullsArgv(branch: string): string[] {
  const limit = String(BRANCH_PULL_LIMIT)
  return ['gh', 'pr', 'list', '--head', branch, '--state', 'all', '--limit', limit, '--json', PULL_FIELDS]
}

const PULL_URL = /https:\/\/[\w.-]+\/[\w.-]+\/[\w.-]+\/pull\/(\d+)/g

export function printedPulls(text: string): TuiPanesPullRef[] {
  return [...text.matchAll(PULL_URL)].map(match => ({ number: Number(match[1]), url: match[0] }))
}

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
