import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { TurnStepResult } from 'claude-code'

import { PULL_FIELDS } from '../hooks/data/github'
import { command, host, PANE, panel, paneLines, paneProps, renderPane, renderStatus, start, START, turnEnd, words, type Host, type HostOptions } from './host'
import { elements, overflows, textOf } from './support'

const DIFF = 'git diff --no-ext-diff --no-textconv --ignore-submodules=dirty --find-renames -z'
const LIST = `gh pr list --head issue-105-tui --state all --limit 5 --json ${PULL_FIELDS}`
const ISSUE = 'gh issue view 105 --json title,url'

const REPOSITORY: NonNullable<HostOptions['commands']> = {
  'git branch --show-current': { stdout: 'issue-105-tui\n' },
  'git rev-parse --show-toplevel': { stdout: '/repo\n' },
  'git symbolic-ref --quiet refs/remotes/origin/HEAD': { stdout: 'refs/remotes/origin/main\n' },
  'git merge-base HEAD refs/remotes/origin/main': { stdout: 'base1\n' },
  [`${DIFF} --name-status base1 --`]: { stdout: 'M\0src/設定.ts\0A\0added.ts\0D\0gone.ts\0R090\0old.ts\0new.ts\0' },
  [`${DIFF} --numstat base1 --`]: { stdout: '3\t1\tsrc/設定.ts\0' + '2\t0\tadded.ts\0' + '0\t4\tgone.ts\0' + '1\t1\t\0old.ts\0new.ts\0' },
  'git ls-files --others --exclude-standard -z': { stdout: 'メモ.txt\0' },
  'git ls-files --unmerged -z': { stdout: '' },
}

const pull = (number: number, over: Record<string, unknown> = {}) => ({
  number,
  title: `Pull ${number}`,
  url: `https://github.com/a/b/pull/${number}`,
  state: 'OPEN',
  isDraft: false,
  reviewDecision: '',
  reviews: [],
  statusCheckRollup: [],
  ...over,
})

const check = (name: string, status: string, conclusion = '') => ({ __typename: 'CheckRun', name, status, conclusion })

async function changesTab($: Engine, self: Host, size = {}): Promise<string> {
  await panel($, 'changes')
  await self.clock.settle()
  return (await paneLines($, size)).join('\n')
}

describe('git', () => {
  test("reads with no fsmonitor hook, external diff or text conversion", async ($, on) => {
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    const calls = self.runs.filter(run => run.argv[0] === 'git')
    expect(calls.length).toBeGreaterThan(6)
    for (const { argv, init } of calls) {
      expect(argv.slice(1, 5)).toEqual(['-c', 'core.fsmonitor=', '-c', 'safe.bareRepository=explicit'])
      expect(init?.env).toEqual({ GIT_OPTIONAL_LOCKS: '0' })
      expect(init?.timeoutMs).toBe(10_000)
    }
    const diffs = calls.filter(run => run.argv.includes('diff'))
    expect(diffs).toHaveLength(2)
    for (const { argv } of diffs) {
      for (const flag of ['--no-ext-diff', '--no-textconv', '--ignore-submodules=dirty', '-z']) {
        expect(argv).toContain(flag)
      }
    }
  })

  test('lists each changed file once with its counts', async ($, on) => {
    const self = host(on, { commands: REPOSITORY, files: { '/repo/メモ.txt': 'a\nb\n' } })
    await start($, self)
    const shown = await changesTab($, self)
    expect(shown).toContain('Files 5 ')
    expect(shown).toContain('+8 -6')
    expect(shown).toMatch(/M src\/設定\.ts\+3 -1/)
    expect(shown).toMatch(/A added\.ts\+2 -0/)
    expect(shown).toMatch(/D gone\.ts\+0 -4/)
    expect(shown).toMatch(/R new\.ts\+1 -1/)
    expect(shown).toMatch(/A メモ\.txt\+2 -0/)
    expect(overflows(await renderPane($, { columns: 40 }))).toEqual([])
  })

  test('lists an untracked file it cannot read as new, without line counts', async ($, on) => {
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    expect(await changesTab($, self)).toMatch(/A メモ\.txt *new$/m)
  })

  test('says so outside a repository', async ($, on) => {
    const self = host(on, { commands: { 'git rev-parse --show-toplevel': { exitCode: 128 } } })
    await start($, self)
    expect(await changesTab($, self)).toContain('Not a Git repository')
  })

  test('falls back to the local main, then to HEAD', async ($, on) => {
    const self = host(on, {
      commands: {
        'git rev-parse --show-toplevel': { stdout: '/repo\n' },
        'git rev-parse --verify --quiet HEAD': { stdout: 'abc\n' },
      },
    })
    await start($, self)
    expect(self.run('git merge-base HEAD refs/heads/main')).toBeDefined()
    expect(self.run(`${DIFF} --numstat HEAD --`)).toBeDefined()
  })

  test('reads again after a tool call that can change files', async ($, on) => {
    on('tool.call', () => ({ result: {} }))
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    const before = self.ran('git ls-files --others')
    await $.tool.call({ tool: 'Read', file_path: '/repo/a' })
    await self.clock.settle()
    expect(self.ran('git ls-files --others')).toBe(before)
    await $.tool.call({ tool: 'Write', file_path: '/repo/a', content: '' })
    await self.clock.settle()
    expect(self.ran('git ls-files --others')).toBe(before + 1)
  })

  test('a branch switch shows within ten seconds', async ($, on) => {
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    self.commands.set('git branch --show-current', { stdout: 'other\n' })
    await self.clock.advance(10_000)
    expect(textOf(await renderStatus($, 160))).toContain('other')
  })
})

