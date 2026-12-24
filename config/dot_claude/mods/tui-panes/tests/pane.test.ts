import { describe, expect, mock, test } from 'claude-code/testing'

import type { RenderElement } from 'claude-code'
import { cellWidth } from '../hooks/shared/text'
import { agentInfo, host, panel, paneLines, renderHint, renderPane, renderStatus, spawnAgent, start, START, turnEnd } from './host'
import { cards, elements, overflows, textOf } from './support'

const PANE_ID = 'tui-panes'
const lines = (all: string[]) => all.slice(2)

describe('when the pane is open', () => {
  test('asks for the panel at startup from 144 columns', async ($, on) => {
    const self = host(on)
    await start($, self)
    await renderStatus($, 160)
    await self.clock.settle()
    expect(self.opened).toHaveLength(1)
    expect(self.opened[0]).toMatchObject({ id: PANE_ID, columns: 56, rows: 23, backgroundColor: 'transparent' })
  })

  test('does not ask below 110, nor where not fullscreen', async ($, on) => {
    const self = host(on)
    await start($, self)
    await renderStatus($, 100)
    await renderStatus($, 160, { isFullscreen: false })
    await self.clock.settle()
    expect(self.opened).toHaveLength(0)
  })

  test('at 120 keeps it closed after the person closed it on this machine', async ($, on) => {
    const self = host(on, { store: { personLastAction: 'close' } })
    await start($, self)
    await renderStatus($, 120)
    await self.clock.settle()
    expect(self.opened).toHaveLength(0)
  })

  test('closes as the window falls below 110 and asks again as it grows', async ($, on) => {
    const self = host(on)
    await start($, self)
    for (const columns of [160, 100]) {
      await renderStatus($, columns)
      await self.clock.settle()
    }
    expect(self.closed).toEqual([PANE_ID])
    await renderStatus($, 150)
    await self.clock.settle()
    expect(self.opened).toHaveLength(2)
  })

  test('stays closed for the session once the person closed it', async ($, on) => {
    const self = host(on)
    await start($, self)
    await renderStatus($, 160)
    await self.clock.settle()
    await panel($)
    for (const columns of [100, 170]) {
      await renderStatus($, columns)
      await self.clock.settle()
    }
    expect(self.opened).toHaveLength(1)
    expect(self.panes.size).toBe(0)
  })

  test('the pill shows only while no pane is drawn', async ($, on) => {
    const self = host(on)
    on('ui.render', { component: 'PromptHint' }, ($, e) => {
      const { Text } = $.ui.resolve(e)
      return Text({ children: e.props.hint })
    })
    await start($, self)
    expect(textOf(await renderHint($, 100))).toContain('Panel ▴')
    await panel($)
    await self.clock.settle()
    expect(textOf(await renderHint($, 100, 'its own line'))).toBe('its own line')
  })

  test('a pane that waits for width counts as closed', async ($, on) => {
    const self = host(on)
    self.isPlacing = false
    await start($, self)
    await panel($)
    await self.clock.settle()
    expect(textOf(await renderHint($, 100))).toContain('Panel')
    await panel($)
    // the waiting pane is closed and asked for again, as the person's request.
    expect([self.closed, self.opened.length]).toEqual([[PANE_ID], 2])
  })
})

describe('/panel and the keys', () => {
  test('a tab name selects it, and no argument toggles', async ($, on) => {
    const self = host(on)
    await start($, self)
    await panel($, 'session')
    expect((await paneLines($))[0]).toContain('Session')
    expect((await paneLines($)).join('\n')).toContain('Session time')
    await panel($)
    expect(self.panes.size).toBe(0)
  })

  test('an unknown argument says how to use it', async ($, on) => {
    host(on)
    expect((await panel($, 'x')).text).toContain('Use /panel')
  })

})

