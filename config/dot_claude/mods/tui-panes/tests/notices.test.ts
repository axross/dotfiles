import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { decided, isRowLeftOut, launched, LIST_CHARACTERS } from '../hooks/transcript/notice-ledger'
import {
  cards,
  elements,
  line,
  openDrawer,
  overflows,
  rest,
  SPINNER,
  stubEngine,
  textOf,
} from './support'

type Call = { tool: string; [name: string]: unknown }

/** the engine beneath: a transcript, and each call answered by what it asks for. */
function world(on: On, options: { isScreenReader?: boolean } = {}): void {
  stubEngine(on, options)
  on('turn.step', async function* (_, e) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] } as never
  })
  mock.session(on)
  on('tool.call', (_, e) => {
    const call = e as unknown as Record<string, string>
    if (call.tool === 'Agent') {
      const status = call.status ?? 'async_launched'
      // a remote launch names its task in another field.
      const id = status === 'remote_launched' ? { taskId: call.name } : { agentId: call.name }
      return { result: { status, ...id, description: call.description } }
    }
    if (call.tool === 'TaskStop') return { result: { message: 'stopped' } }
    return { result: { stdout: '', stderr: '', backgroundTaskId: call.description } }
  })
}

const launchRun = ($: Engine, id: string, command = `npm run ${id}`, over: object = {}) =>
  $.tool.call({ tool: 'Bash', command, description: id, run_in_background: true, ...over } as never)

/** a model request of the main conversation, or of an agent. */
async function request($: Engine, turnId: string, agentId?: string, index = 0) {
  const input = { model: 'claude-opus-5-6', turnId, index, agentId } as never
  for await (const _ of $.turn.step(input)) {
    // only the end of the stream matters.
  }
}

const callAgent = ($: Engine, id: string, description = `Check ${id}`, over: object = {}) =>
  $.tool.call({ tool: 'Agent', name: id, description, prompt: description, ...over } as never)

/** an agent asked for alone in its request. */
async function launchAgent($: Engine, id: string, description?: string) {
  await request($, `turn-${id}`)
  await callAgent($, id, description)
}

const escaped = (text: string) =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

type Row = {
  id: string
  summary: string
  status?: string
  uuid?: string
  door?: 'prompt' | 'delivery' | 'queue'
  origin?: 'task-notification' | 'engine' | 'composer'
  agentId?: string
}

function append($: Engine, row: Row) {
  const { id, summary, status, door = 'prompt', origin = 'task-notification' } = row
  const xml = [
    '<task-notification>',
    `<task-id>${id}</task-id>`,
    ...(status === undefined ? [] : [`<status>${status}</status>`]),
    `<summary>${escaped(summary)}</summary>`,
    '</task-notification>',
  ].join('\n')
  return $.session.append({
    message: { type: 'user', role: 'user', content: [{ type: 'text', text: xml }] },
    door,
    origin: { kind: origin },
    uuid: row.uuid ?? `u-${id}`,
    ...(row.agentId !== undefined && { agentId: row.agentId }),
  } as never)
}

const exit0 = (title: string) => `Background command "${title}" completed (exit code 0)`
const finished = (title: string) => `Agent "${title}" finished`
const waiting = (title: string) => `Agent "${title}" is waiting on its own background work`

type Drawing = { uuid: string; task?: object; isExpanded?: boolean; columns?: number }

const notice = (text: string, { uuid, task, isExpanded = false, columns = 96 }: Drawing) => ({
  component: 'UserMessage' as const,
  surface: 'terminal' as const,
  requestId: uuid,
  props: {
    text,
    origin: { kind: 'task-notification' } as never,
    isExpanded,
    ...(task !== undefined && { task }),
  },
  viewport: { columns: columns + 2, rows: 40 },
})

/** how the row of a task's notice draws. */
const row = ($: Engine, id: string, text: string, extra: Partial<Drawing> = {}) =>
  $.ui.render(notice(text, { uuid: `u-${id}`, task: { id }, ...extra }))

