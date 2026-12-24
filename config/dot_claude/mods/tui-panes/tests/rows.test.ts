import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import {
  cards,
  line,
  openDrawer,
  PLUGIN,
  renderToolResult,
  renderToolUse,
  SPINNER,
  stubEngine,
  textOf,
} from './support'

const read = (path: string, id: string) => ({
  tool_use_id: id,
  tool: 'Read',
  input: { file_path: `/repo/${path}` },
  isRunning: false,
  isErrored: false,
  isInterrupted: false,
  output: { type: 'text', file: { numLines: 2 } },
})

const group = (calls: unknown[], props: Record<string, unknown> = {}) => ({
  component: 'ToolGroup' as const,
  surface: 'terminal' as const,
  requestId: 'group_1',
  props: { calls: calls as never, isActive: false, isExpanded: false, isCallsOnly: true, ...props },
  viewport: { columns: 80, rows: 40 },
})

const reads = [read('a.ts', 't1'), read('b.ts', 't2'), read('c.ts', 't3')]
const passed = (tree: unknown) => JSON.stringify(tree).includes('"type":"engine"')

describe('a folded group', () => {
  test('draws one card for each call, without claude code rows', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group(reads))

    expect(cards(tree).map(card => line(card)[2])).toEqual(['a.ts', 'b.ts', 'c.ts'])
    expect(passed(tree)).toBe(false)
  })

  test('expanded, stays claude code rows', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group(reads, { isExpanded: true }))

    expect(tree.type).toBe('engine')
  })

  test('holding something else, keeps the summary line below the cards', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group(reads, { isCallsOnly: false }))

    expect(cards(tree).length).toBe(3)
    expect(passed((tree as { children: unknown[] }).children.at(-1))).toBe(true)
  })

  test('with a failed call, shows the cards alone', async ($, on) => {
    stubEngine(on)
    const failed = { ...read('b.ts', 't2'), isErrored: true, output: 'File does not exist. error' }
    const tree = await $.ui.render(group([reads[0], failed, reads[2]], { isCallsOnly: false }))

    expect(cards(tree).map(card => line(card)[0])).toEqual(['✓ ', '✗ ', '✓ '])
    expect(passed(tree)).toBe(false)
  })

  test('with an interrupted call, shows the cards alone', async ($, on) => {
    stubEngine(on)
    const stopped = { ...read('b.ts', 't2'), isErrored: true, isInterrupted: true, output: '' }
    const tree = await $.ui.render(group([reads[0], stopped], { isCallsOnly: false }))

    expect(cards(tree).length).toBe(2)
    expect(passed(tree)).toBe(false)
  })

  test('that does not say what it holds, shows the cards alone', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group(reads, { isCallsOnly: undefined }))

    expect(passed(tree)).toBe(false)
  })

  test('holding a failed call whose card cannot be drawn, keeps claude code line', async ($, on) => {
    on('session.info', () => ({ value: { transcriptPath: '' } }))
    on('session.cwd', () => ({ deny: 'broken' }))
    const failed = { ...read('b.ts', 't2'), isErrored: true, output: 'error' }

    expect((await $.ui.render(group([failed], { isCallsOnly: false }))).type).toBe('engine')
  })

  test('draws no card for the task tools', async ($, on) => {
    stubEngine(on)
    const task = { ...read('a.ts', 't9'), tool: 'TaskUpdate', input: {} }
    const tree = await $.ui.render(group([task, reads[0]]))

    expect(cards(tree).length).toBe(1)
  })
})

describe('the result below a standalone row', () => {
  test('is not drawn for an edit, a command or a failed call', async ($, on) => {
    stubEngine(on)
    for (const [tool, isErrored] of [['Edit', false], ['Bash', false], ['Bash', true]] as const) {
      const id = `toolu_${tool}_${isErrored}`
      await renderToolUse($, { tool, input: { command: 'ls', file_path: '/repo/a' }, output: 'x', isErrored }, { id })
      const result = await renderToolResult($, { tool, isErrored }, { id })

      expect(result.type).toBe('Box')
      expect(textOf(result)).toBe('')
    }
  })

  test('is not drawn for the task tools', async ($, on) => {
    stubEngine(on)

    expect((await renderToolResult($, { tool: 'TaskCreate', isErrored: true })).type).toBe('Box')
  })

  test('is not drawn when expanded, since the card holds it', async ($, on) => {
    stubEngine(on)
    const result = await renderToolResult($, { tool: 'Bash', isExpanded: true })

    expect(result.type).toBe('Box')
    expect(textOf(result)).toBe('')
  })

  test('is claude code drawing for questions and plans', async ($, on) => {
    stubEngine(on)
    const expanded = await renderToolResult($, { tool: 'ExitPlanMode', isExpanded: true })

    expect(expanded.type).toBe('engine')
    expect((await renderToolResult($, { tool: 'AskUserQuestion' })).type).toBe('engine')
    expect((await renderToolResult($, { tool: 'ExitPlanMode' })).type).toBe('engine')
  })

  test('is claude code drawing for a screen reader', async ($, on) => {
    stubEngine(on, { isScreenReader: true })

    expect((await renderToolResult($, { tool: 'Bash' })).type).toBe('engine')
  })
})

