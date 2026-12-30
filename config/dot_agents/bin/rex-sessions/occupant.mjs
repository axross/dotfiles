// who is in the pane of a launch by now, and whether a conversation is open anywhere. a pane is closed only
// when it still provably holds what the launch put there.
import { CONVERSATION_ID } from './contract.mjs';
import { ancestry, claudeSessionFile, paneProcesses, scanPanes, titleShows, titleTail } from './identity.mjs';
import { Refusal, reportFailure } from './errors.mjs';
import { CUT_TITLE_ID } from './others.mjs';
import { predecessors, successors } from './presence.mjs';
import { isClaudeDesktop, processName, shimmedProgram } from './platform.mjs';
import { hasExited } from './rex.mjs';
import { digest, sleep } from './store.mjs';

const CLOSE_CHECKS = 10;
// what Claude Code publishes while no turn runs and nothing waits on the human. with `shell`, a command that the
// session started in the background still runs, and closing its pane ends it.
const CLAUDE_AT_REST = ['idle', 'shell'];
// the line that Codex draws while a turn runs, such as "• Working (14s • esc to interrupt)". the prompt and a
// wrapped status line stand below it, so it is looked for further up than a question's keys.
const CODEX_WORKING = /^\s*[•◦]\s.*\(\d+[hms][^()]*esc to interrupt\)/;
const WORKING_LINES = 15;
// the keys that a question or an approval prompt of Codex shows, at the very foot of the screen.
const CODEX_ASKING = /\b(?:enter to (?:submit|confirm)|esc to cancel|f6 to decline)\b/i;
const ASKING_LINES = 5;

// a conversation and, for Claude Code, those that a /clear links it with: its relations follow them.
export async function conversationsOf(store, { host, conversation }) {
  if (host !== 'claude') return [conversation];
  return [...new Set([conversation, ...await successors(store.root, conversation), ...await predecessors(store.root, conversation)])];
}

async function claudeProcesses({ identity }, conversations) {
  const table = await identity.processTable();
  const found = [];
  for (const entry of table.values()) {
    if (entry.name !== 'claude') continue;
    if (identity.platform === 'win32' && shimmedProgram(table, entry.pid)) continue;
    const session = await claudeSessionFile(entry.pid, identity);
    if (!session && isClaudeDesktop(entry, identity)) continue;
    if (!CONVERSATION_ID.test(session?.sessionId ?? '')) throw new Refusal('a running Claude Code session cannot be identified');
    if (conversations.includes(session.sessionId)) {
      found.push({ pid: entry.pid, status: session.status, chain: [entry.pid, ...ancestry(table, entry.pid).map(above => above.pid)] });
    }
  }
  return found;
}

export const isPid = pid => Number.isSafeInteger(pid) && pid > 0;

// match the command prepared before rex opened the pane, including the unique launch id.
// ps joins arguments with spaces. Windows quotes arguments with spaces in the command line.
export function launchCommandDigest(command, platform) {
  const rendered = command.map(arg => platform === 'win32' && /\s/.test(arg) ? `"${arg}"` : arg);
  return digest(rendered.join(' '));
}

// the command line is never saved. read it between two observations of the same process.
export async function launchStart(identity, pid, expected) {
  try {
    const started = await identity.launchStartedAt(pid);
    const args = await identity.processArgs(pid);
    if (!args) return {};
    if (digest(args) !== expected) return { mismatch: true };
    if (!started) return {};
    const current = await identity.launchStartedAt(pid);
    if (!current) return {};
    return current === started ? { started } : { mismatch: true };
  } catch {
    return {};
  }
}

export async function launchProcessState({ identity, tools: { rex } }, { pane, choice }, session, child) {
  if (pane.foreign) return 'different';
  const membership = program => {
    if (!isPid(program?.pid) || !program.name || !isPid(pane.child_pid)) return 'unknown';
    return program.pid === pane.child_pid && processName(program.name) === choice.host ? 'same' : 'different';
  };
  const first = membership(child);
  if (first !== 'same') return first;
  if (!pane.child_program || !pane.command_digest || !pane.child_started) return 'unknown';
  if (pane.child_program !== choice.host) return 'different';
  const { started, mismatch } = await launchStart(identity, child.pid, pane.command_digest);
  // a process can exit or leave this block while the OS probes run.
  const last = membership((await rex.processOf(session, pane.block)).child);
  if (last !== 'same') return last;
  if (mismatch) return 'different';
  if (!started) return 'unknown';
  return started === pane.child_started ? 'same' : 'different';
}

