// Codex usage hook: reads what a session's logs gained since the last run and
// sends the local Alloy one record per model request, compaction and opened
// skill file. Codex runs it on Stop, SubagentStop and SessionStart without
// waiting, and on Interrupt and SessionEnd within three seconds.
// docs/agent-usage-telemetry.md owns what it sends.
//
// a hook must not disturb the session: it prints nothing and always exits 0.

import { execFile } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'

import * as core from './agent-usage-core.mjs'

// USD per million tokens at the API list prices of 2026-12-23,
// https://developers.openai.com/api/docs/pricing, in the order input, cached
// input, cache write, output. a request with more than LONG_CONTEXT_TOKENS input
// tokens takes the long price. a model that is not listed gets no cost.
const LONG_CONTEXT_TOKENS = 272_000
const SOL = { short: [2, 0.1, 2.5, 10], long: [4, 0.2, 5, 15] }
const PRICES = {
  'gpt-6.3-astra': { short: [8, 0.4, 10, 40], long: [16, 0.8, 20, 60] },
  'gpt-6.1-sol': SOL,
  'gpt-6.2-sol': SOL,
}

const MINUTE = 60_000
const DAY = 24 * 60 * MINUTE
// Grafana promises to keep a record up to about an hour late.
const STAMP_AGE_LIMIT_MS = 45 * MINUTE
const SEND_AGE_LIMIT_MS = 55 * MINUTE
const HISTORY_MS = 2 * DAY
const KEPT_MS = 14 * DAY
// Codex gives Interrupt and SessionEnd three seconds; the hook takes two.
const SYNC_BUDGET_MS = 1900
const ASYNC_BUDGET_MS = 2 * MINUTE
// what reading and gh must leave of the budget for git and for sending, and
// what git must leave for sending.
const READ_RESERVE_MS = 700
const SEND_RESERVE_MS = 400
const LOCK_WAIT_MS = 500
// a live hook is never this old, so an older lock's process ID was reused.
const LOCK_LIMIT_MS = 15 * MINUTE
const SEND_TIMEOUT_MS = 2000
const GIT_TIMEOUT_MS = 1000
const ASK_TIMEOUT_MS = 3000
const BATCH_SIZE = 200
const OPENED_KEPT = 1000
// an empty lock, and the guard of one being removed, are held for an instant.
const BRIEF_LOCK_LIMIT_MS = 10_000
const LOCK_POLL_MS = 25
const NEWLINE = 10
const CHUNK_BYTES = 1 << 20
// enough for most first lines, which are all that is read of an unknown log.
const FIRST_LINE_CHUNK_BYTES = 1 << 16
const TOKENS_PER_PRICE = 1_000_000
const COST_DECIMALS = 9
// bumped whenever what a session's state file holds changes its meaning.
const STATE_VERSION = 2
// 2001 in milliseconds: a smaller number is a time that was cut off.
const EARLIEST_AT = 1_000_000_000_000

const EVENTS = ['SessionStart', 'Stop', 'SubagentStop', 'Interrupt', 'SessionEnd']
const WAITED_EVENTS = ['Interrupt', 'SessionEnd']

function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

function readJson(file) {
  try {
    return JSON.parse(readText(file))
  } catch {
    return null
  }
}

/** whole or not at all: a stopped run never leaves half a file. */
function writeJson(file, value) {
  const temporary = `${file}.${process.pid}.tmp`
  fs.writeFileSync(temporary, JSON.stringify(value), { mode: 0o600 })
  fs.renameSync(temporary, file)
}

function remove(file) {
  try {
    fs.unlinkSync(file)
  } catch {
    // already gone.
  }
}

function list(dir) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
  } catch {
    return []
  }
}

function ageMs(file) {
  try {
    return Date.now() - fs.statSync(file).mtimeMs
  } catch {
    return 0
  }
}

const heldLocks = new Set()

function isAlive(pid) {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return error.code !== 'ESRCH'
  }
}