describe('github', () => {
  const answers = (pulls: unknown[]) => ({
    ...REPOSITORY,
    [ISSUE]: { stdout: JSON.stringify({ title: 'ターミナルの画面を作り直す', url: 'https://github.com/a/b/issues/105' }) },
    [LIST]: { stdout: JSON.stringify(pulls) },
  })

  test('heads the tasks tab with the issue of the branch, as a link', async ($, on) => {
    const self = host(on, { commands: answers([]) })
    await start($, self)
    await panel($)
    expect((await paneLines($)).join('\n')).toContain('#105  ターミナルの画面を作り直す')
    const links = elements(await renderPane($), 'Link')
    expect(links.map(link => link.props?.href)).toContain('https://github.com/a/b/issues/105')
    expect(overflows(await renderPane($, { columns: 40 }))).toEqual([])
  })

  for (const source of ['clear', 'resume', 'fork'] as const) {
    test(`writes the branch again after a ${source}, which empties the state`, async ($, on) => {
      on('classic.SessionStart', () => ({}))
      let writes = 0
      on('state.set', { plugin: 'tui-panes', key: 'branch' }, (_, e, next) => {
        writes += 1
        return next(e)
      })
      const self = host(on, { commands: answers([]) })
      await start($, self)
      expect(writes).toBe(1)
      await $.classic.SessionStart({ source })
      await self.clock.settle()
      expect(writes).toBe(2)
      const status = textOf(await renderStatus($, 160))
      expect(status).toContain('issue-105-tui')
      expect(status).toContain('#105')
    })
  }

  test('drops an answer about the old branch that comes after a switch', async ($, on) => {
    const list = (branch: string) =>
      `gh pr list --head ${branch} --state all --limit 5 --json ${PULL_FIELDS}`
    const self = host(on, {
      commands: {
        ...REPOSITORY,
        'git branch --show-current': { stdout: 'issue-1-old\n' },
        'gh issue view 1 --json title,url': { stdout: JSON.stringify({ title: 'Old', url: 'https://github.com/a/b/issues/1' }) },
        [list('issue-1-old')]: { stdout: JSON.stringify([pull(11)]) },
      },
    })
    self.ghMs = 8000
    await start($, self)
    self.commands.set('git branch --show-current', { stdout: 'issue-2-new\n' })
    await self.clock.advance(10_000)
    self.ghMs = 0
    // gh has no answer for the new branch, so nothing may stand in its place.
    await self.clock.advance(60_000)
    expect(textOf(await renderStatus($, 160))).toContain('#2')
    expect(await changesTab($, self)).not.toContain('#11')
  })

  test('asks about the new branch as soon as an ask about the old one ends', async ($, on) => {
    const view = (number: number) => ({
      stdout: JSON.stringify({ title: `Issue ${number}`, url: `https://github.com/a/b/issues/${number}` }),
    })
    const self = host(on, {
      commands: {
        ...REPOSITORY,
        'git branch --show-current': { stdout: 'issue-1-old\n' },
        'gh issue view 1 --json title,url': view(1),
        'gh issue view 2 --json title,url': view(2),
      },
    })
    self.ghMs = 15_000
    await start($, self)
    self.commands.set('git branch --show-current', { stdout: 'issue-2-new\n' })
    await self.clock.advance(10_000)
    self.ghMs = 0
    await self.clock.advance(6000)
    const status = textOf(await renderStatus($, 160))
    expect(status).toContain('#2')
    expect(status).not.toContain('#1 ')
    expect(self.ran('gh issue view 2')).toBe(1)
  })

  test('drops a late issue where the new branch names none', async ($, on) => {
    const written: unknown[] = []
    on('state.set', { plugin: 'tui-panes', key: 'issue' }, (_, e, next) => {
      written.push(e.value)
      return next(e)
    })
    const self = host(on, {
      commands: { ...REPOSITORY, 'git branch --show-current': { stdout: 'issue-1-old\n' } },
    })
    self.ghMs = 15_000
    await start($, self)
    self.commands.set('git branch --show-current', { stdout: 'main\n' })
    await self.clock.advance(10_000)
    self.ghMs = 0
    written.length = 0
    await self.clock.advance(6000)
    expect(written.every(issue => issue === null)).toBe(true)
  })

  for (const source of ['clear', 'resume', 'fork'] as const) {
    test(`drops an answer that comes after a ${source}`, async ($, on) => {
      on('classic.SessionStart', () => ({}))
      on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
      let isAfter = false
      // the engine empties what belongs to the conversation before.
      on('state.get', { plugin: 'tui-panes', key: 'commandIssue' }, (_, e, next) =>
        isAfter ? { value: { value: undefined, version: 9 } } : next(e),
      )
      const written: unknown[] = []
      on('state.set', { plugin: 'tui-panes', key: 'issue' }, (_, e, next) => {
        if (isAfter) written.push(e.value)
        return next(e)
      })
      const self = host(on, {
        commands: { ...REPOSITORY, 'git branch --show-current': { stdout: 'main\n' } },
      })
      await start($, self)
      await self.clock.advance(31_000)
      self.ghMs = 8000
      await $.tool.call({ tool: 'Bash', command: 'gh issue comment 7 --body x' })
      await self.clock.advance(1000)
      isAfter = true
      await $.classic.SessionStart({ source })
      await self.clock.advance(10_000)
      expect(written.filter(issue => issue !== null)).toEqual([])
    })
  }

  test('leaves out a cancelled check that a newer run replaced', async ($, on) => {
    const run = (conclusion: string, startedAt: string, workflowName = 'CI') => ({
      ...check('lint', 'COMPLETED', conclusion),
      workflowName,
      startedAt,
    })
    const cancelled = run('CANCELLED', '2030-01-01T00:00:00Z')
    const self = host(on, {
      commands: answers([
        pull(5, { statusCheckRollup: [cancelled, run('SUCCESS', '2030-01-01T00:00:09Z')] }),
        pull(4, { statusCheckRollup: [cancelled, run('SUCCESS', '2030-01-01T00:00:09Z', 'Other')] }),
      ]),
    })
    await start($, self)
    const shown = await changesTab($, self)
    expect(shown).toContain('○ #5')
    expect(shown).toContain('✗ #4')
  })

  test('asks again after a failed command that may have pushed', async ($, on) => {
    on('tool.call', () => ({ isError: true, result: 'Exit code 8' }) as never)
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    await self.clock.advance(31_000)
    const before = self.ran('gh pr list')
    await $.tool.call({ tool: 'Bash', command: 'npm test' })
    await self.clock.settle()
    expect(self.ran('gh pr list')).toBe(before)
    await $.tool.call({ tool: 'Bash', command: 'git push && gh pr create --fill && gh pr checks' })
    await self.clock.settle()
    expect(self.ran('gh pr list')).toBe(before + 1)
  })

  test('does not call the tree clean before git has answered', async ($, on) => {
    const self = host(on)
    self.isTooSlow = true
    await start($, self)
    const shown = await changesTab($, self)
    expect(shown).toContain('Changed files not read yet')
    expect(shown).not.toContain('No changed files')
  })

  test('shows each pull request with its label, checks and counts', async ($, on) => {
    const checks = [
      check('lint', 'COMPLETED', 'SUCCESS'),
      check('test', 'IN_PROGRESS'),
      check('shell', 'COMPLETED', 'FAILURE'),
      check('docs', 'COMPLETED', 'SKIPPED'),
    ]
    const many = Array.from({ length: 80 }, (_, index) => check(`c${index}`, 'COMPLETED', 'SUCCESS'))
    const self = host(on, {
      commands: answers([
        pull(5, { statusCheckRollup: checks }),
        pull(4, { isDraft: true }),
        pull(3, { reviewDecision: 'APPROVED', statusCheckRollup: many }),
        pull(2, { state: 'MERGED' }),
        pull(1, { state: 'CLOSED' }),
      ]),
    })
    await start($, self)
    const shown = await changesTab($, self)
    for (const label of ['In review', 'Draft', '✓ Approved', 'Merged', 'Closed']) {
      expect(shown).toContain(label)
    }
    expect(shown).toContain('•• ')
    expect(shown).toContain('1 failed  shell')
    expect(shown).toContain('80/80')
    expect(shown).not.toContain('•'.repeat(60))
    expect(shown).toContain('✗ #5')
    expect(shown).toContain('○ #4')
    expect(shown).toContain('✓ #2  Pull 2')
    expect(shown).toContain('■ #1  Pull 1')
    const tree = await renderPane($)
    expect(elements(tree, 'Client').map(client => client.props?.props?.count)).toEqual([1])
  })

  test('asks after a push at most every thirty seconds', async ($, on) => {
    on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
    const self = host(on, { commands: answers([]) })
    await start($, self)
    expect(self.ran('gh pr list')).toBe(1)
    await $.tool.call({ tool: 'Bash', command: 'git push' })
    await self.clock.settle()
    expect(self.ran('gh pr list')).toBe(1)
    self.commands.set(LIST, { stdout: JSON.stringify([pull(9)]) })
    await self.clock.advance(30_000)
    expect(self.ran('gh pr list')).toBe(2)
    expect(await changesTab($, self)).toContain('#9')
  })

  test('shows a merge made on github within a minute while the tab is in view', async ($, on) => {
    const self = host(on, { commands: answers([pull(9)]) })
    await start($, self)
    expect(await changesTab($, self)).toContain('In review')
    self.commands.set(LIST, { stdout: JSON.stringify([pull(9, { state: 'MERGED' })]) })
    await self.clock.advance(61_000)
    expect(await changesTab($, self)).toContain('Merged')
    const asked = self.ran('gh pr list')
    await self.clock.advance(180_000)
    // nothing open is left to watch.
    expect(self.ran('gh pr list')).toBeLessThanOrEqual(asked + 1)
  })

  test('keeps the pull requests the session commands made', async ($, on) => {
    on('tool.call', (_, e) =>
      (e.tool as string) === 'PowerShell'
        ? { result: { stdout: 'https://github.com/a/b/pull/31\n', stderr: '' } }
        : { result: { stdout: '', stderr: '', gitOperation: { pr: { number: 30, url: 'https://github.com/a/b/pull/30', action: 'created' } } } },
    )
    const view = (number: number) => ({ stdout: JSON.stringify(pull(number)) })
    const self = host(on, {
      commands: {
        ...answers([]),
        [`gh pr view https://github.com/a/b/pull/30 --json ${PULL_FIELDS}`]: view(30),
        [`gh pr view https://github.com/a/b/pull/31 --json ${PULL_FIELDS}`]: view(31),
      },
    })
    await start($, self)
    await $.tool.call({ tool: 'Bash', command: 'gh pr create --fill' })
    await $.tool.call({ tool: 'PowerShell', command: 'gh pr create --fill' } as never)
    await self.clock.advance(30_000)
    const shown = await changesTab($, self)
    expect(shown).toContain('#30')
    expect(shown).toContain('#31')
  })

  test('takes the issue of the last gh issue command on another branch', async ($, on) => {
    on('tool.call', () => ({ result: { stdout: 'https://github.com/c/d/issues/7\n', stderr: '' } }))
    const self = host(on, {
      commands: {
        ...REPOSITORY,
        'git branch --show-current': { stdout: 'feature\n' },
        'gh issue view 7 --repo c/d --json title,url': { stdout: JSON.stringify({ title: 'Seven', url: 'https://github.com/c/d/issues/7' }) },
      },
    })
    await start($, self)
    await $.tool.call({ tool: 'Bash', command: 'gh issue create --title Seven' })
    await self.clock.advance(30_000)
    await panel($)
    expect((await paneLines($)).join('\n')).toContain('#7  Seven')
  })

  test('without gh the rest of the panel still works', async ($, on) => {
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    const shown = await changesTab($, self)
    expect(shown).toContain('Files 5')
    expect(shown).not.toContain('#1')
    await panel($, 'tasks')
    expect((await paneLines($)).join('\n')).toContain('#105')
  })

  test('keeps the last known values when gh and git stop answering', async ($, on) => {
    on('tool.call', () => ({ result: { stdout: '', stderr: '' } }))
    const self = host(on, { commands: answers([pull(9)]) })
    await start($, self)
    self.isTooSlow = true
    await $.tool.call({ tool: 'Bash', command: 'git push' })
    await self.clock.advance(61_000)
    const shown = await changesTab($, self)
    expect(shown).toContain('#9')
    expect(shown).toContain('Files 5')
  })
})

