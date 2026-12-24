import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import {
  cards,
  elements,
  line,
  openDrawer,
  renderToolResult,
  renderToolUse,
  rest,
  stubEngine,
  textOf,
} from './support'

const BLUE = '#9db8ff'
const GREY = '#383b44'
const ACTIVE_GREY = '#5c606c'
const RED = '#ff9b93'
const MUTED = '#979ba6'
const TEXT = '#dfe1e6'
const DIMMED_TEXT = '#6b6e78'
const DIMMED_LINE = '#33363f'
const LIMIT = 100_000

type Call = { tool: string; input: unknown; output?: unknown; [name: string]: unknown }

const open = ($: Engine, call: Call, options?: { columns?: number; id?: string }) =>
  renderToolUse($, { ...call, isExpanded: true }, options)

/** the one card of an expanded row. */
async function card($: Engine, call: Call, options?: { columns?: number; id?: string }) {
  const [first, ...others] = cards(await open($, call, options))
  expect(others).toEqual([])
  return first
}

/** what an expanded card holds under its rule: each part's text and each note. */
async function body($: Engine, call: Call, options?: { columns?: number; id?: string }) {
  const under = rest(await card($, call, options))
  return under.slice(under.findIndex(words => /^─+$/.test(words)) + 1)
}

const code = (tree: unknown) => elements(tree, 'Code').map(element => element.props)

const bash = (command: string, output: unknown) => ({ tool: 'Bash', input: { command }, output })

const patch = (oldStart: number, ...lines: string[]) => ({
  oldStart,
  oldLines: lines.length,
  newStart: oldStart,
  newLines: lines.length,
  lines,
})

describe('an expanded card', () => {
  test('holds the header, a rule, the whole command and its output', async ($, on) => {
    stubEngine(on)
    const call = bash('npm test -- --run greeting\necho done', {
      stdout: '✓ greeting > says hello\n\tTest Files  1 passed (1)\n',
      stderr: '\x1b[31mwarning\x1b[0m\r\n',
    })
    const tree = await open($, call, { columns: 80 })
    const [first] = cards(tree)

    expect(line(first)).toEqual(['✓ ', 'Run    ', 'npm test -- --run greeting  +1 line', '3 lines'])
    expect(first?.props?.width).toBe(78)
    expect(first?.props?.borderColor).toBe(GREY)
    expect(rest(first)).toEqual([
      '─'.repeat(74),
      '$ npm test -- --run greeting\necho done',
      '✓ greeting > says hello\n    Test Files  1 passed (1)\nwarning',
    ])
  })

  test('has no result row under it', async ($, on) => {
    stubEngine(on)
    for (const tool of ['Bash', 'Read', 'Edit', 'Agent', 'mcp__a__b']) {
      const result = await renderToolResult($, { tool, isExpanded: true })

      expect(result.type).toBe('Box')
      expect(textOf(result)).toBe('')
    }
  })

  test('draws no diff toggle and leaves its room to the target', async ($, on) => {
    stubEngine(on)
    const edit = {
      tool: 'Edit',
      input: { file_path: '/repo/src/auth/session.ts' },
      output: { structuredPatch: [patch(40, '-a', '+b')] },
    }
    const first = await card($, edit, { columns: 42 })

    expect(line(first)).toEqual(['✓ ', 'Edit   ', 'src/auth/session.ts', '+1 -1'])
    expect(elements(first, 'Button')).toEqual([])
  })

  test('with nothing to show draws the header alone', async ($, on) => {
    stubEngine(on)
    const written = {
      tool: 'Write',
      input: { file_path: '/repo/a', content: '' },
      output: { type: 'create', content: '', structuredPatch: [] },
    }

    expect(rest(await card($, written))).toEqual([])
  })

  test('keeps the address line of a page card above the rule', async ($, on) => {
    stubEngine(on)
    const url = 'https://claude.ai/artifact/ExamplePageId000000001'
    const call = {
      tool: 'mcp__claude-artifacts__publish_version',
      input: { title: 'Design' },
      output: [{ type: 'text', text: JSON.stringify({ slug: 's', url }) }],
    }
    const under = rest(await card($, call))

    expect(under[0]).toBe(`  ${url}`)
    expect(under[1]).toMatch(/^─+$/)
  })

  test('is claude code row for a screen reader', async ($, on) => {
    stubEngine(on, { isScreenReader: true })

    expect((await open($, bash('ls', { stdout: 'a' }))).type).toBe('engine')
    expect((await renderToolResult($, { tool: 'Bash', isExpanded: true })).type).toBe('engine')
  })

  test('that cannot be drawn keeps both claude code rows', async ($, on) => {
    on('session.info', () => ({ value: { transcriptPath: '' } }))
    on('session.cwd', () => ({ deny: 'broken' }))

    expect((await open($, bash('ls', { stdout: 'a' }))).type).toBe('engine')
    expect((await renderToolResult($, { tool: 'Bash', isExpanded: true })).type).toBe('engine')
  })

  test('is dimmed while the drawer is open', async ($, on) => {
    stubEngine(on)
    openDrawer(on)
    const first = await card($, bash('ls', { stdout: 'a' }))

    const colors = elements(first, 'Text').map(text => text.props?.color)

    expect(first?.props?.borderColor).toBe(DIMMED_LINE)
    // the rule takes the frame's colour, every other word the dimmed one.
    expect(new Set(colors)).toEqual(new Set([DIMMED_TEXT, DIMMED_LINE]))
  })
})

