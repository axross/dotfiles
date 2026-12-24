import { describe, expect, mock, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

import { noted } from '../hooks/transcript/artifact-pages'
import { LIST_CHARACTERS } from '../hooks/transcript/notice-ledger'
import {
  cards,
  elements,
  line,
  openDrawer,
  overflows,
  PLUGIN,
  renderToolUse,
  rest,
  SPINNER,
  stubEngine,
  textOf,
} from './support'

const ADDRESS = 'https://claude.ai/artifact/ExamplePageId000000001'
const OTHER_ADDRESS = 'https://claude.ai/artifact/ExamplePageId000000002'
const BARE = 'claude.ai/artifact/ExamplePageId000000001'
const TITLE = 'Prompt box and pasted text options'
const JAPANESE = '通知と回答の表示案をまとめた、とても長いタイトルのページです。これは端末の幅を超える'

const PAGE = { slug: 'p1', url: ADDRESS }
const OTHER = { slug: 'p2', url: OTHER_ADDRESS }

const ACCENT = '#9db8ff'
const TEXT = '#dfe1e6'
const DIMMED = '#6b6e78'
const ACTIVE_GREY = '#5c606c'

type Answer = { result?: unknown; isError?: true; deny?: string }

const blocks = (page: object) => [
  { type: 'text', text: JSON.stringify(page) },
  { type: 'text', text: 'Published.' },
]

/** the engine beneath, answering each call with what the test gave it. */
function world(on: On) {
  stubEngine(on)
  mock.session(on)
  // a mounted card's spinner turns on it.
  mock.clock(on)
  const answers = new Map<string, Answer>()
  on('tool.call', (_, e) => (answers.get(String(e.tool_use_id)) ?? { result: {} }) as never)
  return answers
}

type Ran = {
  id: string
  tool: string
  input?: Record<string, unknown>
  /** what the result's JSON block says. */
  page?: object
  answer?: Answer
  agentId?: string
}

/** runs a call of the artifact server, and gives the props of its row. */
async function ran($: Engine, answers: Map<string, Answer>, call: Ran) {
  const tool = `mcp__claude-artifacts__${call.tool}`
  const input = call.input ?? {}
  const answer = call.answer ?? { result: blocks(call.page ?? PAGE) }
  answers.set(call.id, answer)
  await $.tool.call({ tool, ...input, tool_use_id: call.id, agentId: call.agentId } as never)
  const isErrored = answer.isError === true || answer.deny !== undefined
  const output = answer.deny ?? answer.result
  return { id: call.id, props: { tool, input, output, isErrored } }
}

type Row = Awaited<ReturnType<typeof ran>>

const draw = ($: Engine, row: Row, columns = 80) =>
  renderToolUse($, row.props, { id: row.id, columns })

/** what a card says: its words after the mark, and its other lines. */
async function says($: Engine, row: Row, columns = 80) {
  const [card] = cards(await draw($, row, columns))
  return [line(card).slice(1), ...rest(card)]
}

const links = (tree: unknown) =>
  elements(tree, 'Link').map(link => [link.props?.label, link.props?.href])

const colorOf = (tree: unknown, words: string) =>
  elements(tree, 'Text').find(text => textOf(text) === words)?.props?.color

const created = (id = 'c1', title = TITLE): Ran => ({
  id,
  tool: 'create_from_type',
  input: { slug: 'type-design' },
  page: { ...PAGE, title },
})

const updated = (id: string, over: Partial<Ran> = {}): Ran => ({
  id,
  tool: 'publish_files',
  input: { slug: 'p1' },
  ...over,
})

describe('a page card', () => {
  test('shows a created page with its title and its address', async ($, on) => {
    const answers = world(on)
    const row = await ran($, answers, created())
    const tree = await draw($, row)

    expect(cards(tree).length).toBe(1)
    expect(line(cards(tree)[0])).toEqual(['✓ ', 'Page   ', TITLE, 'created'])
    expect(rest(cards(tree)[0])).toEqual([`  ${ADDRESS}`])
    expect(links(tree)).toEqual([[ADDRESS, ADDRESS]])
    expect(colorOf(tree, TITLE)).toBe(TEXT)
    expect(colorOf(tree, `  ${ADDRESS}`)).toBe(ACCENT)
    expect(cards(tree)[0]?.props?.borderColor).toBe('#383b44')
    expect(overflows(tree)).toEqual([])
  })

  test('shrinks to one line, its title the link, once the page is updated', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, created())
    const second = await ran($, answers, updated('u1'))
    const earlier = await draw($, first)

    expect(line(cards(earlier)[0])).toEqual(['✓ ', 'Page   ', TITLE, 'created'])
    expect(rest(cards(earlier)[0])).toEqual([])
    expect(links(earlier)).toEqual([[TITLE, ADDRESS]])
    expect(colorOf(earlier, TITLE)).toBe(ACCENT)
    expect(await says($, second)).toEqual([['Page   ', TITLE, 'updated'], `  ${ADDRESS}`])
  })

  test('keeps one address for each of two pages updated in turn', async ($, on) => {
    const answers = world(on)
    const other = { input: { slug: 'p2' }, page: { ...OTHER, title: 'Notices' } }
    const first = await ran($, answers, created())
    const second = await ran($, answers, updated('u2', other))
    const third = await ran($, answers, updated('u1'))

    expect((await says($, first)).length).toBe(1)
    expect(await says($, second)).toEqual([['Page   ', 'Notices', 'updated'], `  ${OTHER_ADDRESS}`])
    expect(await says($, third)).toEqual([['Page   ', TITLE, 'updated'], `  ${ADDRESS}`])
  })

  const WRITES = [
    { tool: 'create_from_type', input: { slug: 'type-design' }, word: 'created' },
    { tool: 'publish_files', input: {}, word: 'created' },
    { tool: 'publish_files', input: { slug: 'p1' }, word: 'updated' },
    { tool: 'publish_version', input: {}, word: 'created' },
    { tool: 'publish_version', input: { slug: 'p1' }, word: 'updated' },
    { tool: 'edit_version', input: { slug: 'p1' }, word: 'updated' },
    { tool: 'copy_file', input: { slug: 'p1' }, word: 'updated' },
  ]

  for (const [index, { tool, input, word }] of WRITES.entries()) {
    test(`says ${word} for ${tool} #${index}, and takes the address`, async ($, on) => {
      const answers = world(on)
      const first = await ran($, answers, created())
      const row = await ran($, answers, { id: 'w1', tool, input, page: PAGE })

      expect(await says($, row)).toEqual([['Page   ', TITLE, word], `  ${ADDRESS}`])
      expect((await says($, first)).length).toBe(1)
    })
  }

  test('reads a result that holds its blocks in `content`', async ($, on) => {
    const answers = world(on)
    const answer = { result: { content: blocks({ ...PAGE, title: TITLE }), isError: false } }
    const row = await ran($, answers, { id: 'u1', tool: 'publish_files', answer })

    expect(await says($, row)).toEqual([['Page   ', TITLE, 'created'], `  ${ADDRESS}`])
  })

  test('is drawn in a folded group too', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, created())
    const second = await ran($, answers, updated('u1'))
    const calls = [first, second].map(row => ({
      ...row.props,
      tool_use_id: row.id,
      isRunning: false,
      isInterrupted: false,
    }))
    const tree = await $.ui.render({
      component: 'ToolGroup',
      surface: 'terminal',
      requestId: 'group',
      props: { calls, isExpanded: false, isCallsOnly: true } as never,
      viewport: { columns: 80, rows: 40 },
    })

    expect(cards(tree).map(card => rest(card))).toEqual([[], [`  ${ADDRESS}`]])
  })

  test('dims its links with the drawer open', async ($, on) => {
    const answers = world(on)
    openDrawer(on)
    const first = await ran($, answers, created())
    const second = await ran($, answers, updated('u1'))

    expect(colorOf(await draw($, first), TITLE)).toBe(DIMMED)
    expect(colorOf(await draw($, second), `  ${ADDRESS}`)).toBe(DIMMED)
  })

  test('takes control characters out of a title', async ($, on) => {
    const answers = world(on)
    const row = await ran($, answers, created('c1', 'A\x1b[31m red\ttitle\r\nof two lines'))

    expect(line(cards(await draw($, row))[0])[2]).toBe('A red   title of two lines')
  })
})