describe('compactions', () => {
  const boundary = (uuid: string) => `${JSON.stringify({ type: 'system', subtype: 'compact_boundary', isSidechain: false, uuid })}\n`
  const announce = ($: Engine, uuid: string, over: { agentId?: string } = {}) =>
    $.session.append({
      message: { type: 'system', name: 'compact_boundary', content: [{ type: 'text', text: 'Conversation compacted' }] },
      door: 'compaction',
      origin: { kind: 'engine' },
      uuid,
      ...over,
    } as never)
  const session = async ($: Engine, self: Host) => {
    await panel($, 'session')
    await self.clock.settle()
    return (await paneLines($)).join('\n')
  }

  test('are counted from a transcript over 4 MiB, then only from what it gained', async ($, on) => {
    on('turn.complete', () => ({ text: '' }))
    const filler = `${JSON.stringify({ type: 'user', text: 'あ'.repeat(1000) })}\n`
    const long = boundary('a') + filler.repeat(1600) + boundary('b')
    const self = host(on, { files: { '/t/session.jsonl': long } })
    await start($, self)
    expect(await session($, self)).toContain('compacted ×2')
    const size = new TextEncoder().encode(long).length
    expect(size).toBeGreaterThan(4 * 1024 * 1024)
    self.offsets.length = 0
    self.files.set('/t/session.jsonl', long + boundary('c'))
    await turnEnd($)
    await self.clock.settle()
    expect(self.offsets).toEqual([size])
    expect(await session($, self)).toContain('compacted ×3')
  })

  test('are counted before the transcript has the record, and once after it has', async ($, on) => {
    on('turn.complete', () => ({ text: '' }))
    const self = host(on)
    await start($, self)
    await announce($, 'a')
    expect(await session($, self)).toContain('compacted ×1')
    self.files.set('/t/session.jsonl', boundary('a'))
    await turnEnd($)
    await self.clock.settle()
    expect(await session($, self)).toContain('compacted ×1')
  })

  test("leave out a subagent's", async ($, on) => {
    const self = host(on)
    await start($, self)
    await announce($, 'a', { agentId: 'a1' })
    expect(await session($, self)).not.toContain('compacted')
  })

  test('leave out the other rows of a compaction', async ($, on) => {
    const self = host(on)
    await start($, self)
    await $.session.append({
      message: { type: 'user', role: 'user', content: [{ type: 'text', text: 'summary' }] },
      door: 'compaction',
      origin: { kind: 'engine' },
      uuid: 's',
    } as never)
    expect(await session($, self)).not.toContain('compacted')
  })

  test('are kept by a read that began before the record', async ($, on) => {
    const self = host(on, { files: { '/t/session.jsonl': boundary('a') } })
    self.transcriptMs = 100
    await start($, self)
    await announce($, 'b')
    await self.clock.advance(100)
    expect(self.offsets).toEqual([0])
    expect(await session($, self)).toContain('compacted ×2')
  })

  test('are kept when the transcript is read again from the start', async ($, on) => {
    on('turn.complete', () => ({ text: '' }))
    const self = host(on, { files: { '/t/session.jsonl': boundary('a') + '{}\n'.repeat(100) } })
    await start($, self)
    await announce($, 'b')
    self.files.set('/t/session.jsonl', boundary('a'))
    self.offsets.length = 0
    await turnEnd($)
    await self.clock.settle()
    expect(self.offsets).toEqual([0])
    expect(await session($, self)).toContain('compacted ×2')
  })

  test('announced before `/clear` are not counted after it', async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const self = host(on, { files: { '/t/next.jsonl': '' } })
    await start($, self)
    await announce($, 'a')
    self.transcriptPath = '/t/next.jsonl'
    await $.classic.SessionStart({ source: 'clear' })
    await self.clock.settle()
    expect(await session($, self)).not.toContain('compacted')
  })

  for (const source of ['clear', 'resume', 'fork'] as const) {
    test(`are the new conversation's after a ${source} while the old transcript is read`, async ($, on) => {
      on('turn.complete', () => ({ text: '' }))
      on('classic.SessionStart', () => ({}))
      const old = boundary('a') + boundary('b') + boundary('c')
      const self = host(on, { files: { '/t/session.jsonl': old, '/t/next.jsonl': boundary('d') } })
      self.transcriptMs = 100
      await start($, self)
      expect(self.offsets).toEqual([0])
      // the old read ends last.
      self.transcriptMs = 0
      self.transcriptPath = '/t/next.jsonl'
      await $.classic.SessionStart({ source })
      await self.clock.settle()
      await self.clock.advance(100)
      expect(await session($, self)).toContain('compacted ×1')
      await turnEnd($)
      await self.clock.settle()
      expect(await session($, self)).toContain('compacted ×1')
    })
  }

  test('are written after the sign at ten', async ($, on) => {
    const self = host(on, { files: { '/t/session.jsonl': Array.from({ length: 10 }, (_, at) => boundary(`${at}`)).join('') } })
    await start($, self)
    expect(await session($, self)).toContain('compacted ×10')
  })

  test('are left out at zero', async ($, on) => {
    const self = host(on)
    await start($, self)
    expect(await session($, self)).not.toContain('compacted')
  })
})

