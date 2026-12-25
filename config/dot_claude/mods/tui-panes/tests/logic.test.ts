import { describe, expect, test } from 'claude-code/testing'

import { acted, ended, spawned, synced } from '../hooks/data/agents'
import { branchIssue, commandIssue, runsPullCommand, touchesGitHub } from '../hooks/data/commands'
import { changesOf, nameStatus, numstat, textLines } from '../hooks/data/git'
import { checksOf, printedPulls, pullState, withPulls } from '../hooks/data/github'
import { sessionName } from '../hooks/data/session-name'
import { created, replaced, updated } from '../hooks/data/tasks'
import { boundaries } from '../hooks/data/transcript'
import { backgroundCount, fitHint, hintRoom, pillOf, pillWords } from '../hooks/pill/pill'
import { drawerRows, paneMove, panelColumns, type PaneWindow } from '../hooks/pane/situation'
import { listWindow } from '../hooks/pane/window'
import { elapsed, modelName } from '../hooks/shared/format'
import { rowCells, rowText, type Row } from '../hooks/shared/segments'
import { wrapLines } from '../hooks/shared/text'
import { statusBar, type StatusInput } from '../hooks/status/bar'
import { cacheView } from '../hooks/status/cache'
import { agentInfo } from './host'

const full: PaneWindow = { columns: 160, rows: 50, isFullscreen: true }
const at = (columns: number, isFullscreen = true): PaneWindow => ({ columns, rows: 50, isFullscreen })
const still = { isDrawn: false, isClosed: false, isStoredClosed: false }

describe('the situation table', () => {
  test('opens at startup from 144 columns, whatever stood before', () => {
    expect(paneMove({ ...still, window: full, isStoredClosed: true })).toBe('ask')
  })

  test('at 110 to 143 asks unless the person closed it by hand', () => {
    expect(paneMove({ ...still, window: at(120) })).toBe('ask')
    expect(paneMove({ ...still, window: at(120), isStoredClosed: true })).toBe(null)
  })

  test('stays closed below 110, and where not fullscreen', () => {
    expect(paneMove({ ...still, window: at(100) })).toBe(null)
    expect(paneMove({ ...still, window: at(200, false) })).toBe(null)
  })

  test('closes the panel when the window falls below 110', () => {
    expect(paneMove({ ...still, window: at(100), before: full, isDrawn: true })).toBe('close')
  })

  test('leaves a drawer the person opened while narrow', () => {
    expect(paneMove({ ...still, window: at(90), before: at(100), isDrawn: true })).toBe(null)
  })

  test('asks again as the window grows, but not after the person closed it', () => {
    const grown = { ...still, window: at(150), before: at(100) }
    expect(paneMove(grown)).toBe('ask')
    expect(paneMove({ ...grown, isClosed: true })).toBe(null)
  })

  test('opens at 144 columns also when the window got there in steps', () => {
    const closedBefore = { ...still, isStoredClosed: true }
    expect(paneMove({ ...closedBefore, window: at(115), before: at(100) })).toBe(null)
    expect(paneMove({ ...closedBefore, window: at(150), before: at(115) })).toBe('ask')
    expect(paneMove({ ...closedBefore, window: at(160), before: at(150) })).toBe(null)
    expect(paneMove({ ...closedBefore, window: at(150), before: at(115), isClosed: true })).toBe(null)
  })

  test('a drawer becomes the panel as the window reaches 110', () => {
    expect(paneMove({ ...still, window: at(110), before: at(100), isDrawn: true })).toBe('resize')
  })

  test('requests 35 percent within 42 to 56, and half the height', () => {
    expect([panelColumns(100), panelColumns(140), panelColumns(300)]).toEqual([42, 49, 56])
    expect(drawerRows(40)).toBe(18)
  })
})

const listRow = (entry: string, isFocus = false): Row => ({ left: [{ text: entry }], entry, isFocus })

