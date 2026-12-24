import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import {
  cards,
  elements,
  line,
  openDrawer,
  overflows,
  renderToolResult,
  renderToolUse,
  stubEngine,
  textOf,
} from './support'

const TOOL = 'AskUserQuestion'
const DECLINED = 'User rejected tool use'

const asked = (header: string) => ({ question: `${header}?`, header, options: [] })

function dialog(entries: Array<[string, string, string?]>, over: object = {}) {
  return {
    questions: entries.map(([header]) => asked(header)),
    answers: Object.fromEntries(entries.map(([header, answer]) => [`${header}?`, answer])),
    annotations: Object.fromEntries(
      entries.flatMap(([header, , note]) => (note ? [[`${header}?`, { notes: note }]] : [])),
    ),
    ...over,
  }
}

const TWO = dialog([
  ['Machines', 'Desktop, Laptop'],
  ['Update', 'Update and apply', 'only this time'],
])
const input = { questions: [asked('Machines'), asked('Update')] }
const declined = { tool: TOOL, input, output: DECLINED, isErrored: true, isInterrupted: true }

/** the card's lines as they read, the padding kept. */
function textLines(tree: unknown): string[] {
  const [card] = cards(tree)
  return (card as { children: unknown[] }).children.map(textOf)
}

const result = ($: Engine, output: unknown, columns = 96) =>
  $.ui.render({
    component: 'ToolResult',
    surface: 'terminal',
    requestId: 'toolu_1',
    props: { tool: TOOL, tool_use_id: 'toolu_1', isErrored: false, output },
    viewport: { columns: columns + 2, rows: 40 },
  })

const isEmpty = (tree: unknown) => (tree as { type: string }).type === 'Box' && textOf(tree) === ''
const isEngine = (tree: unknown) => (tree as { type: string }).type === 'engine'

describe('an answered dialog', () => {
  test('is one card at its result row, headers and answers in columns', async ($, on) => {
    stubEngine(on)
    const call = await renderToolUse($, { tool: TOOL, input, output: TWO })
    const card = await result($, TWO)

    expect(isEmpty(call)).toBe(true)
    expect(textLines(card)).toEqual([
      '✓ Asked  Machines  Desktop, Laptop',
      '         Update    Update and apply',
      '                   note: only this time',
    ])
    expect(cards(card)[0]?.props?.borderColor).toBe('#383b44')
    expect(overflows(card)).toEqual([])
  })

  test('wraps a long answer in its column', async ($, on) => {
    stubEngine(on)
    const tree = await result($, dialog([['Scope', 'keep the running sessions as they are']]), 40)

    expect(textLines(tree)).toEqual([
      '✓ Asked  Scope  keep the running',
      '                sessions as they are',
    ])
    expect(overflows(tree)).toEqual([])
  })

  test('puts each header above its answer where 16 cells are not left', async ($, on) => {
    stubEngine(on)
    const two = dialog([['Sessions already running', 'Leave them as they are'], ['Also', 'No']])
    const tree = await result($, two, 46)

    expect(textLines(tree)).toEqual([
      '✓ Asked  Sessions already running',
      '         Leave them as they are',
      '         Also',
      '         No',
    ])
    expect(overflows(tree)).toEqual([])
  })

  test('keeps a header beside its answer at 16 cells', async ($, on) => {
    stubEngine(on)
    // 4 of frame, 9 of mark and kind, 5 of header, 2 of gap, 16 of answer.
    const one = dialog([['Scope', 'yes']])

    expect(textLines(await result($, one, 36))).toEqual(['✓ Asked  Scope  yes'])
    expect(textLines(await result($, one, 35))).toEqual(['✓ Asked  Scope', '         yes'])
  })

  test('cleans what it draws and keeps the lines of a typed answer', async ($, on) => {
    stubEngine(on)
    const tree = await result($, dialog([['Note\x1b[31m', 'first\r\n\tsecond']]))

    expect(textLines(tree)).toEqual(['✓ Asked  Note  first', '               second'])
  })

  for (const columns of [20, 48, 96]) {
    test(`stays within ${columns} cells`, async ($, on) => {
      stubEngine(on)
      const long = dialog([
        ['起動中のセッションの扱いについて', '無理して適用しなくていいです。'.repeat(8), 'メモ '.repeat(20)],
        ['案', 'x'.repeat(200)],
      ])
      const tree = await result($, long, columns)

      expect(isEngine(tree)).toBe(false)
      expect(overflows(tree)).toEqual([])
      const call = await renderToolUse($, { ...declined, input: { questions: long.questions } }, { columns: columns + 2 })
      expect(cards(call).length).toBe(1)
      expect(overflows(call)).toEqual([])
    })
  }

  const UNDRAWN: Array<[string, unknown]> = [
    ['resolved itself after idling', { ...TWO, afkTimeoutMs: 60_000 }],
    ['asked for another round', { ...TWO, followUp: true }],
    ['got a free response', { ...TWO, response: 'neither' }],
    ['left a question open', { ...TWO, answers: { 'Machines?': 'Desktop' } }],
    ['has no questions', { ...TWO, questions: [] }],
    ['has an answer of an unknown shape', { ...TWO, answers: { 'Machines?': 1, 'Update?': 2 } }],
    ['has no header', { ...TWO, questions: [{ question: 'Machines?' }] }],
    ['is not an object', 'Answered'],
  ]
  for (const [name, output] of UNDRAWN) {
    test(`stays claude code drawing when it ${name}`, async ($, on) => {
      stubEngine(on)

      expect(isEngine(await renderToolUse($, { tool: TOOL, input, output }))).toBe(true)
      expect(isEngine(await result($, output))).toBe(true)
    })
  }

  test('stays claude code drawing while open, expanded or read aloud', async ($, on) => {
    stubEngine(on)
    const open = await renderToolUse($, { tool: TOOL, input, isRunning: true })
    const expanded = await renderToolUse($, { tool: TOOL, input, output: TWO, isExpanded: true })
    const expandedResult = await renderToolResult($, { tool: TOOL, output: TWO, isExpanded: true })

    for (const tree of [open, expanded, expandedResult]) expect(isEngine(tree)).toBe(true)
  })

  test('stays claude code drawing for a screen reader', async ($, on) => {
    stubEngine(on, { isScreenReader: true })

    expect(isEngine(await result($, TWO))).toBe(true)
    expect(isEngine(await renderToolUse($, declined))).toBe(true)
  })

  test('is dimmed with the drawer open', async ($, on) => {
    stubEngine(on)
    openDrawer(on)
    const tree = await result($, TWO)

    expect(cards(tree)[0]?.props?.borderColor).toBe('#33363f')
    for (const text of elements(tree, 'Text')) expect(text.props?.color).toBe('#6b6e78')
  })
})