describe('the effort of the model', () => {
  const bar = async ($: Engine) => textOf(await renderStatus($, 160))

  async function step($: Engine, model: string, effort?: string) {
    const input = { model, effort, turnId: 't', index: 0 } as never
    for await (const _ of $.turn.step(input)) {
      // only the end of the stream matters.
    }
  }

  test('is the one saved for the model before the first request', async ($, on) => {
    const self = host(on)
    await start($, self)
    expect(await bar($)).toContain('Opus 5.6 high')
  })

  test('is found for a model with the long-context suffix', async ($, on) => {
    const self = host(on)
    self.model = 'claude-sonnet-5-6[1m]'
    await start($, self)
    expect(await bar($)).toContain('Sonnet 5.6 medium')
  })

  test('comes from the shared level where the model has none', async ($, on) => {
    const self = host(on)
    self.settings = { effortLevel: 'low' }
    await start($, self)
    expect(await bar($)).toContain('Opus 5.6 low')
  })

  test('is left out where nothing is saved', async ($, on) => {
    const self = host(on)
    self.settings = {}
    await start($, self)
    expect(await bar($)).toMatch(/Opus 5\.6(?! (?:low|medium|high|xhigh|max))/)
  })

  test('follows a request, and after /model the new model', async ($, on) => {
    on('command.run', () => ({ text: '' }))
    on('turn.step', async function* (_, e) {
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
    })
    const self = host(on)
    await start($, self)
    await step($, 'claude-opus-5-6', 'max')
    expect(await bar($)).toContain('Opus 5.6 max')
    self.model = 'claude-sonnet-5-6'
    await command($, 'model', 'sonnet')
    await self.clock.settle()
    expect(await bar($)).toContain('Sonnet 5.6 medium')
  })

  test('stays the last request\'s when a picker closes without a change', async ($, on) => {
    on('command.run', () => ({ text: '' }))
    on('turn.step', async function* (_, e) {
      return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
    })
    const self = host(on)
    await start($, self)
    await step($, 'claude-opus-5-6', 'max')
    await command($, 'effort')
    await self.clock.settle()
    expect(await bar($)).toContain('Opus 5.6 max')
    self.settings = { modelSettings: { 'claude-opus-5-6': { effortLevel: 'low' } } }
    await command($, 'effort')
    await self.clock.settle()
    expect(await bar($)).toContain('Opus 5.6 low')
  })

  test('changes with a model switched without a command', async ($, on) => {
    on('classic.PostModelSwitch', () => ({}))
    const self = host(on)
    await start($, self)
    self.model = 'claude-sonnet-5-6'
    await $.classic.PostModelSwitch({ source: 'picker' } as never)
    await self.clock.settle()
    expect(await bar($)).toContain('Sonnet 5.6 medium')
  })

  test('follows a level typed after /effort', async ($, on) => {
    on('command.run', () => ({ text: '' }))
    const self = host(on)
    await start($, self)
    await command($, 'effort', 'max')
    await self.clock.settle()
    expect(await bar($)).toContain('Opus 5.6 max')
  })
})

