import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { AgentInfo, On } from 'claude-code'

import { CWD, textOf } from './support'

export const HOME = '/home/u'
export const START = 1_800_000_000_000

type Ran = { exitCode?: number; stdout?: string; stderr?: string }
type Run = { argv: string[]; init?: { cwd?: string; env?: Record<string, string>; stdin?: string; timeoutMs?: number } }

export type Host = {
  model: string
  settings: Record<string, unknown>
  clock: ReturnType<typeof mock.clock>
  runs: Run[]
  /** the byte offsets the transcript was read from. */
  offsets: number[]
  opened: Array<Record<string, any>>
  closed: string[]
  panes: Map<string, { isPlaced: boolean }>
  files: Map<string, string>
  commands: Map<string, Ran>
  agents: AgentInfo[]
  usage: Record<string, any>
  isPlacing: boolean
  isTooSlow: boolean
  /** how long each gh call takes. */
  ghMs: number
  transcriptPath: string
  /** how long each read of the transcript takes. */
  transcriptMs: number
  run: (line: string) => Run | undefined
  ran: (start: string) => number
}

export type HostOptions = {
  platform?: 'macos' | 'windows'
  env?: Record<string, string>
  quota?: {
    stdout: string; exitCode: number; begins: number; observeFails: boolean; wait: boolean
    pending: Array<() => void>; argv: string[]; timeoutMs: number
  }
  store?: Record<string, unknown>
  /** by the argv joined with spaces, Git's two protections left out. */
  commands?: Record<string, Ran>
  files?: Record<string, string>
}

/** the words of a command without the protections every Git call carries. */
export function words(argv: readonly string[]): string {
  return argv.join(' ').replace('-c core.fsmonitor= -c safe.bareRepository=explicit ', '')
}

/** Claude Code on Windows hands the file hooks `C:\repo\a` where a test wrote `/repo/a`. */
function asWritten(path: string): string {
  return /^[a-z]:\\/i.test(path) ? path.slice(2).replaceAll('\\', '/') : path
}