export async function isLaunchProcess(context, record, session, child) {
  return await launchProcessState(context, record, session, child) === 'same';
}

async function codexPanes({ identity, caller, tools: { rex } }, conversations) {
  const panes = await rex.terminalPanes({ verifyListing: true });
  if (!panes.some(pane => pane.blockId === caller.pane.blockId)) throw new Refusal('the terminal list lacks the caller’s pane');
  const processes = paneProcesses(identity);
  const table = await identity.processTable();
  const codexRoots = new Set();
  for (const entry of table.values()) {
    if (entry.name !== 'codex') continue;
    codexRoots.add(entry.pid);
    for (const parent of ancestry(table, entry.pid)) codexRoots.add(parent.pid);
  }
  return scanPanes(rex, panes, async pane => {
    const found = await rex.processOf(pane.sessionId, pane.blockId);
    if (hasExited(found)) return null;
    if (!found.foreground?.name) throw new Refusal('a pane has no identifiable foreground program');
    if (!isPid(found.child?.pid) || !isPid(found.foreground.pid)) throw new Refusal('a pane has no process id');
    if (processName(found.foreground.name) !== 'codex') {
      if (processName(found.child.name) === 'codex' || codexRoots.has(found.child.pid)) {
        throw new Refusal('another foreground program obscures a Codex conversation');
      }
      return null;
    }
    const title = await rex.titleOf(pane.sessionId, pane.blockId);
    if (!isPid(title?.owner?.pid)) throw new Refusal('a Codex title has no process id');
    const pids = await processes.ends(found.foreground.pid);
    if (conversations.some(id => titleShows(title, id, pids))) return pane;
    // only a verified different conversation proves the one sought is absent.
    const other = titleTail(title);
    if (!(CONVERSATION_ID.test(other) || CUT_TITLE_ID.test(other)) || !titleShows(title, other, pids)) {
      throw new Refusal('a Codex conversation cannot be identified');
    }
    return null;
  });
}

export async function isOpenAnywhere(context, host, conversations) {
  return host === 'codex'
    ? (await codexPanes(context, conversations)).length > 0
    : (await claudeProcesses(context, conversations)).length > 0;
}

// the caller's own pane shows that the listing is complete.
async function listedBlocks(context) {
  const blocks = await context.tools.rex.blockIds({ requireFullIds: true });
  if (!blocks.has(context.caller.pane.blockId)) throw new Refusal('the list of panes lacks this session\'s own, so nothing is proven');
  return blocks;
}

// whether the launch may have opened a pane that its record does not name, and no human has said otherwise.
export const mayHavePane = record => !record.release?.pane_gone && ['creating', 'pane_unknown'].includes(record.stage);

function isCodexBusy(screen) {
  const lines = screen.split('\n').filter(line => line.trim());
  return lines.slice(-WORKING_LINES).some(line => CODEX_WORKING.test(line)) || lines.slice(-ASKING_LINES).some(line => CODEX_ASKING.test(line));
}