describe('local quota observations', () => {
  const BINDING = `${'a'.repeat(32)}.${'b'.repeat(64)}`
  const SCRIPT = 'node /home/u/.agents/bin/agent-quota.mjs observe-claude'
  const limits = [
    { kind: 'five_hour', percentUsed: 34, resetsAt: new Date(START + 3_600_000).toISOString() },
    { kind: 'seven_day', percentUsed: 21, resetsAt: new Date(START + 86_400_000).toISOString() },
  ]
  const runs = (self: Host) => self.runs.filter(run => words(run.argv) === SCRIPT)

  function binding(on: Parameters<typeof host>[0]) {
    const state = {
      stdout: ` ${BINDING}\n`, exitCode: 0, identityReads: 0, begins: 0,
      observeFails: false, wait: false, pending: [] as Array<() => void>,
      argv: [] as string[], timeoutMs: 0,
    }
    on('session.identity', () => {
      state.identityReads += 1
      return { value: { deny: 'privacy' } }
    })
    return state
  }

  function response(on: Parameters<typeof host>[0], { hasUsage = true, hasStop = true } = {}): void {
    on('turn.step', async function* (_, e) {
      return {
        turnId: e.turnId, index: e.index, answer: 'PRIVATE_ANSWER', toolUses: [],
        stopReason: hasStop ? 'end_turn' : null,
        usage: hasUsage ? {
          model: e.model, input_tokens: 1, output_tokens: 1,
          cache_read_input_tokens: 0, cache_creation_input_tokens: 0,
        } : null,
      } satisfies TurnStepResult
    })
  }

  async function step($: Engine, agentId?: string): Promise<void> {
    for await (const _ of $.turn.step({
      model: 'claude-opus-5-6', turnId: 'quota', index: 0, messageCount: 1, agentId,
    })) {}
  }

  test('does not renew startup limits from measurements, drawing or turn completion', async ($, on) => {
    const bound = binding(on)
    on('session.measure', () => ({ changed: [] }))
    on('turn.complete', () => ({ text: '' }))
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await $.session.measure({ context: { window: 200_000 }, rateLimits: limits, changed: ['rateLimits'] })
    await renderStatus($, 160)
    await turnEnd($)
    await self.clock.advance(16 * 60_000)
    expect(runs(self)).toHaveLength(0)
  })

  for (const { platform, env, node, path } of [
    { platform: 'macos', env: { HOME: '/home/u' }, node: 'node', path: '/home/u/.agents/bin/agent-quota.mjs' },
    {
      platform: 'windows',
      env: { HOME: 'untrusted-home', USERPROFILE: 'C:\\Users\\a user', LOCALAPPDATA: 'C:/Users/a user/AppData/Local/' },
      node: 'C:\\Users\\a user\\AppData\\Local\\mise\\installs\\node\\latest\\node.exe',
      path: 'C:\\Users\\a user\\.agents\\bin\\agent-quota.mjs',
    },
  ] as const) {
    test(`records a fresh ${platform} response with only quota fields on stdin`, async ($, on) => {
      const bound = binding(on)
      response(on)
      const self = host(on, { platform, env, quota: bound })
      const observations = () => self.runs.filter(run => run.argv[2] === 'observe-claude')
      self.usage.rateLimits = limits
      self.usage.private = 'PRIVATE_USAGE'
      await start($, self)
      expect(bound.argv).toEqual([node, path, 'begin-claude'])
      expect(bound.timeoutMs).toBe(10_000)
      await self.clock.advance(16 * 60_000)
      await step($)
      expect(observations()).toHaveLength(0)
      await self.clock.settle()
      expect(observations()).toHaveLength(1)
      expect(observations()[0]).toEqual({
        argv: [node, path, 'observe-claude'],
        init: {
          stdin: JSON.stringify({ binding: BINDING, observedAt: START + 16 * 60_000, limits }),
          timeoutMs: 10_000,
        },
      })
      expect(bound.identityReads).toBe(0)
    })
  }

  for (const root of ['LOCALAPPDATA', 'USERPROFILE']) {
    for (const [label, value] of [
      ['missing', undefined], ['empty', ''], ['relative', 'repo'], ['drive-relative', 'C:repo'],
      ['rooted without drive', '\\repo'], ['parent traversal', 'C:\\Users\\..\\repo'],
      ['normalized traversal', 'C:\\Users\\.. \\repo'],
      ['UNC', '\\\\server\\share'], ['invalid characters', 'C:\\Users\\u:repo'],
    ] as const) {
      test(`does not record on Windows with ${label} ${root}`, async ($, on) => {
        const bound = binding(on)
        response(on)
        const env: Record<string, string> = {
          HOME: '/fallback', LOCALAPPDATA: 'C:\\Users\\u\\AppData\\Local', USERPROFILE: 'C:\\Users\\u',
        }
        if (value === undefined) delete env[root]
        else env[root] = value
        const self = host(on, { platform: 'windows', env, quota: bound })
        self.usage.rateLimits = limits
        await start($, self)
        await step($)
        await self.clock.settle()
        expect(self.runs.filter(run => run.argv[2] === 'observe-claude')).toHaveLength(0)
      })
    }
  }

  test('refreshes unchanged limits only after another new response', async ($, on) => {
    const bound = binding(on)
    response(on)
    on('session.measure', () => ({ changed: [] }))
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await step($)
    await self.clock.settle()
    await self.clock.advance(16 * 60_000)
    await $.session.measure({ context: { window: 200_000 }, rateLimits: limits, changed: ['context'] })
    await renderStatus($, 160)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(1)
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(2)
    expect(JSON.parse(runs(self)[1]?.init?.stdin ?? '{}').observedAt).toBe(START + 16 * 60_000)
  })

  for (const missing of ['usage', 'stop'] as const) {
    test(`ignores a request with no response ${missing}`, async ($, on) => {
      const bound = binding(on)
      response(on, { hasUsage: missing !== 'usage', hasStop: missing !== 'stop' })
      const self = host(on, { quota: bound })
      self.usage.rateLimits = limits
      await start($, self)
      await step($)
      await self.clock.settle()
      expect(runs(self)).toHaveLength(0)
    })
  }

  test('does not attribute a subagent response to the main session', async ($, on) => {
    const bound = binding(on)
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await step($, 'worker')
    await self.clock.settle()
    expect(runs(self)).toHaveLength(0)
  })

  for (const [label, stdout, exitCode] of [
    ['empty', '', 0], ['malformed', 'secret raw login', 0],
    ['extra output', `${BINDING}\nprivate`, 0], ['failed', BINDING, 1],
  ] as const) {
    test(`never observes or rebinds after ${label} startup binding`, async ($, on) => {
      const bound = binding(on)
      bound.stdout = stdout
      bound.exitCode = exitCode
      response(on)
      const self = host(on, { quota: bound })
      self.usage.rateLimits = limits
      await start($, self)
      await step($)
      await self.clock.settle()
      bound.stdout = BINDING
      bound.exitCode = 0
      await step($)
      await self.clock.settle()
      expect(runs(self)).toHaveLength(0)
      expect(bound.begins).toBe(1)
      expect(bound.identityReads).toBe(0)
    })
  }

  for (const source of ['clear', 'resume', 'fork'] as const) {
    test(`invalidates the old binding after ${source} even when the next binding fails`, async ($, on) => {
      on('classic.SessionStart', () => ({}))
      const bound = binding(on)
      response(on)
      const self = host(on, { quota: bound })
      self.usage.rateLimits = limits
      await start($, self)
      await step($)
      await self.clock.settle()
      expect(runs(self)).toHaveLength(1)
      bound.exitCode = 1
      await $.classic.SessionStart({ source })
      await self.clock.settle()
      await step($)
      await self.clock.settle()
      expect(runs(self)).toHaveLength(1)
      expect(bound.begins).toBe(2)
    })
  }

  test('does not wait for binding or reuse a late result from an older session', async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const bound = binding(on)
    bound.wait = true
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(0)
    bound.wait = false
    bound.stdout = `${'c'.repeat(32)}.${'d'.repeat(64)}`
    await $.classic.SessionStart({ source: 'resume' })
    await self.clock.settle()
    for (const resolve of bound.pending) resolve()
    await self.clock.settle()
    await step($)
    await self.clock.settle()
    expect(JSON.parse(runs(self)[0]?.init?.stdin ?? '{}').binding).toBe(bound.stdout)
  })

  test('does not apply a late startup binding to an earlier response', async ($, on) => {
    const bound = binding(on)
    bound.wait = true
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await step($)
    for (const resolve of bound.pending) resolve()
    await self.clock.settle()
    expect(runs(self)).toHaveLength(0)
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(1)
    expect(bound.begins).toBe(1)
  })

  test('drops a queued response when another conversation starts', async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const bound = binding(on)
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    await step($)
    await $.classic.SessionStart({ source: 'clear' })
    await self.clock.settle()
    expect(runs(self)).toHaveLength(0)
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(1)
  })

  test('keeps the startup binding after a transient observation failure', async ($, on) => {
    const bound = binding(on)
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    bound.observeFails = true
    await step($)
    await self.clock.settle()
    bound.observeFails = false
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(2)
    expect(JSON.parse(runs(self)[1]?.init?.stdin ?? '{}').binding).toBe(BINDING)
    expect(bound.begins).toBe(1)
  })

  test('keeps processing after the quota command cannot start or times out', async ($, on) => {
    const bound = binding(on)
    response(on)
    const self = host(on, { quota: bound })
    self.usage.rateLimits = limits
    await start($, self)
    self.isTooSlow = true
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(1)
    self.isTooSlow = false
    await step($)
    await self.clock.settle()
    expect(runs(self)).toHaveLength(2)
    expect(textOf(await renderStatus($, 160))).toContain('34%')
  })
})

