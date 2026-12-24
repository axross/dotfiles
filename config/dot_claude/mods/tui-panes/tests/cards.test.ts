import { describe, expect, test } from 'claude-code/testing'

import { cellWidth } from '../hooks/shared/text'
import {
  cards,
  elements,
  line,
  openDrawer,
  overflows,
  patch,
  PLUGIN,
  renderToolResult,
  renderToolUse,
  rest,
  SPINNER,
  stubEngine,
  textOf,
} from './support'

const FAMILIES = [
  {
    tool: 'Read',
    input: { file_path: '/repo/src/auth/session.ts' },
    output: { type: 'text', file: { numLines: 214 } },
    words: ['Read   ', 'src/auth/session.ts', '214 lines'],
  },
  {
    tool: 'Write',
    input: { file_path: '/repo/docs/clock-skew.md', content: 'a\nb\nc\n' },
    output: { type: 'create', structuredPatch: [] },
    words: ['Write  ', 'docs/clock-skew.md', 'new, 3 lines'],
  },
  {
    tool: 'Write',
    input: { file_path: '/repo/docs/clock-skew.md', content: 'b\nc\n' },
    output: { type: 'update', structuredPatch: patch(' a', '-x', '+b', '+c') },
    words: ['Write  ', 'docs/clock-skew.md', '+2 -1', '[▸ diff]'],
  },
  {
    tool: 'Edit',
    input: { file_path: '/repo/src/session.ts' },
    output: { structuredPatch: patch('-a', '+b') },
    words: ['Edit   ', 'src/session.ts', '+1 -1', '[▸ diff]'],
  },
  {
    tool: 'Bash',
    input: { command: 'git log --oneline\n| head\n| wc -l\n' },
    output: { stdout: '1\n2\n3\n4\n', stderr: 'warning\n' },
    words: ['Run    ', 'git log --oneline  +2 lines', '5 lines'],
  },
  {
    tool: 'PowerShell',
    input: { command: 'Get-ChildItem' },
    output: { stdout: 'a', stderr: '' },
    words: ['Run    ', 'Get-ChildItem', '1 line'],
  },
  {
    tool: 'Grep',
    input: { pattern: 'expiresAt', path: '/repo/src' },
    output: { mode: 'content', numFiles: 2, numMatches: 6 },
    words: ['Search ', '"expiresAt" in src', '6 matches'],
  },
  {
    tool: 'Grep',
    input: { pattern: 'expiresAt' },
    output: { mode: 'files_with_matches', numFiles: 1, filenames: ['a'] },
    words: ['Search ', '"expiresAt"', '1 file'],
  },
  {
    tool: 'Glob',
    input: { pattern: 'src/**/*.test.ts' },
    output: { numFiles: 9, filenames: [] },
    words: ['Find   ', 'src/**/*.test.ts', '9 files'],
  },
  {
    tool: 'WebFetch',
    input: { url: 'https://ghostty.org/docs/config/reference' },
    output: { code: 200, codeText: 'OK' },
    words: ['Web    ', 'ghostty.org/docs/config/reference', '200'],
  },
  {
    tool: 'WebSearch',
    input: { query: 'terminal cell width' },
    output: { results: ['summary', { content: [{ title: 'a' }, { title: 'b' }] }] },
    words: ['Web    ', 'terminal cell width', '2 results'],
  },
  {
    tool: 'Agent',
    input: { description: 'Review the comparison fix', subagent_type: 'reviewer' },
    output: { status: 'completed', agentType: 'reviewer', totalTokens: 48_000 },
    words: ['Agent  ', 'Review the comparison fix', 'reviewer, 48k tokens'],
  },
  {
    tool: 'Skill',
    input: { skill: 'code-review' },
    output: { success: true, commandName: 'code-review' },
    words: ['Skill  ', 'code-review', 'loaded'],
  },
  {
    tool: 'mcp__github__create_issue',
    input: {},
    output: [],
    words: ['MCP    ', 'github: create_issue', 'done'],
  },
  {
    tool: 'AnyOtherTool',
    input: {},
    output: {},
    words: ['Tool   ', 'AnyOtherTool', 'done'],
  },
]

describe('a card for each tool family', () => {
  for (const [index, family] of FAMILIES.entries()) {
    test(`${family.tool} #${index} shows its kind, target and outcome`, async ($, on) => {
      stubEngine(on)
      const tree = await renderToolUse($, family)

      expect(cards(tree).length).toBe(1)
      expect(line(cards(tree)[0])).toEqual(['✓ ', ...family.words])
      expect(overflows(tree)).toEqual([])
    })
  }
})