// `state` is 'none' when the launch opened no pane, 'unrecorded' when it may have one that the record does not
// name, 'gone', 'exited' (the pane stayed after its program ended), 'ours' or 'foreign'.
export async function observePane(context, record) {
  const { pane, child } = record;
  if (!pane) return { state: mayHavePane(record) ? 'unrecorded' : 'none' };
  const { rex } = context.tools;
  const location = await rex.locate(pane.block);
  if (!location) {
    if ((await listedBlocks(context)).has(pane.block)) throw new Refusal('the pane reappeared while checking its location');
    return { state: 'gone' };
  }
  const found = await rex.processOf(location.session, pane.block);
  const isMoved = Boolean(pane.moved) || location.session !== pane.session || location.window !== pane.window;
  const seen = { location, isMoved, pid: found.child?.pid ?? null };
  if (pane.foreign) return { ...seen, state: 'foreign' };
  if (hasExited(found)) return { ...seen, state: 'exited' };
  // a launch that no session accepted is known by the process that it started.
  if (!isPid(seen.pid)) return { ...seen, state: 'foreign' };
  if (!child) {
    const isOriginal = await isLaunchProcess(context, record, location.session, found.child);
    return { ...seen, state: isOriginal ? 'ours' : 'foreign' };
  }
  if (pane.child_pid && found.child?.pid !== pane.child_pid) return { ...seen, state: 'foreign' };
  const conversations = await conversationsOf(context.store, child);
  if (child.host === 'codex') {
    const title = await rex.titleOf(location.session, pane.block);
    const isCodex = processName(found.foreground?.name) === 'codex' && isPid(found.foreground.pid) && isPid(title?.owner?.pid);
    const pids = isCodex ? await paneProcesses(context.identity).ends(found.foreground.pid) : [];
    const isShown = isCodex && conversations.some(conversation => titleShows(title, conversation, pids));
    let isBusy = false;
    if (isShown) isBusy = isCodexBusy(await rex.capture(location.session, location.window, pane.block));
    return { ...seen, state: isShown ? 'ours' : 'foreign', isBusy };
  }
  const foreground = found.foreground;
  if (processName(foreground?.name) !== 'claude' || !isPid(foreground.pid)) return { ...seen, state: 'foreign' };
  const pids = await paneProcesses(context.identity).ends(foreground.pid);
  const inPane = (await claudeProcesses(context, conversations)).filter(entry => entry.chain.includes(seen.pid));
  if (inPane.length !== 1 || !pids.includes(inPane[0].pid)) return { ...seen, state: 'foreign' };
  const { status, pid: claudePid } = inPane[0];
  return { ...seen, state: 'ours', claudePid, isBusy: !CLAUDE_AT_REST.includes(status), hasBackgroundCommand: status === 'shell' };
}

export async function isOpenElsewhere(context, record, seen) {
  if (!record.child) return false;
  const conversations = await conversationsOf(context.store, record.child);
  if (record.child.host === 'codex') return (await codexPanes(context, conversations)).some(pane => pane.blockId !== record.pane?.block);
  return (await claudeProcesses(context, conversations)).some(entry => entry.pid !== seen.claudePid);
}

export async function waitForClose(pollMs, check) {
  for (let attempt = 0; attempt < CLOSE_CHECKS; attempt++) {
    if (await check()) return true;
    await sleep(pollMs);
  }
  return false;
}

export const hasEnded = async (context, pid) =>
  !pid || waitForClose(context.pollMs, async () => !(await context.identity.processTable()).has(pid));

export async function isStillRunning({ identity }, { pid, started }) {
  if (!(await identity.processTable()).has(pid)) return false;
  // without both timestamps the process might still use the workspace.
  if (!started) return true;
  const current = await identity.launchStartedAt(pid);
  return !current || current === started;
}

// closes the pane that `seen` proved, directly before. true only when it is then in no session.
export async function closePane(context, record, seen) {
  const { rex } = context.tools;
  const { block } = record.pane;
  if (!['ours', 'exited'].includes(seen.state) || block === context.caller.pane.blockId) return false;
  // the release can have waited on locks since the last observation.
  const current = await observePane(context, record);
  if (current.state === 'gone') return true;
  if (current.state !== seen.state || current.pid !== seen.pid || current.claudePid !== seen.claudePid || current.location.session !== seen.location.session ||
      current.location.window !== seen.location.window || current.isBusy !== seen.isBusy ||
      current.hasBackgroundCommand !== seen.hasBackgroundCommand || context.signal?.aborted) return false;
  const isGone = async () => !(await listedBlocks(context)).has(block);
  try {
    await rex.closeBlock(seen.location.session, seen.location.window, block);
  } catch {
    // the listing says what became of the pane.
    reportFailure('rex could not close a pane');
  }
  return waitForClose(context.pollMs, isGone);
}