describe('the tasks tab', () => {
  async function withTasks($: Parameters<typeof start>[0], on: Parameters<typeof host>[0]) {
    let made = 0
    on('tool.call', (_, e) => {
      if (e.tool !== 'TaskCreate') return { result: { success: true } }
      made += 1
      return { result: { task: { id: String(made), subject: '' } } }
    })
    const self = host(on)
    await start($, self)
    const create = (subject: string) =>
      $.tool.call({ tool: 'TaskCreate', subject, description: '', activeForm: `Doing ${subject}` })
    const update = (taskId: string, status: 'in_progress' | 'completed' | 'deleted') =>
      $.tool.call({ tool: 'TaskUpdate', taskId, status })
    return { self, create, update }
  }

  test('shows an empty line without tasks', async ($, on) => {
    await withTasks($, on)
    expect(lines(await paneLines($))).toEqual([' No tasks in this session'].map(line => line.trimStart()))
  })

  test('shows the latest done, the running one and the rest with their times', async ($, on) => {
    const { self, create, update } = await withTasks($, on)
    for (const subject of ['Read', 'Fix', 'Test', 'Ship']) await create(subject)
    for (const id of ['1', '2']) {
      await update(id, 'in_progress')
      await self.clock.advance(80_000)
      await update(id, 'completed')
    }
    await update('3', 'in_progress')
    await self.clock.advance(72_000)

    const shown = await paneLines($)
    expect(shown[0]).toContain('Tasks 2/4')
    const list = lines(shown).join('\n')
    expect(list).toContain('▸ 1 earlier1m 20s')
    expect(list).toContain('✓ Fix1m 20s')
    expect(list).toContain('▶ Test1m 12s')
    expect(list).toContain('Doing Test')
    expect(list).toContain('○ Ship')
    expect(list).not.toContain('✓ Read')

    await panel($, 'earlier')
    expect((await paneLines($)).join('\n')).toContain('✓ Read')
  })

  test('frames the running task in the panel and fills it in the drawer', async ($, on) => {
    const { create, update } = await withTasks($, on)
    await create('Fix')
    await update('1', 'in_progress')
    expect(textOf(await renderPane($))).toContain('╭')
    const drawer = await renderPane($, { placement: 'inline' })
    expect(textOf(drawer)).not.toContain('╭')
    expect(elements(drawer, 'Box').some(box => box.props?.backgroundColor === '#33384a')).toBe(true)
  })

  test('a deleted task goes away and /clear empties the list', async ($, on) => {
    on('classic.SessionStart', () => ({}))
    const { create, update } = await withTasks($, on)
    await create('One')
    await create('Two')
    await update('1', 'deleted')
    expect((await paneLines($)).join('\n')).not.toContain('One')
    await $.classic.SessionStart({ source: 'clear' })
    expect((await paneLines($)).join('\n')).toContain('No tasks')
  })

  test("claude code's own agent rows are hidden in the terminal alone", async ($, on) => {
    const seen: boolean[] = []
    on('ui.render', { component: 'AgentRow' }, ($, e) => {
      seen.push(e.props.isHidden)
      const { Text } = $.ui.resolve(e)
      return h(Text, {}, 'engine row') as RenderElement
    })
    host(on)
    const agent = { ...agentInfo({ id: 'a1' }), rowIds: ['a1'], isHidden: false }
    for (const surface of ['terminal', 'desktop'] as const) {
      await $.ui.render({ component: 'AgentRow', surface, requestId: 'a1', props: agent })
    }
    expect(seen).toEqual([true, false])
  })

  test('a subagent todo list leaves the main one alone', async ($, on) => {
    await withTasks($, on)
    const todos = (content: string) => [{ content, status: 'pending' as const, activeForm: content }]
    await $.tool.call({ tool: 'TodoWrite', todos: todos('Mine') })
    await $.tool.call({ tool: 'TodoWrite', todos: todos('Theirs'), agentId: 'a1' })
    const list = (await paneLines($)).join('\n')
    expect(list).toContain('Mine')
    expect(list).not.toContain('Theirs')
  })

  test('fits japanese titles at 40 and 56 cells', async ($, on) => {
    const { create, update } = await withTasks($, on)
    await create('認証の期限切れトークンを有効と判定する比較を直してテストを足す')
    await update('1', 'in_progress')
    for (const columns of [40, 56]) {
      expect(overflows(await renderPane($, { columns }))).toEqual([])
    }
  })

  test('keeps a long list on the running task, and the wheel moves it', async ($, on) => {
    const { self, create, update } = await withTasks($, on)
    for (let index = 1; index <= 20; index += 1) await create(`Task ${index}.`)
    for (let index = 1; index <= 14; index += 1) {
      await update(String(index), 'in_progress')
      await self.clock.advance(1000)
      await update(String(index), 'completed')
    }
    await update('15', 'in_progress')
    await panel($, 'earlier')

    const size = { rows: 12 }
    const first = await paneLines($, size)
    expect(first.join('\n')).toContain('▶ Task 15.')
    expect(first.join('\n')).not.toContain('Task 1.')
    expect(first.at(-1)).toContain('+5 more')
    expect(first).toHaveLength(12)

    const move = { component: 'Pane', requestId: PANE_ID, offset: 0, bodyRows: 12, contentRows: 12, origin: { kind: 'person' } } as const
    await $.ui.scroll({ ...move, by: -100 })
    const top = await paneLines($, size)
    expect(top.join('\n')).toContain('✓ Task 1.')
    expect(top[0]).toContain('Tasks 14/20')
  })
})