describe('a call that does not move the address', () => {
  const rename = { slug: 'p1', title: 'Renamed' }
  const UNSUCCESSFUL: Array<{ name: string; answer: Answer; word: string }> = [
    { name: 'failed', answer: { result: 'conflict: not the live version', isError: true }, word: 'conflict: not the live version' },
    { name: 'denied', answer: { deny: 'Permission to use publish_files has been denied.' }, word: 'denied' },
  ]

  for (const { name, answer, word } of UNSUCCESSFUL) {
    test(`a ${name} update leaves it and every title`, async ($, on) => {
      const answers = world(on)
      const first = await ran($, answers, created())
      const row = await ran($, answers, updated('u1', { input: rename, answer }))
      const tree = await draw($, row, 110)

      expect(line(cards(tree)[0]).slice(1)).toEqual(['Page   ', 'Renamed', word])
      expect(links(tree)).toEqual([])
      expect(await says($, first)).toEqual([['Page   ', TITLE, 'created'], `  ${ADDRESS}`])
    })
  }

  test('a running or interrupted update leaves it, and shows what it asks for', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, created())
    const tool = 'mcp__claude-artifacts__publish_files'
    const running = await renderToolUse($, { tool, input: rename, isRunning: true }, { id: 'u1' })
    const stopped = await renderToolUse(
      $,
      { tool, input: { slug: 'p1' }, output: 'interrupted', isErrored: true, isInterrupted: true },
      { id: 'u2' },
    )

    expect(line(cards(running)[0])).toEqual([SPINNER, 'Page   ', 'Renamed', 'running'])
    expect(line(cards(stopped)[0])).toEqual(['■ ', 'Page   ', TITLE, 'interrupted'])
    expect(await says($, first)).toEqual([['Page   ', TITLE, 'created'], `  ${ADDRESS}`])
  })

  test("a subagent's update leaves it, and its title reaches every card", async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, created())
    const second = await ran($, answers, updated('u1'))
    await ran($, answers, updated('s1', { input: rename, agentId: 'a1' }))

    expect(await says($, first)).toEqual([['Page   ', 'Renamed', 'created']])
    expect(await says($, second)).toEqual([['Page   ', 'Renamed', 'updated'], `  ${ADDRESS}`])
  })

  test('a rename reaches the cards already drawn, unless it fails', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, created())
    const edit = { id: 'e1', tool: 'edit_version', input: rename }
    await ran($, answers, { ...edit, answer: { result: 'conflict', isError: true } })
    expect(line(cards(await draw($, first))[0])[2]).toBe(TITLE)

    await ran($, answers, { ...edit, id: 'e2' })
    expect(await says($, first)).toEqual([['Page   ', 'Renamed', 'created']])
  })
})

