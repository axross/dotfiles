// adds the phase of the work to each collector record and reports the skill
// files that are opened. the rules are core.mjs's; this file only watches and
// sends. nothing here may stop, delay or change what Claude Code does, so each
// part keeps its own errors.

import type { EngineInterface, Register } from 'claude-code'

import * as core from './core.mjs'
import type { Environment, Event, Phase, Question, Search, State } from './core.mjs'

const KEPT_MS = 14 * 24 * 60 * 60 * 1000
const ASK_TIMEOUT_MS = 3000
const SEND_TIMEOUT_MS = 2000
const GIT_TIMEOUT_MS = 1000
// the clocks of a record and of a request's start are read a moment apart.
const START_SLACK_MS = 25
const STEPS_KEPT = 8
const CALLS_KEPT = 200
const OPENED_KEPT = 1000
// bumped whenever what the state file holds changes its meaning.
const STATE_VERSION = 2

type Saved = State & { version: number; compactions: Record<string, number>; opened: string[] }
type Session = { id: string; saved: Saved }
type Machine = Environment & { stateDir: string; port: string | undefined }
/** the phase at one moment, and the question then open. */
type Noted = { phase: Phase; questionId?: number }
/** one model request: when it started, and what was noted then. */
type Step = Noted & { sentAt: number }
type Opened = {
  path: string
  cwd: string
  skillDir: string
  fields: Record<string, string | number>
  openedAt: number
}

// all of this may start over with a reload; the state file holds what must not.
let machine: Promise<Machine> | undefined
let session: { id: string; promise: Promise<Session> } | undefined
let writeQueue = Promise.resolve()
let sendQueue = Promise.resolve()
const steps = new Map<string, Step[]>()
/** what was noted when each tool call started, by its ID. */
const calls = new Map<string, Noted>()
const answers = new Map<number, Phase>()
/** Skill tool calls in flight, to know whose skill is being loaded. */
const loadingSkills: Array<{ skill: string; thread: string | undefined }> = []
/** skill files loaded before their subagent made its first request. */
const preloadedPaths: string[] = []
/** the slash command that a person just sent. */
let typedCommand: string | undefined
const outbox: Opened[] = []
const repositories = new Map<string, string>()