describe('the agents tab', () => {
  async function withAgents($: Parameters<typeof start>[0], on: Parameters<typeof host>[0]) {
    let made = 0
    on('agent.spawn', () => ({ model: 'claude-sonnet-5-6', agentId: `a${++made}` }))
    on('turn.complete', () => ({ text: '' }))
    on('tool.call', () => ({ result: {} }))
    const self = host(on)
    await start($, self)
    await panel($, 'agents')
    const spawn = (type: string, description: string) => spawnAgent($, type, description)
    const finish = (agentId: string, reason: 'answer' | 'error') => turnEnd($, { agentId, reason })
    return { self, spawn, finish }
  }

  test('shows active ones in three rows and finished ones in one', async ($, on) => {
    const { self, spawn, finish } = await withAgents($, on)
    self.agents = [agentInfo({ id: 'a1' }), agentInfo({ id: 'a2' })]
    await spawn('implementer', 'Move the clock skew')
    await spawn('reviewer', 'Review the docs')
    await self.clock.advance(70_000)
    await finish('a2', 'error')
    self.agents = [agentInfo({ id: 'a1', tokenCount: 64_000, model: 'claude-sonnet-5-6' })]
    await $.tool.call({ tool: 'Read', file_path: '/repo/src/a.ts', agentId: 'a1' })
    await self.clock.settle()

    const shown = (await paneLines($)).join('\n')
    expect(shown).toContain('Agents 1')
    expect(shown).toContain('▶ implementer  sonnet')
    expect(shown).toContain('Move the clock skew')
    expect(shown).toContain('Read src/a.ts64k')
    expect(shown).toContain('Finished 1')
    expect(shown).toContain('✗ reviewer  Review the docsfailed  1m 10s')
  })

  test('keeps two cells before the state or time of a finished one', async ($, on) => {
    const { self, spawn } = await withAgents($, on)
    const long = 'Pre-push review round 1 of issue 131, of every file the branch changed'
    const wide = '認証の期限切れトークンを有効と判定する比較を直してテストを足して確かめる'
    const reasons = ['answer', 'error', 'aborted'] as const
    let made = 0
    for (const description of [long, wide, `a${wide}`]) {
      for (const reason of reasons) {
        await spawn('reviewer', description)
        await turnEnd($, { agentId: `a${++made}`, reason })
      }
    }
    await self.clock.settle()

    for (const placement of ['dock', 'inline'] as const) {
      for (const columns of [38, 42, 56]) {
        const tree = await renderPane($, { columns, placement, rows: 60 })
        // each line pads a box as wide as its row.
        const finished = (tree as { children: Array<{ children?: Array<{ props: { width: number } }> }> }).children
          .flatMap(line => line.children ?? [])
          .map(row => ({ width: row.props?.width, text: textOf(row).trimEnd() }))
          .filter(row => /^[✓✗■] /.test(row.text))

        expect(finished).toHaveLength(9)
        for (const { width, text } of finished) {
          expect(text).toMatch(/…(failed  |stopped  )?\d+m \d\ds$/)
          // the text leaves out the flexible space between the two sides.
          expect(width - cellWidth(text)).toBeGreaterThanOrEqual(2)
        }
        const states = finished.map(row => /(failed|stopped)  /.exec(row.text)?.[1] ?? 'done')
        expect(states.sort()).toEqual(
          ['done', 'failed', 'stopped'].flatMap(state => [state, state, state]),
        )
      }
    }
  })

  test('a waiting agent shows as waiting within five seconds', async ($, on) => {
    const { self, spawn } = await withAgents($, on)
    self.agents = [agentInfo({ id: 'a1' })]
    await spawn('implementer', 'Build')
    await self.clock.settle()
    self.agents = [agentInfo({ id: 'a1', status: 'waiting' })]
    await self.clock.advance(5000)
    expect((await paneLines($)).join('\n')).toContain('◆ implementer  waiting')
    expect(cards(await renderPane($))).toHaveLength(0)
  })

  test('an escape character in a task still draws', async ($, on) => {
    const { spawn } = await withAgents($, on)
    await spawn('implementer', 'Fix \u001b[31mred\u001b[0m\r\nlines')
    expect((await paneLines($)).join('\n')).toContain('Fix red lines')
  })

  test('says so while there is none', async ($, on) => {
    await withAgents($, on)
    expect((await paneLines($)).join('\n')).toContain('No agents in this session')
  })
})