/** a lock whose process is gone is void at once. */
function isStale(file) {
  const pid = Number(readText(file))
  if (!(pid > 0)) return ageMs(file) > BRIEF_LOCK_LIMIT_MS
  return ageMs(file) > LOCK_LIMIT_MS || !isAlive(pid)
}

function create(file) {
  try {
    fs.writeFileSync(file, String(process.pid), { flag: 'wx', mode: 0o600 })
    return true
  } catch {
    return false
  }
}

/** one remover at a time, so that none removes the lock that replaced it. */
function breakStale(file) {
  const guard = `${file}.break`
  if (!create(guard)) {
    if (ageMs(guard) > BRIEF_LOCK_LIMIT_MS) remove(guard)
    return false
  }
  if (isStale(file)) remove(file)
  remove(guard)
  return true
}

async function lock(file, waitMs) {
  const expiredAt = Date.now() + waitMs
  for (;;) {
    if (create(file)) {
      heldLocks.add(file)
      return true
    }
    if (isStale(file) && breakStale(file)) continue
    if (Date.now() >= expiredAt) return false
    await new Promise(resolve => setTimeout(resolve, LOCK_POLL_MS))
  }
}

function unlock(file) {
  if (heldLocks.delete(file) && readText(file) === String(process.pid)) remove(file)
}

process.on('exit', () => [...heldLocks].forEach(unlock))

/** the time that a UUIDv7, such as a session or turn ID, was made at. */
function uuidCreatedAt(id) {
  const match = /^([0-9a-f]{8})-([0-9a-f]{4})-7/i.exec(id ?? '')
  return match ? Number.parseInt(match[1] + match[2], 16) : null
}

function setup(event) {
  const isWindows = process.platform === 'win32'
  const home = os.homedir()
  const env = core.environment({
    home,
    isWindows,
    temporary: [process.env.TMPDIR, process.env.TEMP],
    claudeHome: process.env.CLAUDE_CONFIG_DIR,
    codexHome: process.env.CODEX_HOME,
  })
  const stateRoot = isWindows
    ? process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local')
    : process.env.XDG_STATE_HOME || path.join(home, '.local', 'state')
  const startedAt = Math.round(Date.now() - process.uptime() * 1000)
  return {
    env,
    startedAt,
    // when the run's budget is spent.
    expiredAt: startedAt + (WAITED_EVENTS.includes(event) ? SYNC_BUDGET_MS : ASYNC_BUDGET_MS),
    codexHome: process.env.CODEX_HOME || path.join(home, '.codex'),
    stateDir: path.join(stateRoot, 'agent-usage', 'codex'),
    repositories: new Map(),
  }
}

/** when the hook first ran: usage from before it is never sent. */
function installedAt(ctx, turnId) {
  const file = path.join(ctx.stateDir, 'installed')
  const notedAt = Number(readText(file))
  if (notedAt >= EARLIEST_AT && notedAt <= Date.now()) return notedAt
  // the first run's own turn counts. a file without a usable time is replaced,
  // or no usage would ever count as new.
  const firstRunAt = uuidCreatedAt(turnId) ?? ctx.startedAt
  writeJson(file, firstRunAt)
  return firstRunAt
}

/**
 * a program's output, or null where it fails or does not answer in time: within
 * `timeoutMs`, and early enough to leave `reserveMs` of the run's budget.
 */