const isEmpty = (tree: unknown) => (tree as { type: string }).type === 'Box' && textOf(tree) === ''
const isEngine = (tree: unknown) => (tree as { type: string }).type === 'engine'

/** the words of a notice drawn as one line, without a frame. */
function words(tree: unknown): string[] {
  const inner = (tree as { children: Array<{ children: unknown[] }> }).children[0]!
  return inner.children.map(textOf).filter(text => text !== '')
}

const launchCard = async ($: Engine, tool: 'Bash' | 'Agent', id: string) => {
  const call =
    tool === 'Bash'
      ? { input: { command: `npm run ${id}` }, output: { backgroundTaskId: id } }
      : { input: { description: `Check ${id}` }, output: { status: 'async_launched', agentId: id } }
  const tree = await $.ui.render({
    component: 'ToolUse',
    surface: 'terminal',
    requestId: `toolu_${id}`,
    props: { tool, tool_use_id: `toolu_${id}`, isRunning: false, isErrored: false, isInterrupted: false, ...call },
    viewport: { columns: 98, rows: 40 },
  })
  const [first] = cards(tree)
  return [line(first)[0], line(first).at(-1)]
}

const RED = '#ff9b93'
const ACTIVE_GREY = '#5c606c'
const GREY = '#383b44'

const TABLE = [
  {
    name: 'a command that exits with 0',
    launch: 'Run',
    summary: exit0('Build'),
    words: ['✓ ', 'Run    ', 'npm run t1', 'background · done'],
  },
  {
    name: 'a command completed with another code',
    launch: 'Run',
    summary: 'Background command "Search" completed (exit code 1: No matches found)',
    words: ['✓ ', 'Run    ', 'npm run t1', 'background · exit 1: No matches found'],
  },
  {
    name: 'a failed command',
    launch: 'Run',
    summary: 'Background command "Build" failed with exit code 2',
    words: ['✗ ', 'Run    ', 'npm run t1', 'background · exit 2'],
    frame: RED,
  },
  {
    name: 'a finished agent',
    launch: 'Agent',
    summary: finished('Review'),
    durationMs: 184_000,
    words: ['✓ ', 'Agent  ', 'Check t1', 'finished · 3m 04s'],
  },
  {
    name: 'a waiting agent',
    launch: 'Agent',
    summary: waiting('Review'),
    durationMs: 70_000,
    words: ['◆ ', 'Agent  ', 'Check t1', 'waiting · 1m 10s'],
    frame: ACTIVE_GREY,
  },
  {
    name: 'a failed agent',
    launch: 'Agent',
    summary: 'Agent "Review" failed: API error',
    words: ['✗ ', 'Agent  ', 'Check t1', 'API error'],
    frame: RED,
  },
  {
    name: 'an agent stopped by Claude',
    launch: 'Agent',
    summary: 'Agent "Review" was stopped by Claude',
    words: ['■ ', 'Agent  ', 'Check t1', 'stopped by Claude'],
    frame: GREY,
  },
  {
    name: 'an agent stopped by a name',
    launch: 'Agent',
    summary: 'Agent "Review" was stopped by the lead',
    words: ['■ ', 'Agent  ', 'Check t1', 'stopped by the lead'],
    frame: GREY,
  },
  {
    name: 'a command the person stopped',
    launch: 'Run',
    summary: 'Task "Build" was stopped by the user',
    words: ['■ ', 'Run    ', 'npm run t1', 'stopped by the user'],
    frame: GREY,
  },
  {
    name: 'a command stopped, reported after a resume',
    launch: 'Run',
    summary: 'Background shell command was stopped by the user or by the app connected to this session',
    words: ['■ ', 'Run    ', 'npm run t1', 'stopped'],
    frame: GREY,
  },
  {
    name: 'a command cut off by the end of the last session',
    launch: 'Run',
    summary: "Background shell command didn't finish before the previous session ended",
    words: ['■ ', 'Run    ', 'npm run t1', 'session ended'],
    frame: GREY,
  },
  {
    name: 'folded successes',
    summary: '3 background commands completed',
    words: ['✓ ', 'Run    ', '3 commands', 'background · done'],
  },
  {
    name: 'a monitor event',
    summary: 'Monitor event: "CI status"',
    words: ['• ', 'Watch  ', 'CI status', 'event'],
  },
  {
    name: 'an ended monitor',
    summary: 'Monitor "CI status" stream ended',
    words: ['• ', 'Watch  ', 'CI status', 'ended'],
  },
  {
    name: 'a failed monitor',
    summary: 'Monitor "CI status" script failed (exit 3)',
    words: ['✗ ', 'Watch  ', 'CI status', 'exit 3'],
    frame: RED,
  },
]