async function readMachine($: EngineInterface): Promise<Machine> {
  const info = await $.session.info()
  const isWindows = info.platform === 'windows'
  const home = (isWindows ? await $.env.get('USERPROFILE') : undefined) ?? (await $.env.get('HOME')) ?? ''
  const env = core.environment({
    home,
    isWindows,
    temporary: [await $.env.get('TMPDIR'), await $.env.get('TEMP')],
    claudeHome: await $.env.get('CLAUDE_CONFIG_DIR'),
    codexHome: await $.env.get('CODEX_HOME'),
  })
  const stateRoot = isWindows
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

function freshState(): Saved {
  return { ...core.initialState(), version: STATE_VERSION, compactions: {}, opened: [] }
}

function isRecord(value: unknown): boolean {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** a state file's text as the state it holds; it throws where it holds none. */
function restoreState(text: string): Saved {
  const parsed = JSON.parse(text) as Partial<Saved>
  const saved: Saved = { ...freshState(), ...parsed }
  const isWhole =
    parsed.version === STATE_VERSION &&
    core.PHASES.includes(saved.phase) &&
    isRecord(saved.threads) &&
    isRecord(saved.compactions) &&
    Array.isArray(saved.opened)
  if (!isWhole) throw new Error('unexpected state')
  // a question that an earlier process left open will never be answered.
  return saved.question ? core.step(saved, { type: 'merge_answer', id: saved.question.id, isMerged: null }) : saved
}

async function load($: EngineInterface, id: string): Promise<Session> {
  try {
    const { stateDir } = await onMachine($)
    return { id, saved: restoreState(await $.fs.read(`${stateDir}/${id}.json`)) }
  } catch {
    // no file yet, or one that cannot be used: a new session.
    return { id, saved: freshState() }
  }
}

/** the session in progress; `/clear` and a resume go on under another ID. */
async function current($: EngineInterface): Promise<Session> {
  const id = await $.session.id()
  if (!/^[A-Za-z0-9_-]+$/.test(id)) throw new Error('unexpected session id')
  if (session?.id !== id) {
    session = { id, promise: load($, id) }
    steps.clear()
    calls.clear()
    answers.clear()
  }
  return session.promise
}

/** writes one after another, so that an older state never lands last. */
async function save($: EngineInterface, active: Session): Promise<void> {
  const text = JSON.stringify(active.saved)
  const { stateDir } = await onMachine($)
  writeQueue = writeQueue.then(() => $.fs.write(`${stateDir}/${active.id}.json`, text)).catch(() => {})
  await writeQueue
}

async function apply($: EngineInterface, events: Event[]): Promise<void> {
  const active = await current($)
  const previous = active.saved
  const previousId = previous.question?.id
  active.saved = events.reduce((state, event) => core.step(state, event), previous)
  if (active.saved === previous) return
  const question = core.pendingQuestion(active.saved)
  // the session does not wait for gh.
  if (question && question.id !== previousId) await $.clock.after(0, () => void ask($, question))
  await save($, active)
}

async function isProgram($: EngineInterface, path: string): Promise<boolean> {
  try {
    return (await $.fs.stat(path)).kind === 'file'
  } catch {
    return false
  }
}

async function firstProgram($: EngineInterface, candidates: string[]): Promise<string | undefined> {
  for (const path of candidates) {
    if (await isProgram($, path)) return path
  }
  return undefined
}

/** how to look on PATH for a program that runs in `cwd`. */
async function searchFor($: EngineInterface, cwd: string): Promise<Search> {
  const { isWindows } = await onMachine($)
  // windows spells it `Path`, and the host may not fold the case.
  const searchPath = (await $.env.get('PATH')) ?? (await $.env.get('Path'))
  return { searchPath, workFolders: [cwd, await $.session.cwd()], isWindows }
}

// a program is only ever started by a full path: windows looks for a bare name
// in the working folder first, which is the session's repository.
async function findGit($: EngineInterface, cwd: string) {
  return firstProgram($, core.pathCandidates('git', await searchFor($, cwd)))
}

async function findGh($: EngineInterface, cwd: string) {
  const install = core.ghInstall(await onMachine($), await $.env.get('LOCALAPPDATA'))
  const found = await $.fs.list(install).catch(() => [])
  return firstProgram($, core.ghCandidates(install, found.map(entry => entry.name), await searchFor($, cwd)))
}

async function ask($: EngineInterface, question: Question): Promise<void> {
  let isMerged: boolean | null = null
  try {
    const cwd = question.pr.dir ?? (await $.session.cwd())
    const gh = await findGh($, cwd)
    const result = gh ? await $.process.run([gh, ...core.pullViewArgs(question.pr)], { cwd, timeoutMs: ASK_TIMEOUT_MS }) : undefined
    if (result?.exitCode === 0) isMerged = core.isMergedBefore(result.stdout, question.sentAt)
  } catch {
    // no gh, or no answer in time.
  }
  try {
    answers.set(question.id, isMerged ? 'delivery' : 'planning_research')
    await apply($, [{ type: 'merge_answer', id: question.id, isMerged }])
  } catch {
    // the state stays as it was.
  }
}

async function message($: EngineInterface): Promise<void> {
  await apply($, [{ type: 'message', occurredAt: await $.clock.now() }])
}

function note(saved: Saved, agentId: string | undefined): Noted {
  return { phase: core.phaseOf(saved, agentId), questionId: saved.question?.id }
}

/** one noted while GitHub was being asked takes the answer. */
function settledPhase(noted: Noted): Phase {
  if (noted.questionId !== undefined && noted.phase === 'delivery') return answers.get(noted.questionId) ?? noted.phase
  return noted.phase
}

/** notes the phase that a request is sent in; its record comes later. */
async function markSent($: EngineInterface, agentId: string | undefined): Promise<void> {
  const active = await current($)
  const thread = agentId ?? ''
  const step: Step = { sentAt: await $.clock.now(), ...note(active.saved, agentId) }
  steps.set(thread, [...(steps.get(thread) ?? []), step].slice(-STEPS_KEPT))
}

/**
 * notes the phase before a call has any effect. its records may be logged
 * before or after that effect, and take this phase either way.
 */
async function markCall($: EngineInterface, id: string, agentId: string | undefined): Promise<void> {
  const active = await current($)
  calls.set(id, note(active.saved, agentId))
  if (calls.size > CALLS_KEPT) calls.delete(calls.keys().next().value!)
}

async function noteStep($: EngineInterface, agentId: string | undefined): Promise<void> {
  // the session comes first: another one starts its steps over.
  await current($)
  const isFirst = !steps.has(agentId ?? '')
  await markSent($, agentId)
  // a preload belongs to the loop that is about to make its first request.
  if (isFirst) for (const path of preloadedPaths.splice(0)) await open($, path, agentId)
}

async function recordPhase(
  $: EngineInterface,
  record: { event: string; loggedAt: string; attributes: Readonly<Record<string, unknown>> },
): Promise<Phase> {
  const active = await current($)
  const agent = record.attributes.agent_id
  const thread = typeof agent === 'string' ? agent : undefined
  const id = record.attributes.tool_use_id
  const callNote = typeof id === 'string' ? calls.get(id) : undefined
  if (callNote) {
    // the result is the last record of a call.
    if (record.event === 'tool_result') calls.delete(id as string)
    return settledPhase(callNote)
  }
  const phase = core.phaseOf(active.saved, thread)
  if (record.event !== 'api_request') return phase
  // the request belongs to the phase it was sent in, though its own tool calls
  // may already have moved the state.
  const sentAt = Date.parse(record.loggedAt) - Number(record.attributes.duration_ms) + START_SLACK_MS
  const step = steps.get(thread ?? '')?.findLast(one => one.sentAt <= sentAt)
  return step ? settledPhase(step) : phase
}

/** queues a `skill_file` record where `path` is one, once per thread and compaction. */
async function open($: EngineInterface, path: string, thread: string | undefined): Promise<void> {
  const env = await onMachine($)
  const file = core.normalizePath(path, env.isWindows)
  const skill = await core.classifySkillFile(file, { env, exists: one => exists($, one) })
  if (!skill) return
  const active = await current($)
  const stat = await $.fs.stat(file, { resolve: true })
  const compactions = active.saved.compactions[thread ?? ''] ?? 0
  const key = core.skillKey({
    session: active.id,
    thread: thread ?? '',
    file: stat.realPath ?? file,
    compactions,
  })
  if (active.saved.opened.includes(key)) return
  active.saved = { ...active.saved, opened: [...active.saved.opened, key].slice(-OPENED_KEPT) }
  const openedAt = await $.clock.now()
  outbox.push({
    path: file,
    cwd: await $.session.cwd(),
    skillDir: skill.skillDir,
    openedAt,
    fields: {
      agent: 'claude-code',
      event_id: key,
      request_at: new Date(openedAt).toISOString(),
      session_id: active.id,
      thread_id: thread ?? active.id,
      phase: core.phaseOf(active.saved, thread),
      skill_name: skill.skillName,
      file_kind: skill.fileKind,
      file_name: skill.fileName,
      file_bytes: stat.size,
      compaction_count: compactions,
    },
  })
  await $.clock.after(0, () => void flush($))
  await save($, active)
}

async function folder($: EngineInterface, dir: string): Promise<core.FolderEntry[]> {
  const entries = await $.fs.list(dir)
  return Promise.all(
    entries.map(async entry => {
      // a link is what it leads to.
      const target = entry.isLink ? await $.fs.stat(`${dir}/${entry.name}`).catch(() => entry) : entry
      return { name: entry.name, kind: target.kind === 'dir' ? ('dir' as const) : ('file' as const), size: target.size }
    }),
  )
}

async function repository($: EngineInterface, cwd: string): Promise<string> {
  const known = repositories.get(cwd)
  if (known !== undefined) return known
  let name = ''
  try {
    const git = await findGit($, cwd)
    if (!git) return ''
    const result = await $.process.run([git, 'remote', 'get-url', 'origin'], { cwd, timeoutMs: GIT_TIMEOUT_MS })
    if (result.exitCode === 0) name = core.repositoryName(result.stdout)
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
        body: JSON.stringify(core.logRequest('agent_usage.skill_file', fields, next.openedAt)),
        timeoutMs: SEND_TIMEOUT_MS,
      })
    } catch {
      // no Alloy, or a skill that moved meanwhile.
    }
  }
}

