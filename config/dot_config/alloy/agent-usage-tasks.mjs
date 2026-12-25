// the issue job of agent usage telemetry, in two passes. an issue's session
// field is overwritten when another session takes over, so the first keeps every
// pair of issue and session that it has seen, and reads no issue's title or
// text. every six hours the second, in agent-usage-work.mjs, counts each issue's
// commits, pull requests and reviews.

import { execFile } from 'node:child_process'
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { promisify } from 'node:util'

import { batchLogRequest, ghCandidates, ghInstall, KEPT_MS, logsUrl } from './agent-usage-core.mjs'

const OWNER = 'axross'
const GH_TIMEOUT_MS = 60_000
const GH_OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024
// longer than a session's senders wait: nobody waits for this job.
const JOB_SEND_TIMEOUT_MS = 10_000
const WORK_INTERVAL_MS = 6 * 60 * 60 * 1000
// launchd's runs drift, so a pass is due a little early rather than a run late.
const WORK_SLACK_MS = 5 * 60 * 1000
// under the job's interval: while a run goes on, launchd starts no other one.
const WORK_TIME_LIMIT_MS = 13 * 60 * 1000
// the work Mac sends no usage, so its sessions have nothing to join.
const SESSION = /^(claude-code|codex):([A-Za-z0-9_-]{1,128})@(axmb|axpc)$/
const REPOSITORY = /^[a-z0-9_.-]{1,100}$/

const QUERY = `
query($search: String!, $after: String) {
  search(type: ISSUE, query: $search, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on Issue {
        number
        repository { name }
        issueFieldValues(first: 20) {
          nodes {
            ... on IssueFieldValueCommon { field { ... on IssueFieldCommon { name } } }
            ... on IssueFieldSingleSelectValue { option: name }
            ... on IssueFieldTextValue { text: value }
          }
        }
      }
    }
  }
}`

const home = homedir()
const stateFile = join(home, '.local/state/alloy/task-sessions.json')
const workStateFile = join(home, '.local/state/alloy/work-pass.json')

function warn(message) {
  process.stderr.write(`${new Date().toISOString()} agent-usage tasks: ${message}\n`)
}

const reason = (error) => String(error.stderr || error.message).split('\n')[0]

function isProgram(file) {
  try {
    accessSync(file, constants.X_OK)
    return statSync(file).isFile()
  } catch {
    return false
  }
}

// mise's own gh comes first, so that no shim or PATH decides which one runs.
function findGh() {
  const install = ghInstall({ home, isWindows: false })
  const names = existsSync(install) ? readdirSync(install) : []
  const search = { searchPath: process.env.PATH, workFolders: [process.cwd()], isWindows: false }
  const path = ghCandidates(install, names, search).find(isProgram)
  if (!path) throw new Error(`no gh under ${install} or on PATH`)
  return path
}

async function askGh(gh, args, timeout = GH_TIMEOUT_MS) {
  const { stdout } = await promisify(execFile)(gh, args, {
    env: { ...process.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' },
    maxBuffer: GH_OUTPUT_LIMIT_BYTES,
    timeout,
  })
  try {
    return JSON.parse(stdout).data
  } catch {
    // the parser's own message would quote what GitHub sent into the log.
    throw new Error('gh gave no JSON')
  }
}

async function* search(gh, terms) {
  let after = null
  do {
    const args = ['api', 'graphql', '-f', `query=${QUERY}`, '-f', `search=${terms}`]
    if (after) args.push('-f', `after=${after}`)
    const page = (await askGh(gh, args)).search
    yield* page.nodes
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null
  } while (after)
}

function field(issue, name) {
  const value = issue.issueFieldValues?.nodes.find((node) => node?.field?.name === name)
  return value?.text ?? value?.option
}

function remember(pairs, issue, now) {
  const repository = issue.repository?.name?.toLowerCase()
  if (!REPOSITORY.test(repository ?? '') || !Number.isInteger(issue.number)) return
  const task = `${repository}#${issue.number}`
  const complexity = field(issue, 'Complexity')
  // the latest complexity counts for every session that the issue has had.
  for (const pair of Object.values(pairs)) {
    if (`${pair.repository}#${pair.number}` === task) pair.complexity = complexity
  }
  const match = SESSION.exec(field(issue, 'Agent Session ID')?.trim() ?? '')
  if (!match) return
  const [value, agent, session, machine] = match
  pairs[`${task} ${value}`] = { repository, number: issue.number, complexity, agent, session, machine, seenAt: now }
}

function readPairs() {
  try {
    return JSON.parse(readFileSync(stateFile, 'utf8')).pairs ?? {}
  } catch (error) {
    if (error.code !== 'ENOENT') warn('the state file could not be read; starting over')
    return {}
  }
}

function writeState(file, value) {
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 })
  const temporary = `${file}.${process.pid}`
  writeFileSync(temporary, `${JSON.stringify(value)}\n`, { mode: 0o600 })
  renameSync(temporary, file)
}

