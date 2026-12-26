// run as:
//   node senders.mjs <rendered hook folder> <rendered mod hooks folder> <empty folder>
// HOME and AGENT_USAGE_PORT come from the caller.

import { execFile, spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { workPass } from '../../config/dot_config/alloy/agent-usage-work.mjs'
import { closes, github, issue, OWNER, pull, rated, SAYS, comment, session } from './fixtures/work-github.mjs'

const [hookDir, modDir, world] = process.argv.slice(2)
const home = process.env.HOME
const repo = path.join(world, 'sample-repo')
const skill = path.join(home, '.agents/skills/sample-skill')

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, text)
}

write(path.join(skill, 'SKILL.md'), 'the body')
write(path.join(skill, 'references/detail.md'), 'a reference')

function sessionLog(id, thread, source, startedAt) {
  let clockAt = startedAt
  const line = (type, payload) => JSON.stringify({ timestamp: new Date((clockAt += 1000)).toISOString(), ordinal: clockAt - startedAt, type, payload })
  const item = value => line('event_msg', { type: 'item_completed', item: value })
  const usage = { input_tokens: 1000, cached_input_tokens: 600, cache_write_input_tokens: 100, output_tokens: 50, reasoning_output_tokens: 10, total_tokens: 1050 }
  const request = response => ({ thread_id: thread, session_id: id, response_id: response, model: 'gpt-6.3-astra', usage })
  const summary = request(`resp_summary_${source === 'exec' ? 'main' : 'child'}`)
  return [
    line('session_meta', { session_id: id, id: thread, cwd: repo, source }),
    line('turn_context', { cwd: repo, effort: 'high' }),
    item({ type: 'CommandExecution', command: ['/bin/zsh', '-lc', `cat ${skill}/SKILL.md`], cwd: repo, status: 'completed', exit_code: 0 }),
    line('token_usage_record', request(`resp_${source === 'exec' ? 'main' : 'child'}`)),
    line('token_usage_record', summary),
    line('compacted', { compaction_response_id: summary.response_id, latest_token_usage_record: summary }),
    line('event_msg', { type: 'token_count', info: { last_token_usage: { total_tokens: 200 } } }),
    '',
  ].join('\n')
}

async function runHook() {
  const session = '0199aaaa-0000-7000-8000-000000000001'
  const child = '0199aaaa-0000-7000-8000-000000000002'
  const at = Date.now() - 60_000
  const day = path.join(home, '.codex/sessions/2026/01/02')
  const subagent = { subagent: { thread_spawn: { parent_thread_id: session, agent_role: 'reviewer' } } }
  write(path.join(day, `rollout-a-${session}.jsonl`), sessionLog(session, session, 'exec', at))
  write(path.join(day, `rollout-b-${child}.jsonl`), sessionLog(session, child, subagent, at))
  write(path.join(home, '.local/state/agent-usage/codex/installed'), String(Date.UTC(2026, 0)))
  // the day folder is old, so the hook is given the logs by name.
  const payload = { hook_event_name: 'SubagentStop', session_id: session, transcript_path: path.join(day, `rollout-a-${session}.jsonl`), agent_transcript_path: path.join(day, `rollout-b-${child}.jsonl`) }
  await new Promise((resolve, reject) => {
    const hook = spawn(process.execPath, [path.join(hookDir, 'report-usage.mjs')], { stdio: ['pipe', 'inherit', 'inherit'] })
    hook.on('error', reject)
    hook.on('close', resolve)
    hook.stdin.end(JSON.stringify(payload))
  })
}

function engine() {
  const stat = async file => {
    const found = fs.statSync(file)
    return { kind: found.isDirectory() ? 'dir' : 'file', size: found.size, mtimeMs: found.mtimeMs, isLink: false, realPath: fs.realpathSync(file) }
  }
  return {
    session: { id: async () => 'synthetic-session-mod', cwd: async () => repo, info: async () => ({ platform: 'macos' }) },
    env: { get: async name => process.env[name] },
    agent: { list: async () => [] },
    clock: { now: async () => Date.now(), after: async (ms, run) => void setTimeout(run, ms) },
    fs: {
      exists: async file => fs.existsSync(file),
      read: async file => fs.readFileSync(file, 'utf8'),
      write: async (file, text) => write(file, text),
      remove: async file => fs.rmSync(file),
      stat,
      list: async dir =>
        Promise.all(fs.readdirSync(dir).map(async name => ({ name, ...(await stat(path.join(dir, name))) }))),
    },
    process: {
      run: ([program, ...args], { cwd }) =>
        new Promise(resolve => execFile(program, args, { cwd }, (error, stdout) => resolve({ exitCode: error ? 1 : 0, stdout }))),
    },
    http: { fetch: (url, { timeoutMs, ...init }) => fetch(url, init) },
  }
}

async function runMod() {
  const { register } = await import(pathToFileURL(path.join(modDir, 'register.ts')).href)
  const handlers = {}
  register((name, ...rest) => {
    handlers[name] = rest.at(-1)
    return { catch: () => {} }
  })
  const $ = engine()
  const read = { tool: 'Read', file_path: path.join(skill, 'SKILL.md') }
  await handlers['tool.call']($, read, async () => ({ result: {}, text: '' }))
  await handlers['session.end']($, {}, async () => ({}))
}

// the issue job's six-hour pass over invented answers, posted as the job posts it.
async function runJob() {
  const core = await import(pathToFileURL(path.join(hookDir, 'agent-usage-core.mjs')).href)
  const { gql } = github({
    app: {
      // the second was first rated under the name that Moderate had, which Alloy
      // would drop.
      issues: [issue(2, { closed: 20, type: 'Task', events: [rated('High', 2), session(3)] }), issue(3, { events: [rated('Medium', 3)] })],
      pulls: [
        pull(4, { body: 'Part of #2', comments: [comment('axross', SAYS.request, 5), comment('claude', SAYS.claudeTally(1, 2), 6)] }),
        pull(5, { body: '' }),
        pull(6, { body: 'Part of #2', closing: [closes('app', 3)] }),
      ],
    },
  })
  const { items, pass } = await workPass({ gql, owner: OWNER, passAt: Date.now(), measured: /@(?:axmb|axpc)$/ })
  for (const records of [items, [pass]]) {
    const body = core.batchLogRequest(records.map(record => ({ ...record, loggedAt: Date.now() })))
    const url = core.logsUrl(process.env.AGENT_USAGE_PORT)
    await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  }
}

await runHook()
await runMod()
await runJob()
