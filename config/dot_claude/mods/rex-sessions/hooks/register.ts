// the session's side of the rex-sessions tools: it shows the server that it runs, turns a notice file into
// a plugin prompt, reports a /clear, keeps the tools from subagents and prints the server's questions to the
// human. it makes no model call.

import type { EngineInterface, Register } from 'claude-code'

import {
  CLAIMED_SUFFIX,
  CONVERSATION_ID,
  DROPPED_SUFFIX,
  HEARTBEAT_MS,
  INBOX,
  MESSAGE_ID,
  MOVES,
  POLL_MS,
  PRESENCE,
  READ_ABOVE,
  defaultStateRoot,
  isRelation,
  noticeText,
} from './contract.mjs'

// written out, so that `claude plugin validate` can read which calls the hook gates.
const OUR_TOOLS = /^mcp__plugin_rex-sessions_rex-sessions__/
// how Claude Code names this plugin's server.
const OUR_SERVER = 'plugin:rex-sessions:rex-sessions'
// `$.ui.log` draws the first 2,000 characters of a call.
const LOG_CHARACTERS = 1900
const UNPRINTED = 'rex-sessions could not print its question, so it declined it.'
const UNFOLLOWED = 'rex-sessions could not record this /clear, so this session no longer has its parent, children and messages.'
const UNCARRIED = 'rex-sessions could not carry a waiting notice over this /clear; list the sessions to see what is unread.'
// empty for the default. a live test sets this to the absolute path that it has .mcp.json pass as --state-dir.
const STATE_DIR = ''

// all of this may start over with a reload, which runs session.start again.
let root: string | undefined // set only in an interactive terminal session
let marked = { id: '', markedAt: 0 }
let clearedId = ''
let isBusy = false

/** the lines of a question, each short enough for one `$.ui.log` call, which draws no line break. */
function logLines(message: string): string[] {
  const lines: string[] = []
  for (const [index, line] of message.split(/\r\n|\r|\n/).entries()) {
    // the line under the title points here from the dialog.
    if (index === 1 && line === READ_ABOVE) continue
    let piece = ''
    // by code point, so that no surrogate pair is cut.
    for (const character of line.replaceAll('\t', '    ')) {
      if (piece.length + character.length > LOG_CHARACTERS) {
        lines.push(piece)
        piece = ''
      }
      piece += character
    }
    lines.push(piece || ' ')
  }
  return lines
}

async function readRoot($: EngineInterface): Promise<string | undefined> {
  const isWindows = (await $.session.info()).platform === 'windows'
  const home = isWindows ? await $.env.get('USERPROFILE') : await $.env.get('HOME')
  return home ? STATE_DIR || defaultStateRoot(home, isWindows) : undefined
}

async function mark($: EngineInterface, id: string): Promise<void> {
  const markedAt = await $.clock.now()
  await $.fs.write(`${root}/${PRESENCE}/${id}`, String(markedAt))
  marked = { id, markedAt }
}

async function list($: EngineInterface, folder: string): Promise<string[]> {
  try {
    return (await $.fs.list(folder)).map(entry => entry.name).sort()
  } catch {
    // the server makes the folder with the first notice.
    return []
  }
}

/**
 * a submission resolves once the notice entered, so the claim goes only then. one that did not enter is marked,
 * so that the sender is not told that it waits for the reading.
 */
async function submit($: EngineInterface, text: string, claimed: string, dropped: string): Promise<void> {
  let isEntered = false
  try {
    isEntered = (await $.prompt.submit({ text, wait: false })).drop === undefined
  } catch {
    // as a drop.
  }
  if (isEntered) await $.fs.remove(claimed)
  else await $.fs.rename(claimed, dropped)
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
      // marked, not removed: the sender is then not told that the recipient has yet to read it.
      await $.fs.rename(claimed, `${folder}/${name}${DROPPED_SUFFIX}`).catch(() => {})
      continue
    }
    // not awaited: a busy turn can hold it, and the next notice must not wait.
    void submit($, noticeText(messageId, notice.relation), claimed, `${folder}/${name}${DROPPED_SUFFIX}`).catch(() => {})
  }
}

async function tick($: EngineInterface): Promise<void> {
  if (!root) return
  const id = await $.session.id()
  if (!CONVERSATION_ID.test(id)) return
  if (id !== marked.id || (await $.clock.now()) - marked.markedAt >= HEARTBEAT_MS) await mark($, id)
  await claim($, id)
}

/** the new conversation of a /clear goes on with what the old one had. */
async function follow($: EngineInterface, from: string, to: string): Promise<void> {
  if (!root || from === to || !CONVERSATION_ID.test(from) || !CONVERSATION_ID.test(to)) return
  const move = `${root}/${MOVES}/${to}.json`
  try {
    // written beside its place and renamed into it, so that the server reads no part of it.
    await $.fs.write(`${move}.tmp`, JSON.stringify({ from, to }))
    await $.fs.rename(`${move}.tmp`, move)
  } catch {
    await $.fs.remove(`${move}.tmp`).catch(() => {})
    $.ui.log(UNFOLLOWED)
    return
  }
  // a mark that fails is made again by the next tick.
  await mark($, to).catch(() => {})
  let isCarried = true
  for (const name of await list($, `${root}/${INBOX}/${from}`)) {
    if (name.endsWith('.json')) {
      await $.fs.rename(`${root}/${INBOX}/${from}/${name}`, `${root}/${INBOX}/${to}/${name}`).catch(() => { isCarried = false })
    }
  }
  if (!isCarried) $.ui.log(UNCARRIED)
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
      clearedId = e.reason === 'clear' ? e.sessionId : ''
      marked = { id: '', markedAt: 0 }
      await $.fs.remove(`${root}/${PRESENCE}/${e.sessionId}`).catch(() => {})
    }
    return next(e)
  })

  on('classic.SessionStart', async ($, e, next) => {
    if (e.source === 'clear') await follow($, clearedId, e.session_id).catch(() => {})
    return next(e)
  })

  // Claude Code's dialog shows the first three lines of a question, so all of it goes above the dialog. a
  // block declines the question, so that nothing is accepted unseen. `$.ui.log` answers nothing, so only a
  // failure that throws here is seen.
  on('classic.Elicitation', ($, e, next) => {
    if (e.mcp_server_name !== OUR_SERVER) return next(e)
    for (const line of logLines(e.message)) $.ui.log(line)
    return next(e)
  }).catch(($, e, next) => (next.called || e.mcp_server_name !== OUR_SERVER ? next(e) : { block: UNPRINTED }))

  on('tool.call', { tool: OUR_TOOLS }, ($, e, next) =>
    // a subagent's or a teammate's loop has an agent id; the main conversation has none.
    e.agentId === undefined ? next(e) : { deny: 'The rex-sessions tools are not for subagents or teammates.' },
  ).catch(($, e, next) => (next.called ? next(e) : { deny: 'rex-sessions could not check who is calling.' }))
}