describe('a page whose title is unknown', () => {
  const lone = updated('u1')

  test('shows its address in place of a title where it fits', async ($, on) => {
    const answers = world(on)
    const row = await ran($, answers, lone)
    const whole = await draw($, row, 80)
    const bare = await draw($, row, 66)

    expect(line(cards(whole)[0])).toEqual(['✓ ', 'Page   ', ADDRESS, 'updated'])
    expect(line(cards(bare)[0])).toEqual(['✓ ', 'Page   ', BARE, 'updated'])
    for (const tree of [whole, bare]) {
      expect(rest(cards(tree)[0])).toEqual([])
      expect(links(tree)[0]?.[1]).toBe(ADDRESS)
      expect(overflows(tree)).toEqual([])
    }
  })

  test('shows the address on a second line where it does not fit', async ($, on) => {
    const answers = world(on)
    const row = await ran($, answers, lone)
    const tree = await draw($, row, 48)

    expect(line(cards(tree)[0])).toEqual(['✓ ', 'Page   ', 'publish_files', 'updated'])
    expect(rest(cards(tree)[0])).toEqual([BARE])
    expect(links(tree)).toEqual([[BARE, ADDRESS]])
    expect(colorOf(tree, 'publish_files')).toBe(TEXT)
  })

  test('links the name of the tool on an earlier card', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, lone)
    await ran($, answers, updated('u2'))
    const narrow = await draw($, first, 48)
    const wide = await draw($, first, 80)

    expect(line(cards(narrow)[0])).toEqual(['✓ ', 'Page   ', 'publish_files', 'updated'])
    expect(rest(cards(narrow)[0])).toEqual([])
    expect(links(narrow)).toEqual([['publish_files', ADDRESS]])
    expect(links(wide)).toEqual([[ADDRESS, ADDRESS]])
    expect(rest(cards(wide)[0])).toEqual([])
  })

  test('shows the title once the page was read, its newest call kept', async ($, on) => {
    const answers = world(on)
    const first = await ran($, answers, lone)
    const second = await ran($, answers, updated('u2'))
    const read = { id: 'g1', tool: 'get_artifact', input: { slug: 'p1' } }
    await ran($, answers, { ...read, page: { ...PAGE, title: TITLE } })

    expect(await says($, first)).toEqual([['Page   ', TITLE, 'updated']])
    expect(await says($, second)).toEqual([['Page   ', TITLE, 'updated'], `  ${ADDRESS}`])
  })
})