describe('call states', () => {
  const bash = { tool: 'Bash', input: { command: 'npm test' } }
  const frame = (tree: unknown) => cards(tree)[0]?.props?.borderColor

  test('a running call turns a spinner in a grey frame', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse($, { ...bash, isRunning: true })

    expect(line(cards(tree)[0])).toEqual([SPINNER, 'Run    ', 'npm test', 'running'])
    expect(frame(tree)).toBe('#5c606c')
  })

  test('a failed call names its failing line, not the exit code', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse($, {
      ...bash,
      isErrored: true,
      output: 'Exit code 1\n\x1b[32mrunning\x1b[0m\r\n2 tests failed\r\ndone',
    })

    expect(line(cards(tree)[0])).toEqual(['✗ ', 'Run    ', 'npm test', '2 tests failed'])
    expect(frame(tree)).toBe('#ff9b93')
  })

  test('a failure without a named line gives its last line', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse($, { ...bash, isErrored: true, output: 'Exit code 2\none\ntwo' })

    expect(line(cards(tree)[0])[3]).toBe('two')
  })

  test('a bare exit code is never the outcome', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse($, { ...bash, isErrored: true, output: 'Exit code 1' })

    expect(line(cards(tree)[0])[3]).toBe('failed')
  })

  test('an outcome that does not fit takes a second line', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse(
      $,
      {
        tool: 'Bash',
        input: { command: 'npm test -- session' },
        isErrored: true,
        output: 'Exit code 1\nrejects a token at expiry',
      },
      { columns: 40 },
    )

    expect(line(cards(tree)[0])).toEqual(['✗ ', 'Run    ', 'npm test -- session'])
    expect(rest(cards(tree)[0])).toEqual(['  rejects a token at expiry'])
    expect(overflows(tree)).toEqual([])
  })

  test('a call is denied only when its result says so', async ($, on) => {
    stubEngine(on)
    const denied = await renderToolUse($, {
      ...bash,
      isErrored: true,
      output: "The user doesn't want to proceed with this tool use. The tool use was rejected.",
    })
    const ruled = await renderToolUse(
      $,
      { ...bash, isErrored: true, output: 'Permission to use Bash has been denied.' },
      { id: 'toolu_2' },
    )
    const shell = await renderToolUse(
      $,
      { ...bash, isErrored: true, output: 'Exit code 126\nsh: ./x: Permission denied' },
      { id: 'toolu_3' },
    )

    expect(line(cards(denied)[0])).toEqual(['⊘ ', 'Run    ', 'npm test', 'denied'])
    expect(line(cards(ruled)[0])[3]).toBe('denied')
    expect(line(cards(shell)[0])[0]).toBe('✗ ')
  })

  test('an interrupted call says so', async ($, on) => {
    stubEngine(on)
    const tree = await renderToolUse($, {
      ...bash,
      isErrored: true,
      isInterrupted: true,
      output: '[Request interrupted by user for tool use]',
    })

    expect(line(cards(tree)[0])).toEqual(['■ ', 'Run    ', 'npm test', 'interrupted'])
  })
})

