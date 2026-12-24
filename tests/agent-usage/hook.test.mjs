// the Codex usage hook run as Codex runs it, against a local receiver, with
// synthetic session logs in the form of codex-cli 0.179.0 and invented values:
//   node --test tests/agent-usage/hook.test.mjs

import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { after, before, describe, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const CONFIG = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../config')
const MINUTE = 60_000
const HOUR = 60 * MINUTE

let root
let hook

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-usage-hook-'))
  // as chezmoi renders them: the core's template holds no braces of its own.
  hook = path.join(root, 'hooks', 'report-usage.mjs')
  fs.mkdirSync(path.dirname(hook))
  fs.copyFileSync(path.join(CONFIG, 'dot_codex/hooks/report-usage.mjs'), hook)
  fs.copyFileSync(path.join(CONFIG, '.chezmoitemplates/agent-usage-core.mjs'), path.join(root, 'hooks', 'agent-usage-core.mjs'))
})

after(() => fs.rmSync(root, { recursive: true, force: true }))

/** a UUIDv7 made at `madeAt`, as Codex names sessions, threads and turns. */
function uuid(madeAt = Date.now() - HOUR) {
  const hex = madeAt.toString(16).padStart(12, '0')
  const random = randomBytes(10).toString('hex')
  return `${hex.slice(0, 8)}-${hex.slice(8)}-7${random.slice(0, 3)}-8${random.slice(3, 6)}-${random.slice(6, 18)}`
}

/** one machine: a home with Codex, a repository, a receiver and the hook. */
async function world(t, { installedAt = Date.UTC(2026, 0) } = {}) {
  const dir = fs.mkdtempSync(path.join(root, 'world-'))
  const home = path.join(dir, 'home')
  const repo = path.join(home, 'code', 'sample-repo')
  const state = path.join(home, 'state', 'agent-usage', 'codex')
  const bin = path.join(dir, 'bin')
  fs.mkdirSync(repo, { recursive: true })
  fs.mkdirSync(bin)
  for (const args of [['init', '-q'], ['remote', 'add', 'origin', 'https://example.invalid/owner/sample-repo.git']]) {
    assert.equal(spawnSync('git', ['-C', repo, ...args]).status, 0)
  }
  if (installedAt !== null) {
    fs.mkdirSync(state, { recursive: true })
    fs.writeFileSync(path.join(state, 'installed'), String(installedAt))
  }

  // the receiver's answers: 'ok', 'fail', 'hang', 'slow' or, until release(), 'hold'.
  const posts = []
  const heldResponses = []
  const alloy = { answer: 'ok' }
  const server = http.createServer((request, response) => {
    const chunks = []
    request.on('data', chunk => chunks.push(chunk))
    request.on('end', () => {
      const answer = alloy.answer
      posts.push({ body: Buffer.concat(chunks).toString('utf8'), isAccepted: answer !== 'fail' && answer !== 'hang', path: request.url })
      const reply = () => response.writeHead(answer === 'fail' ? 500 : 200).end('{}')
      if (answer === 'hang' || answer === 'hold') heldResponses.push(response)
      else if (answer === 'slow') setTimeout(reply, 300)
      else reply()
    })
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => {
    for (const response of heldResponses) response.destroy()
    server.closeAllConnections()
    server.close()
  })

  const env = {
    HOME: home,
    USERPROFILE: home,
    PATH: [bin, path.dirname(process.execPath), '/usr/bin', '/bin'].join(path.delimiter),
    CODEX_HOME: path.join(home, '.codex'),
    XDG_STATE_HOME: path.join(home, 'state'),
    LOCALAPPDATA: path.join(home, 'state'),
    AGENT_USAGE_PORT: String(server.address().port),
    GIT_CONFIG_NOSYSTEM: '1',
  }

  const start = (payload, folder) => {
    const child = spawn(process.execPath, [hook], { env, cwd: folder, stdio: ['pipe', 'pipe', 'pipe'] })
    let output = ''
    child.stdout.on('data', chunk => (output += chunk))
    child.stderr.on('data', chunk => (output += chunk))
    const startedAt = Date.now()
    const exit = new Promise(resolve => child.on('close', (code, signal) => resolve({ code, signal, output, ms: Date.now() - startedAt })))
    child.stdin.end(typeof payload === 'string' ? payload : JSON.stringify(payload))
    return { child, exit }
  }

  /** runs the hook for one event; it always succeeds and prints nothing. */
  const run = async (event, session, more = {}, folder) => {
    const result = await start({ hook_event_name: event, session_id: session.id, cwd: repo, ...more }, folder).exit
    assert.deepEqual([result.code, result.output], [0, ''], `${event} is not quiet`)
    return result
  }

  const records = (acceptedPosts = posts.filter(post => post.isAccepted)) =>
    acceptedPosts.flatMap(post =>
      JSON.parse(post.body).resourceLogs[0].scopeLogs[0].logRecords.map(record => ({
        stampedAt: Number(record.timeUnixNano.slice(0, -6)),
        ...Object.fromEntries(record.attributes.map(({ key, value }) => [key, value.intValue === undefined ? (value.stringValue ?? value.doubleValue) : Number(value.intValue)])),
      })),
    )
  const requests = () => records().filter(record => record['event.name'] === 'agent_usage.request')
  const sent = () => requests().map(record => record.event_id).sort()

  const waitForPost = async () => {
    const count = posts.length
    for (let tries = 0; tries < 500 && posts.length === count; tries += 1) await new Promise(resolve => setTimeout(resolve, 10))
    assert.ok(posts.length > count, 'nothing was posted')
  }

  const release = () => heldResponses.splice(0).forEach(response => response.writeHead(200).end('{}'))

  return { dir, home, repo, state, bin, env, posts, alloy, start, run, records, requests, sent, waitForPost, release }
}

/** a session log as Codex writes it: one thread, entry by entry. */
function log(world, { session, thread = session, origin = 'main', role, historyStartOrdinal, startedAt = Date.now() - 10 * MINUTE, folder = 'sessions', extra = {} } = {}) {
  const made = new Date(startedAt)
  const two = number => String(number).padStart(2, '0')
  const day = [String(made.getFullYear()), two(made.getMonth() + 1), two(made.getDate())]
  const dir = path.join(world.env.CODEX_HOME, folder, ...(folder === 'sessions' ? day : []))
  fs.mkdirSync(dir, { recursive: true })
  const file = path.join(dir, `rollout-${day.join('-')}T00-00-00-${thread}.jsonl`)
  let ordinal = 0
  let clockAt = startedAt

  const source = {
    main: 'exec',
    subagent: { subagent: { thread_spawn: { parent_thread_id: session, depth: 1, agent_role: role ?? null } } },
    approval_review: { subagent: { other: 'guardian' } },
  }[origin]

  const one = {
    file,
    id: session,
    thread,
    get writtenAt() {
      return clockAt
    },
    /** the next entries are written from this time on. */
    since(time) {
      clockAt = time
      return one
    },
    line(text) {
      fs.appendFileSync(file, text)
      return one
    },
    entry(type, payload, more = {}) {
      clockAt += 1000
      return one.line(`${JSON.stringify({ timestamp: new Date(clockAt).toISOString(), ordinal: ordinal++, type, payload, ...more })}\n`)
    },
    item(value) {
      return one.entry('event_msg', { type: 'item_completed', thread_id: thread, turn_id: 'turn-1', item: value, completed_at_ms: clockAt })
    },
    context(cwd = world.repo, effort = 'high') {
      return one.entry('turn_context', { turn_id: 'turn-1', cwd, model: 'gpt-6.3-astra', effort })
    },
    message(text) {
      return one.item({ type: 'UserMessage', id: 'message-1', content: [{ type: 'text', text, text_elements: [] }] })
    },
    command(script, { exit = 0, cwd = world.repo } = {}) {
      return one.item({ type: 'CommandExecution', id: 'exec-1', command: ['/bin/zsh', '-lc', script], cwd: pathToFileURL(cwd).href, status: exit === 0 ? 'completed' : 'failed', aggregated_output: '', exit_code: exit })
    },
    /** a response's entry for a call that it makes. */
    call(name = 'exec') {
      return one.entry('response_item', { type: 'custom_tool_call', status: 'completed', name, call_id: 'call-1', input: '' })
    },
    request(id, { model = 'gpt-6.3-astra', input = 1000, cached = 600, written = 100, output = 50, reasoning = 10 } = {}) {
      const usage = { input_tokens: input, cached_input_tokens: cached, cache_write_input_tokens: written, output_tokens: output, reasoning_output_tokens: reasoning, total_tokens: input + output }
      one.last = { thread_id: thread, turn_id: 'turn-1', session_id: session, response_id: id, model, usage }
      return one.entry('token_usage_record', one.last)
    },
    /** as Codex writes a compaction, after the request that made the summary. */
    compaction(after) {
      one.entry('compacted', { message: '', compaction_response_id: one.last.response_id, latest_token_usage_record: one.last, window_number: 1, replacement_history: [] })
      if (after !== undefined) one.entry('event_msg', { type: 'token_count', info: { last_token_usage: { input_tokens: 0, output_tokens: 0, total_tokens: after } } })
      return one
    },
    spawned(child, kind = 'started') {
      return one.item({ type: 'SubAgentActivity', id: `call-${child.slice(-4)}`, kind, agent_thread_id: child, agent_path: '/root/child' })
    },
  }

  if (!fs.existsSync(file)) {
    one.entry('session_meta', {
      session_id: session,
      id: thread,
      cwd: world.repo,
      originator: 'codex_exec',
      cli_version: '0.179.0',
      source,
      thread_source: origin === 'approval_review' ? 'guardian_review' : origin === 'main' ? 'user' : 'subagent',
      ...(role ? { agent_role: role } : {}),
      ...(historyStartOrdinal ? { subagent_history_start_ordinal: historyStartOrdinal } : {}),
      ...extra,
    })
  }
  return one
}

/** a skill of the home, which the hook reports when a command opens it. */
function skillFile(world) {
  const file = path.join(world.home, '.agents', 'skills', 'sample-skill', 'SKILL.md')
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, 'a'.repeat(300))
  return file
}