describe('a page whose newest call is unknown', () => {
  const calls = [updated('old1'), updated('old2')].map(call => ({
    id: call.id,
    props: {
      tool: 'mcp__claude-artifacts__publish_files',
      input: { slug: 'p1' },
      output: blocks(PAGE) as unknown,
      isErrored: false,
    },
  }))

  test('counts each of its cards as the newest, until it is updated', async ($, on) => {
    const answers = world(on)
    for (const row of calls) expect((await says($, row, 48)).at(-1)).toBe(BARE)

    const read = { id: 'g1', tool: 'get_artifact', input: { slug: 'p1' } }
    await ran($, answers, { ...read, page: { ...PAGE, title: TITLE } })
    await ran($, answers, updated('s1', { agentId: 'a1' }))
    for (const row of calls) expect((await says($, row, 48)).at(-1)).toBe(BARE)

    await ran($, answers, updated('u3'))
    for (const row of calls) expect((await says($, row, 48)).length).toBe(1)
  })

  test('takes the title of its own result or input', async ($, on) => {
    world(on)
    const [first] = calls
    const titled = { ...first!.props, output: blocks({ ...PAGE, title: TITLE }) }
    const asked = { ...first!.props, input: { slug: 'p1', title: 'Asked' } }

    expect(line(cards(await renderToolUse($, titled))[0])[2]).toBe(TITLE)
    expect(line(cards(await renderToolUse($, asked, { id: 'toolu_2' }))[0])[2]).toBe('Asked')
  })
})

describe('a page card without a result', () => {
  const running = (tool: string, input: object) => ({
    tool: `mcp__claude-artifacts__${tool}`,
    input,
    isRunning: true,
  })

  test('shows its own title, then the known one, then the tool', async ($, on) => {
    const answers = world(on)
    await ran($, answers, created())
    const words = async (tool: string, input: object, id: string) =>
      line(cards(await renderToolUse($, running(tool, input), { id }))[0])[2]

    expect(await words('publish_files', { slug: 'p1', title: 'Asked' }, 'r1')).toBe('Asked')
    expect(await words('publish_files', { slug: 'p1' }, 'r2')).toBe(TITLE)
    expect(await words('publish_files', { slug: 'p9' }, 'r3')).toBe('publish_files')
    expect(await words('publish_files', {}, 'r4')).toBe('publish_files')
    // the slug of `create_from_type` names a type.
    expect(await words('create_from_type', { slug: 'p1' }, 'r5')).toBe('create_from_type')
  })
})