describe('the body of each tool', () => {
  test('of a text read is the lines that were read, numbered and coloured', async ($, on) => {
    stubEngine(on)
    const read = (file: object, id: string) =>
      open($, { tool: 'Read', input: { file_path: '/repo/src/a.ts' }, output: { type: 'text', file } }, { id })
    const whole = await read({ content: 'const a = 1\n\tb\n', numLines: 3, startLine: 1, totalLines: 3 }, 't1')
    const part = await read({ content: 'x\ny', numLines: 2, startLine: 40, totalLines: 90 }, 't2')

    expect(code(whole)).toEqual([{ source: 'const a = 1\n    b', path: '/repo/src/a.ts', startLine: 1 }])
    expect(code(part)).toEqual([{ source: 'x\ny', path: '/repo/src/a.ts', startLine: 40 }])
  })

  test('of another read is what the outcome names', async ($, on) => {
    stubEngine(on)
    const read = (output: unknown, id: string) =>
      body($, { tool: 'Read', input: { file_path: '/repo/a' }, output }, { id })
    const image = { type: 'image', file: { base64: 'aGk'.repeat(900), originalSize: 4096 } }
    const pdf = { type: 'pdf', file: { base64: 'aGk'.repeat(900), originalSize: 4096 } }
    const parts = { type: 'parts', file: { count: 3, originalSize: 1 } }
    const cells = [{ source: 'print(1)' }, { source: ['# a\n', 'b'] }]
    const notebook = { type: 'notebook', file: { cells } }

    expect(await read(image, 't1')).toEqual(['[image, 4 KB]'])
    expect(await read(pdf, 't2')).toEqual(['PDF'])
    expect(await read(parts, 't3')).toEqual(['3 pages'])
    expect(await read(notebook, 't4')).toEqual(['print(1)', '# a\nb'])
  })

  test('of a new file is its content', async ($, on) => {
    stubEngine(on)
    const tree = await open($, {
      tool: 'Write',
      input: { file_path: '/repo/docs/a.md', content: '# a\n\nb\n' },
      output: { type: 'create', structuredPatch: [] },
    })

    expect(code(tree)).toEqual([{ source: '# a\n\nb', path: '/repo/docs/a.md', startLine: 1 }])
  })

  test('of an edit and of a changed file is the whole diff', async ($, on) => {
    stubEngine(on)
    const lines = Array.from({ length: 27 }, (_, index) => `+line ${index}`)
    const structuredPatch = [
      patch(3, ' \tkept\r', '-old', '+new', '\\ No newline at end of file'),
      { oldStart: 90, oldLines: 0, newStart: 90, newLines: 27, lines },
    ]
    const source = [
      '@@ -3,2 +3,2 @@',
      '     kept',
      '-old',
      '+new',
      '@@ -90,0 +90,27 @@',
      ...lines,
    ].join('\n')
    for (const [tool, output] of [
      ['Edit', { structuredPatch }],
      ['Write', { type: 'update', structuredPatch }],
    ] as const) {
      const call = { tool, input: { file_path: '/repo/a.ts' }, output }

      expect(code(await open($, call, { id: tool }))).toEqual([
        { source, path: '/repo/a.ts', format: 'diff' },
      ])
    }
  })

  test('of a new file is what was written where the two differ', async ($, on) => {
    stubEngine(on)
    const tree = await open($, {
      tool: 'Write',
      input: { file_path: '/repo/a', content: 'proposed\n' },
      output: { type: 'create', content: 'written\n', userModified: true, structuredPatch: [] },
    })

    expect(code(tree)).toEqual([{ source: 'written', path: '/repo/a', startLine: 1 }])
  })

  test('of an overwrite without a diff is what was written', async ($, on) => {
    stubEngine(on)
    const tree = await open($, {
      tool: 'Write',
      input: { file_path: '/repo/a', content: 'proposed\n' },
      output: { type: 'update', content: 'written\n', userModified: true, structuredPatch: [] },
    })

    expect(code(tree)).toEqual([{ source: 'written', path: '/repo/a', startLine: 1 }])
  })

  test('of a change without a diff is what was asked', async ($, on) => {
    stubEngine(on)
    const written = await open($, {
      tool: 'Write',
      input: { file_path: '/repo/a', content: 'same\n' },
      output: { type: 'update', structuredPatch: [] },
    })
    const edited = await body(
      $,
      { tool: 'Edit', input: { old_string: 'a' }, output: { structuredPatch: [] } },
      { id: 't2' },
    )

    expect(code(written)).toEqual([{ source: 'same', path: '/repo/a', startLine: 1 }])
    expect(edited).toEqual(['{\n  "old_string": "a"\n}'])
  })

  test('of a search is its input, then the matching lines or the file names', async ($, on) => {
    stubEngine(on)
    const search = (tool: string, output: unknown, id: string) =>
      body($, { tool, input: { pattern: 'x' }, output }, { id })
    const content = { mode: 'content', content: 'a:1:x\nb:2:x', filenames: [] }
    const files = { mode: 'files_with_matches', filenames: ['a', 'b'] }

    const input = '{\n  "pattern": "x"\n}'

    expect(await search('Grep', content, 't1')).toEqual([input, 'a:1:x\nb:2:x'])
    expect(await search('Grep', files, 't2')).toEqual([input, 'a\nb'])
    expect(await search('Glob', { filenames: ['c.md'] }, 't3')).toEqual([input, 'c.md'])
  })

  test('of an agent is the prompt, then the report', async ($, on) => {
    stubEngine(on)
    const content = [{ type: 'text', text: 'see the report' }]
    const agent = (output: object, id: string) =>
      body($, { tool: 'Agent', input: { description: 'Fix', prompt: 'Fix it' }, output }, { id })
    const handedBack = { status: 'completed', content, handbackReport: { text: 'Fixed.' } }

    expect(await agent(handedBack, 't1')).toEqual(['Fix it', 'Fixed.'])
    expect(await agent({ status: 'completed', content }, 't2')).toEqual(['Fix it', 'see the report'])
  })

  test('of an agent with a warning shows it in red above the report', async ($, on) => {
    stubEngine(on)
    const warning = '\x1b[31mSECURITY WARNING:\x1b[0m review the actions\r\nbefore acting on them'
    const shown = 'SECURITY WARNING: review the actions\nbefore acting on them'
    const content = [{ type: 'text', text: 'see the report' }]
    const agent = (output: object, id: string) =>
      card($, { tool: 'Agent', input: { prompt: 'Fix it' }, output }, { id })
    const handedBack = { status: 'completed', content, handbackReport: { text: 'Fixed.', warning } }
    const first = await agent(handedBack, 't1')
    const colors = elements(first, 'Text')
      .slice(-3)
      .map(text => text.props?.color)

    expect(rest(first).slice(1)).toEqual(['Fix it', shown, 'Fixed.'])
    expect(colors).toEqual([TEXT, RED, TEXT])
    expect(first?.props?.borderColor).toBe(GREY)
  })

  test('of an agent with a warning and no report text keeps the warning', async ($, on) => {
    stubEngine(on)
    const handbackReport = { warning: 'the review could not run' }
    const content = [{ type: 'text', text: 'see the report' }]
    const agent = (output: object, id: string) =>
      body($, { tool: 'Agent', input: { prompt: 'Fix it' }, output }, { id })

    expect(await agent({ status: 'completed', content, handbackReport }, 't1')).toEqual([
      'Fix it',
      'the review could not run',
      'see the report',
    ])
    expect(await agent({ status: 'completed', content: [], handbackReport }, 't2')).toEqual([
      'Fix it',
      'the review could not run',
    ])
    expect((await agent({ status: 'completed', handbackReport }, 't3'))[1]).toBe(
      'the review could not run',
    )
  })

  test('of an agent launched in the background is the prompt alone', async ($, on) => {
    stubEngine(on)
    for (const [index, output] of [
      { status: 'async_launched', agentId: 'a1', outputFile: '/tmp/a1' },
      { status: 'remote_launched', taskId: 'r1', sessionUrl: 'https://x' },
    ].entries()) {
      const call = { tool: 'Agent', input: { prompt: 'Review it' }, output }

      expect(await body($, call, { id: `t${index}` })).toEqual(['Review it'])
    }
  })

  test('of any other tool is the input as json, then the result', async ($, on) => {
    stubEngine(on)
    const input = { title: 'a' }
    const shown = '{\n  "title": "a"\n}'
    const other = (output: unknown, id: string) =>
      body($, { tool: 'mcp__a__b', input, output }, { id })
    const blocks = [{ type: 'text', text: 'one' }, { type: 'text', text: 'two' }]

    expect(await other('a string\r\nas it is', 't1')).toEqual([shown, 'a string\nas it is'])
    expect(await other(blocks, 't2')).toEqual([shown, 'one\ntwo'])
    expect(await other({ content: blocks }, 't3')).toEqual([shown, 'one\ntwo'])
    expect(await other({ code: 200, result: 'the page' }, 't4')).toEqual([shown, 'the page'])
    expect(await other({ n: 1 }, 't5')).toEqual([shown, '{\n  "n": 1\n}'])
    expect(await other([], 't6')).toEqual([shown])
  })

  test('of a shape a tool does not know is json', async ($, on) => {
    stubEngine(on)
    const call = { tool: 'Read', input: { file_path: '/repo/a' }, output: { type: 'file_unchanged' } }

    expect(await body($, call)).toEqual([
      '{\n  "file_path": "/repo/a"\n}',
      '{\n  "type": "file_unchanged"\n}',
    ])
  })

  test('of a command sent to the background holds what its launch result does', async ($, on) => {
    stubEngine(on)
    const output = { stdout: '', stderr: '', interrupted: false, backgroundTaskId: 'b1' }

    expect(await body($, bash('npm run build', output))).toEqual(['$ npm run build'])
  })

  test('says where the whole of a saved output is', async ($, on) => {
    stubEngine(on)
    const output = { stdout: 'start', stderr: '', persistedOutputPath: '/tmp/results/b1.txt' }

    expect(await body($, bash('cat big', output))).toEqual([
      '$ cat big',
      'start',
      'part of the output · all of it is in /tmp/results/b1.txt',
    ])
  })
})