describe('the diff toggle', () => {
  const edit = {
    tool: 'Edit',
    input: { file_path: '/repo/src/auth/session.ts' },
    output: {
      structuredPatch: patch(
        ' \tconst now = clock.now()\r',
        '-\treturn token.expiresAt >= now - SKEW\r',
        '+\treturn token.expiresAt > now\r',
        ' }\r',
      ),
    },
  }
  const mount = (columns: number) => ({
    plugin: PLUGIN,
    component: 'ToolUse' as const,
    surface: 'terminal' as const,
    requestId: 'toolu_1',
    viewport: { columns, rows: 40 },
  })
  const props = { ...edit, tool_use_id: 'toolu_1', isRunning: false, isErrored: false, isInterrupted: false }

  test('opens and closes the diff, each line cut at the card width', async ($, on) => {
    stubEngine(on)
    const ui = await $.ui.mount({ ...mount(40), props })
    expect(await ui.find({ type: 'Text', text: /const now/ })).toBeUndefined()

    await ui.press({ key: 'diff:toolu_1' })
    expect((await ui.find({ type: 'Button' }))?.text).toBe('[▾]')
    expect((await ui.find({ type: 'Text', text: /const now/ }))?.text).toBe('40       const now = clock.now()')
    const removed = await ui.find({ type: 'Text', text: /^41 - / })
    expect(removed?.props.backgroundColor).toBe('#3a2224')
    expect(removed?.text).toBe('41 -     return token.expiresAt >…')
    const added = await ui.find({ type: 'Text', text: /^41 \+ / })
    expect(added?.props.backgroundColor).toBe('#1d3326')

    await ui.press({ key: 'diff:toolu_1' })
    expect(await ui.find({ type: 'Text', text: /const now/ })).toBeUndefined()
    await ui.unmount()
  })

  test('shows at most twenty lines, then the rest as a count', async ($, on) => {
    stubEngine(on)
    const lines = Array.from({ length: 27 }, (_, index) => `+line ${index}`)
    const ui = await $.ui.mount({
      ...mount(80),
      props: { ...props, output: { structuredPatch: patch(...lines) } },
    })
    await ui.press({ key: 'diff:toolu_1' })

    expect((await ui.findAll({ type: 'Text', text: /\+ line/ })).length).toBe(20)
    expect((await ui.find({ type: 'Text', text: /Ctrl\+O/ }))?.text).toBe('+7 lines · Ctrl+O')
    await ui.unmount()
  })

  test('drops leading folders before the word on the toggle', async ($, on) => {
    stubEngine(on)
    const wide = await renderToolUse($, edit, { columns: 48 })
    const narrow = await renderToolUse($, edit, { columns: 40, id: 'toolu_2' })
    const narrowest = await renderToolUse($, edit, { columns: 34, id: 'toolu_3' })

    expect(line(cards(wide)[0]).slice(2)).toEqual(['auth/session.ts', '+1 -1', '[▸ diff]'])
    expect(line(cards(narrow)[0]).slice(2)).toEqual(['session.ts', '+1 -1', '[▸]'])
    expect(line(cards(narrowest)[0]).slice(2)).toEqual(['sessio…', '+1 -1', '[▸]'])
    for (const tree of [wide, narrow, narrowest]) expect(overflows(tree)).toEqual([])
  })
})

test('a long outcome is whole when the target leaves it room', async ($, on) => {
  stubEngine(on)
  const agent = {
    tool: 'Agent',
    output: { status: 'completed', agentType: 'reviewer', totalTokens: 48_000 },
  }
  const short = await renderToolUse($, { ...agent, input: { description: 'Fix' } }, { columns: 40 })
  const long = await renderToolUse(
    $,
    { ...agent, input: { description: 'Review the comparison fix' } },
    { columns: 40, id: 'toolu_2' },
  )

  expect(line(cards(short)[0]).slice(2)).toEqual(['Fix', 'reviewer, 48k tokens'])
  expect(line(cards(long)[0]).slice(2)).toEqual(['Review t…', 'reviewer, 48k…'])
  expect(overflows(long)).toEqual([])
})

test('colored output, CRLF line ends and tabs draw the mod card', async ($, on) => {
  stubEngine(on)
  const dirty = /[\x00-\x1F\x7F-\x9F]/
  const calls = [
    { tool: 'Bash', input: { command: 'printf "\x1b[31m"\r\n\techo done\r' }, output: { stdout: 'a\r\n' } },
    { tool: 'Bash', input: { command: 'make' }, isErrored: true, output: 'Exit code 2\r\n\x1b[31mmake: *** error\x1b[0m\r' },
    { tool: 'Agent', input: { description: 'Find \x1b the\tcause' }, output: { status: 'completed', totalTokens: 10 } },
  ]

  for (const [index, call] of calls.entries()) {
    const tree = await renderToolUse($, call, { id: `toolu_${index}` })

    expect(cards(tree).length).toBe(1)
    for (const word of line(cards(tree)[0])) expect(dirty.test(word)).toBe(false)
  }
})