/** one sender at a time, so that the session's end can wait for it. */
function flush($: EngineInterface): Promise<void> {
  sendQueue = sendQueue.then(() => drain($)).catch(() => {})
  return sendQueue
}

async function removeOld($: EngineInterface): Promise<void> {
  try {
    const { stateDir } = await onMachine($)
    const keptSinceAt = (await $.clock.now()) - KEPT_MS
    for (const entry of await $.fs.list(stateDir)) {
      if (entry.kind === 'file' && entry.name.endsWith('.json') && entry.mtimeMs < keptSinceAt) {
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
  const isOk = !answer.isError && !isStopped && result.backgroundTaskId === undefined
  const hasRun = !isStopped && (!answer.isError || /^(?:Error: )?Exit code \d+/.test(answer.text ?? ''))
  const printed = [result.stdout, result.stderr].filter(part => typeof part === 'string' && part !== '')
  const output = printed.length > 0 ? printed.join('\n') : (answer.text ?? '')
  const env = await onMachine($)
  const events = await core.claudeToolEvents(
    { tool: call.tool, input: call, isOk, hasRun, output, agentId: call.agentId },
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
      for (const path of preloadedPaths.splice(0)) await open($, path, undefined)
      await flush($)
      await writeQueue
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
    if (skill) loadingSkills.push(skill)
    let answer
    try {
      answer = await next(e)
    } finally {
      if (skill) loadingSkills.splice(loadingSkills.indexOf(skill), 1)
    }
    try {
      if (cwd !== undefined) await observe($, call, answer, cwd)
    } catch {
      // the call's result goes on as it is.
    }
    return answer
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const result = await next(e)
    try {
      if (result.deny === undefined && result.agentId !== undefined) {
        await apply($, [{ type: 'subagent_task', thread: result.agentId, agentType: e.subagentType }])
      }
    } catch {
      // the agent runs all the same.
    }
    return result
  }).catch(($, e, next) => next(e))

  on('prompt.submit', async ($, e, next) => {
    try {
      typedCommand = undefined
      if (core.isPersonMessage({ text: e.text, origin: e.origin, isMeta: e.isMeta })) {
        // a command reaches the model only where it renders a prompt.
        if (e.command) typedCommand = e.command.name
        else await message($)
      }
    } catch {
      // the prompt goes on.
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('skill.prompt', async ($, e, next) => {
    try {
      const call = loadingSkills.find(one => isSameSkill(one.skill, e.skill))
      if (typedCommand !== undefined && isSameSkill(typedCommand, e.skill)) {
        typedCommand = undefined
        await message($)
        if (e.path) await open($, e.path, undefined)
      } else if (e.path) {
        if (call) await open($, e.path, call.thread)
        // a subagent's preload names no thread; its first request follows.
        else preloadedPaths.push(e.path)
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
    const result = await next(e)
    try {
      // `precompute` only prepares a summary.
      if (e.trigger !== 'precompute' && result.skip === undefined) {
        const active = await current($)
        const thread = e.agentId ?? ''
        const compactions = { ...active.saved.compactions, [thread]: (active.saved.compactions[thread] ?? 0) + 1 }
        active.saved = { ...active.saved, compactions }
        await save($, active)
      }
    } catch {
      // the compaction stands.
    }
    return result
  }).catch(($, e, next) => next(e))
}