function run(ctx, [program, ...args], { cwd, timeoutMs, reserveMs }) {
  const limitMs = Math.min(timeoutMs, ctx.expiredAt - reserveMs - Date.now())
  if (!program || limitMs <= 0) return null
  return new Promise(resolve => {
    const options = { cwd, windowsHide: true, env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' } }
    let timer
    const finish = stdout => {
      clearTimeout(timer)
      resolve(stdout)
    }
    try {
      const child = execFile(program, args, options, (error, stdout) => finish(error ? null : stdout))
      // not execFile's own timeout, which still waits for a program's child that
      // holds the pipes open.
      timer = setTimeout(() => {
        child.kill('SIGKILL')
        child.stdout?.destroy()
        child.stderr?.destroy()
        finish(null)
      }, limitMs)
    } catch {
      finish(null)
    }
  })
}

function isProgram(file) {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

function workingFolder() {
  try {
    return process.cwd()
  } catch {
    return undefined
  }
}

/** how to look on PATH for a program that runs in `cwd`. */
function searchFor(cwd, { isWindows }) {
  return { searchPath: process.env.PATH, workFolders: [cwd, workingFolder()], isWindows }
}

// a program is only ever started by a full path: windows looks for a bare name
// in the working folder first, which is the session's repository.
function findGit(env, cwd) {
  return core.pathCandidates('git', searchFor(cwd, env)).find(isProgram)
}

function findGh(env, cwd) {
  const install = core.ghInstall(env, process.env.LOCALAPPDATA)
  return core.ghCandidates(install, list(install).map(entry => entry.name), searchFor(cwd, env)).find(isProgram)
}

async function repository(ctx, cwd) {
  if (!cwd) return ''
  if (!ctx.repositories.has(cwd)) {
    const remote = await run(ctx, [findGit(ctx.env, cwd), '-C', cwd, 'remote', 'get-url', 'origin'], { timeoutMs: GIT_TIMEOUT_MS, reserveMs: SEND_RESERVE_MS })
    ctx.repositories.set(cwd, remote === null ? '' : core.repositoryName(remote))
  }
  return ctx.repositories.get(cwd)
}

const LOG_NAME = /^rollout-.*\.jsonl$/

function statOf(file) {
  try {
    return fs.statSync(file)
  } catch {
    // moved meanwhile.
    return null
  }
}

/**
 * the session logs under day folders that may hold one written since
 * `writtenSinceAt`. no sizes: the list may be older than the lock under which a
 * log is read.
 */
function listLogs(ctx, writtenSinceAt, namedPaths = []) {
  const found = new Map()
  const add = file => {
    const name = path.basename(file)
    if (found.has(name) || !LOG_NAME.test(name)) return
    found.set(name, { name, file })
  }
  namedPaths.filter(Boolean).forEach(add)
  const sessions = path.join(ctx.codexHome, 'sessions')
  for (const year of list(sessions)) {
    for (const month of list(path.join(sessions, year.name))) {
      for (const day of list(path.join(sessions, year.name, month.name))) {
        // the folders are named in local time.
        if (Date.UTC(year.name, month.name - 1, day.name) + 2 * DAY < writtenSinceAt) continue
        const dir = path.join(sessions, year.name, month.name, day.name)
        for (const entry of list(dir)) add(path.join(dir, entry.name))
      }
    }
  }
  // a session that was archived while open ends from there.
  const archived = path.join(ctx.codexHome, 'archived_sessions')
  for (const entry of list(archived)) add(path.join(archived, entry.name))
  return [...found.values()]
}

/** the complete lines from byte `from`, each with the offset after it. */
function* completeLines(file, from, step = CHUNK_BYTES) {
  const handle = fs.openSync(file, 'r')
  try {
    const chunk = Buffer.alloc(step)
    let rest = Buffer.alloc(0)
    let offset = from
    let at = from
    for (;;) {
      const count = fs.readSync(handle, chunk, 0, chunk.length, at)
      if (count === 0) return
      at += count
      const data = Buffer.concat([rest, chunk.subarray(0, count)])
      let start = 0
      for (let end = data.indexOf(NEWLINE); end >= 0; end = data.indexOf(NEWLINE, start)) {
        offset += end + 1 - start
        yield [data.toString('utf8', start, end), offset]
        start = end + 1
      }
      // a partly written last line waits for the next run.
      rest = data.subarray(start)
    }
  } finally {
    fs.closeSync(handle)
  }
}

/** a log's thread, from its first line alone. */
function firstEntry(file) {
  try {
    for (const [line] of completeLines(file, 0, FIRST_LINE_CHUNK_BYTES)) {
      const entry = JSON.parse(line)
      return entry.type === 'session_meta' ? core.codexThreadMeta(entry.payload) : null
    }
  } catch {
    // not a session log that the hook understands.
  }
  return null
}

/** whether a line ends right before byte `offset`, as one did where reading stopped. */
function isLineEnd(file, offset) {
  const byte = Buffer.alloc(1)
  const handle = fs.openSync(file, 'r')
  try {
    fs.readSync(handle, byte, 0, 1, offset - 1)
  } finally {
    fs.closeSync(handle)
  }
  return byte[0] === NEWLINE
}

function isRewritten(file, size, log) {
  return log.offset > 0 && (size < log.offset || !isLineEnd(file, log.offset))
}

/** the session's logs that have grown, with the main thread's first. */
function discover(state, sessionId, listing) {
  // an unknown log can be of this session only if it was written since the
  // last run, or since the session began.
  const writtenSinceAt = Math.max(uuidCreatedAt(sessionId) ?? 0, state.scannedAt ?? 0) - MINUTE
  const grown = []
  for (const { name, file } of listing) {
    const stat = statOf(file)
    if (!stat) continue
    let log = state.logs[name]
    if (!log) {
      if (stat.mtimeMs < writtenSinceAt) continue
      const meta = firstEntry(file)
      if (meta?.sessionId !== sessionId) continue
      log = state.logs[name] = { meta, offset: 0, calls: {} }
    }
    // read again from its start, passing over what was read before: none of it
    // is counted or sent a second time.
    if (isRewritten(file, stat.size, log)) Object.assign(log, { offset: 0, calls: {}, skippedUntilAt: log.readUntilAt })
    if (stat.size > log.offset) grown.push({ file, log })
  }
  const rank = ({ log }) => (log.meta.origin === 'main' ? 0 : 1)
  return grown.sort((one, other) => rank(one) - rank(other))
}

/** a started subagent's type. its log may be newer than the list being read from. */
function agentTypeOf(ctx, state, threadId) {
  let meta = Object.values(state.logs).find(one => one.meta.threadId === threadId)?.meta
  if (!meta) {
    const found = listLogs(ctx, uuidCreatedAt(threadId) ?? 0).find(({ name }) => name.endsWith(`-${threadId}.jsonl`))
    meta = found && firstEntry(found.file)
  }
  return meta?.agentType ?? null
}

/** one log entry into what the rules and the records need, each with its time. */
async function readEntry(ctx, state, reading, entry) {
  const { log, items } = reading
  const payload = entry?.payload
  if (!payload || core.isCodexInherited(entry, log.meta)) return
  const writtenAt = Date.parse(entry.timestamp)
  // a log's timestamps never go back.
  if (!Number.isFinite(writtenAt) || writtenAt <= log.skippedUntilAt) return
  log.readUntilAt = Math.max(log.readUntilAt ?? 0, writtenAt)
  const cwd = log.cwd ?? log.meta.cwd

  if (entry.type === 'turn_context') {
    log.cwd = payload.cwd ?? log.cwd
    log.effort = payload.effort
  } else if (entry.type === 'token_usage_record') {
    reading.compaction = undefined
    items.push({ kind: 'request', writtenAt, log, cwd, id: payload.response_id, model: payload.model, effort: log.effort, usage: payload.usage ?? {} })
  } else if (entry.type === 'compacted') {
    // the request that wrote the summary.
    const request = payload.latest_token_usage_record
    const tokensBefore = request?.response_id === payload.compaction_response_id ? request?.usage?.input_tokens : undefined
    reading.compaction = { kind: 'compaction', writtenAt, log, cwd, id: payload.compaction_response_id ?? payload.window_id, tokensBefore }
    items.push(reading.compaction)
  } else if (payload.type === 'token_count' && reading.compaction) {
    reading.compaction.tokensAfter = payload.info?.last_token_usage?.total_tokens
    reading.compaction = undefined
  } else {
    const events = await core.codexEvents(entry, {
      meta: log.meta,
      calls: log.calls,
      env: ctx.env,
      exists: fs.existsSync,
      agentTypeOf: id => agentTypeOf(ctx, state, id),
    })
    for (const event of events) items.push({ kind: 'event', writtenAt, log, cwd, event })
  }
}

async function readLog(ctx, state, { file, log }, items) {
  const reading = { log, items }
  for (const [line, offset] of completeLines(file, log.offset)) {
    if (Date.now() > ctx.expiredAt - READ_RESERVE_MS) return
    try {
      await readEntry(ctx, state, reading, JSON.parse(line))
    } catch {
      // an entry that the hook does not understand.
    }
    log.offset = offset
  }
}

/** Codex counts cached and written tokens within its input tokens. */
function tokens(usage) {
  const cacheRead = usage.cached_input_tokens ?? 0
  const cacheWrite = usage.cache_write_input_tokens ?? 0
  return {
    tokens_input_uncached: Math.max(0, (usage.input_tokens ?? 0) - cacheRead - cacheWrite),
    tokens_input_cache_read: cacheRead,
    tokens_input_cache_write: cacheWrite,
    tokens_output: usage.output_tokens,
    tokens_output_reasoning: usage.reasoning_output_tokens,
  }
}

function cost(model, usage) {
  if (!Object.hasOwn(PRICES, model)) return {}
  const price = PRICES[model][usage.input_tokens > LONG_CONTEXT_TOKENS ? 'long' : 'short']
  const counts = tokens(usage)
  const spent = [counts.tokens_input_uncached, counts.tokens_input_cache_read, counts.tokens_input_cache_write, counts.tokens_output ?? 0]
  const usd = spent.reduce((sum, count, at) => sum + count * price[at], 0) / TOKENS_PER_PRICE
  return { cost_usd: Number(usd.toFixed(COST_DECIMALS)), cost_basis: 'list_price' }
}

function envelope(sessionId, meta, id, writtenAt) {
  return { agent: 'codex', event_id: id, request_at: new Date(writtenAt).toISOString(), session_id: sessionId, thread_id: meta.threadId }
}

function threadOf(meta) {
  return meta.origin === 'main' ? undefined : meta.threadId
}

function requestRecord(sessionId, state, item, isCompaction) {
  const { meta } = item.log
  return {
    key: item.id,
    writtenAt: item.writtenAt,
    cwd: item.cwd,
    event: 'agent_usage.request',
    fields: {
      ...envelope(sessionId, meta, item.id, item.writtenAt),
      request_origin: isCompaction ? 'compact' : meta.origin,
      // Codex calls a subagent without a role "default".
      subagent_type: meta.origin === 'subagent' ? (meta.agentType ?? 'default') : undefined,
      // Codex writes a request's usage before its calls return, so the phase of
      // now is the one that it was sent in.
      phase: core.phaseOf(state.rules, threadOf(meta)),
      model: item.model,
      effort: item.effort,
      ...tokens(item.usage),
      ...cost(item.model, item.usage),
    },
  }
}

function compactionRecord(sessionId, state, item) {
  const { meta } = item.log
  return {
    key: `compact:${item.id}`,
    writtenAt: item.writtenAt,
    cwd: item.cwd,
    event: 'agent_usage.compact',
    fields: {
      ...envelope(sessionId, meta, item.id, item.writtenAt),
      phase: core.phaseOf(state.rules, threadOf(meta)),
      tokens_before: item.tokensBefore,
      tokens_after: item.tokensAfter,
      outcome: 'success',
    },
  }
}

/** a skill folder's entries, links followed. */
function folder(dir) {
  return list(dir).map(entry => {
    let found = entry
    let size = 0
    try {
      found = fs.statSync(path.join(dir, entry.name))
      size = found.size
    } catch {
      // a link that leads nowhere.
    }
    return { name: entry.name, kind: found.isDirectory() ? 'dir' : 'file', size }
  })
}

/** a record of an opened skill file, once per thread and compaction. */
async function skillRecord(ctx, sessionId, state, item) {
  const { meta } = item.log
  const thread = threadOf(meta) ?? ''
  const file = item.event.path
  const skill = await core.classifySkillFile(file, { env: ctx.env, exists: fs.existsSync })
  if (!skill) return null
  const realPath = fs.realpathSync(file)
  const compactions = state.compactions[thread] ?? 0
  const key = core.skillKey({ session: sessionId, thread, file: realPath, compactions })
  if (state.opened.includes(key)) return null
  state.opened = [...state.opened, key].slice(-OPENED_KEPT)
  const totals = skill.fileKind === 'body' ? await core.referenceTotals(skill.skillDir, { list: folder }) : null
  return {
    key,
    writtenAt: item.writtenAt,
    cwd: item.cwd,
    event: 'agent_usage.skill_file',
    fields: {
      ...envelope(sessionId, meta, key, item.writtenAt),
      phase: core.phaseOf(state.rules, threadOf(meta)),
      skill_name: skill.skillName,
      file_kind: skill.fileKind,
      file_name: skill.fileName,
      file_bytes: fs.statSync(realPath).size,
      compaction_count: compactions,
      reference_count: totals?.count,
      reference_bytes: totals?.bytes,
    },
  }
}

/** asks GitHub where the rules need it, before anything later is applied. */
async function answerQuestion(ctx, state, cwd, countedSinceAt) {
  const question = core.pendingQuestion(state.rules)
  if (!question) return
  let isMerged = null
  // nothing that is sent can depend on the answer about an old message.
  if (question.sentAt >= countedSinceAt) {
    const folder = question.pr.dir ?? cwd
    const stdout = await run(ctx, [findGh(ctx.env, folder), ...core.pullViewArgs(question.pr)], { cwd: folder, timeoutMs: ASK_TIMEOUT_MS, reserveMs: READ_RESERVE_MS })
    if (stdout !== null) isMerged = core.isMergedBefore(stdout, question.sentAt)
  }
  state.rules = core.step(state.rules, { type: 'merge_answer', id: question.id, isMerged })
}

async function applyItems(ctx, sessionId, state, items, countedSinceAt) {
  const summaries = new Set(items.filter(item => item.kind === 'compaction').map(item => item.id))
  const records = []
  // by time across the logs; a log's own order holds where times are equal.
  for (const item of items.sort((one, other) => one.writtenAt - other.writtenAt)) {
    const isNew = item.writtenAt >= countedSinceAt
    let record = null
    try {
      if (item.kind === 'request') {
        record = requestRecord(sessionId, state, item, summaries.has(item.id))
      } else if (item.kind === 'compaction') {
        const thread = threadOf(item.log.meta) ?? ''
        state.compactions[thread] = (state.compactions[thread] ?? 0) + 1
        record = compactionRecord(sessionId, state, item)
      } else if (item.event.type === 'skill_open') {
        // not noted when old, so that opening it again counts.
        if (isNew) record = await skillRecord(ctx, sessionId, state, item)
      } else {
        state.rules = core.step(state.rules, item.event)
        await answerQuestion(ctx, state, item.cwd, countedSinceAt)
      }
    } catch {
      // a skill that moved meanwhile.
    }
    if (isNew && record?.fields.event_id) records.push(record)
  }
  for (const record of records) record.fields.repository = await repository(ctx, record.cwd)
  return records
}

function batches(records) {
  const now = Date.now()
  const requests = records.map(({ event, fields, writtenAt }) => ({ event, fields, loggedAt: Math.max(writtenAt, now - STAMP_AGE_LIMIT_MS) }))
  const body = core.batchLogRequest(requests)
  const { logRecords } = body.resourceLogs[0].scopeLogs[0]
  const bodies = []
  for (let from = 0; from < logRecords.length; from += BATCH_SIZE) {
    body.resourceLogs[0].scopeLogs[0].logRecords = logRecords.slice(from, from + BATCH_SIZE)
    bodies.push(JSON.stringify(body))
  }
  return bodies
}

/** the body to send now: as it was, unless a timestamp in it has grown too old. */
function withFreshTimes(body) {
  const now = Date.now()
  const parsed = JSON.parse(body)
  const records = parsed.resourceLogs[0].scopeLogs[0].logRecords
  if (records.every(record => now - core.stampedAt(record) <= SEND_AGE_LIMIT_MS)) return body
  core.stampLogRecords(records, record => {
    const requestedAt = Date.parse(record.attributes.find(one => one.key === 'request_at').value.stringValue)
    return Math.max(requestedAt, now - STAMP_AGE_LIMIT_MS)
  })
  return JSON.stringify(parsed)
}

/** whether Alloy accepted the body. loopback, so no proxy. */
function post(ctx, body) {
  const timeoutMs = Math.min(SEND_TIMEOUT_MS, ctx.expiredAt - Date.now())
  if (timeoutMs <= 0) return false
  return new Promise(resolve => {
    const options = {
      method: 'POST',
      agent: false,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
      signal: AbortSignal.timeout(timeoutMs),
    }
    const request = http.request(core.logsUrl(process.env.AGENT_USAGE_PORT), options, response => {
      response.resume()
      resolve(response.statusCode >= 200 && response.statusCode < 300)
    })
    request.on('error', () => resolve(false))
    request.end(body)
  })
}

/** sends what waits in the state, dropping each batch only once accepted. */
async function flush(ctx, state, file) {
  while (state.pending.length > 0) {
    let body
    try {
      body = withFreshTimes(state.pending[0])
    } catch {
      // not a body that the hook made; it would hold up all that follow it.
      state.pending.shift()
      writeJson(file, state)
      continue
    }
    if (body !== state.pending[0]) {
      state.pending[0] = body
      writeJson(file, state)
    }
    if (!(await post(ctx, body))) return
    state.pending.shift()
    writeJson(file, state)
  }
}

/**
 * saves what was read, with its records as batches, before any is sent. the
 * list of sent IDs keeps a fork's copy of another session's history out. false
 * where nothing was saved, so that the next run reads the same again.
 */
async function commit(ctx, state, file, records) {
  state.scannedAt = ctx.startedAt
  if (records.length === 0) {
    writeJson(file, state)
    return true
  }
  const guard = path.join(ctx.stateDir, 'sent.lock')
  // what was read would be lost to this run, so it waits as long as it can.
  if (!(await lock(guard, ctx.expiredAt - SEND_RESERVE_MS - Date.now()))) return false
  try {
    const sentFile = path.join(ctx.stateDir, 'sent.json')
    const now = Date.now()
    const sentAtByKey = Object.fromEntries(Object.entries(readJson(sentFile) ?? {}).filter(([, sentAt]) => now - sentAt < KEPT_MS))
    const unsentRecords = []
    for (const record of records) {
      if (Object.hasOwn(sentAtByKey, record.key)) continue
      sentAtByKey[record.key] = now
      unsentRecords.push(record)
    }
    state.pending.push(...batches(unsentRecords))
    // the batches first: a run stopped here sends them again rather than never.
    writeJson(file, state)
    writeJson(sentFile, sentAtByKey)
    return true
  } finally {
    unlock(guard)
  }
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isState(saved) {
  return (
    saved?.version === STATE_VERSION &&
    [saved.rules, saved.rules?.threads, saved.compactions, saved.logs].every(isRecord) &&
    [saved.opened, saved.pending].every(Array.isArray) &&
    Object.values(saved.logs).every(log => isRecord(log?.meta) && isRecord(log.calls) && Number.isFinite(log.offset))
  )
}

/**
 * a session's state. one that is empty, cut off, or of another shape or version
 * counts as none: its logs are read again, and sent.json keeps what was sent
 * from being sent twice.
 */
function loadState(file) {
  const saved = readJson(file)
  if (isState(saved)) return saved
  return { version: STATE_VERSION, rules: core.initialState(), compactions: {}, opened: [], logs: {}, pending: [] }
}

async function runSession(ctx, sessionId, countedSinceAt, listing, waitMs) {
  const file = path.join(ctx.stateDir, `${sessionId}.json`)
  const guard = path.join(ctx.stateDir, `${sessionId}.lock`)
  if (!(await lock(guard, waitMs))) return
  try {
    const state = loadState(file)
    await flush(ctx, state, file)
    const items = []
    for (const grown of discover(state, sessionId, listing)) await readLog(ctx, state, grown, items)
    const records = await applyItems(ctx, sessionId, state, items, countedSinceAt)
    if (await commit(ctx, state, file, records)) await flush(ctx, state, file)
  } finally {
    unlock(guard)
  }
}

function isSessionId(id) {
  return typeof id === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(id)
}

/** other sessions that a killed or failed run left with something to send. */
async function catchUp(ctx, current, countedSinceAt) {
  const listing = listLogs(ctx, 0)
  const waitingIds = new Set()
  const known = new Map()
  for (const { name } of list(ctx.stateDir)) {
    const file = path.join(ctx.stateDir, name)
    if (name !== 'installed' && ageMs(file) > KEPT_MS) remove(file)
    const id = name.replace(/\.json$/, '')
    if (id === name || id === 'sent') continue
    const state = loadState(file)
    if (state.pending.length > 0) waitingIds.add(id)
    for (const [log, { offset }] of Object.entries(state.logs)) known.set(log, { id, offset })
  }
  for (const { name, file } of listing) {
    const stat = statOf(file)
    if (!stat || stat.mtimeMs < Date.now() - HISTORY_MS) continue
    const reader = known.get(name)
    if (reader) {
      if (stat.size > reader.offset) waitingIds.add(reader.id)
    } else waitingIds.add(firstEntry(file)?.sessionId)
  }
  waitingIds.delete(current)
  for (const id of waitingIds) {
    if (Date.now() > ctx.expiredAt - READ_RESERVE_MS) return
    if (!isSessionId(id)) continue
    try {
      await runSession(ctx, id, countedSinceAt, listing, 0)
    } catch {
      // the next session all the same.
    }
  }
}

async function input() {
  const chunks = []
  for await (const chunk of process.stdin) chunks.push(chunk)
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}

async function main() {
  const payload = await input()
  const event = payload.hook_event_name
  if (!EVENTS.includes(event)) return
  const ctx = setup(event)
  // reading is stopped by the budget; this ends whatever else still waits.
  setTimeout(() => process.exit(0), Math.max(0, ctx.expiredAt - Date.now())).unref()
  fs.mkdirSync(ctx.stateDir, { recursive: true, mode: 0o700 })
  fs.chmodSync(ctx.stateDir, 0o700)
  // usage from before this is never sent.
  const countedSinceAt = Math.max(installedAt(ctx, payload.turn_id), Date.now() - HISTORY_MS)

  const session = payload.session_id
  if (isSessionId(session)) {
    const namedPaths = [payload.transcript_path, payload.agent_transcript_path]
    const listing = listLogs(ctx, uuidCreatedAt(session) ?? 0, namedPaths)
    await runSession(ctx, session, countedSinceAt, listing, LOCK_WAIT_MS)
  }
  if (event === 'SessionStart') await catchUp(ctx, session, countedSinceAt)
}

process.on('uncaughtException', () => process.exit(0))
process.on('unhandledRejection', () => process.exit(0))
main()
  .catch(() => {})
  .finally(() => process.exit(0))