describe('the monthly budget', () => {
  const SCRIPT = '/home/u/.claude/monthly-budget.sh'
  const limits = (...kinds: string[]) => kinds.map(kind => ({ kind, percentUsed: 1 }))
  const runs = (self: Host) => self.runs.filter(run => words(run.argv) === SCRIPT).length

  test('does not run with a weekly limit reported', async ($, on) => {
    const self = host(on)
    self.usage = { ...self.usage, rateLimits: limits('five_hour', 'seven_day') }
    await start($, self)
    await self.clock.advance(600_000)
    expect(runs(self)).toBe(0)
  })

  test('runs every two minutes without one, and shows a later figure', async ($, on) => {
    const self = host(on)
    self.usage = { ...self.usage, rateLimits: limits('five_hour') }
    await start($, self)
    expect(runs(self)).toBe(1)
    expect(textOf(await renderStatus($, 160))).not.toContain('month')
    self.commands.set(SCRIPT, { stdout: '{"used": 42, "limit": 100}\n' })
    await self.clock.advance(121_000)
    expect(runs(self)).toBe(2)
    expect(textOf(await renderStatus($, 160))).toContain('month $42/$100')
  })

  for (const source of ['clear', 'resume', 'fork'] as const) {
    test(`runs again at once after a ${source}, which empties the state`, async ($, on) => {
      on('classic.SessionStart', () => ({}))
      const self = host(on)
      self.usage = { ...self.usage, rateLimits: limits('five_hour') }
      await start($, self)
      expect(runs(self)).toBe(1)
      await $.classic.SessionStart({ source })
      await self.clock.advance(1000)
      expect(runs(self)).toBe(2)
    })
  }

  test('waits for the first reply when no limit is reported yet', async ($, on) => {
    on('turn.complete', () => ({ text: '' }))
    const self = host(on)
    await start($, self)
    await self.clock.advance(5000)
    expect(runs(self)).toBe(0)
    await turnEnd($)
    await self.clock.settle()
    expect(runs(self)).toBe(1)
  })

  test('does not run off macOS', async ($, on) => {
    const self = host(on, { platform: 'windows' })
    self.usage = { ...self.usage, rateLimits: limits('five_hour') }
    await start($, self)
    await self.clock.advance(300_000)
    expect(runs(self)).toBe(0)
  })

  test('shows only two finite numbers with a limit above zero', async ($, on) => {
    const self = host(on, { commands: { [SCRIPT]: { stdout: '{"used": 1, "limit": 0}' } } })
    self.usage = { ...self.usage, rateLimits: limits('five_hour') }
    await start($, self)
    expect(textOf(await renderStatus($, 160))).not.toContain('month')
  })
})

