// adds the phase of the work to each collector record and reports the skill
// files that are opened. the rules are core.mjs's; this file only watches and
// sends. nothing here may stop, delay or change what Claude Code does, so each
// part keeps its own errors.

import type { EngineInterface, Register } from 'claude-code'

import * as core from './core.mjs'
import type { Environment, Event, Phase, Question, State } from './core.mjs'

const KEPT_MS = 14 * 24 * 60 * 60 * 1000
const ASK_TIMEOUT_MS = 3000
const SEND_TIMEOUT_MS = 2000
const GIT_TIMEOUT_MS = 1000
// the clocks of a record and of a request's start are read a moment apart.
const START_SLACK_MS = 25
const STEPS_KEPT = 8
const CALLS_KEPT = 200
const OPENED_KEPT = 1000

type Saved = State & { compactions: Record<string, number>; opened: string[] }
type Session = { id: string; saved: Saved }
type Machine = Environment & { stateDir: string; port: string | undefined }
/** the phase at one moment, and the question then open. */
type Noted = { phase: Phase; ask?: number }
/** one model request: when it started, and what was noted then. */
type Step = Noted & { at: number }
type Opened = {
  path: string
  cwd: string
  skillDir: string
  fields: Record<string, string | number>
  at: number
}

// all of this may start over with a reload; the state file holds what must not.
let machine: Promise<Machine> | undefined
let session: { id: string; loaded: Promise<Session> } | undefined
let written = Promise.resolve()
let sending = Promise.resolve()
const steps = new Map<string, Step[]>()
/** what was noted when each tool call started, by its ID. */
const calls = new Map<string, Noted>()
const answers = new Map<number, Phase>()
/** Skill tool calls in flight, to know whose skill is being loaded. */
const loading: Array<{ skill: string; thread: string | undefined }> = []
/** skill files loaded before their subagent made its first request. */
const preloaded: string[] = []
/** the slash command that a person just sent. */
let typed: string | undefined
const outbox: Opened[] = []
const repositories = new Map<string, string>()

async function readMachine($: EngineInterface): Promise<Machine> {
  const info = await $.session.info()
  const windows = info.platform === 'windows'
  const home = (windows ? await $.env.get('USERPROFILE') : undefined) ?? (await $.env.get('HOME')) ?? ''
  const env = core.environment({
    home,
    windows,
    temporary: [await $.env.get('TMPDIR'), await $.env.get('TEMP')],
    claudeHome: await $.env.get('CLAUDE_CONFIG_DIR'),
    codexHome: await $.env.get('CODEX_HOME'),
  })
  const stateRoot = windows
    ? ((await $.env.get('LOCALAPPDATA')) ?? `${env.home}/AppData/Local`)
    : (await $.env.get('XDG_STATE_HOME')) || `${env.home}/.local/state`
  return { ...env, stateDir: `${stateRoot}/agent-usage/claude-code`, port: await $.env.get('AGENT_USAGE_PORT') }
}

function onMachine($: EngineInterface): Promise<Machine> {
  // a failed read is tried again the next time.
  machine ??= readMachine($).catch(error => {
    machine = undefined
    throw error
  })
  return machine
}

async function exists($: EngineInterface, path: string): Promise<boolean> {
  try {
    return await $.fs.exists(path)
  } catch {
    return false
  }
}

function fresh(): Saved {
  return { ...core.initialState(), compactions: {}, opened: [] }
}