function twoRequests(madeAt) {
  return async t => {
    const w = await world(t)
    const id = uuid(madeAt)
    const main = log(w, { session: id }).context().message('look at it').request('resp_1').request('resp_2')
    return { w, main, session: { id } }
  }
}

describe('each request is sent once', () => {
  test('read twice, and only what is new later', async t => {
    const { w, main, session } = await twoRequests()(t)
    await w.run('Stop', session)
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
    main.request('resp_3')
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2', 'resp_3'])
    assert.equal(w.posts.length, 2)
    assert.equal(w.posts[0].path, '/v1/logs')
  })

  test('after a failed send, byte for byte', async t => {
    const { w, session } = await twoRequests()(t)
    w.alloy.answer = 'fail'
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), [])
    w.alloy.answer = 'ok'
    await w.run('Stop', session)
    await w.run('Stop', session)
    assert.equal(w.posts.length, 2)
    assert.equal(w.posts[1].body, w.posts[0].body)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('with Alloy not listening', async t => {
    const { w, session } = await twoRequests()(t)
    const port = w.env.AGENT_USAGE_PORT
    w.env.AGENT_USAGE_PORT = '1'
    await w.run('Stop', session)
    w.env.AGENT_USAGE_PORT = port
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('after a cancelled run', async t => {
    const { w, session } = await twoRequests()(t)
    w.alloy.answer = 'hang'
    const killed = w.start({ hook_event_name: 'Stop', session_id: session.id, cwd: w.repo })
    await w.waitForPost()
    killed.child.kill('SIGKILL')
    await killed.exit
    assert.ok(fs.existsSync(path.join(w.state, `${session.id}.lock`)), 'the killed run left its lock')
    w.alloy.answer = 'ok'
    const next = await w.run('SessionEnd', session)
    await w.run('Stop', session)
    assert.ok(next.ms < 2000, `the dead lock was waited for: ${next.ms} ms`)
    assert.equal(w.posts.length, 2)
    assert.equal(w.posts[1].body, w.posts[0].body)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('with a stale lock', async t => {
    const { w, session } = await twoRequests()(t)
    const deadPid = spawnSync(process.execPath, ['-e', '']).pid
    fs.writeFileSync(path.join(w.state, `${session.id}.lock`), String(deadPid))
    fs.writeFileSync(path.join(w.state, 'sent.lock'), String(deadPid))
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
    assert.deepEqual(fs.readdirSync(w.state).filter(name => name.includes('.lock')), [])
  })

  test('with a live lock, left to the next run after half a second', async t => {
    const { w, session } = await twoRequests()(t)
    const lock = path.join(w.state, `${session.id}.lock`)
    fs.writeFileSync(lock, String(process.pid))
    const result = await w.run('Stop', session)
    assert.ok(result.ms >= 500, `waited ${result.ms} ms`)
    assert.deepEqual(w.sent(), [])
    assert.equal(fs.readFileSync(lock, 'utf8'), String(process.pid))
    fs.rmSync(lock)
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test("with another session's run holding the list of sent IDs", async t => {
    const { w, session } = await twoRequests()(t)
    const lock = path.join(w.state, 'sent.lock')
    fs.writeFileSync(lock, String(process.pid))
    setTimeout(() => fs.rmSync(lock), 900)
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('with that list held for good, ends within the budget of an interrupt', async t => {
    const { w, session } = await twoRequests()(t)
    const lock = path.join(w.state, 'sent.lock')
    fs.writeFileSync(lock, String(process.pid))
    const result = await w.run('Interrupt', session)
    assert.ok(result.ms < 2500, `${result.ms} ms`)
    fs.rmSync(lock)
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('with two processes at once', async t => {
    const { w, main, session } = await twoRequests()(t)
    for (let n = 3; n <= 40; n += 1) main.request(`resp_${n}`)
    w.alloy.answer = 'slow'
    await Promise.all([w.run('Stop', session), w.run('SubagentStop', session), w.run('Stop', session)])
    assert.equal(w.sent().length, 40)
    assert.equal(new Set(w.sent()).size, 40)
  })

  test('with two processes at once while the log grows', async t => {
    const w = await world(t)
    const [other, session] = [{ id: uuid(Date.now() - 2 * HOUR) }, { id: uuid() }]
    const skill = skillFile(w)
    log(w, { session: other.id }).request('of_another')
    const main = log(w, { session: session.id }).context().command(`cat ${skill}`).request('one')
    w.alloy.answer = 'fail'
    await w.run('Stop', other)
    await w.run('Stop', session)

    // a catch-up lists the logs, then is held up sending for the other session.
    // meanwhile the log grows and this session's own run reads it.
    w.alloy.answer = 'hold'
    const nextPost = w.waitForPost()
    const catchUp = w.start({ hook_event_name: 'SessionStart', session_id: uuid() })
    await nextPost
    w.alloy.answer = 'ok'
    main.request('two').compaction(100).command(`cat ${skill}`).request('three')
    await w.run('Stop', session)
    w.release()
    await catchUp.exit
    await w.run('Stop', session)

    assert.deepEqual(w.sent(), ['of_another', 'one', 'three', 'two'])
    assert.deepEqual(usage(w), { compactions: 1, skills: [0, 1] })
  })

  test('a subagent whose log is newer than the list that a catch-up took', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - HOUR
    const [other, session, child] = [{ id: uuid(sessionStartedAt - HOUR) }, { id: uuid(sessionStartedAt) }, uuid(sessionStartedAt + 1)]
    log(w, { session: other.id }).request('of_another')
    const main = log(w, { session: session.id }).context().request('one')
    w.alloy.answer = 'fail'
    await w.run('Stop', other)
    await w.run('Stop', session)

    // held up sending for the other session, with the logs already listed.
    w.alloy.answer = 'hold'
    const nextPost = w.waitForPost()
    const catchUp = w.start({ hook_event_name: 'SessionStart', session_id: uuid() })
    await nextPost
    w.alloy.answer = 'ok'
    main.spawned(child).request('two')
    log(w, { session: session.id, thread: child, origin: 'subagent', role: 'implementer', startedAt: main.writtenAt })
    w.release()
    await catchUp.exit

    assert.equal(w.requests().find(record => record.event_id === 'two').phase, 'implementation')
  })

  test('a resumed session', async t => {
    const { w, main, session } = await twoRequests()(t)
    await w.run('SessionEnd', session)
    main.since(Date.now() - MINUTE).message('and now this').request('resp_3')
    await w.run('SessionStart', session, { source: 'resume' })
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2', 'resp_3'])
    assert.equal(w.posts.length, 2)
  })

  test('a killed session, caught up on by the next one', async t => {
    const { w, session } = await twoRequests()(t)
    const other = { id: uuid() }
    await w.run('SessionStart', other, { source: 'startup' })
    await w.run('SessionStart', other, { source: 'startup' })
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
    assert.deepEqual(new Set(w.requests().map(record => record.session_id)), new Set([session.id]))
  })

  test('a failed batch of a finished session, sent by the next one', async t => {
    const { w, session } = await twoRequests()(t)
    w.alloy.answer = 'fail'
    await w.run('SessionEnd', session)
    w.alloy.answer = 'ok'
    await w.run('SessionStart', { id: uuid() })
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
    assert.equal(w.posts.at(-1).body, w.posts[0].body)
  })

  test('an interrupted session', async t => {
    const { w, session } = await twoRequests()(t)
    await w.run('Interrupt', session, { turn_id: uuid() })
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  test('when Alloy does not answer a session that ends', async t => {
    const { w, session } = await twoRequests()(t)
    w.alloy.answer = 'hang'
    await w.run('SessionEnd', session)
    w.alloy.answer = 'ok'
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })

  // gh may take three seconds, more than these events have. the shell stays, as
  // a program's child may, holding the pipes after gh itself is killed.
  const hangingScript = '#!/bin/sh\nsleep 10\n'
  for (const event of ['Interrupt', 'SessionEnd']) {
    for (const [program, repository] of [
      ['gh', 'sample-repo'],
      ['git', ''],
    ]) {
      test(`${event} sends within its budget while ${program} hangs`, { skip: process.platform === 'win32' }, async t => {
        const w = await world(t)
        fs.writeFileSync(path.join(w.bin, program), hangingScript, { mode: 0o755 })
        const session = { id: uuid() }
        log(w, { session: session.id }).message('do it').command('gh pr create --fill').request('made_ready').message('merged').request('after')
        const result = await w.run(event, session)
        assert.ok(result.ms < 2500, `${result.ms} ms`)
        assert.deepEqual(w.sent(), ['after', 'made_ready'])
        assert.equal(w.requests()[0].repository ?? '', repository)
      })
    }
  }

  test('a forked session with copied history', async t => {
    const { w, session } = await twoRequests()(t)
    await w.run('Stop', session)
    const fork = { id: uuid(Date.now() - MINUTE) }
    log(w, { session: fork.id, extra: { forked_from_id: session.id }, startedAt: Date.now() - MINUTE })
      .request('resp_1')
      .request('resp_2')
      .request('resp_of_the_fork')
    await w.run('Stop', fork)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2', 'resp_of_the_fork'])
    assert.equal(w.requests().at(-1).session_id, fork.id)
  })

  test('an archived session', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    log(w, { session: session.id, folder: 'archived_sessions' }).request('resp_1')
    await w.run('SessionEnd', session)
    assert.deepEqual(w.sent(), ['resp_1'])
  })
})

/** how often the compaction was sent, and the compaction counts of the skill records. */
function usage(world) {
  const eventsNamed = name => world.records().filter(record => record['event.name'] === name)
  return { compactions: eventsNamed('agent_usage.compact').length, skills: eventsNamed('agent_usage.skill_file').map(record => record.compaction_count) }
}

describe('a log that is not the one that was read', () => {
  /** a session read to its end: two requests, a compaction and a skill on each side. */
  const read = async t => {
    const w = await world(t)
    const session = { id: uuid() }
    const skill = skillFile(w)
    const main = log(w, { session: session.id }).context().command(`cat ${skill}`).request('one').compaction(100).command(`cat ${skill}`).request('two')
    await w.run('Stop', session)
    // nothing but the session's own state keeps it from sending again.
    fs.rmSync(path.join(w.state, 'sent.json'))
    return { w, session, skill, main }
  }
  const appendThree = (main, skill) => main.command(`cat ${skill}`).request('three')
  const lines = file => fs.readFileSync(file, 'utf8').split('\n').slice(0, -1)
  const writeLines = (file, some) => fs.writeFileSync(file, some.map(line => `${line}\n`).join(''))

  const changes = {
    'cut short': (main, skill) => {
      writeLines(main.file, lines(main.file).slice(0, 4))
      appendThree(main, skill)
    },
    // a little longer than it was, with what is new from before the old end.
    'written anew, without one of its entries': main => {
      const [meta, , ...rest] = lines(main.file)
      writeLines(main.file, [meta, ...rest])
      main.request('three')
    },
  }
  for (const [how, change] of Object.entries(changes)) {
    test(how, async t => {
      const { w, session, skill, main } = await read(t)
      change(main, skill)
      await w.run('Stop', session)
      await w.run('Stop', session)
      assert.deepEqual(w.sent(), ['one', 'three', 'two'])
      assert.deepEqual(usage(w), { compactions: 1, skills: [0, 1] })
    })
  }
})

describe('the threads of a session', () => {
  test('subagents and an approval review, each with its origin, type and phase', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 10 * MINUTE
    const session = { id: uuid(sessionStartedAt) }
    const [reviewer, plain, guardian] = [uuid(sessionStartedAt + 1), uuid(sessionStartedAt + 2), uuid(sessionStartedAt + 3)]
    const main = log(w, { session: session.id, startedAt: sessionStartedAt }).context().message('fix it').request('main_plans')
    main.command('git commit -m x').request('main_committed').spawned(reviewer).spawned(plain)

    const child = log(w, { session: session.id, thread: reviewer, origin: 'subagent', role: 'reviewer', historyStartOrdinal: 3, startedAt: main.writtenAt })
    // the parent's history, copied into the subagent's log below its start.
    child.request('main_plans').command('git commit -m y').request('child_reviews')
    log(w, { session: session.id, thread: plain, origin: 'subagent', startedAt: main.writtenAt }).request('child_plain')
    log(w, { session: session.id, thread: guardian, origin: 'approval_review', startedAt: child.writtenAt }).command('git commit -m z').request('guard_1', { model: 'codex-auto-review' })
    main.since(child.writtenAt + 5000).request('main_waits')
    // another session's log in the same folder.
    log(w, { session: uuid(), startedAt: sessionStartedAt }).request('not_ours')

    await w.run('SubagentStop', session, { agent_id: reviewer, agent_transcript_path: child.file, transcript_path: main.file })
    const rows = Object.fromEntries(w.requests().map(record => [record.event_id, record]))
    assert.deepEqual(Object.keys(rows).sort(), ['child_plain', 'child_reviews', 'guard_1', 'main_committed', 'main_plans', 'main_waits'])
    const of = id => [rows[id].request_origin, rows[id].subagent_type, rows[id].thread_id, rows[id].phase]
    assert.deepEqual(of('main_plans'), ['main', undefined, session.id, 'planning_research'])
    assert.deepEqual(of('main_committed'), ['main', undefined, session.id, 'implementation'])
    assert.deepEqual(of('child_reviews'), ['subagent', 'reviewer', reviewer, 'review'])
    assert.deepEqual(of('child_plain'), ['subagent', 'default', plain, 'review'])
    assert.deepEqual(of('guard_1'), ['approval_review', undefined, guardian, 'review'])
    assert.deepEqual(of('main_waits'), ['main', undefined, session.id, 'review'])
    for (const record of w.requests()) {
      assert.deepEqual([record.agent, record.session_id, record.repository, record.effort], ['codex', session.id, 'sample-repo', record.thread_id === session.id ? 'high' : undefined])
    }
  })

  test('a request counts in the phase in force when its record comes', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    // as Codex writes a response: its call, its usage, then the call's result.
    log(w, { session: session.id }).context().message('fix it').call().request('commits').command('git commit -m x').request('after_commit')
    await w.run('Stop', session)
    const phases = Object.fromEntries(w.requests().map(record => [record.event_id, record.phase]))
    assert.deepEqual(phases, { commits: 'planning_research', after_commit: 'implementation' })
  })

  test('a result that comes before its own request is already in force', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    log(w, { session: session.id }).context().message('fix it').call().command('git commit -m x').request('commits')
    await w.run('Stop', session)
    assert.deepEqual(w.requests().map(record => record.phase), ['implementation'])
  })

  test('a subagent that gets a new task takes the phase of that moment', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 10 * MINUTE
    const session = { id: uuid(sessionStartedAt) }
    const child = uuid(sessionStartedAt + 1)
    const main = log(w, { session: session.id, startedAt: sessionStartedAt }).message('look').spawned(child)
    const sub = log(w, { session: session.id, thread: child, origin: 'subagent', startedAt: main.writtenAt }).request('before')
    main.since(sub.writtenAt).command('git commit -m x')
    main.entry('response_item', { type: 'function_call', name: 'followup_task', call_id: `call-${child.slice(-4)}` }).spawned(child, 'interacted')
    sub.since(main.writtenAt).request('after')
    await w.run('Stop', session)
    const phases = Object.fromEntries(w.requests().map(record => [record.event_id, record.phase]))
    assert.deepEqual(phases, { before: 'planning_research', after: 'implementation' })
  })

  test('the phase goes on between runs', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    const main = log(w, { session: session.id }).message('fix it').call().request('one').command('git commit -m x')
    await w.run('Stop', session)
    main.request('two')
    await w.run('Stop', session)
    assert.deepEqual(w.requests().map(record => record.phase), ['planning_research', 'implementation'])
  })
})

describe('the programs that it starts', () => {
  test("are not the session folder's, whatever PATH says", { skip: process.platform === 'win32' }, async t => {
    const w = await world(t)
    const ranFile = path.join(w.dir, 'ran')
    const inside = path.join(w.repo, 'bin')
    fs.mkdirSync(inside)
    for (const folder of [w.repo, inside]) {
      for (const program of ['git', 'gh']) fs.writeFileSync(path.join(folder, program), `#!/bin/sh\necho "$0" >>'${ranFile}'\n`, { mode: 0o755 })
    }
    const mergedAt = new Date(Date.now() - HOUR).toISOString()
    fs.writeFileSync(path.join(w.bin, 'gh'), `#!/bin/sh\nprintf '{"state":"MERGED","mergedAt":"${mergedAt}"}'\n`, { mode: 0o755 })
    // an empty entry and `.` mean the working folder, `bin` one inside it.
    w.env.PATH = ['', '.', 'bin', inside, w.env.PATH].join(path.delimiter)
    const session = { id: uuid() }
    log(w, { session: session.id }).message('do it').command('gh pr create --fill').request('made_ready').message('merged').request('after')
    await w.run('Stop', session, {}, w.repo)
    assert.equal(fs.existsSync(ranFile), false)
    assert.deepEqual(w.requests().map(record => [record.repository, record.phase]), [
      ['sample-repo', 'delivery'],
      ['sample-repo', 'delivery'],
    ])
  })
})

describe('the message after a person merged', () => {
  const session = async (t, script) => {
    const w = await world(t)
    fs.writeFileSync(path.join(w.bin, 'gh'), `#!/bin/sh\n${script}\n`, { mode: 0o755 })
    const id = uuid()
    log(w, { session: id })
      .message('do it')
      .command('git commit -m x')
      .command('gh pr create --fill')
      .request('made_ready')
      .message('merged, go on')
      .request('after_merge')
      .message('and something else')
      .request('next_task')
    return { w, session: { id } }
  }
  const phases = w => Object.fromEntries(w.requests().map(record => [record.event_id, record.phase]))

  test('stays delivery, and the one after it plans', { skip: process.platform === 'win32' }, async t => {
    const mergedAt = new Date(Date.now() - HOUR).toISOString()
    const { w, session: one } = await session(t, `printf '{"state":"MERGED","mergedAt":"${mergedAt}"}'`)
    await w.run('Stop', one)
    assert.equal(phases(w).after_merge, 'delivery')
    assert.equal(phases(w).next_task, 'planning_research')
  })

  test("asks mise's gh where no gh is on PATH", { skip: process.platform === 'win32' }, async t => {
    const mergedAt = new Date(Date.now() - HOUR).toISOString()
    const { w, session: one } = await session(t, 'exit 1')
    const bin = path.join(w.env.HOME, '.local/share/mise/installs/gh/latest/gh_1.0.0_macOS_arm64/bin')
    fs.mkdirSync(bin, { recursive: true })
    fs.writeFileSync(path.join(bin, 'gh'), `#!/bin/sh\nprintf '{"state":"MERGED","mergedAt":"${mergedAt}"}'\n`, { mode: 0o755 })
    await w.run('Stop', one)
    assert.equal(phases(w).after_merge, 'delivery')
  })

  test('plans when GitHub does not answer in three seconds', { skip: process.platform === 'win32' }, async t => {
    const { w, session: one } = await session(t, 'exec sleep 20')
    const result = await w.run('Stop', one)
    assert.ok(result.ms >= 3000 && result.ms < 8000, `${result.ms} ms`)
    assert.equal(phases(w).after_merge, 'planning_research')
  })
})

describe('time', () => {
  const stampedAts = post => JSON.parse(post.body).resourceLogs[0].scopeLogs[0].logRecords.map(record => Number(record.timeUnixNano.slice(0, -6)))

  test('a request older than 45 minutes gets the limited timestamp and its true time', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 3 * HOUR
    const session = { id: uuid(sessionStartedAt) }
    const main = log(w, { session: session.id, startedAt: sessionStartedAt }).request('old')
    const oldAt = main.writtenAt
    main.since(Date.now() - 5 * MINUTE).request('recent')
    const startedAt = Date.now()
    await w.run('Stop', session)
    const [first, second] = w.requests()
    assert.equal(first.request_at, new Date(oldAt).toISOString())
    assert.ok(first.stampedAt >= startedAt - 45 * MINUTE && first.stampedAt <= Date.now() - 45 * MINUTE)
    assert.equal(second.stampedAt, Date.parse(second.request_at))
  })

  test('records of one limited timestamp are a nanosecond apart, also when sent again', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 3 * HOUR
    const session = { id: uuid(sessionStartedAt) }
    log(w, { session: session.id, startedAt: sessionStartedAt }).request('one').request('two').request('three')
    const stampedNanos = post => JSON.parse(post.body).resourceLogs[0].scopeLogs[0].logRecords.map(record => BigInt(record.timeUnixNano))
    const offsets = post => stampedNanos(post).map(stamp => stamp - stampedNanos(post)[0])
    w.alloy.answer = 'fail'
    await w.run('Stop', session)
    assert.deepEqual(offsets(w.posts[0]), [0n, 1n, 2n])
    await w.run('Stop', session)
    assert.equal(w.posts.at(-1).body, w.posts[0].body)

    // and again where the batch is stamped anew.
    const file = path.join(w.state, `${session.id}.json`)
    const state = JSON.parse(fs.readFileSync(file, 'utf8'))
    state.pending = state.pending.map(body => body.replace(/"timeUnixNano":"\d+"/g, `"timeUnixNano":"${Date.now() - 56 * MINUTE}000000"`))
    fs.writeFileSync(file, JSON.stringify(state))
    w.alloy.answer = 'ok'
    await w.run('Stop', session)
    assert.deepEqual(offsets(w.posts.at(-1)), [0n, 1n, 2n])
  })

  /** a batch that failed to send, its timestamp then moved to `minutes` ago. */
  const sendLate = async (t, minutes) => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 3 * HOUR
    const session = { id: uuid(sessionStartedAt) }
    log(w, { session: session.id, startedAt: sessionStartedAt }).request('old')
    w.alloy.answer = 'fail'
    await w.run('Stop', session)

    const file = path.join(w.state, `${session.id}.json`)
    const state = JSON.parse(fs.readFileSync(file, 'utf8'))
    state.pending = state.pending.map(body => body.replace(/"timeUnixNano":"\d+"/, `"timeUnixNano":"${Date.now() - minutes * MINUTE}000000"`))
    fs.writeFileSync(file, JSON.stringify(state))

    w.alloy.answer = 'ok'
    const startedAt = Date.now()
    await w.run('Stop', session)
    return { w, startedAt, body: state.pending[0] }
  }

  test('a batch stamped under 55 minutes ago is sent again byte for byte', async t => {
    const { w, body } = await sendLate(t, 54)
    assert.equal(w.posts.at(-1).body, body)
  })

  test('a batch stamped over 55 minutes ago gets new timestamps', async t => {
    const { w, startedAt } = await sendLate(t, 56)
    assert.ok(stampedAts(w.posts.at(-1))[0] >= startedAt - 45 * MINUTE)
    const [original] = w.records([w.posts[0]])
    assert.equal(w.requests()[0].request_at, original.request_at)
  })

  test('history from before the installation is not sent', async t => {
    const w = await world(t, { installedAt: null })
    const session = { id: uuid(Date.now() - HOUR) }
    const main = log(w, { session: session.id, startedAt: Date.now() - HOUR }).message('before').request('before_install')
    const turnAt = Date.now() - MINUTE
    main.since(turnAt).message('after').request('of_the_first_turn')
    await w.run('Stop', session, { turn_id: uuid(turnAt) })
    assert.deepEqual(w.sent(), ['of_the_first_turn'])
    assert.equal(fs.readFileSync(path.join(w.state, 'installed'), 'utf8'), String(turnAt))
  })

  test('a catch-up leaves usage from before the installation alone', async t => {
    const w = await world(t, { installedAt: null })
    log(w, { session: uuid() }).request('before_install')
    const session = { id: uuid() }
    await w.run('SessionStart', session)
    await w.run('SessionStart', session)
    assert.deepEqual(w.sent(), [])
  })

  test('history older than two days is not sent when its session is resumed', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 72 * HOUR
    const session = { id: uuid(sessionStartedAt) }
    const main = log(w, { session: session.id, startedAt: sessionStartedAt }).message('long ago').command('git commit -m x').request('three_days_old')
    main.since(Date.now() - MINUTE).request('resumed')
    await w.run('SessionStart', session, { source: 'resume' })
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resumed'])
    // what was passed over still moved the phase.
    assert.equal(w.requests()[0].phase, 'implementation')
  })

  const unusableTimes = { empty: '', 'cut off': '17', 'not a number': 'yesterday', 'in the future': String(Date.now() + 365 * 24 * HOUR) }
  for (const [how, text] of Object.entries(unusableTimes)) {
    test(`an installation time that is ${how} is noted again`, async t => {
      const w = await world(t, { installedAt: null })
      fs.mkdirSync(w.state, { recursive: true })
      fs.writeFileSync(path.join(w.state, 'installed'), text)
      const session = { id: uuid(Date.now() - HOUR) }
      const main = log(w, { session: session.id, startedAt: Date.now() - HOUR }).request('before')
      const turnAt = Date.now() - MINUTE
      main.since(turnAt).request('after')
      await w.run('Stop', session, { turn_id: uuid(turnAt) })
      assert.deepEqual(w.sent(), ['after'])
      assert.equal(fs.readFileSync(path.join(w.state, 'installed'), 'utf8'), String(turnAt))
    })
  }

  test('state older than 14 days is removed', async t => {
    const w = await world(t)
    const staleFile = path.join(w.state, `${uuid()}.json`)
    fs.writeFileSync(staleFile, '{}')
    const changedAt = new Date(Date.now() - 15 * 24 * HOUR)
    fs.utimesSync(staleFile, changedAt, changedAt)
    fs.utimesSync(path.join(w.state, 'installed'), changedAt, changedAt)
    await w.run('SessionStart', { id: uuid() })
    assert.deepEqual([fs.existsSync(staleFile), fs.existsSync(path.join(w.state, 'installed'))], [false, true])
  })
})

describe('a state file that cannot be used', () => {
  const editJson = edit => text => JSON.stringify(edit(JSON.parse(text)))
  const breakages = {
    empty: () => '',
    'cut off': text => text.slice(0, text.length / 2),
    'not an object': () => '[1]',
    'of another shape': editJson(state => ({ ...state, logs: null })),
    'with a log of another shape': editJson(state => ({ ...state, logs: { one: 7 } })),
    'of an older version': editJson(({ version, ...state }) => ({ ...state, pending: [{ at: 1, body: 'x' }] })),
    'with a body that cannot be read': editJson(state => ({ ...state, pending: ['{', '{}'] })),
  }

  for (const name of ['session', 'sent']) {
    for (const [how, edit] of Object.entries(breakages)) {
      test(`${name}.json ${how}`, async t => {
        const w = await world(t)
        const session = { id: uuid() }
        const skill = skillFile(w)
        const main = log(w, { session: session.id }).context().command(`cat ${skill}`).request('one').compaction(100).command(`cat ${skill}`).request('two')
        await w.run('Stop', session)
        const file = path.join(w.state, `${name === 'sent' ? 'sent' : session.id}.json`)
        fs.writeFileSync(file, edit(fs.readFileSync(file, 'utf8')))
        main.command(`cat ${skill}`).request('three')
        await w.run('Stop', session)
        await w.run('SessionStart', session)
        main.request('four')
        await w.run('Stop', session)
        assert.deepEqual(w.sent(), ['four', 'one', 'three', 'two'])
        assert.deepEqual(usage(w), { compactions: 1, skills: [0, 1] })
      })
    }
  }

  test('empty locks that were left behind', async t => {
    const { w, session } = await twoRequests()(t)
    const changedAt = new Date(Date.now() - MINUTE)
    for (const name of [`${session.id}.lock`, 'sent.lock', 'sent.lock.break']) {
      fs.writeFileSync(path.join(w.state, name), '')
      fs.utimesSync(path.join(w.state, name), changedAt, changedAt)
    }
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['resp_1', 'resp_2'])
  })
})