describe('a long list', () => {
  const rows = ['a', 'b', 'c', 'd', 'e', 'f'].map(name => listRow(name, name === 'c'))

  test('keeps the focused entry in view and counts what is hidden below', () => {
    const list = listWindow(rows, 3)
    expect(list.rows.map(rowText)).toEqual(['b', 'c', '+3 more'])
  })

  test('follows the person once they moved it', () => {
    expect(listWindow(rows, 3, 0).rows.map(rowText)).toEqual(['a', 'b', '+4 more'])
    expect(listWindow(rows, 3, 99).rows.map(rowText)).toEqual(['d', 'e', 'f'])
  })

  test('shows a short list whole', () => {
    expect(listWindow(rows, 6).rows).toHaveLength(6)
  })
})

describe('tasks', () => {
  const one = created([], '1', 'First', 'Doing first')

  test('are timed from in progress to completed', () => {
    const running = updated(one, { taskId: '1', status: 'in_progress' }, 1000)
    const done = updated(running, { taskId: '1', status: 'completed' }, 81_000)
    expect([done[0]?.startedAt, done[0]?.finishedAt]).toEqual([1000, 81_000])
  })

  test('go away when deleted', () => {
    expect(updated(one, { taskId: '1', status: 'deleted' }, 0)).toEqual([])
  })

  test('a todo list replaces the list and keeps the times of what stays', () => {
    const first = replaced([], [{ content: 'A', status: 'in_progress' }], 1000)
    const next = replaced(first, [{ content: 'A', status: 'completed' }, { content: 'B', status: 'pending' }], 5000)
    expect(next.map(task => [task.subject, task.status])).toEqual([['A', 'completed'], ['B', 'pending']])
    expect([next[0]?.startedAt, next[0]?.finishedAt]).toEqual([1000, 5000])
  })
})

describe('agents', () => {
  const one = spawned([], { id: 'a', type: 'Explore', description: 'List callers' }, 100)
  const read = { askedAt: 200, now: 200, isExpected: () => true }

  test('end as their turn ends, and run again when they act', () => {
    expect(ended(one, 'a', { reason: 'answer' }, 300)[0]?.status).toBe('completed')
    expect(ended(one, 'a', { reason: 'error' }, 300)[0]?.status).toBe('failed')
    expect(ended(one, 'a', { reason: 'aborted', isAborted: true }, 300)[0]?.status).toBe('stopped')
    const again = acted(ended(one, 'a', { reason: 'answer' }, 300), 'a', 'Read x')
    expect([again[0]?.status, again[0]?.endedAt]).toEqual(['running', undefined])
  })

  test('take waiting, tokens and the progress summary from the list', () => {
    const listed = [agentInfo({ id: 'a', status: 'waiting', tokenCount: 64_000, label: 'Waiting on a shell' })]
    const [record] = synced(one, { ...read, listed })
    expect([record?.status, record?.tokens, record?.summary]).toEqual(['waiting', 64_000, 'Waiting on a shell'])
  })

  test('stop when claude code no longer lists one it should', () => {
    expect(synced(one, { ...read, listed: [] })[0]?.status).toBe('stopped')
    expect(synced(one, { ...read, listed: [], isExpected: () => false })[0]?.status).toBe('running')
  })

  test('keep an end that came while the list was read', () => {
    const done = ended(one, 'a', { reason: 'answer' }, 250)
    const [record] = synced(done, { ...read, listed: [agentInfo({ id: 'a' })] })
    expect(record?.status).toBe('completed')
  })

  test('take an unknown one from the list only while it is active', () => {
    const listed = [agentInfo({ id: 'b' }), agentInfo({ id: 'c', status: 'completed' })]
    expect(synced([], { ...read, listed }).map(agent => agent.id)).toEqual(['b'])
  })
})