function isRecord(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** a state file's text as the state it holds; it throws where it holds none. */
function restored(text: string): Saved {
  const saved: Saved = { ...fresh(), ...(JSON.parse(text) as Partial<Saved>) }
  const isWhole =
    core.PHASES.includes(saved.phase) &&
    isRecord(saved.threads) &&
    isRecord(saved.compactions) &&
    Array.isArray(saved.opened)
  if (!isWhole) throw new Error('unexpected state')
  // a question that an earlier process left open will never be answered.
  return saved.asking ? core.step(saved, { type: 'merge_answer', id: saved.asking.id, merged: null }) : saved
}

async function load($: EngineInterface, id: string): Promise<Session> {
  try {
    const { stateDir } = await onMachine($)
    return { id, saved: restored(await $.fs.read(`${stateDir}/${id}.json`)) }
  } catch {
    // no file yet, or one that cannot be used: a new session.
    return { id, saved: fresh() }
  }
}

/** the session in progress; `/clear` and a resume go on under another ID. */
async function current($: EngineInterface): Promise<Session> {
  const id = await $.session.id()
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('unexpected session id')
  if (session?.id !== id) {
    session = { id, loaded: load($, id) }
    steps.clear()
    calls.clear()
    answers.clear()
  }
  return session.loaded
}

/** writes one after another, so that an older state never lands last. */
async function save($: EngineInterface, now: Session): Promise<void> {
  const text = JSON.stringify(now.saved)
  const { stateDir } = await onMachine($)
  written = written.then(() => $.fs.write(`${stateDir}/${now.id}.json`, text)).catch(() => {})
  await written
}

/** applies the events in order, and asks GitHub where the rules need it. */
async function apply($: EngineInterface, events: Event[]): Promise<void> {
  const now = await current($)
  const before = now.saved
  const asked = before.asking?.id
  now.saved = events.reduce((state, event) => core.step(state, event), before)
  if (now.saved === before) return
  const question = core.pendingQuestion(now.saved)
  // the session does not wait for gh.
  if (question && question.id !== asked) await $.clock.after(0, () => void ask($, question))
  await save($, now)
}

/** mise's gh by its full path, as the issue job finds it, else the one on PATH. */
async function findGh($: EngineInterface): Promise<string> {
  const { home, windows } = await onMachine($)
  const data = windows ? (await $.env.get('LOCALAPPDATA')) || `${home}/AppData/Local` : `${home}/.local/share`
  const install = `${data}/mise/installs/gh/latest`
  const found = await $.fs.list(install).catch(() => [])
  // macOS's release archive keeps a folder of its own inside the install.
  for (const folder of ['', ...found.map(entry => `${entry.name}/`)]) {
    const path = `${install}/${folder}bin/gh${windows ? '.exe' : ''}`
    if (await exists($, path)) return path
  }
  return 'gh'
}

async function ask($: EngineInterface, question: Question): Promise<void> {
  let merged: boolean | null = null
  try {
    const cwd = question.pr.dir ?? (await $.session.cwd())
    const [, ...args] = core.pullArgv(question.pr)
    const ran = await $.process.run([await findGh($), ...args], { cwd, timeoutMs: ASK_TIMEOUT_MS })
    if (ran.exitCode === 0) merged = core.mergedBefore(ran.stdout, question.at)
  } catch {
    // no gh, or no answer in time.
  }
  try {
    answers.set(question.id, merged ? 'delivery' : 'planning_research')
    await apply($, [{ type: 'merge_answer', id: question.id, merged }])
  } catch {
    // the state stays as it was.
  }
}

async function message($: EngineInterface): Promise<void> {
  await apply($, [{ type: 'message', at: await $.clock.now() }])
}

function note(saved: Saved, agentId: string | undefined): Noted {
  return { phase: core.phaseOf(saved, agentId), ask: saved.asking?.id }
}

/** one noted while GitHub was being asked takes the answer. */
function settled(noted: Noted): Phase {
  if (noted.ask !== undefined && noted.phase === 'delivery') return answers.get(noted.ask) ?? noted.phase
  return noted.phase
}

/** notes the phase that a request is sent in; its record comes later. */
async function markSent($: EngineInterface, agentId: string | undefined): Promise<void> {
  const now = await current($)
  const thread = agentId ?? ''
  const step: Step = { at: await $.clock.now(), ...note(now.saved, agentId) }
  steps.set(thread, [...(steps.get(thread) ?? []), step].slice(-STEPS_KEPT))
}

/**
 * notes the phase before a call has any effect. its records may be logged
 * before or after that effect, and take this phase either way.
 */
async function markCall($: EngineInterface, id: string, agentId: string | undefined): Promise<void> {
  const now = await current($)
  calls.set(id, note(now.saved, agentId))
  if (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value!)
}

async function noteStep($: EngineInterface, agentId: string | undefined): Promise<void> {
  // the session comes first: another one starts its steps over.
  await current($)
  const isFirst = !steps.has(agentId ?? '')
  await markSent($, agentId)
  // a preload belongs to the loop that is about to make its first request.
  if (isFirst) for (const path of preloaded.splice(0)) await open($, path, agentId)
}

/** the phase for one collector record. */
async function recordPhase(
  $: EngineInterface,
  record: { event: string; loggedAt: string; attributes: Readonly<Record<string, unknown>> },
): Promise<Phase> {
  const now = await current($)
  const agent = record.attributes.agent_id
  const thread = typeof agent === 'string' ? agent : undefined
  const id = record.attributes.tool_use_id
  const called = typeof id === 'string' ? calls.get(id) : undefined
  if (called) {
    // the result is the last record of a call.
    if (record.event === 'tool_result') calls.delete(id as string)
    return settled(called)
  }
  const phase = core.phaseOf(now.saved, thread)
  if (record.event !== 'api_request') return phase
  // the request belongs to the phase it was sent in, though its own tool calls
  // may already have moved the state.
  const sentAt = Date.parse(record.loggedAt) - Number(record.attributes.duration_ms) + START_SLACK_MS
  const step = steps.get(thread ?? '')?.findLast(one => one.at <= sentAt)
  return step ? settled(step) : phase
}

/** queues a `skill_file` record where `path` is one, once per thread and compaction. */
async function open($: EngineInterface, path: string, thread: string | undefined): Promise<void> {
  const env = await onMachine($)
  const file = core.normalizePath(path, env.windows)
  const skill = await core.classifySkillFile(file, { env, exists: at => exists($, at) })
  if (!skill) return
  const now = await current($)
  const resolved = await $.fs.stat(file, { resolve: true })
  const compactions = now.saved.compactions[thread ?? ''] ?? 0
  const key = core.skillKey({
    session: now.id,
    thread: thread ?? '',
    file: resolved.realPath ?? file,
    compactions,
  })
  if (now.saved.opened.includes(key)) return
  now.saved = { ...now.saved, opened: [...now.saved.opened, key].slice(-OPENED_KEPT) }
  const at = await $.clock.now()
  outbox.push({
    path: file,
    cwd: await $.session.cwd(),
    skillDir: skill.skillDir,
    at,
    fields: {
      agent: 'claude-code',
      event_id: key,
      request_at: new Date(at).toISOString(),
      session_id: now.id,
      thread_id: thread ?? now.id,
      phase: core.phaseOf(now.saved, thread),
      skill_name: skill.skillName,
      file_kind: skill.fileKind,
      file_name: skill.fileName,
      file_bytes: resolved.size,
      compaction_count: compactions,
    },
  })
  await $.clock.after(0, () => void flush($))
  await save($, now)
}

async function folder($: EngineInterface, dir: string): Promise<core.FolderEntry[]> {
  const entries = await $.fs.list(dir)
  return Promise.all(
    entries.map(async entry => {
      // a link is what it leads to.
      const found = entry.isLink ? await $.fs.stat(`${dir}/${entry.name}`).catch(() => entry) : entry
      return { name: entry.name, kind: found.kind === 'dir' ? ('dir' as const) : ('file' as const), size: found.size }
    }),
  )
}

async function repository($: EngineInterface, cwd: string): Promise<string> {
  const known = repositories.get(cwd)
  if (known !== undefined) return known
  let name = ''
  try {
    const ran = await $.process.run(['git', 'remote', 'get-url', 'origin'], { cwd, timeoutMs: GIT_TIMEOUT_MS })
    if (ran.exitCode === 0) name = core.repositoryName(ran.stdout)
  } catch {
    return ''
  }
  repositories.set(cwd, name)
  return name
}

/** sends what waits. a record that Alloy does not take is lost. */
async function drain($: EngineInterface): Promise<void> {
  for (let next = outbox.shift(); next; next = outbox.shift()) {
    try {
      const fields: Record<string, string | number> = { ...next.fields, repository: await repository($, next.cwd) }
      if (fields.file_kind === 'body') {
        const totals = await core.referenceTotals(next.skillDir, { list: dir => folder($, dir) })
        fields.reference_count = totals.count
        fields.reference_bytes = totals.bytes
      }
      const { port } = await onMachine($)
      await $.http.fetch(core.logsUrl(port), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(core.logRequest('agent_usage.skill_file', fields, next.at)),
        timeoutMs: SEND_TIMEOUT_MS,
      })
    } catch {
      // no Alloy, or a skill that moved meanwhile.
    }
  }
}