describe('a notice', () => {
  for (const entry of TABLE) {
    test(`of ${entry.name} is drawn from its wording`, async ($, on) => {
      world(on)
      if (entry.launch === 'Run') await launchRun($, 't1')
      if (entry.launch === 'Agent') await launchAgent($, 't1')
      const task = { id: 't1', ...(entry.durationMs && { durationMs: entry.durationMs }) }
      const tree = await row($, 't1', entry.summary, { task })

      if (entry.frame === undefined) {
        expect(cards(tree).length).toBe(0)
        expect(words(tree)).toEqual(entry.words)
        expect((tree as { props: Record<string, unknown> }).props.paddingX).toBe(2)
      } else {
        expect(line(cards(tree)[0])).toEqual(entry.words)
        expect(cards(tree)[0]?.props?.borderColor).toBe(entry.frame)
      }
      expect(overflows(tree)).toEqual([])
    })
  }

  test('without a duration shows the outcome alone', async ($, on) => {
    world(on)
    await launchAgent($, 't1')

    expect(words(await row($, 't1', finished('Review'))).at(-1)).toBe('finished')
  })

  test('with other wording stays claude code row', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    for (const text of [
      'Background command "Build" completed',
      'Dynamic workflow "Review" completed',
      'Agent "Review" finished.',
    ]) {
      expect(isEngine(await row($, 't1', text))).toBe(true)
    }
  })

  test('of a task with no recorded launch is named by its summary', async ($, on) => {
    world(on)
    await launchRun($, 't2', 'npm test', { agentId: 'a9' })

    expect(words(await row($, 't1', finished('Say "a" &\nmore')))[2]).toBe('Say "a" & more')
    expect(words(await row($, 't2', exit0('Run the tests')))[2]).toBe('Run the tests')
    // a monitor's stop has the same wording, so the launch must tell them apart.
    const stopped = 'Task "Build" was stopped by the user'
    expect(isEngine(await row($, 't1', stopped))).toBe(true)
    const cut = "Background shell command didn't finish before the previous session ended"
    expect(isEngine(await row($, 't1', cut))).toBe(true)
  })

  test('of a remote agent is named by its summary', async ($, on) => {
    world(on)
    await callAgent($, 'r1', 'Local name', { status: 'remote_launched' })

    expect(words(await row($, 'r1', finished('Remote name')))[2]).toBe('Remote name')
  })

  test('keeps a long command short in its record', async ($, on) => {
    world(on)
    await launchRun($, 't1', 'x'.repeat(500))
    const tree = await row($, 't1', exit0('Build'), { columns: 400 })

    expect(words(tree)[2]).toBe('x'.repeat(200))
  })

  test('of a failed agent stays failed, whatever its reason says', async ($, on) => {
    world(on)
    for (const reason of ['the job "lint" finished', '"x" is waiting on its own background work']) {
      const summary = `Agent "Check" failed: ${reason}`
      await launchAgent($, 'a1')
      await append($, { id: 'a1', summary, status: 'failed' })
      const [card] = cards(await row($, 'a1', summary, { task: { id: 'a1', status: 'failed' } }))

      expect(line(card)).toEqual(['✗ ', 'Agent  ', 'Check a1', reason])
      expect((await launchCard($, 'Agent', 'a1'))[0]).toBe('✗ ')
    }
  })

  test('of a stopped agent stays stopped, whatever its title says', async ($, on) => {
    world(on)
    const summary = 'Agent "Why "lint" failed: find out" was stopped by Claude'
    const [card] = cards(await row($, 'a1', summary, { task: { id: 'a1', status: 'killed' } }))

    expect(line(card)).toEqual(['■ ', 'Agent  ', 'Why "lint" failed: find out', 'stopped by Claude'])
  })

  test('reads a title with quotes and line breaks', async ($, on) => {
    world(on)
    const failed = 'Agent "Say "no" finished\nsoon" failed: broke\nbadly'
    const [card] = cards(await row($, 't1', failed))

    expect(line(card)).toEqual(['✗ ', 'Agent  ', 'Say "no" finished soon', 'broke badly'])
  })

  test('takes the first line of its command as the target', async ($, on) => {
    world(on)
    await launchRun($, 't1', 'npm run build\nnpm test')

    expect(words(await row($, 't1', exit0('x')))[2]).toBe('npm run build  +1 line')
  })

  test('is matched by task id, whatever call it names', async ($, on) => {
    world(on)
    await launchAgent($, 'a1')
    for (const toolUseId of [undefined, 'toolu_send_message']) {
      const tree = await row($, 'a1', finished('Other'), { task: { id: 'a1', toolUseId } })

      expect(words(tree)[2]).toBe('Check a1')
    }
  })

  test('takes a second line for a reason that does not fit', async ($, on) => {
    world(on)
    await launchAgent($, 't1')
    const reason = 'Agent terminated early due to an API error'
    const tree = await row($, 't1', `Agent "Review" failed: ${reason}`, { columns: 48 })

    expect(line(cards(tree)[0])).toEqual(['✗ ', 'Agent  ', 'Check t1'])
    expect(rest(cards(tree)[0])).toEqual([`  ${reason}`])
    expect(overflows(tree)).toEqual([])
  })

  for (const columns of [20, 48, 96]) {
    test(`of each kind stays within ${columns} cells`, async ($, on) => {
      world(on)
      await launchRun($, 't1', 'npm run とても長いコマンドです。端末の幅を超える長いコマンド')
      const long = '長い理由 '.repeat(20)
      const summaries = [
        ...TABLE.map(entry => entry.summary),
        `Agent "${long}" failed: ${long}`,
        `Agent "Review" was stopped by ${long}`,
        `Background command "x" completed (exit code 1: ${long})`,
      ]
      for (const summary of summaries) {
        const task = { id: 't1', durationMs: 100_000_000 }
        const tree = await row($, 't1', summary, { task, columns })

        expect(isEngine(tree)).toBe(false)
        expect(overflows(tree)).toEqual([])
      }
    })
  }

  test('expanded, is a framed card with the whole summary', async ($, on) => {
    world(on)
    const summary = finished('Review the comparison fix and the tests that go with it')
    const [card, ...others] = cards(
      await row($, 't1', summary, { isExpanded: true, columns: 60 }),
    )

    expect(others).toEqual([])
    expect(card?.props?.width).toBe(60)
    expect(card?.props?.borderColor).toBe(GREY)
    expect(card?.hover).toBeUndefined()
    expect(line(card)[0]).toBe('✓ ')
    expect(rest(card)).toEqual(['─'.repeat(56), summary])
  })

  test('expanded, keeps claude code row for a wording it does not know', async ($, on) => {
    world(on)

    expect(isEngine(await row($, 't1', 'Workflow "x" finished', { isExpanded: true }))).toBe(true)
  })

  test('expanded, keeps claude code row where no target names the task', async ($, on) => {
    world(on)
    const summary = 'Background shell command was stopped by the user or by the app connected to this session'

    expect(isEngine(await row($, 't1', summary, { isExpanded: true }))).toBe(true)
  })

  test('keeps claude code row for a screen reader', async ($, on) => {
    world(on, { isScreenReader: true })
    await launchRun($, 't1')
    await append($, { id: 't1', summary: exit0('Build'), status: 'completed' })

    expect(isEngine(await row($, 't1', exit0('Build')))).toBe(true)
  })

  test('is dimmed with the drawer open, framed or not', async ($, on) => {
    world(on)
    openDrawer(on)
    const framed = await row($, 't1', 'Agent "x" failed: broke')
    const plain = await row($, 't2', finished('x'))

    expect(cards(framed)[0]?.props?.borderColor).toBe('#33363f')
    for (const tree of [framed, plain]) {
      for (const text of elements(tree, 'Text')) expect(text.props?.color).toBe('#6b6e78')
    }
  })

  test('keeps claude code row when its records cannot be read', async ($, on) => {
    world(on)
    on('state.get', { plugin: 'tui-panes', key: 'noticeRows' }, () => ({ deny: 'broken' }))

    expect(isEngine(await row($, 't1', finished('x')))).toBe(true)
  })
})