describe('git output', () => {
  test('name status reads renames and keeps japanese names', () => {
    const found = nameStatus('M\0設定/ファイル.md\0R100\0old.ts\0new.ts\0D\0gone\0')
    expect([...found]).toEqual([['設定/ファイル.md', 'M'], ['new.ts', 'R'], ['gone', 'D']])
  })

  test('numstat reads renames and binaries', () => {
    const found = numstat('3\t1\ta\0-\t-\tb.png\0' + '2\t0\t\0old\0new\0')
    expect([...found]).toEqual([['a', { added: 3, removed: 1 }], ['b.png', {}], ['new', { added: 2, removed: 0 }]])
  })

  test('each file appears once, with untracked ones counted as added', () => {
    const changes = changesOf(
      new Map([['a', 'M'], ['b.png', 'M']]),
      new Map([['a', { added: 3, removed: 1 }], ['b.png', {}]]),
      [{ path: 'c', lines: 4 }, { path: 'd', note: 'new' }],
      2,
    )
    expect(changes.files.map(file => `${file.status} ${file.path} ${file.note ?? `+${file.added} -${file.removed}`}`)).toEqual([
      'M a +3 -1',
      'M b.png bin',
      'A c +4 -0',
      'A d new',
    ])
    expect([changes.total, changes.added, changes.removed]).toEqual([4, 7, 1])
  })

  test('lists at most 500 files and keeps the full number', () => {
    const many = Array.from({ length: 600 }, (_, index) => ({ path: `f${index}`, lines: 1 }))
    const changes = changesOf(new Map(), new Map(), many.slice(0, 500), 600)
    expect([changes.files.length, changes.total]).toEqual([500, 600])
  })

  test('counts lines of a text and tells a binary', () => {
    expect([textLines('a\nb\n'), textLines('a\nb'), textLines(''), textLines('a\0')]).toEqual([2, 2, 0, 'bin'])
  })
})

describe('pull requests', () => {
  const review = (login: string, state: string) => ({ author: { login }, state })

  test('label merged and closed first, then draft, then the review', () => {
    expect(pullState({ state: 'MERGED', isDraft: true })).toBe('merged')
    expect(pullState({ state: 'CLOSED' })).toBe('closed')
    expect(pullState({ state: 'OPEN', isDraft: true, reviewDecision: 'APPROVED' })).toBe('draft')
    expect(pullState({ state: 'OPEN', reviewDecision: 'APPROVED' })).toBe('approved')
    expect(pullState({ state: 'OPEN', reviewDecision: 'CHANGES_REQUESTED' })).toBe('changes')
    expect(pullState({ state: 'OPEN', reviewDecision: 'REVIEW_REQUIRED' })).toBe('review')
  })

  test('without a decision, each reviewer latest verdict counts', () => {
    const open = { state: 'OPEN', reviewDecision: '' }
    expect(pullState({ ...open, reviews: [review('a', 'APPROVED'), review('b', 'CHANGES_REQUESTED')] })).toBe('changes')
    expect(pullState({ ...open, reviews: [review('a', 'CHANGES_REQUESTED'), review('a', 'APPROVED')] })).toBe('approved')
    expect(pullState({ ...open, reviews: [review('a', 'COMMENTED')] })).toBe('review')
    expect(pullState({ ...open, reviews: [review('a', 'APPROVED'), review('a', 'COMMENTED')] })).toBe('approved')
    expect(pullState({ ...open, reviews: [review('a', 'CHANGES_REQUESTED'), review('a', 'COMMENTED')] })).toBe('changes')
    expect(pullState({ ...open, reviews: [review('a', 'DISMISSED'), review('b', 'COMMENTED')] })).toBe('review')
    expect(pullState({ ...open, reviews: [review('a', 'APPROVED'), review('a', 'DISMISSED')] })).toBe('review')
  })

  test('counts checks and commit statuses, leaving skipped ones out', () => {
    const run = (name: string, status: string, conclusion = '') => ({ __typename: 'CheckRun', name, status, conclusion })
    const checks = checksOf([
      run('lint', 'COMPLETED', 'SUCCESS'),
      run('docs', 'COMPLETED', 'SKIPPED'),
      run('meta', 'COMPLETED', 'NEUTRAL'),
      run('slow', 'IN_PROGRESS'),
      run('shell', 'COMPLETED', 'TIMED_OUT'),
      { __typename: 'StatusContext', context: 'ci/x', state: 'PENDING' },
    ])
    expect(checks).toEqual({ failed: 1, passed: 1, running: 2, name: 'shell' })
  })

  test('keeps at most ten, the newest last', () => {
    const found = printedPulls('https://github.com/a/b/pull/3 and https://github.com/a/b/pull/4')
    expect(found.map(ref => ref.number)).toEqual([3, 4])
    const many = withPulls([], Array.from({ length: 12 }, (_, number) => ({ number })))
    expect(many).toHaveLength(10)
  })
})