describe('reading', () => {
  test('entries that it does not understand do not stop it', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    const main = log(w, { session: session.id }).request('one')
    main.line('not json\n').line('null\n').line('{"type":"event_msg"}\n').line('[1,2]\n')
    main.entry('something_new', { type: 'whatever' }).entry('event_msg', { type: 'item_completed', item: { type: 'CommandExecution', command: 7 } })
    main.entry('event_msg', { type: 'item_completed', item: { type: 'UserMessage', content: 'odd' } }).entry('token_usage_record', { model: 'gpt-6.3-astra' })
    main.request('two')
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['one', 'two'])
  })

  test('a partly written last line waits', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    const main = log(w, { session: session.id }).request('one').request('two')
    const bytes = fs.readFileSync(main.file)
    fs.writeFileSync(main.file, bytes.subarray(0, bytes.length - 20))
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['one'])
    fs.writeFileSync(main.file, bytes)
    await w.run('Stop', session)
    assert.deepEqual(w.sent(), ['one', 'two'])
  })

  test('the state is readable by the user only', { skip: process.platform === 'win32' }, async t => {
    const { w, session } = await twoRequests()(t)
    await w.run('Stop', session)
    assert.equal(fs.statSync(w.state).mode & 0o777, 0o700)
    for (const name of [`${session.id}.json`, 'sent.json']) assert.equal(fs.statSync(path.join(w.state, name)).mode & 0o777, 0o600)
  })

  test('it stays quiet on input that it cannot read', async t => {
    const w = await world(t)
    for (const payload of ['', 'not json', 'null', '{}', '{"hook_event_name":"Stop","session_id":"../x"}', '{"hook_event_name":"PreToolUse"}']) {
      const result = await w.start(payload).exit
      assert.deepEqual([result.code, result.output], [0, ''], payload)
    }
    assert.equal(w.posts.length, 0)
  })
})