describe('a success notice', () => {
  test('is left out when the launch card shows it', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    await launchAgent($, 'a1')
    await append($, { id: 't1', summary: exit0('Build'), status: 'completed' })
    await append($, { id: 'a1', summary: finished('Review'), status: 'completed' })

    expect(isEmpty(await row($, 't1', exit0('Build')))).toBe(true)
    expect(isEmpty(await row($, 'a1', finished('Review')))).toBe(true)
    expect(await launchCard($, 'Bash', 't1')).toEqual(['✓ ', 'done'])
    // a redraw and a resize keep the decision.
    expect(isEmpty(await row($, 't1', exit0('Build'), { columns: 48 }))).toBe(true)
    // the same row raised again is not an earlier notice of its own.
    await append($, { id: 't1', summary: exit0('Build'), status: 'completed' })
    expect(isEmpty(await row($, 't1', exit0('Build')))).toBe(true)
    const [expanded] = cards(await row($, 't1', exit0('Build'), { isExpanded: true }))
    expect(line(expanded)).toEqual(['✓ ', 'Run    ', 'npm run t1', 'background · done'])
    expect(rest(expanded)).toContain(exit0('Build'))
  })

  test('is drawn until its decision is stored', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    const ui = await $.ui.mount({ ...notice(exit0('Build'), { uuid: 'u-t1', task: { id: 't1' } }), plugin: 'tui-panes' })
    expect(await ui.find({ type: 'Text', text: 'background · done' })).toBeDefined()

    await append($, { id: 't1', summary: exit0('Build'), status: 'completed' })
    expect(await ui.find({ type: 'Text', text: 'background · done' })).toBeUndefined()
    await ui.unmount()
  })

  test('is drawn for a command that exits with another code', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    const summary = 'Background command "x" completed (exit code 1: No matches found)'
    await append($, { id: 't1', summary, status: 'completed' })

    expect(words(await row($, 't1', summary)).at(-1)).toBe('background · exit 1: No matches found')
  })

  test('is drawn without a launch in the main conversation', async ($, on) => {
    world(on)
    await launchRun($, 't1', 'npm test', { agentId: 'a9' })
    for (const id of ['t1', 't2']) {
      await append($, { id, summary: exit0('x'), status: 'completed' })

      expect(isEmpty(await row($, id, exit0('x')))).toBe(false)
    }
  })

  for (const [name, status] of [
    ['in the background', undefined],
    ['in the foreground', 'completed'],
    ['on another machine', 'remote_launched'],
  ] as const) {
    test(`is drawn for an agent asked for beside another ${name}`, async ($, on) => {
      world(on)
      await request($, 'turn-1')
      await callAgent($, 'a1')
      await request($, 'turn-sub', 'a1')
      await callAgent($, 'a2', 'Other', { status })
      await append($, { id: 'a1', summary: finished('x'), status: 'completed' })

      expect(words(await row($, 'a1', finished('x')))).toEqual(['✓ ', 'Agent  ', 'Check a1', 'finished'])
    })
  }

  test('is drawn for an agent whose request was not seen', async ($, on) => {
    world(on)
    await callAgent($, 'a1')
    await append($, { id: 'a1', summary: finished('x'), status: 'completed' })

    expect(isEmpty(await row($, 'a1', finished('x')))).toBe(false)
  })

  test('is left out for agents asked for one after another', async ($, on) => {
    world(on)
    for (const [index, id] of ['a1', 'a2'].entries()) {
      await request($, 'turn-1', undefined, index)
      await callAgent($, id)
    }
    for (const id of ['a1', 'a2']) {
      await append($, { id, summary: finished('x'), status: 'completed' })

      expect(isEmpty(await row($, id, finished('x')))).toBe(true)
    }
  })

  test('is drawn when the task is not recorded as done', async ($, on) => {
    world(on)
    on('state.get', { plugin: 'tui-panes', key: 'agents' }, () => ({
      value: { value: [{ id: 'a1', status: 'stopped' }], version: 1 },
    }))
    await launchAgent($, 'a1')
    await append($, { id: 'a1', summary: finished('x'), status: 'completed' })

    expect(isEmpty(await row($, 'a1', finished('x')))).toBe(false)
  })

  type Event = { beneath: (on: On) => void; happen: ($: Engine) => Promise<unknown> }

  const session = (source: 'clear' | 'resume'): Event => ({
    beneath: on => void on('classic.SessionStart', () => ({})),
    happen: $ => $.classic.SessionStart({ source }),
  })
  const messages = [{ role: 'user', text: 'hello', toolUses: [] }]
  const compaction = (over: object = {}, result: object = { messages }): Event => ({
    beneath: on => void on('session.compact', () => result as never),
    happen: $ => $.session.compact({ trigger: 'manual', messages, ...over } as never),
  })

  for (const [name, event, isLeftOut] of [
    ['`/clear`', session('clear'), false],
    ['a compaction', compaction(), false],
    ["a subagent's compaction", compaction({ agentId: 'a9' }), true],
    ['a summary computed ahead', compaction({ trigger: 'precompute' }), true],
    ['a skipped compaction', compaction({}, { skip: 'blocked' }), true],
    ['a resume', session('resume'), true],
  ] as const) {
    test(`is ${isLeftOut ? 'left out' : 'drawn'} after ${name}`, async ($, on) => {
      world(on)
      event.beneath(on)
      await launchRun($, 't1')
      await event.happen($)
      await append($, { id: 't1', summary: exit0('x'), status: 'completed' })

      expect(isEmpty(await row($, 't1', exit0('x')))).toBe(isLeftOut)
      expect(words(await row($, 't1', exit0('x'), { uuid: 'u-other' }))[2]).toBe('npm run t1')
    })
  }

  test('is drawn after an earlier notice, and the earlier one stays left out', async ($, on) => {
    world(on)
    await launchAgent($, 'a1')
    await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-first' })
    await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-again' })

    expect(isEmpty(await row($, 'a1', finished('x'), { uuid: 'u-first' }))).toBe(true)
    expect(words(await row($, 'a1', finished('x'), { uuid: 'u-again' })).at(-1)).toBe('finished')
  })

  test('counts no queued row and no row of a subagent', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    const summary = exit0('x')
    await append($, { id: 't1', summary, status: 'completed', door: 'queue', uuid: 'q' })
    await append($, { id: 't1', summary, status: 'completed', agentId: 'a9', uuid: 'sub' })
    expect(isEmpty(await row($, 't1', summary, { uuid: 'q' }))).toBe(false)
    expect(isEmpty(await row($, 't1', summary, { uuid: 'sub' }))).toBe(false)

    await append($, { id: 't1', summary, status: 'completed', door: 'delivery' })
    expect(isEmpty(await row($, 't1', summary))).toBe(true)
  })
})