describe('the issue', () => {
  test('comes from a branch named for it', () => {
    expect(branchIssue('issue-105-claude-code-tui-mod')).toBe(105)
    expect(branchIssue('worktree/issue-7-x')).toBe(7)
    expect(branchIssue('main')).toBe(undefined)
  })

  test('or from the last gh issue command that wrote', () => {
    const url = 'https://github.com/a/b/issues/9'
    expect(commandIssue('gh issue create --title x', url)).toEqual({ number: 9, repo: 'a/b', url })
    expect(commandIssue('gh issue comment 12 -R a/b --body hi', '')).toEqual({ number: 12, repo: 'a/b' })
    expect(commandIssue('gh issue view 12', url)).toBe(undefined)
    expect(commandIssue('cd x && GH_PAGER= gh issue edit 24', '')).toEqual({ number: 24 })
    expect(commandIssue('for n in 1; do gh issue edit 24; done', '')).toEqual({ number: 24 })
    expect(commandIssue('git push; if ($?) { gh issue edit 24 }', '')).toEqual({ number: 24 })
    expect(commandIssue('$made = gh issue create --title x', url)).toEqual({ number: 9, repo: 'a/b', url })
    expect(commandIssue('{ gh issue comment 24 --body-file n.md; }', '')).toEqual({ number: 24 })
    expect(runsPullCommand('if gh pr merge 3; then echo ok; fi')).toBe(true)
    expect(runsPullCommand('while ! gh pr ready 3; do sleep 1; done')).toBe(true)
    expect(runsPullCommand('git commit -m "see if gh pr create works"')).toBe(false)
    expect(commandIssue('rg -n "gh issue edit 24" docs', '')).toBe(undefined)
    expect(commandIssue('rg "gh issue comment" docs', url)).toBe(undefined)
    expect(runsPullCommand('git push && gh pr create --fill')).toBe(true)
    expect(runsPullCommand('rg "gh pr create" docs')).toBe(false)
    expect(commandIssue('gh issue create --body "see 3"', '')).toBe(undefined)
  })

  test('a push or a gh command asks github again', () => {
    expect(['git push', 'gh pr merge 3', 'git -C x push -u origin b', 'git status'].map(touchesGitHub)).toEqual([true, true, true, false])
  })
})

test('compaction boundaries count the main conversation alone', () => {
  const boundary = (uuid: string, isSidechain: boolean) => JSON.stringify({ type: 'system', subtype: 'compact_boundary', isSidechain, uuid })
  expect(boundaries([boundary('a', false), boundary('b', true), '{"text":"compact_boundary"}', 'compact_boundary{'])).toEqual(['a'])
})

test('a session file names only its own session', () => {
  const file = JSON.stringify({ sessionId: 'abc', name: 'tui work' })
  expect([sessionName(file, 'abc'), sessionName(file, 'other'), sessionName('{"sessionId":"abc"}', 'abc'), sessionName('x', 'abc')]).toEqual(['tui work', undefined, null, undefined])
})