describe('a call that names no page', () => {
  const RESULTS = [
    { name: 'no JSON', result: [{ type: 'text', text: 'Published.' }] },
    { name: 'no address', result: blocks({ slug: 'p1' }) },
    { name: 'no slug', result: blocks({ url: ADDRESS }) },
    { name: 'an address that is not https', result: blocks({ slug: 'p1', url: 'http://claude.ai/x' }) },
    { name: 'a string', result: JSON.stringify(PAGE) },
  ]

  for (const { name, result } of RESULTS) {
    test(`keeps the MCP card for ${name}`, async ($, on) => {
      const answers = world(on)
      const row = await ran($, answers, { id: 'u1', tool: 'publish_files', answer: { result } })
      const tree = await draw($, row)

      expect(line(cards(tree)[0])).toEqual(['✓ ', 'MCP    ', 'claude-artifacts: publish_files', 'done'])
      expect(rest(cards(tree)[0])).toEqual([])
      expect(links(tree)).toEqual([])
    })
  }

  test('keeps the MCP card for the other tools and other servers', async ($, on) => {
    world(on)
    for (const [index, tool] of [
      'mcp__claude-artifacts__list_files',
      'mcp__claude-artifacts__get_artifact',
      'mcp__claude-artifacts__declare_capabilities',
      'mcp__other__publish_files',
    ].entries()) {
      const call = { tool, input: {}, output: blocks(PAGE) }
      const tree = await renderToolUse($, call, { id: `toolu_${index}` })

      expect(line(cards(tree)[0])[1]).toBe('MCP    ')
    }
  })

  test('only a page card reads the pages', async ($, on) => {
    world(on)
    let reads = 0
    on('state.get', { plugin: 'tui-panes', key: 'artifactPages' }, (_, e, next) => {
      reads += 1
      return next(e)
    })
    const list = { tool: 'mcp__claude-artifacts__list_files', input: {}, output: blocks(PAGE) }
    const publish = { tool: 'mcp__claude-artifacts__publish_files', input: {}, output: [] }
    await renderToolUse($, { tool: 'Bash', input: { command: 'ls' } })
    await renderToolUse($, list, { id: 'toolu_2' })
    await renderToolUse($, publish, { id: 'toolu_3' })
    expect(reads).toBe(0)

    await renderToolUse($, { ...publish, output: blocks(PAGE) }, { id: 'toolu_4' })
    expect(reads).toBe(1)
  })
})

describe('the width of a page card', () => {
  const known = { ...PAGE, title: JAPANESE }
  const failed = { result: 'エラー: 日本語のとても長いエラーメッセージです error これは端末の幅を超える', isError: true as const }
  const CARDS: Array<{ name: string; calls: Ran[] }> = [
    { name: 'the newest', calls: [updated('u1', { page: known })] },
    { name: 'an earlier', calls: [updated('u1', { page: known }), updated('u2')] },
    { name: 'the newest untitled', calls: [updated('u1')] },
    { name: 'an earlier untitled', calls: [updated('u1'), updated('u2')] },
    { name: 'a failed', calls: [updated('u1', { input: { slug: 'p1', title: JAPANESE }, answer: failed })] },
  ]

  for (const { name, calls } of CARDS) {
    test(`stays within 20 to 170 columns for ${name} one`, async ($, on) => {
      const answers = world(on)
      const rows: Row[] = []
      for (const call of calls) rows.push(await ran($, answers, call))
      const over: string[] = []
      for (let columns = 20; columns <= 170; columns += 1) {
        const tree = await draw($, rows[0]!, columns)
        over.push(...overflows(tree).map(found => `${columns}: ${found}`))
      }

      expect(over).toEqual([])
    })
  }

  test('stays within 20 to 170 columns while it runs, its spinner counted', async ($, on) => {
    world(on)
    const tool = 'mcp__claude-artifacts__publish_files'
    const call = { tool, input: { slug: 'p1', title: JAPANESE }, isRunning: true }
    const over: string[] = []
    for (let columns = 20; columns <= 170; columns += 1) {
      const tree = await renderToolUse($, call, { columns })
      over.push(...overflows(tree).map(found => `${columns}: ${found}`))
    }

    expect(over).toEqual([])
  })

  test('loses the scheme, then the indent, then the end of an address', async ($, on) => {
    const answers = world(on)
    const row = await ran($, answers, created())
    const address = async (columns: number) => (await says($, row, columns)).at(-1)

    expect(await address(57)).toBe(`  ${ADDRESS}`)
    expect(await address(56)).toBe(`  ${BARE}`)
    expect(await address(49)).toBe(`  ${BARE}`)
    expect(await address(48)).toBe(BARE)
    expect(await address(47)).toBe(BARE)
    expect(await address(46)).toBe(`${BARE.slice(0, -2)}…`)
    expect(links(await draw($, row, 30))[0]?.[1]).toBe(ADDRESS)
  })
})