test('the session tab shows its parts, the id in the panel alone', async ($, on) => {
  const self = host(on, {
    files: { '/home/u/.claude/sessions/9.json': JSON.stringify({ sessionId: 'abc-123', name: 'tui work' }) },
  })
  self.usage = {
    startedAt: START - 24 * 60_000,
    context: { tokens: 124_000, window: 200_000, percent: 62 },
    rateLimits: [
      { kind: 'five_hour', percentUsed: 34, resetsAt: new Date(START + 3_600_000).toISOString() },
      { kind: 'seven_day', percentUsed: 21, resetsAt: new Date(START + 3 * 86_400_000).toISOString() },
    ],
    cost: { usd: 4.12 },
    promptCache: { isWarm: true, ttl: '1h', expiresAt: START + 42 * 60_000 },
  }
  await start($, self)
  await panel($, 'session')
  await self.clock.settle()

  const docked = (await paneLines($)).join('\n')
  for (const part of ['tui work', 'abc-123', 'Context62%  124k of 200k', 'Prompt cache42m left  of 1h', '5-hour limit34%', 'Weekly limit21%', 'Cost (estimate)$4.12', 'Session time24m', 'ModelOpus 5.6, high']) {
    expect(docked).toContain(part)
  }
  // the reset time today, and the weekday and time further off.
  expect(docked).toMatch(/5-hour limit34%  resets \d\d:\d\d/)
  expect(docked).toMatch(/Weekly limit21%  resets [A-Z][a-z]{2} \d\d:\d\d/)

  const drawer = (await paneLines($, { placement: 'inline' })).join('\n')
  expect(drawer).toContain('tui work')
  expect(drawer).not.toContain('abc-123')
})

test('a name given later appears as the tab comes into view', async ($, on) => {
  const path = '/home/u/.claude/sessions/9.json'
  const self = host(on, { files: { [path]: JSON.stringify({ sessionId: 'abc-123' }) } })
  await start($, self)
  await panel($, 'session')
  expect((await paneLines($)).join('\n')).not.toContain('tui work')
  self.files.set(path, JSON.stringify({ sessionId: 'abc-123', name: 'tui work' }))
  await panel($, 'session')
  await self.clock.settle()
  expect((await paneLines($)).join('\n')).toContain('tui work')
  self.files.set(path, 'changed format')
  await panel($, 'session')
  await self.clock.settle()
  expect((await paneLines($)).join('\n')).not.toContain('tui work')
})