describe('the status bar', () => {
  test('is left out under a status line from managed settings', async ($, on) => {
    on('ui.render', { component: 'StatusLine' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return Text({ children: 'engine' })
    })
    const self = host(on)
    await start($, self)
    expect(textOf(await renderStatus($, 160))).toContain('Opus 5.6')
    expect(textOf(await renderStatus($, 160, { isManaged: true }))).toBe('engine')
  })

  test('shows its parts in one row, the cache from the first response on', async ($, on) => {
    on('session.measure', () => ({ changed: [] }))
    const self = host(on, { commands: REPOSITORY })
    await start($, self)
    const before = textOf(await renderStatus($, 160))
    expect(before).toContain('Opus 5.6 high')
    expect(before).toContain('issue-105-tui')
    expect(before).not.toContain('cache')

    await $.session.measure({
      context: { tokens: 1, window: 200_000, percent: 62 },
      rateLimits: [{ kind: 'five_hour', percentUsed: 34 }, { kind: 'seven_day', percentUsed: 21 }],
      promptCache: { isWarm: true, ttl: '5m', expiresAt: START + 240_000 },
      changed: [],
    })
    const after = textOf(await renderStatus($, 160))
    for (const part of ['cache', '240s', 'ctx', '62%', '34%', '21%']) expect(after).toContain(part)
    await self.clock.advance(1000)
    expect(textOf(await renderStatus($, 160))).toContain('239s')
    await self.clock.advance(240_000)
    expect(textOf(await renderStatus($, 160))).toContain('cold')
    for (const columns of [40, 80, 110, 144, 200]) {
      expect(overflows(await renderStatus($, columns))).toEqual([])
    }
  })

  test('falls back to claude code when its state cannot be read', async ($, on) => {
    on('ui.render', { component: 'StatusLine' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return Text({ children: 'engine' })
    })
    // a value of the wrong shape makes the drawing throw.
    on('state.get', { plugin: 'tui-panes', key: 'usage' }, () => ({
      value: { value: { limits: 5 }, version: 1 },
    }))
    mock.clock(on)
    expect(textOf(await renderStatus($, 100))).toBe('engine')
  })
})