describe('the known pages', () => {
  test('are kept with the transcript, a title cut at 200 characters', async ($, on) => {
    const answers = world(on)
    const writes: Array<{ value: unknown; lasts?: string }> = []
    on('state.set', { plugin: 'tui-panes', key: 'artifactPages' }, (_, e, next) => {
      writes.push(e)
      return next(e)
    })
    await ran($, answers, created('c1', 'x'.repeat(300)))
    await ran($, answers, updated('s1', { agentId: 'a1' }))

    expect(writes.at(-1)?.lasts).toBe('transcript')
    expect(writes.at(-1)?.value).toEqual([{ slug: 'p1', title: 'x'.repeat(200), newest: 'c1' }])
  })

  test('cut a title between characters, not inside an emoji', async ($, on) => {
    const answers = world(on)
    const titles: unknown[] = []
    on('state.set', { plugin: 'tui-panes', key: 'artifactPages' }, (_, e, next) => {
      titles.push((e.value as ReadonlyArray<{ title?: string }>)[0]?.title)
      return next(e)
    })
    await ran($, answers, created('c1', `${'x'.repeat(199)}🎨🎨`))

    expect(titles.at(-1)).toBe(`${'x'.repeat(199)}🎨`)
  })

  // a resume restores the state, and the rows with their results.
  test('draw the cards of a page as before after a resume', async ($, on) => {
    stubEngine(on)
    on('state.get', { plugin: 'tui-panes', key: 'artifactPages' }, () => ({
      value: { value: [{ slug: 'p1', title: TITLE, newest: 'u1' }], version: 1 },
    }))
    const row = (id: string) => ({
      id,
      props: {
        tool: 'mcp__claude-artifacts__publish_files',
        input: { slug: 'p1' },
        output: blocks(PAGE) as unknown,
        isErrored: false,
      },
    })

    expect(await says($, row('c1'))).toEqual([['Page   ', TITLE, 'updated']])
    expect(await says($, row('u1'))).toEqual([['Page   ', TITLE, 'updated'], `  ${ADDRESS}`])
  })

  test('drop the one noted longest ago to stay small', () => {
    const page = (id: number) => ({ slug: `p${id}`, title: 'x'.repeat(200), newest: `toolu_${id}` })
    let pages = noted([], page(0))
    pages = noted(pages, page(1))
    // a page noted again is not the oldest any more.
    pages = noted(pages, { slug: 'p0' })
    expect(pages).toEqual([page(1), page(0)])

    for (let id = 2; id < 400; id += 1) pages = noted(pages, page(id))
    expect(JSON.stringify(pages).length).toBeLessThan(LIST_CHARACTERS)
    expect(pages.some(other => other.slug === 'p1')).toBe(false)
    expect(pages.at(-1)).toEqual(page(399))
  })
})