describe('the prompt cache', () => {
  const cache = { isWarm: true, ttl: '1h' as const, expiresAt: 3_600_000 }
  const seen = (now: number) => {
    const view = cacheView(cache, now)!
    return `${view.text} ${view.color}`
  }

  test('shows minutes, then seconds, then cold, each in its color', () => {
    expect(seen(0)).toBe('60m #8fd3a0')
    expect(seen(1_800_000)).toBe('30m #ecca7c')
    expect(seen(3_300_000)).toBe('5m #ff9b93')
    expect(seen(3_300_001)).toBe('300s #ff9b93')
    expect(seen(3_600_000)).toBe('cold #979ba6')
  })

  test('is absent before the first response', () => {
    expect([cacheView(undefined, 0), cacheView({ isWarm: false, ttl: '5m' }, 0)]).toEqual([null, null])
  })
})

const status: StatusInput = {
  model: 'claude-opus-5-6',
  effort: 'high',
  branch: 'issue-105-tui',
  issue: { number: 105, url: 'https://github.com/a/b/issues/105' },
  cache: { isCold: false, text: '42m', left: 0.7, color: '#8fd3a0' },
  context: 62,
  fiveHour: 34,
  weekly: 21,
  budget: null,
}

const barText = (width: number, input: StatusInput = status) => {
  const bar = statusBar(input, width)
  const row = { left: bar.left, ...(bar.right.length > 0 && { right: bar.right }) }
  expect(rowCells(row)).toBeLessThanOrEqual(width)
  return rowText(row)
}

describe('the status bar', () => {
  test('drops its parts in order as it narrows', () => {
    expect(barText(156)).toBe('Opus 5.6 high   issue-105-tui   #105 | cache ────── 42m    ctx ────────── 62%    5h ────── 34%    wk ────── 21%')
    expect(barText(97)).toBe('Opus 5.6 high   issue-105-tui   #105 | cache ────── 42m  ctx 62%  5h 34%  wk 21%')
    expect(barText(61)).toBe('Opus  issue-105-tui  #105 | ● 42m  ctx 62%  5h 34%  wk 21%')
    expect(barText(52)).toBe('Opus  issue-1…  #105 | ● 42m  ctx 62%  5h 34%  wk 21%')
    expect(barText(44)).toBe('Opus  #105 | ● 42m  ctx 62%  5h 34%  wk 21%')
    expect(barText(36)).toBe('#105 | ● 42m  ctx 62%  5h 34%  wk 21%')
    expect(barText(34)).toBe('#105 | 42m  ctx 62%  5h 34%  wk 21%')
  })

  test('drops the word month last, and cuts what is still too wide', () => {
    const month = { ...status, weekly: undefined, fiveHour: undefined, budget: { used: 42, limit: 100 } }
    expect(barText(44, month)).toBe('Opus  #105 | ● 42m  ctx 62%  month $42/$100')
    expect(barText(28, month)).toBe('#105 | 42m  ctx 62%  $42/$100')
    barText(12)
  })

  test('fits a japanese branch in cells at 40 and 110', () => {
    const japanese = { ...status, branch: 'issue-105-ターミナルの画面を作り直す作業ブランチ' }
    barText(36, japanese)
    expect(barText(106, japanese)).toContain('issue-105-ターミ')
  })
})

const task = (status: 'pending' | 'in_progress' | 'completed', id = status) => ({ id, subject: id, status })
const agent = (state: 'running' | 'waiting' | 'failed' | 'completed', endedAt?: number) => ({
  id: state,
  type: 'x',
  description: 'y',
  status: state,
  startedAt: 0,
  endedAt,
})