export function host(on: On, options: HostOptions = {}): Host {
  const clock = mock.clock(on, { now: START })
  mock.store(on, options.store ?? {})
  mock.env(on, options.env ?? { HOME })
  const self: Host = {
    clock,
    runs: [],
    offsets: [],
    opened: [],
    closed: [],
    panes: new Map(),
    files: new Map(Object.entries({ '/t/session.jsonl': '', ...options.files })),
    commands: new Map(Object.entries(options.commands ?? {})),
    agents: [],
    model: 'claude-opus-5-6',
    settings: {
      modelSettings: {
        'claude-opus-5-6': { effortLevel: 'high' },
        'claude-sonnet-5-6': { effortLevel: 'medium' },
      },
    },
    usage: { startedAt: START, context: { window: 200_000 }, rateLimits: [] },
    isPlacing: true,
    isTooSlow: false,
    ghMs: 0,
    transcriptPath: '/t/session.jsonl',
    transcriptMs: 0,
    run: line => self.runs.find(entry => words(entry.argv) === line),
    ran: start => self.runs.filter(entry => words(entry.argv).startsWith(start)).length,
  }

  on('session.info', () => ({
    value: {
      transcriptPath: self.transcriptPath,
      isScreenReader: false,
      platform: options.platform ?? 'macos',
    },
  }))
  on('session.cwd', () => ({ value: CWD }))
  on('session.id', () => ({ value: 'abc-123' }))
  on('session.model', () => ({ value: self.model }))
  on('session.usage', () => ({ value: self.usage as never }))
  on('settings.read', () => ({ value: self.settings }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('command.register', (_, e) => ({ value: { command: e.name } }))
  on('agent.list', () => ({ value: self.agents }))
  on('process.run', async (_, e) => {
    if (e.argv[0] === 'gh' && self.ghMs > 0) await self.clock.sleep(self.ghMs)
    self.runs.push({ argv: [...e.argv], init: e.init })
    if (self.isTooSlow) throw new Error('timed out')
    const quota = options.quota
    if (quota !== undefined && e.argv[2] === 'begin-claude') {
      quota.begins += 1
      quota.argv = [...e.argv]
      quota.timeoutMs = e.init?.timeoutMs ?? 0
      const { stdout, exitCode } = quota
      if (quota.wait) await new Promise<void>(resolve => quota.pending.push(resolve))
      return { value: { stdout, exitCode, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
    }
    const ran = self.commands.get(words(e.argv)) ?? { exitCode: 1 }
    const { stdout = '', stderr = '' } = ran
    const exitCode = quota !== undefined && e.argv[2] === 'observe-claude'
      ? (quota.observeFails ? 1 : 0) : (ran.exitCode ?? 0)
    return { value: { exitCode, stdout, stderr, isStdoutTruncated: false, isStderrTruncated: false } }
  })
  const bytes = (path: string) => new TextEncoder().encode(self.files.get(path) ?? '')
  on('fs.stat', (_, e) => {
    const path = asWritten(e.path)
    if (!self.files.has(path)) throw new Error('ENOENT')
    return { value: { kind: 'file', size: bytes(path).length, mtimeMs: 1, isLink: false } }
  })
  on('fs.read', async (_, e) => {
    const path = asWritten(e.path)
    if (!self.files.has(path)) throw new Error('ENOENT')
    if (e.as !== 'bytes') return { value: self.files.get(path)! }
    const from = e.offset ?? 0
    self.offsets.push(from)
    const part = bytes(path).subarray(from, from + (e.length ?? Infinity))
    const base64 = (part as unknown as { toBase64: () => string }).toBase64()
    if (self.transcriptMs > 0) await self.clock.sleep(self.transcriptMs)
    return { value: { base64 } }
  })
  on('fs.list', (_, e) => {
    const folder = `${asWritten(e.path)}/`
    return {
      value: [...self.files.keys()]
        .filter(path => path.startsWith(folder))
        .map(path => {
          const name = path.slice(folder.length)
          return { name, kind: 'file' as const, size: 1, mtimeMs: 1, isLink: false }
        }),
    }
  })
  on('ui.open', (_, e) => {
    self.opened.push({ ...e })
    self.panes.set(e.id, { isPlaced: self.isPlacing })
    return { value: self.isPlacing ? { isPlaced: true } : { isPlaced: false, reason: 'narrow' } }
  })
  on('ui.close', (_, e) => {
    self.closed.push(e.id)
    self.panes.delete(e.id)
    return { value: undefined }
  })
  on('ui.panes', () => ({
    value: [...self.panes].map(([id, pane]) => ({
      id,
      title: 'Panel',
      isShown: true,
      isFocused: false,
      ...pane,
    })),
  }))
  return self
}

export async function start($: Engine, self: Host): Promise<void> {
  await $.session.start({ cwd: CWD, surface: 'terminal', isInteractive: true })
  await self.clock.settle()
}

export const PANE = {
  plugin: 'tui-panes',
  component: 'Pane',
  requestId: 'tui-panes',
  surface: 'terminal',
} as const

export function paneProps({ columns = 50, rows = 30, placement = 'dock' as 'dock' | 'inline' } = {}) {
  return {
    title: 'Panel',
    isFocused: false,
    bodyColumns: columns,
    placement,
    scroll: { offset: 0, bodyRows: rows },
    view: {},
  }
}

export function renderPane($: Engine, size: Parameters<typeof paneProps>[0] = {}) {
  return $.ui.render({
    component: 'Pane',
    surface: 'terminal',
    requestId: 'tui-panes',
    props: paneProps(size),
    viewport: { columns: 160, rows: 50, isFullscreen: true },
  })
}

/** the pane's drawing, a string a terminal line: tabs, a blank, then the list. */
export async function paneLines($: Engine, size: Parameters<typeof paneProps>[0] = {}) {
  const tree = (await renderPane($, size)) as { children: unknown[] }
  return tree.children.map(line => textOf(line).trimEnd())
}

export function renderStatus(
  $: Engine,
  columns: number,
  { isFullscreen = true, rows = 50, isManaged = false } = {},
) {
  return $.ui.render({
    component: 'StatusLine',
    surface: 'terminal',
    requestId: 'status',
    props: { text: null, isManaged, isWorking: false, maxRows: 3, columns: columns - 4 },
    viewport: { columns, rows, isFullscreen },
  })
}

export function renderHint($: Engine, columns: number, hint = '') {
  return $.ui.render({
    component: 'PromptHint',
    surface: 'terminal',
    requestId: 'hint',
    props: { isDraft: false, isWorking: false, hint },
    viewport: { columns, rows: 40, isFullscreen: true },
  })
}

export function command($: Engine, name: string, args = '') {
  return $.command.run({
    command: name,
    args,
    origin: { kind: 'composer' },
    presentation: { isFullscreen: true, columns: 160 },
  })
}

export function panel($: Engine, args = '') {
  return command($, 'panel', args)
}

export function agentInfo(over: Partial<AgentInfo> & { id: string }): AgentInfo {
  return {
    type: 'implementer',
    description: 'Do the work',
    status: 'running',
    taskStatus: 'running',
    label: over.description ?? 'Do the work',
    startTime: START,
    tokenCount: 0,
    cwd: CWD,
    kind: 'local_agent',
    ...over,
  } as AgentInfo
}

export function turnEnd($: Engine, over: { agentId?: string; reason?: 'answer' | 'error' | 'aborted' } = {}) {
  const fields = { reason: 'answer', answer: '', durationMs: 1, isAborted: false, turnId: 't' }
  return $.turn.complete({ ...fields, ...over } as never)
}

export function spawnAgent($: Engine, subagentType: string, description: string) {
  return $.agent.spawn({ subagentType, description, prompt: description } as never)
}
