// the machine beneath the mod, answered from memory.

import { mock } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

export const HOME = '/home/u'
export const REPO = '/home/u/code/repo'
export const STATE = '/home/u/.local/state/agent-usage/claude-code'
const STARTED_AT = 1_800_000_000_000

type Record = { [key: string]: string | number }
type ProcessResult = { exitCode: number; stdout: string }
type Outcome = { result?: unknown; text?: string; isError?: boolean; deny?: string }

export type World = {
  clock: ReturnType<typeof mock.clock>
  files: Map<string, { text: string; mtimeMs: number }>
  sessionId: string
  /** what `gh pr view` answers, and how long it takes. */
  pull: ProcessResult | 'fails'
  pullMs: number
  /** how the next tool calls end. */
  outcome: Outcome
  runs: string[][]
  /** every record that was posted, by its attributes. */
  sentRecords: Record[]
  urls: string[]
  /** the attributes of the collector records that reached Claude Code. */
  loggedRecords: Array<{ [key: string]: unknown }>
  isAlloyDown: boolean
  isBroken: boolean
  agents: number
  /** the subagents that are listed, with the folder each works in. */
  listedAgents: Array<{ id: string; cwd: string }>
  /** what happens while a tool call runs. */
  during: () => Promise<unknown>
}

export function world(on: On, { files = {} as { [path: string]: string }, path = '/usr/bin' } = {}): World {
  const clock = mock.clock(on, { now: STARTED_AT })
  mock.env(on, { HOME, PATH: path })
  const self: World = {
    clock,
    files: new Map(
      Object.entries({ [`${REPO}/.git`]: '', '/usr/bin/git': '', '/usr/bin/gh': '', ...files }).map(([path, text]) => [path, { text, mtimeMs: STARTED_AT }]),
    ),
    sessionId: 'session-1',
    pull: 'fails',
    pullMs: 0,
    outcome: {},
    runs: [],
    sentRecords: [],
    urls: [],
    loggedRecords: [],
    isAlloyDown: false,
    isBroken: false,
    agents: 0,
    listedAgents: [],
    during: async () => {},
  }
  const check = () => {
    if (self.isBroken) throw new Error('broken')
  }
  const isDir = (path: string) => [...self.files.keys()].some(file => file.startsWith(`${path}/`))
  const statOf = (path: string) => {
    const file = self.files.get(path)
    if (file) return { kind: 'file' as const, size: file.text.length, mtimeMs: file.mtimeMs, isLink: false }
    if (isDir(path)) return { kind: 'dir' as const, size: 0, mtimeMs: STARTED_AT, isLink: false }
    throw new Error('ENOENT')
  }

  on('session.info', () => (check(), { value: { transcriptPath: '', isScreenReader: false, platform: 'macos' as const } }))
  on('session.id', () => (check(), { value: self.sessionId }))
  on('session.cwd', () => (check(), { value: REPO }))
  on('fs.exists', (_, e) => (check(), { value: self.files.has(e.path) || isDir(e.path) }))
  on('fs.stat', (_, e) => (check(), { value: { ...statOf(e.path), realPath: e.path } }))
  on('fs.read', (_, e) => {
    check()
    const file = self.files.get(e.path)
    if (!file) throw new Error('ENOENT')
    return { value: file.text }
  })
  on('fs.write', (_, e) => {
    check()
    self.files.set(e.path, { text: String(e.text), mtimeMs: clock.now() })
    return { value: undefined }
  })
  on('fs.remove', (_, e) => {
    self.files.delete(e.path)
    return { value: undefined }
  })
  on('fs.list', (_, e) => {
    check()
    const names = new Set(
      [...self.files.keys()]
        .filter(path => path.startsWith(`${e.path}/`))
        .map(path => path.slice(e.path.length + 1).split('/')[0]!),
    )
    return { value: [...names].map(name => ({ name, ...statOf(`${e.path}/${name}`) })) }
  })
  on('process.run', async (_, e) => {
    check()
    self.runs.push([...e.argv])
    const processDefaults = { stderr: '', isStdoutTruncated: false, isStderrTruncated: false }
    if (e.argv[0]!.endsWith('/git')) {
      return { value: { exitCode: 0, stdout: 'git@example.invalid:o/Repo.git\n', ...processDefaults } }
    }
    if (self.pullMs > 0) await clock.sleep(self.pullMs)
    if (self.pull === 'fails') throw new Error('timed out')
    return { value: { ...self.pull, ...processDefaults } }
  })
  on('http.fetch', (_, e) => {
    check()
    self.urls.push(e.url)
    if (self.isAlloyDown) throw new Error('ECONNREFUSED')
    const record = JSON.parse(String(e.init?.body)).resourceLogs[0].scopeLogs[0].logRecords[0]
    self.sentRecords.push(
      Object.fromEntries(
        record.attributes.map((one: any) => [
          one.key,
          one.value.stringValue ?? Number(one.value.intValue ?? one.value.doubleValue),
        ]),
      ),
    )
    return { value: { status: 200, ok: true, headers: {}, text: '' } }
  })

  on('telemetry.log', (_, e) => {
    if (e.to === 'collector') self.loggedRecords.push({ event: e.event, ...e.attributes })
    return { value: undefined }
  })
  // no chunks: only the hooks around the request are under test.
  on('turn.step', async function* (_: unknown, e: { turnId: string; index: number }) {
    return { turnId: e.turnId, index: e.index, answer: '', toolUses: [] }
  } as never)
  on('tool.call', async () => {
    await self.during()
    const { deny, ...rest } = self.outcome
    return (deny === undefined ? { result: {}, text: '', ...rest } : { deny }) as never
  })
  on('agent.list', () => ({ value: self.listedAgents as never }))
  // a resumed agent goes on under the ID that it had.
  on('agent.spawn', (_, e) => ({ model: 'haiku', agentId: e.resume?.agentId ?? `agent-${++self.agents}` }))
  on('prompt.submit', (_, e) => ({ text: e.text }) as never)
  on('skill.prompt', (_, e) => ({ text: e.text }))
  on('session.compact', (_, e) => ({ messages: e.messages }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('session.end', () => ({ sessionId: self.sessionId }))
  return self
}

/** one model request starts. */
export async function request($: Engine, self: World, agentId?: string): Promise<void> {
  const stream = $.turn.step({ turnId: 't', index: 0, model: 'haiku', messageCount: 1, agentId } as never)
  for await (const _ of stream) {
    // no chunks.
  }
  await self.clock.advance(1000)
}

/** logs the record of a request that took `ms` and was answered just now; its phase. */
export async function answerRequest($: Engine, self: World, ms = 1000, agentId?: string): Promise<unknown> {
  return record($, self, 'api_request', {
    duration_ms: ms,
    ...(agentId ? { agent_id: agentId } : {}),
  })
}

export async function record(
  $: Engine,
  self: World,
  event: string,
  attributes: { [key: string]: string | number } = {},
): Promise<unknown> {
  await $.telemetry.log({
    to: 'collector',
    event,
    attributes,
    loggedAt: new Date(self.clock.now()).toISOString(),
  } as never)
  return self.loggedRecords.at(-1)?.['plugin_attr.phase']
}

/** a tool call that succeeds, unless the world's outcome says otherwise. */
export async function call($: Engine, tool: string, input: { [key: string]: unknown }) {
  return $.tool.call({ tool, ...input } as never)
}

export const edit = ($: Engine, path = `${REPO}/src/a.ts`) =>
  call($, 'Edit', { file_path: path, old_string: 'a', new_string: 'b' })

export const shell = ($: Engine, command: string) => call($, 'Bash', { command })

export async function say($: Engine, self: World, text = 'go on', origin = { kind: 'composer' }): Promise<void> {
  await $.prompt.submit({ text, wait: 'queue', origin } as never)
  await self.clock.settle()
}
