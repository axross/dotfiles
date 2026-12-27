// the session's side of the rex-sessions tools: it shows the server that it runs, turns a notice file into
// a plugin prompt, reports a /clear and keeps the tools from subagents. it makes no model call.

import type { EngineInterface, Register } from 'claude-code'

import {
  CLAIMED_SUFFIX,
  CONVERSATION_ID,
  HEARTBEAT_MS,
  INBOX,
  MESSAGE_ID,
  MOVES,
  POLL_MS,
  PRESENCE,
  isRelation,
  noticeText,
} from './contract.mjs'
import { stateRoot } from './state-root.mjs'

// written out, so that `claude plugin validate` can read which calls the hook gates.
const OUR_TOOLS = /^mcp__plugin_rex-sessions_rex-sessions__/

// all of this may start over with a reload, which runs session.start again.
let root: string | undefined // set only in an interactive terminal session
let marked = { id: '', at: 0 }
let cleared = ''
let isBusy = false

async function readRoot($: EngineInterface): Promise<string | undefined> {
  const isWindows = (await $.session.info()).platform === 'windows'
  const home = isWindows ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  return home ? stateRoot(home, isWindows) : undefined
}

async function mark($: EngineInterface, id: string): Promise<void> {
  const at = await $.clock.now()
  await $.fs.write(`${root}/${PRESENCE}/${id}`, String(at))
  marked = { id, at }
}

async function list($: EngineInterface, folder: string): Promise<string[]> {
  try {
    return (await $.fs.list(folder)).map(entry => entry.name).sort()
  } catch {
    // the server makes the folder with the first notice.
    return []
  }
}

/** a submission resolves once the notice entered, so the claim goes only then. */
async function submit($: EngineInterface, text: string, claimed: string): Promise<void> {
  const result = await $.prompt.submit({ text, wait: false })
  if (result.drop === undefined) await $.fs.remove(claimed)
}

async function claim($: EngineInterface, id: string): Promise<void> {
  const folder = `${root}/${INBOX}/${id}`
  for (const name of await list($, folder)) {
    const messageId = name.slice(0, -'.json'.length)
    if (!name.endsWith('.json') || !MESSAGE_ID.test(messageId)) continue
    const claimed = `${folder}/${name}${CLAIMED_SUFFIX}`
    try {
      await $.fs.rename(`${folder}/${name}`, claimed)
    } catch {
      continue // withdrawn or claimed meanwhile.
    }
    let notice: { message_id?: unknown; relation?: unknown } | undefined
    try {
      notice = JSON.parse(await $.fs.read(claimed))
    } catch {
      notice = undefined
    }
    // only the checked id and relation go on: nothing else of the file reaches the conversation.
    if (notice?.message_id !== messageId || !isRelation(notice.relation)) {
      await $.fs.remove(claimed).catch(() => {})
      continue
    }
    // not awaited: a busy turn can hold it, and the next notice must not wait. a failed one stays claimed.
    void submit($, noticeText(messageId, notice.relation), claimed).catch(() => {})
  }
}

async function tick($: EngineInterface): Promise<void> {
  if (!root) return
  const id = await $.session.id()
  if (!CONVERSATION_ID.test(id)) return
  if (id !== marked.id || (await $.clock.now()) - marked.at >= HEARTBEAT_MS) await mark($, id)
  await claim($, id)
}

/** the new conversation of a /clear goes on with what the old one had. */
async function follow($: EngineInterface, from: string, to: string): Promise<void> {
  if (!root || from === to || !CONVERSATION_ID.test(from) || !CONVERSATION_ID.test(to)) return
  await $.fs.write(`${root}/${MOVES}/${to}.json`, JSON.stringify({ from, to }))
  await mark($, to)
  for (const name of await list($, `${root}/${INBOX}/${from}`)) {
    if (name.endsWith('.json')) {
      await $.fs.rename(`${root}/${INBOX}/${from}/${name}`, `${root}/${INBOX}/${to}/${name}`).catch(() => {})
    }
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    const result = await next(e)
    // claude -p and the SDK have nobody at the prompt, and the tools refuse them.
    if (!e.isInteractive || e.surface !== 'terminal') return result
    try {
      root = await readRoot($)
      if (!root) return result
      // a first turn that fails must not keep the later ones from running.
      await tick($).catch(() => {})
      $.clock.every(POLL_MS, async () => {
        if (isBusy) return
        isBusy = true
        try {
          await tick($)
        } catch {
          // the next tick tries again.
        } finally {
          isBusy = false
        }
      })
    } catch {
      // without a mark the server refuses, which says so to the agent.
    }
    return result
  })

  on('session.end', async ($, e, next) => {
    if (root) {
      // a /clear raises no session.start; the SessionStart hook below follows it.
      cleared = e.reason === 'clear' ? e.sessionId : ''
      marked = { id: '', at: 0 }
      await $.fs.remove(`${root}/${PRESENCE}/${e.sessionId}`).catch(() => {})
    }
    return next(e)
  })

  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'clear') await follow($, cleared, e.session_id).catch(() => {})
    return next(e)
  })

  on('tool.call', { tool: OUR_TOOLS }, ($, e, next) =>
    // a subagent's or a teammate's loop has an agent id; the main conversation has none.
    e.agentId === undefined ? next(e) : { deny: 'The rex-sessions tools are not for subagents or teammates.' },
  ).catch(($, e, next) => (next.called ? next(e) : { deny: 'rex-sessions could not check who is calling.' }))
}