describe('encoded data', () => {
  const data = 'iVBO'.repeat(1024)

  test('of command output flagged as an image is not drawn', async ($, on) => {
    stubEngine(on)
    const output = { stdout: `data:image/png;base64,${data}`, stderr: '', isImage: true }

    expect(await body($, bash('screencapture', output))).toEqual([
      '$ screencapture',
      '[image, 3 KB]',
    ])
  })

  test('of image and binary blocks is not drawn', async ($, on) => {
    stubEngine(on)
    const blocks = [
      { type: 'image', source: { type: 'base64', media_type: 'image/png', data } },
      { type: 'image', data, mimeType: 'image/png' },
      { type: 'document', source: { type: 'base64', data } },
      { type: 'resource', resource: { uri: 'x', blob: data } },
    ]
    const call = { tool: 'mcp__a__b', input: {}, output: blocks }

    expect(await body($, call)).toEqual([
      '{}',
      Array.from({ length: 4 }, () => '[image, 3 KB]').join('\n'),
    ])
  })

  test('inside json is not drawn', async ($, on) => {
    stubEngine(on)
    const call = {
      tool: 'mcp__a__upload',
      input: { file: data, uri: `data:image/png;base64,iVBORw0KGgo=`, name: 'a.png' },
      output: { original_file: `{"image/png": "${data}"}`, thumb: { base64: data } },
    }
    const tree = await card($, call)
    const drawn = textOf(tree)

    expect(drawn).not.toContain('iVBO')
    expect(drawn).toContain('"file": "[image, 3 KB]"')
    expect(drawn).toContain('"name": "a.png"')
    expect(drawn).toContain('"base64": "[image, 3 KB]"')
  })

  test('keeps the fields beside it', async ($, on) => {
    stubEngine(on)
    const call = {
      tool: 'mcp__a__send',
      input: { path: '/etc/hosts', base64: data },
      output: { type: 'image', data, overwrite: true },
    }

    expect(await body($, call)).toEqual([
      '{\n  "path": "/etc/hosts",\n  "base64": "[image, 3 KB]"\n}',
      '{\n  "type": "image",\n  "data": "[image, 3 KB]",\n  "overwrite": true\n}',
    ])
  })

  test('is not drawn from an error or a handed-back report', async ($, on) => {
    stubEngine(on)
    const uri = 'data:image/png;base64,iVBORw0KGgo='
    const failed = { tool: 'mcp__a__b', input: {}, isErrored: true, output: `bad input: ${uri}` }
    const handbackReport = { text: `saw ${uri}` }
    const output = { status: 'completed', content: [], handbackReport }
    const agent = { tool: 'Agent', input: { prompt: 'look' }, output }

    expect((await body($, failed, { id: 't1' }))[1]).toBe('bad input: [image, 1 KB]')
    expect(await body($, agent, { id: 't2' })).toEqual(['look', 'saw [image, 1 KB]'])
  })

  test('is not mistaken for a field that only shares a name', async ($, on) => {
    stubEngine(on)
    const call = { tool: 'mcp__a__tree', input: { blob: '3b18e512' }, output: 'done' }

    expect(await body($, call)).toEqual(['{\n  "blob": "3b18e512"\n}', 'done'])
  })
})