describe('a failing part', () => {
  // a denied call rejects inside the mod's hook, which is how a part fails here.
  test('shows claude code row and result when a card cannot be drawn', async ($, on) => {
    on('session.info', () => ({ value: { transcriptPath: '' } }))
    on('session.cwd', () => ({ deny: 'broken' }))
    const row = await renderToolUse($, { tool: 'Bash', input: { command: 'ls' } })
    const result = await renderToolResult($, { tool: 'Bash' })

    expect(row.type).toBe('engine')
    expect(result.type).toBe('engine')
  })

  test('hides the result again once the card draws', async ($, on) => {
    let isBroken = true
    on('session.info', () => ({ value: { transcriptPath: '' } }))
    on('session.cwd', () => (isBroken ? { deny: 'broken' } : { value: '/repo' }))
    await renderToolUse($, { tool: 'Bash', input: { command: 'ls' } })
    isBroken = false
    await renderToolUse($, { tool: 'Bash', input: { command: 'ls' } })

    expect((await renderToolResult($, { tool: 'Bash' })).type).toBe('Box')
  })

  test('shows claude code group line when a group cannot be drawn', async ($, on) => {
    on('session.info', () => ({ value: { transcriptPath: '' } }))
    on('session.cwd', () => ({ deny: 'broken' }))

    expect((await $.ui.render(group(reads))).type).toBe('engine')
  })

  test('leaves claude code rows when the screen reader mode cannot be read', async ($, on) => {
    on('session.info', () => ({ deny: 'broken' }))
    const prompt = await $.ui.render({
      component: 'UserMessage',
      surface: 'terminal',
      requestId: 'm1',
      props: { text: 'hi', origin: { kind: 'composer' }, isExpanded: false },
    })

    expect(prompt.type).toBe('engine')
  })

  test('returns the call result when a background task cannot be recorded', async ($, on) => {
    on('tool.call', () => ({ result: { backgroundTaskId: 'b1' } }))
    on('state.set', { plugin: 'tui-panes', key: 'runningTaskIds' }, () => ({ deny: 'broken' }))
    const ran = await $.tool.call({ tool: 'Bash', command: 'ls' })

    expect(ran.result).toEqual({ backgroundTaskId: 'b1' })
  })

  test('leaves claude code reply when the drawer state cannot be read', async ($, on) => {
    stubEngine(on)
    on('state.get', { plugin: 'tui-panes', key: 'isDrawerOpen' }, () => ({ deny: 'broken' }))
    const reply = await $.ui.render({
      component: 'AssistantMessage',
      surface: 'terminal',
      requestId: 'm1',
      props: { text: 'Done.', isFirstOfReply: true },
    })

    expect(reply.type).toBe('engine')
  })
})

const message = (kind: string, extra: Record<string, unknown> = {}, text = 'fix the bug') => ({
  component: 'UserMessage' as const,
  surface: 'terminal' as const,
  requestId: 'm1',
  props: { text, origin: { kind } as never, isExpanded: false, ...extra },
  viewport: { columns: 40, rows: 40 },
})

const PASTE_OPENING = '<pasted_content id="6a86">'
const PASTE_CLOSING = '</pasted_content id="6a86">'

/** a paste as Claude Code sends it, each tag on a line of its own. */
const paste = (body: string, id = '6a86') =>
  `<pasted_content id="${id}">\n${body}\n</pasted_content id="${id}">`

const promptText = async ($: Engine, text: string, extra: Record<string, unknown> = {}) =>
  textOf(await $.ui.render(message('composer', extra, text)))