test('a notice delivered mid-turn, wrapped in a reminder, is read', async ($, on) => {
  world(on)
  await launchRun($, 't1')
  const reminder = (body: string) => ({ type: 'text', text: `<system-reminder>\n${body}\n</system-reminder>` })
  const xml = [
    '<task-notification>',
    '<task-id>t1</task-id>',
    '<status>completed</status>',
    '<summary>Background command "say "a" &amp; &lt;b&gt;" completed (exit code 0)</summary>',
    '</task-notification>',
  ].join('\n')
  await $.session.append({
    message: {
      type: 'attachment',
      name: 'queued_command',
      role: 'user',
      content: [
        reminder('<tools-used-before-summary>Bash</tools-used-before-summary>'),
        reminder(`[SYSTEM NOTIFICATION - NOT USER INPUT]\n\n${xml}`),
      ],
    },
    door: 'delivery',
    origin: { kind: 'task-notification' },
    uuid: 'u-t1',
  } as never)

  expect(isEmpty(await row($, 't1', exit0('say "a" & <b>')))).toBe(true)
})

describe('a folded row', () => {
  const folded = '2 background commands completed'

  async function end($: Engine, id: string, code = 0) {
    const summary = `Background command "${id}" completed (exit code ${code})`
    await append($, { id, summary, status: 'completed' })
  }

  test('is left out when each of its notices was', async ($, on) => {
    world(on)
    for (const id of ['t1', 't2']) await launchRun($, id)
    await end($, 't1')
    // drawn before the second notice is in: as one line.
    const first = { uuid: 'u-t1', task: { status: 'completed' } }
    expect(words(await $.ui.render(notice(folded, first)))[2]).toBe('2 commands')
    await end($, 't2')

    expect(isEmpty(await $.ui.render(notice(folded, first)))).toBe(true)
  })

  for (const [name, second] of [
    ['one of them has no recorded launch', ($: Engine) => end($, 'unknown')],
    ['one of them exits with another code', async ($: Engine) => end($, 't2', 1)],
  ] as const) {
    test(`is drawn when ${name}`, async ($, on) => {
      world(on)
      for (const id of ['t1', 't2', 't3']) await launchRun($, id)
      await end($, 't1')
      await second($)
      await end($, 't3')
      const tree = await $.ui.render(notice(folded, { uuid: 'u-t1' }))

      expect(words(tree)).toEqual(['✓ ', 'Run    ', '2 commands', 'background · done'])
    })
  }

  test('does not count a failed command', async ($, on) => {
    world(on)
    for (const id of ['t1', 't2', 't3']) await launchRun($, id)
    await end($, 't1')
    await append($, { id: 't2', summary: 'Background command "t2" failed with exit code 2', status: 'failed' })
    await end($, 't3')

    expect(isEmpty(await $.ui.render(notice(folded, { uuid: 'u-t1' })))).toBe(true)
  })

  test('counts from its own row on', async ($, on) => {
    world(on)
    await end($, 'unknown')
    for (const id of ['t1', 't2']) await launchRun($, id)
    await end($, 't1')
    await end($, 't2')

    expect(isEmpty(await $.ui.render(notice(folded, { uuid: 'u-t1' })))).toBe(true)
    expect(isEmpty(await $.ui.render(notice(folded, { uuid: 'u-unknown' })))).toBe(false)
  })
})