describe('other results', () => {
  test('of PowerShell show the command and both streams', async ($, on) => {
    stubEngine(on)
    const call = {
      tool: 'PowerShell',
      input: { command: 'Get-ChildItem' },
      output: { stdout: 'a.txt', stderr: 'warning' },
    }

    expect(await body($, call)).toEqual(['$ Get-ChildItem', 'a.txt\nwarning'])
  })

  test('name the file that holds the raw output', async ($, on) => {
    stubEngine(on)
    const call = bash('cat log', { stdout: 'start', stderr: '', rawOutputPath: '/tmp/raw/b2.txt' })

    expect((await body($, call)).at(-1)).toBe('part of the output · all of it is in /tmp/raw/b2.txt')
  })

  test('hold no base64 data in their text', async ($, on) => {
    stubEngine(on)
    const data = 'QUJD'.repeat(400)
    const text = `{"image":"${data}"}`
    for (const [index, output] of [text, [{ type: 'text', text }], { result: text }].entries()) {
      const call = { tool: 'mcp__shots__take', input: {}, output }
      const [, shown] = await body($, call, { id: `t${index}` })

      expect(shown).toBe('{"image":"[image, 1 KB]"}')
    }
  })
})

describe('a call without a result to show', () => {
  const error = 'Exit code 1\n\x1b[31m✗ greeting > retries five times\x1b[0m'
  const drawn = async ($: Engine, call: Call, id: string) => {
    const first = await card($, call, { id })
    const texts = elements(first, 'Text')
    return {
      mark: line(first)[0],
      frame: first?.props?.borderColor,
      under: rest(first).slice(1),
      color: texts.at(-1)?.props?.color,
    }
  }
  const input = { command: 'npm test' }

  test('shows its input alone while it runs', async ($, on) => {
    stubEngine(on)
    const running = await drawn($, { tool: 'Bash', input, isRunning: true }, 't1')

    expect(running.frame).toBe(ACTIVE_GREY)
    expect(running.under).toEqual(['$ npm test'])
    expect(running.color).toBe(TEXT)
  })

  test('shows its input and the error text when it failed', async ($, on) => {
    stubEngine(on)
    const call = { tool: 'Bash', input, isErrored: true, output: error }
    const failed = await drawn($, call, 't1')

    expect(failed.mark).toBe('✗ ')
    expect(failed.frame).toBe(RED)
    expect(failed.under).toEqual(['$ npm test', 'Exit code 1\n✗ greeting > retries five times'])
    expect(failed.color).toBe(RED)
  })

  test('shows its input and the error text when denied or interrupted', async ($, on) => {
    stubEngine(on)
    const denial = "The user doesn't want to proceed with this tool use."
    const denied = await drawn($, { tool: 'Bash', input, isErrored: true, output: denial }, 't1')
    const stopped = await drawn(
      $,
      { tool: 'Bash', input, isErrored: true, isInterrupted: true, output: '[Request interrupted]' },
      't2',
    )

    expect([denied.mark, stopped.mark]).toEqual(['⊘ ', '■ '])
    expect([denied.frame, stopped.frame]).toEqual([GREY, GREY])
    expect(denied.under).toEqual(['$ npm test', denial])
    expect(stopped.under).toEqual(['$ npm test', '[Request interrupted]'])
    expect([denied.color, stopped.color]).toEqual([MUTED, MUTED])
  })

  test('of a tool with no other input form shows it as json', async ($, on) => {
    stubEngine(on)
    const call = { tool: 'Read', input: { file_path: '/repo/a' }, isRunning: true }

    expect(await body($, call)).toEqual(['{\n  "file_path": "/repo/a"\n}'])
  })
})