test('tasks, agents and a dismissed failure are kept with the transcript', async ($, on) => {
  const kept = new Map<string, unknown>()
  on('state.set', { plugin: 'tui-panes', key: 'tasks' }, (_, e, next) => {
    kept.set('tasks', e.lasts)
    return next(e)
  })
  on('state.set', { plugin: 'tui-panes', key: 'agents' }, (_, e, next) => {
    kept.set('agents', e.lasts)
    return next(e)
  })
  on('state.set', { plugin: 'tui-panes', key: 'failureClearedAt' }, (_, e, next) => {
    kept.set('failureClearedAt', e.lasts)
    return next(e)
  })
  on('prompt.submit', (_, e) => ({ text: e.text }))
  on('tool.call', () => ({ result: { task: { id: '1', subject: 'x' } } }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a1' }))
  const self = host(on)
  await start($, self)
  await $.tool.call({ tool: 'TaskCreate', subject: 'x', description: '' })
  await spawnAgent($, 'x', 'y')
  await $.prompt.submit({ text: 'go on', origin: { kind: 'composer' }, wait: false })
  expect(Object.fromEntries(kept)).toEqual({
    tasks: 'transcript',
    agents: 'transcript',
    failureClearedAt: 'transcript',
  })
})

test('every tab fits japanese text at 36 and 54 cells', async ($, on) => {
  const long = '認証の期限切れトークンを有効と判定する比較を直してテストを足す'
  on('tool.call', () => ({ result: { task: { id: '1', subject: long } } }))
  on('agent.spawn', () => ({ model: 'claude-opus-5-6', agentId: 'a1' }))
  const self = host(on, {
    commands: {
      'git branch --show-current': { stdout: `issue-105-${long}\n` },
      'git rev-parse --show-toplevel': { stdout: '/repo\n' },
      'git ls-files --others --exclude-standard -z': { stdout: `${long}/${long}.md\0` },
      'git diff --no-ext-diff --no-textconv --ignore-submodules=dirty --find-renames -z --name-status 4b825dc642cb6eb9a060e54bf8d69288fbee4904 --': {},
      'git diff --no-ext-diff --no-textconv --ignore-submodules=dirty --find-renames -z --numstat 4b825dc642cb6eb9a060e54bf8d69288fbee4904 --': {},
      'git ls-files --unmerged -z': {},
    },
  })
  self.usage = {
    startedAt: START,
    context: { tokens: 1, window: 200_000, percent: 100 },
    rateLimits: [{ kind: 'five_hour', percentUsed: 100, resetsAt: '2030-01-01T00:00:00Z' }],
    promptCache: { isWarm: false, ttl: '5m', expiresAt: START - 1, recacheTokens: 124_000 },
  }
  await start($, self)
  await $.tool.call({ tool: 'TaskCreate', subject: long, description: '', activeForm: long })
  await spawnAgent($, long, long)
  for (const tab of ['tasks', 'changes', 'agents', 'session']) {
    await panel($, tab)
    await self.clock.settle()
    for (const columns of [38, 56]) {
      for (const placement of ['dock', 'inline'] as const) {
        expect(overflows(await renderPane($, { columns, placement }))).toEqual([])
      }
    }
  }
})

test('a failing part leaves claude code drawing in place', async ($, on) => {
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'engine' })
  })
  // a value of the wrong shape makes both drawings throw.
  on('state.get', { plugin: 'tui-panes', key: 'tasks' }, () => ({ value: { value: 5, version: 1 } }))
  mock.clock(on)
  expect(textOf(await renderPane($))).toBe('engine')
  expect(textOf(await renderHint($, 100))).toBe('engine')
})

test('a panel that fails to draw is closed, so that the pill comes back', async ($, on) => {
  on('state.get', { plugin: 'tui-panes', key: 'tasks' }, () => ({ value: { value: 5, version: 1 } }))
  on('ui.render', { component: 'Pane' }, ($, e) => {
    const { Text } = $.ui.resolve(e)
    return Text({ children: 'engine' })
  })
  const self = host(on)
  await start($, self)
  await panel($)
  await renderPane($)
  await self.clock.settle()
  expect(self.closed).toEqual([PANE_ID])
})