describe('japanese text', () => {
  const calls = [
    { tool: 'Read', input: { file_path: '/repo/資料/設計/とても長い日本語のファイル名の設計書です.md' }, output: { type: 'text', file: { numLines: 3 } } },
    { tool: 'Bash', input: { command: 'echo これは端末の幅を超えるとても長い日本語のコマンドです。これは端末の幅を超える' }, output: { stdout: 'a' } },
    { tool: 'Bash', input: { command: 'npm test' }, isErrored: true, output: 'エラー: 日本語のとても長いエラーメッセージです error これは端末の幅を超えるとても長い一行のメッセージです' },
    { tool: 'Edit', input: { file_path: '/repo/資料/設定.md' }, output: { structuredPatch: patch('+これは端末の幅を超えるとても長い日本語の行です。これは端末の幅を超える') } },
    { tool: 'Agent', input: { description: '比較の修正を確認してテストを追加する長い説明の担当' }, output: { status: 'completed', agentType: '調査担当の長い名前', totalTokens: 48_000 } },
  ]

  for (const columns of [40, 110]) {
    test(`stays within ${columns} columns`, async ($, on) => {
      stubEngine(on)
      for (const [index, call] of calls.entries()) {
        const tree = await renderToolUse($, call, { columns, id: `toolu_${index}` })

        expect(cards(tree)[0]?.props?.width).toBe(columns - 2)
        expect(overflows(tree)).toEqual([])
      }
      const ui = await $.ui.mount({
        plugin: PLUGIN,
        component: 'ToolUse',
        surface: 'terminal',
        requestId: 'toolu_3',
        props: { ...calls[3]!, tool_use_id: 'toolu_3', isRunning: false, isErrored: false, isInterrupted: false },
        viewport: { columns, rows: 40 },
      })
      await ui.press({ key: 'diff:toolu_3' })
      const added = await ui.find({ type: 'Text', text: /^40 \+ / })
      expect(cellWidth(added?.text ?? '')).toBe(columns - 6)
      await ui.unmount()
    })
  }
})

describe('rows the mod leaves or hides', () => {
  test('the task tools have no row', async ($, on) => {
    stubEngine(on)
    for (const tool of ['TaskCreate', 'TaskUpdate', 'TodoWrite']) {
      const tree = await renderToolUse($, { tool, input: {} })

      expect(textOf(tree)).toBe('')
      expect(cards(tree).length).toBe(0)
      expect(elements(tree, 'Box').length).toBe(1)
    }
  })

  test('questions and plan approval stay claude code rows, also expanded', async ($, on) => {
    stubEngine(on)
    for (const tool of ['AskUserQuestion', 'ExitPlanMode']) {
      expect((await renderToolUse($, { tool, input: {} })).type).toBe('engine')
      expect((await renderToolUse($, { tool, input: {}, isExpanded: true })).type).toBe('engine')
    }
  })

  test('the task tools keep claude code rows when expanded', async ($, on) => {
    stubEngine(on)
    for (const tool of ['TaskCreate', 'TaskUpdate', 'TodoWrite']) {
      const tree = await renderToolUse($, { tool, input: {}, isExpanded: true })
      const result = await renderToolResult($, { tool, isExpanded: true })

      expect(tree.type).toBe('engine')
      expect(result.type).toBe('engine')
    }
  })

  test('a screen reader gets claude code rows', async ($, on) => {
    stubEngine(on, { isScreenReader: true })
    const tree = await renderToolUse($, { tool: 'Bash', input: { command: 'ls' } })

    expect(tree.type).toBe('engine')
  })

  test('other surfaces are left alone', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render({
      component: 'ToolUse',
      surface: 'desktop',
      requestId: 'toolu_1',
      props: { tool_use_id: 'toolu_1', tool: 'Bash', input: { command: 'ls' }, isRunning: false, isErrored: false, isInterrupted: false },
      viewport: { columns: 80, rows: 40 },
    })

    expect(tree.type).toBe('engine')
  })

  test('cards are dimmed while the drawer is open', async ($, on) => {
    stubEngine(on)
    openDrawer(on)
    const tree = await renderToolUse($, { tool: 'Bash', input: { command: 'npm test' }, isErrored: true, output: 'error' })

    expect(cards(tree)[0]?.props?.borderColor).toBe('#33363f')
    for (const text of elements(tree, 'Text')) expect(text.props?.color).toBe('#6b6e78')
  })
})

// Claude Code counts the empty text after a file's last newline as a line.
test('counts the lines of a read file without its last newline', async ($, on) => {
  stubEngine(on)
  const reads = [
    { file: { content: 'a\n', numLines: 2, startLine: 1, totalLines: 2 }, words: '1 line' },
    { file: { content: 'a\nb\n', numLines: 3, startLine: 1, totalLines: 3 }, words: '2 lines' },
    { file: { content: 'a\nb', numLines: 2, startLine: 1, totalLines: 2 }, words: '2 lines' },
    { file: { content: '', numLines: 1, startLine: 1, totalLines: 1 }, words: '0 lines' },
    // a part of a file that ends in a blank line holds that line.
    { file: { content: 'a\n', numLines: 2, startLine: 1, totalLines: 9 }, words: '2 lines' },
  ]
  for (const [index, { file, words }] of reads.entries()) {
    const id = `toolu_${index}`
    const call = { tool: 'Read', input: { file_path: '/repo/a' }, output: { type: 'text', file } }
    const [card] = cards(await renderToolUse($, call, { id }))
    expect(line(card)).toContain(words)
  }
})