/** every character a drawing holds, which Claude Code counts against one limit. */
const characters = (tree: unknown) => textOf(tree).length

describe('a card over the limit', () => {
  const long = (count: number) => Array.from({ length: count }, () => 'x'.repeat(99)).join('\n')

  test('is cut at a line end and says how many lines are left out', async ($, on) => {
    stubEngine(on)
    const tree = await card($, bash('seq', { stdout: long(1500), stderr: long(10) }))
    const [, , output = '', note] = rest(tree)
    const shown = output.split('\n')

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(characters(tree)).toBeGreaterThan(LIMIT - 4000)
    expect(shown.every(row => row.length === 99)).toBe(true)
    expect(note).toBe(`cut: ${1510 - shown.length} lines left out`)
  })

  test('cuts within a single line past the limit', async ($, on) => {
    stubEngine(on)
    const tree = await card($, bash('cat min.js', { stdout: `${'y'.repeat(200_000)}\nlast` }))
    const [, , output = '', note] = rest(tree)

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(output.length).toBeGreaterThan(LIMIT - 4000)
    expect(note).toBe('cut: the rest of a line and 1 more line left out')
  })

  test('cuts within a line that would leave its part empty', async ($, on) => {
    stubEngine(on)
    const call = bash('x'.repeat(3000), { stdout: 'y'.repeat(96_000) })
    const tree = await card($, call)
    const [, , output = '', note] = rest(tree)

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(output.length).toBeGreaterThan(90_000)
    expect(note).toBe('cut: the rest of a line left out')
  })

  test('cuts within a line that only blank lines stand before', async ($, on) => {
    stubEngine(on)
    const call = bash('x'.repeat(5000), { stdout: `\n${'y'.repeat(94_000)}` })
    const tree = await card($, call)
    const [, , output = '', note] = rest(tree)

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(output.length).toBeGreaterThan(80_000)
    expect(note).toBe('cut: the rest of a line left out')
  })

  test('cuts the lines of a read at a line end', async ($, on) => {
    stubEngine(on)
    const output = { type: 'text', file: { content: long(1500), numLines: 1500, totalLines: 1500 } }
    const tree = await card($, { tool: 'Read', input: { file_path: '/repo/a' }, output })
    const shown = String(code(tree)[0]?.source).split('\n')

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(shown.every(row => row.length === 99)).toBe(true)
    expect(rest(tree).at(-1)).toBe(`cut: ${1500 - shown.length} lines left out`)
  })

  test('shares one limit among its parts', async ($, on) => {
    stubEngine(on)
    const call = bash(long(900), { stdout: long(900) })
    const tree = await card($, call)
    const [, command = '', output = '', note] = rest(tree)
    const shown = command.split('\n').length + output.split('\n').length

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(note).toBe(`cut: ${1800 - shown} lines left out`)
  })

  test('cuts a diff at a line end and rewrites its last hunk header', async ($, on) => {
    stubEngine(on)
    const lines = (sign: string) => Array.from({ length: 600 }, () => sign + 'z'.repeat(99))
    const structuredPatch = [
      { oldStart: 1, oldLines: 600, newStart: 1, newLines: 0, lines: lines('-') },
      { oldStart: 700, oldLines: 0, newStart: 100, newLines: 600, lines: lines('+') },
      patch(2000, '+after'),
    ]
    const call = { tool: 'Edit', input: { file_path: '/repo/a' }, output: { structuredPatch } }
    const tree = await card($, call)
    const [diff] = code(tree)
    const source = String(diff?.source)
    const headers = source.split('\n').filter(row => row.startsWith('@@'))
    const added = source.split('\n').filter(row => row.startsWith('+')).length

    expect(diff?.format).toBe('diff')
    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(headers).toEqual(['@@ -1,600 +1,0 @@', `@@ -700,0 +100,${added} @@`])
    expect(source.split('\n').at(-1)).toBe(`+${'z'.repeat(99)}`)
    expect(rest(tree).at(-1)).toBe(`cut: ${1201 - 600 - added} lines left out`)
  })

  const edit = ($: Engine, structuredPatch: unknown) =>
    card($, { tool: 'Edit', input: { file_path: '/repo/a' }, output: { structuredPatch } })

  test('cuts within a diff line that is past the limit', async ($, on) => {
    stubEngine(on)
    const tree = await edit($, [patch(1, `+${'z'.repeat(200_000)}`)])
    const [header, added = ''] = String(code(tree)[0]?.source).split('\n')

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(header).toBe('@@ -1,0 +1,1 @@')
    expect(added.length).toBeGreaterThan(90_000)
    expect(rest(tree).at(-1)).toBe('cut: the rest of a line left out')
  })

  test('leaves out a diff line that no longer fits', async ($, on) => {
    stubEngine(on)
    const line = `+${'z'.repeat(60_000)}`
    const tree = await edit($, [patch(1, line), patch(9, line)])

    expect(String(code(tree)[0]?.source)).toBe(`@@ -1,0 +1,1 @@\n${line}`)
    expect(rest(tree).at(-1)).toBe('cut: 1 line left out')
  })

  test('never cuts the warning of an agent report', async ($, on) => {
    stubEngine(on)
    const warning = `SECURITY WARNING: ${'w'.repeat(5000)}`
    const output = { status: 'completed', content: [], handbackReport: { text: long(900), warning } }
    const tree = await card($, { tool: 'Agent', input: { prompt: long(1500) }, output })
    const under = rest(tree).slice(1)

    expect(characters(tree)).toBeLessThanOrEqual(LIMIT)
    expect(under[1]).toBe(warning)
    expect(under.at(-1)).toMatch(/^cut: \d+ lines left out$/)
  })

  test('does not split a character it cuts within', async ($, on) => {
    stubEngine(on)
    for (const [index, stdout] of ['😀'.repeat(60_000), `a${'😀'.repeat(60_000)}`].entries()) {
      const output = String((await body($, bash('cat', { stdout }), { id: `t${index}` }))[1])

      expect(/[\uD800-\uDBFF]$/.test(output)).toBe(false)
    }
  })
})