describe('a prompt with a paste', () => {
  test('between typed text leaves out the tags alone', async ($, on) => {
    stubEngine(on)
    const sent = `Reply only ok. \n\n${paste('alpha one\n  beta two\n\ngamma')}\n\n and after short one`

    expect(await promptText($, sent)).toBe(
      '> Reply only ok. \n\nalpha one\n  beta two\n\ngamma\n\n and after short one',
    )
  })

  test('and a second one leaves out both pairs', async ($, on) => {
    stubEngine(on)
    const sent = `one\n\n${paste('a\nb')}\n\ntwo\n\n${paste('c\nd')}\n\nthree`

    expect(await promptText($, sent)).toBe('> one\n\na\nb\n\ntwo\n\nc\nd\n\nthree')
  })

  test('at its start begins on the mark line, the first line still indented', async ($, on) => {
    stubEngine(on)
    const followed = `\n\n${paste('  indented\nflat')}\n\nafter`
    const alone = `\n\n${paste('  alpha\n\n  beta')}\n\n`
    const two = `\n\n${paste('a')}\n\n${paste('b')}`

    expect(await promptText($, followed)).toBe('>   indented\nflat\n\nafter')
    expect(await promptText($, alone)).toBe('>   alpha\n\n  beta')
    expect(await promptText($, two)).toBe('> a\n\nb')
  })

  test('of one line or of none loses its tags', async ($, on) => {
    stubEngine(on)
    const empty = `${PASTE_OPENING}\n${PASTE_CLOSING}`

    expect(await promptText($, `see\n\n${paste('one line')}`)).toBe('> see\n\none line')
    expect(await promptText($, `\n\n${paste('one line')}`)).toBe('> one line')
    expect(await promptText($, `see\n\n${empty}\n\nthere`)).toBe('> see\n\n\nthere')
    expect(await promptText($, `\n\n${empty}\n\n`)).toBe('> ')
  })

  for (const [name, sent] of [
    ['an opening tag without its end', `a\n${PASTE_OPENING}\nb`],
    ['a closing tag without its start', `a\n${PASTE_CLOSING}\nb`],
    ['tags of two ids', `${PASTE_OPENING}\nb\n</pasted_content id="ffff">`],
    ['tags inside lines', `see ${PASTE_OPENING}\nb\n${PASTE_CLOSING} there`],
    ['an opening tag inside a line', `see ${PASTE_OPENING}\nb\n${PASTE_CLOSING}`],
    ['a closing tag inside a line', `${PASTE_OPENING}\nb\n${PASTE_CLOSING} there`],
  ] as const) {
    test(`keeps ${name}`, async ($, on) => {
      stubEngine(on)

      expect(await promptText($, sent)).toBe(`> ${sent}`)
    })
  }

  test('keeps a pair of another id inside it', async ($, on) => {
    stubEngine(on)
    const inner = paste('inner', 'ffff')

    expect(await promptText($, paste(`x\n${inner}\ny`))).toBe(`> x\n${inner}\ny`)
  })

  test('shows the same with Ctrl+O, the whole paste', async ($, on) => {
    stubEngine(on)
    const body = Array.from({ length: 60 }, (_, index) => `line ${index + 1}`).join('\n')

    expect(await promptText($, `\n\n${paste(body)}`, { isExpanded: true })).toBe(`> ${body}`)
  })
})