test('nothing is collected outside a terminal session', async ($, on) => {
  const self = host(on, { commands: REPOSITORY })
  await $.session.start({ cwd: '/repo', surface: 'desktop', isInteractive: true })
  await self.clock.advance(30_000)
  expect(self.runs).toEqual([])
})

test('the check spinner turns, one glyph a running check', async ($, on) => {
  const running = { __typename: 'CheckRun', name: 'slow', status: 'IN_PROGRESS', conclusion: '' }
  const self = host(on, {
    commands: { ...REPOSITORY, [LIST]: { stdout: JSON.stringify([pull(5, { statusCheckRollup: [running, running] })]) } },
  })
  await start($, self)
  await panel($, 'changes')
  await self.clock.settle()
  const ui = await $.ui.mount({ ...PANE, props: paneProps() })
  const spinner = 'checks:https://github.com/a/b/pull/5'
  expect(await ui.find({ type: 'Text', text: /⠋⠋/, in: spinner })).toBeDefined()
  await ui.advance(120)
  expect(await ui.find({ type: 'Text', text: /⠙⠙/, in: spinner })).toBeDefined()
  await ui.unmount()
})

test('a resume inside the session reads it again', async ($, on) => {
  on('classic.SessionStart', () => ({}))
  const self = host(on, { commands: REPOSITORY })
  await start($, self)
  const before = self.ran('git ls-files --others')
  await $.classic.SessionStart({ source: 'resume' })
  await self.clock.settle()
  expect(self.ran('git ls-files --others')).toBeGreaterThan(before)
})