// under the field names that config.alloy accepts.
function payload(pairs, now) {
  const tasks = new Map()
  for (const pair of pairs) {
    const key = `${pair.agent}:${pair.session}`
    tasks.set(key, (tasks.get(key) ?? new Set()).add(`${pair.repository}#${pair.number}`))
  }
  const records = pairs.map((pair) => ({
    event: 'agent_usage.task',
    fields: {
      agent: pair.agent,
      task_repository: pair.repository,
      task_number: pair.number,
      complexity: pair.complexity,
      session_id: pair.session,
      task_machine: pair.machine,
      session_tasks: tasks.get(`${pair.agent}:${pair.session}`).size,
    },
    loggedAt: now,
  }))
  return JSON.stringify(batchLogRequest(records))
}

// to loopback only, and past any proxy that the environment names. the port
// override exists for tests.
function send(body) {
  return new Promise((resolve, reject) => {
    const options = {
      method: 'POST',
      agent: false,
      timeout: JOB_SEND_TIMEOUT_MS,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(body) },
    }
    const request = http.request(logsUrl(process.env.AGENT_USAGE_PORT), options, (response) => {
      response.resume()
      response.on('end', () => (response.statusCode < 300 ? resolve() : reject(new Error(`HTTP ${response.statusCode}`))))
    })
    request.on('timeout', () => request.destroy(new Error('no answer')))
    request.on('error', reject)
    request.end(body)
  })
}

async function taskPass(now) {
  const pairs = readPairs()
  try {
    const gh = findGh()
    const [closedSinceDate] = new Date(now - KEPT_MS).toISOString().split('T')
    // open issues and those closed lately, not those lately updated: setting a
    // field does not change an issue's update time.
    for (const terms of ['is:open', `is:closed closed:>=${closedSinceDate}`]) {
      for await (const issue of search(gh, `user:${OWNER} is:issue ${terms}`)) remember(pairs, issue, now)
    }
  } catch (error) {
    // what is already known is still sent.
    warn(`gh failed: ${reason(error)}`)
  }

  // negated, so that a pair without a numeric time goes too.
  for (const [key, pair] of Object.entries(pairs)) {
    if (!(now - pair.seenAt <= KEPT_MS)) delete pairs[key]
  }
  writeState(stateFile, { pairs })

  if (Object.keys(pairs).length > 0) {
    try {
      await send(payload(Object.values(pairs), now))
    } catch (error) {
      warn(`Alloy did not take the records: ${error.message}`)
    }
  }
}

// a GraphQL query for the work pass, within the time that the pass has left.
function workQueries(gh, deadline) {
  return async (query, variables) => {
    const args = ['api', 'graphql', '-f', `query=${query}`]
    for (const [name, value] of Object.entries(variables)) {
      // -F sends a number as one; -f keeps a string as it is, and a key that
      // ends in [] adds to a list.
      if (Array.isArray(value)) args.push(...value.flatMap((item) => ['-f', `${name}[]=${item}`]))
      else if (value !== null) args.push(typeof value === 'number' ? '-F' : '-f', `${name}=${value}`)
    }
    const ask = () => {
      const left = deadline - Date.now()
      if (left <= 0) throw new Error('out of time')
      return askGh(gh, args, Math.min(GH_TIMEOUT_MS, left))
    }
    try {
      return await ask()
    } catch {
      // a pass makes over a hundred requests, and one lost connection would
      // cost all of them. they only read, so one is safe to repeat.
      return ask()
    }
  }
}

function isWorkDue(now) {
  try {
    const since = now - JSON.parse(readFileSync(workStateFile, 'utf8')).attemptedAt
    return !(since >= 0 && since < WORK_INTERVAL_MS - WORK_SLACK_MS)
  } catch {
    return true
  }
}

async function sixHourPass(now) {
  if (!isWorkDue(now)) return
  // noted first, so that a pass that fails or is stopped waits its turn again.
  writeState(workStateFile, { attemptedAt: now })
  // loaded here, so that a fault in it cannot stop the tasks.
  const { workPass } = await import('./agent-usage-work.mjs')
  const gql = workQueries(findGh(), now + WORK_TIME_LIMIT_MS)
  const { items, pass } = await workPass({ gql, owner: OWNER, passAt: now, measured: SESSION })
  const post = (records) => {
    const loggedAt = Date.now()
    return send(JSON.stringify(batchLogRequest(records.map((record) => ({ ...record, loggedAt })))))
  }
  if (items.length > 0) await post(items)
  // only once Alloy has the items: this record says that the pass is whole.
  await post([pass])
}

// the tasks go first, so that the longer pass cannot hold them back, and a
// failure of either pass does not stop the other.
try {
  await taskPass(Date.now())
} catch (error) {
  warn(`the task pass failed: ${reason(error)}`)
  process.exitCode = 1
}
try {
  await sixHourPass(Date.now())
} catch (error) {
  // as when gh fails above, the run itself succeeds and a later one tries again.
  warn(`the work pass failed: ${reason(error)}`)
}