describe('a dismissed dialog', () => {
  test("is a card on the call's row, its result row empty", async ($, on) => {
    stubEngine(on)
    const call = await renderToolUse($, declined)
    const after = await renderToolResult($, { tool: TOOL, isErrored: true, output: DECLINED })

    expect(line(cards(call)[0])).toEqual(['⊘ ', 'Asked  ', 'Machines, Update', 'declined'])
    expect(isEmpty(after)).toBe(true)
  })

  test('empties a result row drawn before its call row', async ($, on) => {
    stubEngine(on)
    const ui = await $.ui.mount({
      component: 'ToolResult',
      surface: 'terminal',
      requestId: 'toolu_1',
      props: { tool: TOOL, tool_use_id: 'toolu_1', isErrored: true, output: DECLINED },
      viewport: { columns: 98, rows: 40 },
      plugin: 'tui-panes',
    } as never)
    expect(isEmpty(await ui.drawn())).toBe(false)
    await renderToolUse($, declined)

    expect(isEmpty(await ui.drawn())).toBe(true)
    await ui.unmount()
  })

  test('is dimmed with the drawer open', async ($, on) => {
    stubEngine(on)
    openDrawer(on)

    expect(cards(await renderToolUse($, declined))[0]?.props?.borderColor).toBe('#33363f')
  })

  test('cuts its headers to fit', async ($, on) => {
    stubEngine(on)
    const call = await renderToolUse($, declined, { columns: 34 })

    expect(line(cards(call)[0])[2]).toBe('Machines…')
    expect(overflows(call)).toEqual([])
  })

  test('with another error stays claude code drawing', async ($, on) => {
    stubEngine(on)
    const call = await renderToolUse($, { ...declined, output: 'InputValidationError' })
    const after = await renderToolResult($, { tool: TOOL, isErrored: true, output: 'InputValidationError' })

    expect(isEngine(call)).toBe(true)
    expect(isEngine(after)).toBe(true)
  })

  test('without headers to name stays claude code drawing', async ($, on) => {
    stubEngine(on)

    expect(isEngine(await renderToolUse($, { ...declined, input: {} }))).toBe(true)
  })
})

describe('a group with a dialog', () => {
  const read = {
    tool_use_id: 't1',
    tool: 'Read',
    input: { file_path: '/repo/a.ts' },
    isRunning: false,
    isErrored: false,
    isInterrupted: false,
    output: { type: 'text', file: { numLines: 2 } },
  }
  const answered = { ...read, tool_use_id: 't2', tool: TOOL, input, output: TWO }
  const group = (calls: unknown[], isCallsOnly = true) => ({
    component: 'ToolGroup' as const,
    surface: 'terminal' as const,
    requestId: 'group_1',
    props: { calls: calls as never, isActive: false, isExpanded: false, isCallsOnly },
    viewport: { columns: 80, rows: 40 },
  })

  test('draws an answered one among its cards', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group([read, answered]))

    expect(cards(tree).map(card => line(card)[1])).toEqual(['Read   ', 'Asked  '])
    expect(textOf(tree)).toContain('Update and apply')
    expect(JSON.stringify(tree)).not.toContain('"type":"engine"')
  })

  test('draws a dismissed one, without claude code line', async ($, on) => {
    stubEngine(on)
    const tree = await $.ui.render(group([read, { ...answered, ...declined }], false))

    expect(cards(tree).length).toBe(2)
    expect(JSON.stringify(tree)).not.toContain('"type":"engine"')
  })

  test('stays claude code rows while one is open', async ($, on) => {
    stubEngine(on)
    const open = { ...answered, output: undefined, isRunning: true }

    expect((await $.ui.render(group([read, open]))).type).toBe('engine')
  })
})