describe('a waiting agent', () => {
  for (const hasFinished of [false, true]) {
    const name = hasFinished ? 'after an earlier finish' : 'for the first time'
    test(`keeps its launch card in background, ${name}`, async ($, on) => {
      world(on)
      await launchAgent($, 'a1')
      if (hasFinished) await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-first' })
      await append($, { id: 'a1', summary: waiting('x'), status: 'completed' })

      expect(await launchCard($, 'Agent', 'a1')).toEqual([SPINNER, 'in background'])

      await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-last' })
      expect((await launchCard($, 'Agent', 'a1'))[0]).toBe('✓ ')
      expect(words(await row($, 'a1', finished('x'), { uuid: 'u-last' })).at(-1)).toBe('finished')
    })
  }

  test('shows as stopped after a resume, until a later notice', async ($, on) => {
    world(on)
    // a new process launched nothing.
    on('state.get', { plugin: 'tui-panes', key: 'runningTaskIds' }, () => ({
      value: { value: [], version: 1 },
    }))
    await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-first' })
    await append($, { id: 'a1', summary: waiting('x'), status: 'completed' })

    expect(await launchCard($, 'Agent', 'a1')).toEqual(['■ ', 'stopped'])
    await append($, { id: 'a1', summary: finished('x'), status: 'completed', uuid: 'u-last' })
    expect((await launchCard($, 'Agent', 'a1'))[0]).toBe('✓ ')
  })
})