/** one sender at a time, so that the session's end can wait for it. */
function flush($: EngineInterface): Promise<void> {
  sending = sending.then(() => drain($)).catch(() => {})
  return sending
}

async function removeOld($: EngineInterface): Promise<void> {
  try {
    const { stateDir } = await onMachine($)
    const before = (await $.clock.now()) - KEPT_MS
    for (const entry of await $.fs.list(stateDir)) {
      if (entry.kind === 'file' && entry.name.endsWith('.json') && entry.mtimeMs < before) {
        await $.fs.remove(`${stateDir}/${entry.name}`).catch(() => {})
      }
    }
  } catch {
    // no folder yet.
  }
}

/** a plugin's skill may be named with or without its plugin. */
function isSameSkill(one: string, other: string): boolean {
  return one === other || one.endsWith(`:${other}`) || other.endsWith(`:${one}`)
}

/** where a call runs: a subagent may work in a folder of its own. */
async function folderOf($: EngineInterface, agentId: string | undefined): Promise<string> {
  if (agentId !== undefined) {
    const agents = await $.agent.list().catch(() => [])
    const found = agents.find(agent => agent.id === agentId)
    if (found?.cwd) return found.cwd
  }
  return $.session.cwd()
}

type Answer = { deny?: string; isError?: boolean; result?: unknown; text?: string }