describe('records', () => {
  test('tokens that do not overlap and a cost at list prices', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    log(w, { session: session.id })
      .request('astra', { input: 100_000, cached: 60_000, written: 10_000, output: 2000, reasoning: 500 })
      .request('astra_at_limit', { input: 272_000, cached: 0, written: 0, output: 0 })
      .request('astra_long', { input: 300_000, cached: 200_000, written: 50_000, output: 1000 })
      .request('sol', { model: 'gpt-6.1-sol', input: 100_000, cached: 40_000, written: 20_000, output: 1000 })
      .request('sol_long', { model: 'gpt-6.2-sol', input: 300_000, cached: 100_000, written: 0, output: 1000 })
      .request('unlisted', { model: 'codex-auto-review' })
    await w.run('Stop', session)
    const rows = Object.fromEntries(w.requests().map(record => [record.event_id, record]))
    const { tokens_input_uncached, tokens_input_cache_read, tokens_input_cache_write, tokens_output, tokens_output_reasoning } = rows.astra
    assert.deepEqual([tokens_input_uncached, tokens_input_cache_read, tokens_input_cache_write, tokens_output, tokens_output_reasoning], [30_000, 60_000, 10_000, 2000, 500])
    // (30,000 x 8 + 60,000 x 0.40 + 10,000 x 10 + 2,000 x 40) / 1,000,000
    assert.equal(rows.astra.cost_usd, 0.444)
    assert.equal(rows.astra_at_limit.cost_usd, 2.176)
    // (50,000 x 16 + 200,000 x 0.80 + 50,000 x 20 + 1,000 x 60) / 1,000,000
    assert.equal(rows.astra_long.cost_usd, 2.02)
    // (40,000 x 2 + 40,000 x 0.10 + 20,000 x 2.50 + 1,000 x 10) / 1,000,000
    assert.equal(rows.sol.cost_usd, 0.144)
    // (200,000 x 4 + 100,000 x 0.20 + 1,000 x 15) / 1,000,000
    assert.equal(rows.sol_long.cost_usd, 0.835)
    assert.equal(rows.astra.cost_basis, 'list_price')
    assert.deepEqual(['cost_usd' in rows.unlisted, 'cost_basis' in rows.unlisted], [false, false])
  })

  test('a compaction, with the size before and after', async t => {
    const w = await world(t)
    const session = { id: uuid() }
    const main = log(w, { session: session.id }).message('fix it').command('git commit -m x').request('works')
    main.request('sums_up', { input: 90_000 }).compaction(20_000).request('goes_on').request('sums_again', { input: 80_000 }).compaction()
    await w.run('Stop', session)
    const origins = Object.fromEntries(w.requests().map(record => [record.event_id, record.request_origin]))
    assert.deepEqual(origins, { works: 'main', sums_up: 'compact', goes_on: 'main', sums_again: 'compact' })
    const compactions = w.records().filter(record => record['event.name'] === 'agent_usage.compact')
    assert.deepEqual(
      compactions.map(({ stampedAt, request_at, ...rest }) => rest),
      [
        { 'event.name': 'agent_usage.compact', agent: 'codex', event_id: 'sums_up', session_id: session.id, thread_id: session.id, repository: 'sample-repo', phase: 'implementation', tokens_before: 90_000, tokens_after: 20_000, outcome: 'success' },
        { 'event.name': 'agent_usage.compact', agent: 'codex', event_id: 'sums_again', session_id: session.id, thread_id: session.id, repository: 'sample-repo', phase: 'implementation', tokens_before: 80_000, outcome: 'success' },
      ],
    )
    await w.run('Stop', session)
    assert.equal(w.records().filter(record => record['event.name'] === 'agent_usage.compact').length, 2)
  })

  test('the skill files that are opened', async t => {
    const w = await world(t)
    const sessionStartedAt = Date.now() - 10 * MINUTE
    const session = { id: uuid(sessionStartedAt) }
    const child = uuid(sessionStartedAt + 1)
    const skill = path.join(w.home, '.agents', 'skills', 'sample-skill')
    fs.mkdirSync(path.join(skill, 'references'), { recursive: true })
    fs.writeFileSync(path.join(skill, 'SKILL.md'), 'a'.repeat(300))
    fs.writeFileSync(path.join(skill, 'references', 'detail.md'), 'b'.repeat(70))
    fs.mkdirSync(path.join(w.home, 'notes', 'skills', 'other'), { recursive: true })
    fs.writeFileSync(path.join(w.home, 'notes', 'skills', 'other', 'SKILL.md'), 'not under a skill root')

    const main = log(w, { session: session.id, startedAt: sessionStartedAt }).context()
    main.command(`cat ${skill}/SKILL.md`).command(`sed -n 1,5p ${skill}/SKILL.md`).command(`cat ${w.home}/notes/skills/other/SKILL.md`)
    main.command('cat references/detail.md', { cwd: skill }).request('one').compaction(100)
    main.item({ type: 'UserMessage', id: 'message-2', content: [{ type: 'skill', name: 'sample-skill', path: `${skill}/SKILL.md` }] }).spawned(child)
    log(w, { session: session.id, thread: child, origin: 'subagent', startedAt: main.writtenAt }).command(`cat ${skill}/SKILL.md`)
    await w.run('Stop', session)
    await w.run('Stop', session)

    const files = w.records().filter(record => record['event.name'] === 'agent_usage.skill_file')
    assert.deepEqual(
      files.map(record => [record.thread_id, record.file_kind, record.file_name, record.file_bytes, record.compaction_count, record.reference_count, record.reference_bytes]),
      [
        [session.id, 'body', 'SKILL.md', 300, 0, 1, 70],
        [session.id, 'reference', 'detail.md', 70, 0, undefined, undefined],
        [session.id, 'body', 'SKILL.md', 300, 1, 1, 70],
        [child, 'body', 'SKILL.md', 300, 0, 1, 70],
      ],
    )
    for (const record of files) {
      assert.deepEqual([record.agent, record.skill_name, record.session_id, record.repository], ['codex', 'sample-skill', session.id, 'sample-repo'])
      assert.match(record.event_id, /^skill:[0-9a-f]{16}$/)
    }
    // no path or command leaves the machine.
    for (const post of w.posts) assert.ok(!post.body.includes(w.dir) && !post.body.includes('cat '))
  })

  test('nothing but the listed fields', async t => {
    const { w, session } = await twoRequests()(t)
    await w.run('Stop', session)
    const [record] = w.requests()
    assert.deepEqual(Object.keys(record).sort(), [
      'agent', 'cost_basis', 'cost_usd', 'effort', 'event.name', 'event_id', 'model', 'phase', 'repository', 'request_at', 'request_origin', 'session_id', 'stampedAt', 'thread_id',
      'tokens_input_cache_read', 'tokens_input_cache_write', 'tokens_input_uncached', 'tokens_output', 'tokens_output_reasoning',
    ])
  })
})