describe('a stopped task', () => {
  test('shows stopped on its launch card once TaskStop succeeded', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    await $.tool.call({ tool: 'TaskStop', task_id: 't1' } as never)

    expect(await launchCard($, 'Bash', 't1')).toEqual(['■ ', 'stopped'])
  })

  test('stays as it was when TaskStop fails', async ($, on) => {
    stubEngine(on)
    mock.session(on)
    on('tool.call', (_, e) =>
      (e.tool as string) === 'TaskStop'
        ? { result: 'No task found', isError: true }
        : { result: { backgroundTaskId: 't1' } },
    )
    await launchRun($, 't1')
    await $.tool.call({ tool: 'TaskStop', task_id: 't1' } as never)

    expect(await launchCard($, 'Bash', 't1')).toEqual([SPINNER, 'in background'])
  })

  const stopRow = { id: 't1', summary: 'Task "Build" was stopped by the user', status: 'killed', door: 'queue' as const }

  test("shows stopped once a person's stop is queued", async ($, on) => {
    world(on)
    await launchRun($, 't1')
    await append($, { ...stopRow, origin: 'engine' })

    expect(await launchCard($, 'Bash', 't1')).toEqual(['■ ', 'stopped'])
  })

  test('takes no stop from what a person queued', async ($, on) => {
    world(on)
    await launchRun($, 't1')
    await append($, { ...stopRow, origin: 'composer' })

    expect(await launchCard($, 'Bash', 't1')).toEqual([SPINNER, 'in background'])
  })

  test('takes a stopped agent from the pane record, with no notice', async ($, on) => {
    world(on)
    on('state.get', { plugin: 'tui-panes', key: 'agents' }, () => ({
      value: { value: [{ id: 'a1', status: 'stopped' }], version: 1 },
    }))
    await launchAgent($, 'a1')

    expect(await launchCard($, 'Agent', 'a1')).toEqual(['■ ', 'stopped'])
    // a failure in its notice says more than the pane record.
    await append($, { id: 'a1', summary: 'Agent "x" failed: broke', status: 'failed' })
    expect((await launchCard($, 'Agent', 'a1'))[0]).toBe('✗ ')
  })
})

describe('the records', () => {
  const launch = (id: number) => ({ id: `t${id}`, kind: 'Run' as const, target: 'x'.repeat(200) })

  test('of launches drop their oldest to stay small', () => {
    let launches = launched([], launch(0))
    for (let id = 1; id < 400; id += 1) launches = launched(launches, launch(id))

    expect(JSON.stringify(launches).length).toBeLessThan(LIST_CHARACTERS)
    expect(launches[0]?.id).not.toBe('t0')
    expect(launches.at(-1)?.id).toBe('t399')
  })

  test('of rows drop their oldest, which is drawn again', () => {
    let rows = decided([], { row: 'first', isLeftOut: true })
    for (let index = 0; index < 1000; index += 1) {
      rows = decided(rows, { row: `00000000-0000-0000-0000-${index}`, isCommand: true, isLeftOut: true })
    }

    expect(JSON.stringify(rows).length).toBeLessThan(LIST_CHARACTERS)
    expect(isRowLeftOut(rows, 'first')).toBe(false)
    expect(isRowLeftOut(rows, rows.at(-1)!.row)).toBe(true)
  })
})
