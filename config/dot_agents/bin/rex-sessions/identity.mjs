// who is calling, from what the host publishes and never from a tool argument.
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { CONVERSATION_ID, HOSTS } from './contract.mjs';
import { Refusal, reportFailure } from './errors.mjs';
import { isAbsolutePath, pathFor, processName, shimAncestors, shimmedProgram } from './platform.mjs';

const SESSION_FILE_BYTES = 64 * 1024;
const SHORTEST_CUT_TITLE_ID = 32; // 29 characters and "..."
const SCAN_WIDTH = 8;

// whether `entry` of a record is the caller: its conversation, or one that the caller's /clear followed.
export const isCaller = (entry, caller) => Boolean(entry) && entry.host === caller.host && caller.conversations.includes(entry.conversation);

export function ancestry(table, pid) {
  const chain = [];
  const seen = new Set([pid]);
  for (let next = table.get(pid)?.ppid; table.has(next) && !seen.has(next); next = table.get(next).ppid) {
    seen.add(next);
    chain.push(table.get(next));
  }
  return chain;
}

// what Claude Code publishes for one process, or undefined.
export async function claudeSessionFile(pid, { env, home, platform }) {
  if (!Number.isSafeInteger(pid)) return undefined;
  const path = pathFor(platform);
  const configuration = isAbsolutePath(env.CLAUDE_CONFIG_DIR, platform) ? env.CLAUDE_CONFIG_DIR : path.join(home, '.claude');
  // only this one file is opened: the folder also holds key files, which are never listed or read.
  const file = path.join(configuration, 'sessions', `${pid}.json`);
  try {
    if ((await stat(file)).size <= SESSION_FILE_BYTES) return JSON.parse(await readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return undefined;
  }
  reportFailure('a session file of Claude Code is unreadable');
  return undefined;
}

async function claudeConversation(pid, dependencies) {
  const { platform } = dependencies;
  const session = await claudeSessionFile(pid, dependencies);
  if (!CONVERSATION_ID.test(session?.sessionId ?? '')) throw new Refusal('cannot tell who is calling: Claude Code publishes no session for its process');
  return { conversation: session.sessionId, cwd: isAbsolutePath(session.cwd, platform) ? session.cwd : null };
}

// what Codex says of the turn. it tells a subagent's call apart, so one that cannot be read refuses the call.
function turnMetadata(meta) {
  let value = meta?.['x-codex-turn-metadata'] ?? {};
  if (typeof value === 'string') {
    try { value = JSON.parse(value); }
    catch { value = null; }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Refusal('cannot tell who is calling: Codex sent turn metadata that cannot be read');
  }
  return value;
}

export function codexConversation(meta, { platform = process.platform } = {}) {
  const turn = turnMetadata(meta);
  const thread = meta?.threadId;
  if (!CONVERSATION_ID.test(thread ?? '') || (turn.thread_id && turn.thread_id !== thread)) throw new Refusal('cannot tell who is calling: Codex sent no conversation id');
  if ((meta.sessionId && meta.sessionId !== thread) || turn.thread_source === 'subagent' || turn.parent_thread_id || turn.subagent_kind) {
    throw new Refusal('a subagent cannot use these tools');
  }
  const state = meta['codex/sandbox-state-meta'] ?? null;
  let cwd = state?.sandboxCwd ?? null;
  if (typeof cwd === 'string' && cwd.startsWith('file:')) {
    try { cwd = fileURLToPath(cwd); } catch { cwd = null; }
  }
  cwd = isAbsolutePath(cwd, platform) ? cwd : null;
  return { conversation: thread, cwd, sandbox: { mode: turn.sandbox_mode ?? null, state, cwd } };
}

// the calling host and conversation. it needs no rex.
export async function identifyHost(meta, dependencies) {
  const table = await dependencies.processTable();
  const above = ancestry(table, dependencies.selfPid);
  const index = above.findIndex(entry => HOSTS.includes(entry.name));
  if (index < 0) throw new Refusal('cannot tell who is calling: no Claude Code or Codex process is above this server');
  const chain = above.slice(index);
  const host = chain[0].name;
  const conversation = host === 'codex'
    ? codexConversation(meta, dependencies)
    : await claudeConversation(chain[0].pid, dependencies);
  return { host, ...conversation, chain, table };
}

async function mapBounded(items, action) {
  const results = [];
  for (let index = 0; index < items.length; index += SCAN_WIDTH) {
    results.push(...await Promise.all(items.slice(index, index + SCAN_WIDTH).map(action)));
  }
  return results;
}

// runs a read on every pane. a pane that closed meanwhile is skipped; any other failure stops the scan,
// because a skipped pane could hide a second match.
export async function scanPanes(rex, panes, read) {
  return (await mapBounded(panes, async pane => {
    try { return await read(pane); }
    catch (error) {
      if (!(await rex.blockIds()).has(pane.blockId)) return null;
      throw new Refusal(`a pane could not be read, so what the panes run is unproven (${error.message})`);
    }
  })).filter(Boolean);
}

function only(matches, conversationDescription) {
  if (matches.length === 1) return matches[0];
  throw new Refusal(matches.length
    ? `several panes ${conversationDescription}; this session's own pane is unproven`
    : `no pane ${conversationDescription}; this session's own pane is unproven`);
}

// refuses when another agent runs between `from` and the pane's first program.
function assertNotNested(table, from, childPid, platform) {
  const chain = [table.get(from), ...ancestry(table, from)].filter(Boolean);
  const end = chain.findIndex(entry => entry.pid === childPid);
  if (end < 0) throw new Refusal('the calling process does not run under the pane that would be its own');
  const shims = new Set(shimAncestors(chain, platform).map(entry => entry.pid));
  if (chain.slice(1, end + 1).some(entry => HOSTS.includes(entry.name) && !shims.has(entry.pid))) {
    throw new Refusal('this agent runs below another agent session, which these tools refuse');
  }
}

async function claudePane(caller, panes, { rex, platform }) {
  const above = new Set(caller.chain.map(entry => entry.pid));
  const pane = only(await scanPanes(rex, panes, async candidate => {
    const found = await rex.processOf(candidate.sessionId, candidate.blockId);
    return above.has(found.child?.pid) ? { ...candidate, childPid: found.child.pid } : null;
  }), 'runs this session');
  assertNotNested(caller.table, caller.chain[0].pid, pane.childPid, platform);
  return pane;
}

// the processes that rex can name for one program of a pane. mise's shim on Windows stays above what it starts, and
// rex can name either end of that chain. the process table is read once, and only there.
export function paneProcesses({ processTable, platform }) {
  let table;
  const read = () => table ??= processTable();
  // the program that a shim in the pane started, or the pane's program itself.
  const program = async pid => platform === 'win32' ? shimmedProgram(await read(), pid) ?? pid : pid;
  // `pid` and the other end of its chain, whichever end it is.
  const ends = async pid => {
    if (platform !== 'win32') return [pid];
    const entries = await read();
    const shim = entries.get(entries.get(entries.get(pid)?.ppid)?.ppid)?.pid;
    return [...new Set([pid, await program(pid), ...shimmedProgram(entries, shim) === pid ? [shim] : []])];
  };
  return { program, ends };
}

// the part of a Codex title that holds its conversation id.
export const titleTail = reply => String(reply?.title ?? '').split(' | ').at(-1);

// `pids` are the processes of the pane's program: only they can have set its title.
export function titleShows(reply, conversation, pids) {
  const last = titleTail(reply);
  return pids.includes(reply?.owner?.pid) && (last === conversation ||
    (last.length >= SHORTEST_CUT_TITLE_ID && last.endsWith('...') && conversation.startsWith(last.slice(0, -3))));
}

// the panes whose Codex program shows `conversation` in its title, each with the processes that run there.
export function panesShowing(dependencies, panes, conversation) {
  const { rex } = dependencies;
  const processes = paneProcesses(dependencies);
  return scanPanes(rex, panes, async pane => {
    const { child, foreground } = await rex.processOf(pane.sessionId, pane.blockId);
    if (processName(foreground?.name) !== 'codex') return null;
    const title = await rex.titleOf(pane.sessionId, pane.blockId);
    return titleShows(title, conversation, await processes.ends(foreground.pid)) ? { ...pane, childPid: child?.pid, foregroundPid: foreground.pid } : null;
  });
}

async function codexPane(caller, panes, dependencies) {
  const { platform, processArgs } = dependencies;
  const pane = only(await panesShowing(dependencies, panes, caller.conversation), 'shows this Codex conversation in its title');
  const [hostProcess] = caller.chain;
  const isPaneProgram = [hostProcess, ...shimAncestors(caller.chain, platform)].some(entry => entry.pid === pane.foregroundPid);
  if (!isPaneProgram) {
    const args = ` ${await processArgs(hostProcess.pid)} `;
    if (!args.includes(' app-server ') || !args.includes(' --managed-daemon ')) {
      throw new Refusal('the pane that shows this conversation does not run it');
    }
  }
  assertNotNested(caller.table, isPaneProgram ? hostProcess.pid : pane.foregroundPid, pane.childPid, platform);
  return pane;
}

// the one rex pane of the caller, proven. returns it with every terminal pane that was listed.
export async function provePane(caller, dependencies) {
  const panes = await dependencies.rex.terminalPanes();
  const pane = caller.host === 'codex'
    ? await codexPane(caller, panes, dependencies)
    : await claudePane(caller, panes, dependencies);
  return { ...caller, pane, panes };
}