describe('messages', () => {
  test('a typed prompt is framed in blue, a tool call in grey', async ($, on) => {
    stubEngine(on)
    const prompt = await $.ui.render(message('composer'))
    const call = await renderToolUse($, { tool: 'Read', input: { file_path: '/repo/a.ts' } })

    expect(cards(prompt)[0]?.props?.borderColor).toBe('#9db8ff')
    expect(cards(call)[0]?.props?.borderColor).toBe('#383b44')
  })

  test('a prompt that starts with blank lines of its own keeps them', async ($, on) => {
    stubEngine(on)

    expect(await promptText($, '\n\nfix it')).toBe('> \n\nfix it')
  })

  test('a typed prompt is framed', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(message('composer', {}, 'fix\x1b[31m the\r\n\tbug'))

    expect(cards(tree).length).toBe(1)
    expect(textOf(tree)).toBe('> fix the \n    bug')
    expect(cards(tree)[0]?.props?.width).toBe(38)
  })

  test('notices and messages from agents are not framed', async ($, on) => {
    stubEngine(on)
    const notice = await $.ui.render(message('task-notification', { task: { id: 'b1' } }))
    const agent = await $.ui.render(message('peer', { from: { name: 'reviewer' } }))
    const teammate = await $.ui.render(message('unclassified', { from: { name: 'reviewer' } }))

    for (const tree of [notice, agent, teammate]) expect(tree.type).toBe('engine')
  })

  test('a reply stays claude code drawing while the drawer is closed', async ($, on) => {
    stubEngine(on)
    const reply = await $.ui.render({
      component: 'AssistantMessage',
      surface: 'terminal',
      requestId: 'm2',
      props: { text: 'Done.', isFirstOfReply: true },
    })

    expect(reply.type).toBe('engine')
  })

  test('replies and prompts are dimmed while the drawer is open', async ($, on) => {
    stubEngine(on)
    openDrawer(on)
    const reply = await $.ui.mount({
      plugin: PLUGIN,
      component: 'AssistantMessage',
      surface: 'terminal',
      requestId: 'm2',
      props: { text: 'Done **now**.', isFirstOfReply: true },
      viewport: { columns: 80, rows: 40 },
    })
    const markdown = await reply.find({ type: 'Markdown' })
    expect(markdown?.props.dimColor).toBe(true)
    expect(markdown?.props.text).toBe('Done **now**.')
    expect((await reply.find({ type: 'Text', text: /●/ }))?.props.color).toBe('#6b6e78')
    await reply.unmount()

    const prompt = await $.ui.render(message('composer'))
    expect(cards(prompt)[0]?.props?.borderColor).toBe('#33363f')
  })
})

describe('background calls', () => {
  const bash = {
    tool: 'Bash',
    input: { command: 'npm run build', run_in_background: true },
    output: { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' },
  }
  const notice = (taskId: string, status: string, extra = '') => ({
    message: {
      type: 'user' as const,
      role: 'user' as const,
      content: [
        {
          type: 'text' as const,
          text: `<task-notification>\n<task-id>${taskId}</task-id>\n<status>${status}</status>\n<summary>done</summary>\n${extra}\n</task-notification>`,
        },
      ],
    },
    door: 'delivery' as const,
    origin: { kind: 'task-notification' as const },
    uuid: `u-${taskId}`,
  })
  const usage = '<usage><subagent_tokens>48210</subagent_tokens><tool_uses>3</tool_uses></usage>'
  const state = (tree: unknown) => [line(cards(tree)[0])[0], line(cards(tree)[0]).at(-1)]

  test('shows in background until its notice arrives', async ($, on) => {
    stubEngine(on)
    mock.session(on)
    on('tool.call', () => ({ result: bash.output }))
    await $.tool.call({ tool: 'Bash', ...bash.input })

    const before = await renderToolUse($, bash)
    expect(state(before)).toEqual([SPINNER, 'in background'])
    expect(cards(before)[0]?.props?.borderColor).toBe('#5c606c')

    await $.session.append(notice('b1', 'completed'))
    expect(state(await renderToolUse($, bash))).toEqual(['✓ ', 'done'])
  })

  test('takes the failed or stopped state of its notice', async ($, on) => {
    stubEngine(on)
    mock.session(on)
    on('tool.call', (_, e) => ({ result: { backgroundTaskId: String((e as { command?: string }).command) } }))
    for (const [id, status, mark, word] of [
      ['b2', 'failed', '✗ ', 'failed'],
      ['b3', 'killed', '■ ', 'stopped'],
    ] as const) {
      await $.tool.call({ tool: 'Bash', command: id })
      await $.session.append(notice(id, status))
      const tree = await renderToolUse($, { ...bash, output: { backgroundTaskId: id } }, { id })

      expect(state(tree)).toEqual([mark, word])
    }
  })

  test('without a record or a notice, as after a resume, shows as stopped', async ($, on) => {
    stubEngine(on)

    expect(state(await renderToolUse($, bash))).toEqual(['■ ', 'stopped'])
  })

  test('an agent launched in the background shows the same way', async ($, on) => {
    stubEngine(on)
    mock.session(on)
    const output = { status: 'async_launched', agentId: 'a1', description: 'Review' }
    const agent = { tool: 'Agent', input: { description: 'Review', subagent_type: 'reviewer' }, output }
    on('tool.call', () => ({ result: output }))
    await $.tool.call({ tool: 'Agent', description: 'Review', prompt: 'Review it', subagent_type: 'reviewer' })

    expect(state(await renderToolUse($, agent))).toEqual([SPINNER, 'in background'])
    await $.session.append(notice('a1', 'completed', usage))
    expect(state(await renderToolUse($, agent))).toEqual(['✓ ', 'reviewer, 48k tokens'])
  })
})