describe('the spinner of an unfinished card', () => {
  const bash = { tool: 'Bash', input: { command: 'npm test' }, isErrored: false, isInterrupted: false }
  const running = { ...bash, tool_use_id: 'toolu_1', isRunning: true }
  const mount = {
    plugin: PLUGIN,
    component: 'ToolUse' as const,
    surface: 'terminal' as const,
    requestId: 'toolu_1',
    viewport: { columns: 80, rows: 40 },
  }
  const SPIN = 'spinner:toolu_1'

  test('stands where the mark does, yellow, in a grey frame', async ($, on) => {
    world(on)
    const tree = await renderToolUse($, { ...bash, isRunning: true })
    const [spinner] = elements(tree, 'Client')

    expect(spinner?.props?.key).toBe(SPIN)
    expect(spinner?.props?.props).toEqual({ count: 1, color: '#ecca7c' })
    expect(cards(tree)[0]?.props?.borderColor).toBe(ACTIVE_GREY)
    expect(textOf(tree)).not.toContain('▶')
    expect(overflows(tree)).toEqual([])
  })

  test('turns for a call in the background too', async ($, on) => {
    const answers = world(on)
    const output = { stdout: '', stderr: '', backgroundTaskId: 'b1' }
    answers.set('toolu_1', { result: output })
    await $.tool.call({ tool: 'Bash', command: 'npm test', tool_use_id: 'toolu_1' } as never)
    const tree = await renderToolUse($, { ...bash, output })

    expect(line(cards(tree)[0])).toEqual([SPINNER, 'Run    ', 'npm test', 'in background'])
    expect(cards(tree)[0]?.props?.borderColor).toBe(ACTIVE_GREY)
  })

  for (const [name, finished, mark] of [
    ['done', { output: { stdout: 'a' } }, '✓ '],
    ['failed', { output: 'error', isErrored: true }, '✗ '],
    ['interrupted', { output: 'stopped', isErrored: true, isInterrupted: true }, '■ '],
  ] as const) {
    test(`turns until the call is ${name}, then leaves its still mark`, async ($, on) => {
      world(on)
      const ui = await $.ui.mount({ ...mount, props: running })
      expect(await ui.find({ type: 'Text', text: '⠋', in: SPIN })).toBeDefined()
      await ui.advance(120)
      expect(await ui.find({ type: 'Text', text: '⠙', in: SPIN })).toBeDefined()

      await ui.redraw({ ...running, isRunning: false, ...finished })
      expect(await ui.find({ type: 'Client' })).toBeUndefined()
      expect((await ui.find({ type: 'Text', text: mark }))?.text).toBe(mark)
      await ui.unmount()
    })
  }

  test('turns on its own for each of two cards', async ($, on) => {
    world(on)
    const call = (id: string) => ({ ...running, tool_use_id: id })
    const group = (ids: string[]) =>
      ({ calls: ids.map(call), isExpanded: false, isCallsOnly: true }) as never
    const ui = await $.ui.mount({
      ...mount,
      component: 'ToolGroup',
      requestId: 'group',
      props: group(['toolu_1']),
    })
    await ui.advance(240)
    await ui.redraw(group(['toolu_1', 'toolu_2']))

    expect(await ui.find({ type: 'Text', text: '⠹', in: SPIN })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '⠋', in: 'spinner:toolu_2' })).toBeDefined()
    await ui.advance(120)
    expect(await ui.find({ type: 'Text', text: '⠸', in: SPIN })).toBeDefined()
    expect(await ui.find({ type: 'Text', text: '⠙', in: 'spinner:toolu_2' })).toBeDefined()
    await ui.unmount()
  })

  test('stands still with reduced motion', async ($, on) => {
    world(on)
    const ui = await $.ui.mount({ ...mount, props: running })
    await ui.setMotionReduced(true)
    expect(await ui.find({ type: 'Text', text: '⠿', in: SPIN })).toBeDefined()
    await ui.advance(600)
    expect(await ui.find({ type: 'Text', text: '⠿', in: SPIN })).toBeDefined()
    await ui.unmount()
  })

  test('is dimmed with its frame while the drawer is open', async ($, on) => {
    world(on)
    openDrawer(on)
    const tree = await renderToolUse($, { ...bash, isRunning: true })

    expect(elements(tree, 'Client')[0]?.props?.props?.color).toBe(DIMMED)
    expect(cards(tree)[0]?.props?.borderColor).toBe('#33363f')
  })
})