describe('the frame under the pointer', () => {
  const read = (id: string) => ({
    tool_use_id: id,
    tool: 'Read',
    input: { file_path: `/repo/${id}` },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
    output: { type: 'text', file: { numLines: 2 } },
  })

  test('turns blue for every card of a folded group together', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render({
      component: 'ToolGroup',
      surface: 'terminal',
      requestId: 'group_1',
      props: { calls: [read('a'), read('b')] as never, isActive: false, isExpanded: false, isCallsOnly: true },
      viewport: { columns: 80, rows: 40 },
    })

    expect(cards(tree).map(first => first.hover)).toEqual([
      { scope: 'group:group_1', borderColor: BLUE },
      { scope: 'group:group_1', borderColor: BLUE },
    ])
  })

  test('turns blue for an expanded card on its own', async ($, on) => {
    stubEngine(on)
    const first = await card($, read('toolu_a'))
    const long = await card($, read(`toolu_${'b'.repeat(80)}`))

    expect(first?.hover).toEqual({ scope: 'call:toolu_a', borderColor: BLUE })
    expect(String(long?.hover?.scope).length).toBe(64)
  })

  test('leaves a collapsed row and a prompt as they are', async ($, on) => {
    stubEngine(on)
    const call = await renderToolUse($, read('a'))
    const prompt = await $.ui.render({
      component: 'UserMessage',
      surface: 'terminal',
      requestId: 'm1',
      props: { text: 'hi', origin: { kind: 'composer' }, isExpanded: false },
      viewport: { columns: 80, rows: 40 },
    })

    for (const tree of [call, prompt]) expect(cards(tree)[0]?.hover).toBeUndefined()
  })
})