describe('the pill', () => {
  const tasks = [task('completed'), task('in_progress'), task('pending')]
  const label = (pill: ReturnType<typeof pillOf>) => `${pill.mark?.text ?? ''} ${pillWords(pill)}`.trim()

  test('takes the first mark that applies', () => {
    expect(label(pillOf(tasks, [agent('waiting'), agent('failed', 5)], 0))).toBe('◆ 1/3 · 1 agent')
    expect(label(pillOf(tasks, [agent('failed', 5), agent('running')], 0))).toBe('✗ 1/3 · 1 agent')
    expect(label(pillOf(tasks, [agent('running')], 0))).toBe('▶ 1/3 · 1 agent')
    expect(label(pillOf([task('pending')], [], 0))).toBe('○ 0/1')
    expect(label(pillOf([task('completed')], [], 0))).toBe('✓ 1/1')
    expect(label(pillOf([], [], 0))).toBe('Panel')
  })

  test('a failure stops counting at the next prompt', () => {
    expect(label(pillOf([], [agent('failed', 5)], 10))).toBe('Panel')
  })

  test('reads the background count from the hint', () => {
    expect(backgroundCount('1 shell · ↓ to manage')).toBe('1 shell')
    expect(backgroundCount('2 shells')).toBe('2 shells')
    expect(backgroundCount('1 shell, 1 monitor · ↓ to manage')).toBe('1 shell, 1 monitor')
    expect(backgroundCount('1 shell ↓')).toBe('1 shell')
    expect(backgroundCount('2 background tasks · ↓ to manage')).toBe('2 background tasks')
    expect(backgroundCount('1 MCP task, 1 shell ↓')).toBe('1 MCP task, 1 shell')
    expect(backgroundCount('/tasks to see subagents')).toBe(undefined)
    expect(backgroundCount('1 shell · ctrl+t to hide tasks · ← 1 agent')).toBe('1 shell')
    expect(backgroundCount('esc to interrupt')).toBe(undefined)
  })

  test('takes the count of other sessions for no background work', () => {
    expect(backgroundCount('← 1 agent')).toBe(undefined)
    expect(backgroundCount('(shift+tab to cycle) · ← 2 agents')).toBe(undefined)
  })

  test('shortens in order: background text, agents, background, tasks', () => {
    const pill = pillOf(tasks, [agent('running'), agent('waiting')], 0)
    const fit = (count: string | undefined, room: number) => {
      const line = fitHint(pill, count, room)
      return [line.background, pillWords(line.pill)]
    }
    expect(fit('1 shell', 60)).toEqual(['1 shell · ↓ to manage', '1/3 · 2 agents'])
    expect(fit('1 shell', 36)).toEqual(['1 shell ↓', '1/3 · 2 agents'])
    expect(fit('1 shell', 24)).toEqual(['1 shell ↓', '1/3'])
    expect(fit('1 shell, 1 monitor', 24)).toEqual([undefined, '1/3'])
    expect(fit('2 shells', 8)).toEqual([undefined, 'Panel'])
    expect(fit(undefined, 24)).toEqual([undefined, '1/3 · 2 agents'])
  })

  test('takes its room from the width and the permission mode', () => {
    expect(hintRoom(48, 'auto')).toBe(26)
    expect(hintRoom(40, undefined)).toBe(17)
  })
})

test('times and model names', () => {
  expect([elapsed(72_000), elapsed(3_900_000)]).toEqual(['1m 12s', '1h 05m'])
  expect([modelName('claude-opus-5-6'), modelName('claude-sonnet-4-5-20250929'), modelName('custom')]).toEqual(['Opus 5.6', 'Sonnet 4.5', 'custom'])
})

test('a title wraps into two lines at most', () => {
  expect(wrapLines('aa bb  cccccc 日本語です', 6, Infinity)).toEqual(['aa bb', 'cccccc', '日本語', 'です'])
  const long = '日本語 and words '.repeat(700)
  expect(wrapLines(long, 70, Infinity).join(' ').replace(/ /g, '')).toBe(long.replace(/ /g, ''))
  expect(wrapLines('Default to Sonnet for light tiers and try Claude first', 24, 2)).toEqual(['Default to Sonnet for', 'light tiers and try Cla…'])
})