/** what a finished tool call means for the phase and the skills. */
async function observe(
  $: EngineInterface,
  call: { tool: string; agentId?: string },
  answer: Answer,
  cwd: string,
): Promise<void> {
  if (answer.deny !== undefined) return
  const result = (answer.result ?? {}) as {
    stdout?: unknown
    stderr?: unknown
    interrupted?: unknown
    backgroundTaskId?: unknown
  }
  const isStopped = result.interrupted === true
  // a command in the background has not succeeded yet.
  const ok = !answer.isError && !isStopped && result.backgroundTaskId === undefined
  const ran = !isStopped && (!answer.isError || /^(?:Error: )?Exit code \d+/.test(answer.text ?? ''))
  const printed = [result.stdout, result.stderr].filter(part => typeof part === 'string' && part !== '')
  const output = printed.length > 0 ? printed.join('\n') : (answer.text ?? '')
  const env = await onMachine($)
  const events = await core.claudeToolEvents(
    { tool: call.tool, input: call, ok, ran, output, agentId: call.agentId },
    { cwd, env, exists: path => exists($, path) },
  )
  // in order: a file opened before a change belongs to the phase before it.
  for (const event of events) {
    if (event.type === 'skill_open') await open($, event.path ?? '', event.thread)
    else await apply($, [event])
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    try {
      await $.clock.after(0, () => void removeOld($))
    } catch {
      // nothing to clean.
    }
    return next(e)
  })

  on('session.end', async ($, e, next) => {
    try {
      // a preload that no request followed belongs to the main conversation.
      for (const path of preloaded.splice(0)) await open($, path, undefined)
      await flush($)
      await written
    } catch {
      // the session ends all the same.
    }
    return next(e)
  })

  on('telemetry.log', { to: 'collector' }, async ($, e, next) => {
    let phase: Phase | undefined
    try {
      phase = await recordPhase($, e)
    } catch {
      phase = undefined
    }
    return next(phase ? { ...e, attributes: { ...e.attributes, 'plugin_attr.phase': phase } } : e)
  }).catch(($, e, next) => next(e))

  on('turn.step', async function* ($, e, next) {
    try {
      await noteStep($, e.agentId)
    } catch {
      // the record takes the phase of when it is logged.
    }
    return yield* next(e)
  })

  on('tool.call', async ($, e, next) => {
    const call = e as unknown as { tool: string; tool_use_id?: string; agentId?: string; skill?: string }
    try {
      if (call.tool_use_id) await markCall($, call.tool_use_id, call.agentId)
    } catch {
      // its records take the phase of when they are logged.
    }
    let cwd: string | undefined
    try {
      // read first: a `cd` in the command moves it.
      cwd = await folderOf($, call.agentId)
    } catch {
      cwd = undefined
    }
    const skill = call.tool === 'Skill' ? { skill: String(call.skill), thread: call.agentId } : undefined
    if (skill) loading.push(skill)
    let answer
    try {
      answer = await next(e)
    } finally {
      if (skill) loading.splice(loading.indexOf(skill), 1)
    }
    try {
      if (cwd !== undefined) await observe($, call, answer, cwd)
    } catch {
      // the call's result goes on as it is.
    }
    return answer
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const spawned = await next(e)
    try {
      if (spawned.deny === undefined && spawned.agentId !== undefined) {
        await apply($, [{ type: 'subagent_task', thread: spawned.agentId, agentType: e.subagentType }])
      }
    } catch {
      // the agent runs all the same.
    }
    return spawned
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    try {
      typed = undefined
      if (core.isPersonMessage({ text: e.text, origin: e.origin, isMeta: e.isMeta })) {
        // a command reaches the model only where it renders a prompt.
        if (e.command) typed = e.command.name
        else await message($)
      }
    } catch {
      // the prompt goes on.
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('skill.prompt', async ($, e, next) => {
    try {
      const call = loading.find(one => isSameSkill(one.skill, e.skill))
      if (typed !== undefined && isSameSkill(typed, e.skill)) {
        typed = undefined
        await message($)
        if (e.path) await open($, e.path, undefined)
      } else if (e.path) {
        if (call) await open($, e.path, call.thread)
        // a subagent's preload names no thread; its first request follows.
        else preloaded.push(e.path)
      }
    } catch {
      // the skill loads all the same.
    }
    return next(e)
  })

  on('session.compact', async ($, e, next) => {
    try {
      // the summary is a request of its own, with no step.
      await markSent($, e.agentId)
    } catch {
      // its record takes the phase of when it is logged.
    }
    const compacted = await next(e)
    try {
      // `precompute` only prepares a summary.
      if (e.trigger !== 'precompute' && compacted.skip === undefined) {
        const now = await current($)
        const thread = e.agentId ?? ''
        const compactions = { ...now.saved.compactions, [thread]: (now.saved.compactions[thread] ?? 0) + 1 }
        now.saved = { ...now.saved, compactions }
        await save($, now)
      }
    } catch {
      // the compaction stands.
    }
    return compacted
  }).catch(($, e, next) => next(e))
}
