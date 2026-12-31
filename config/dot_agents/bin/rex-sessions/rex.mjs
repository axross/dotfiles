// the only place that knows the rex command line.
import { run } from './exec.mjs';
import { Refusal, redact } from './errors.mjs';

const TERMINAL = 'com.superlogical.terminal';
const FULL_BLOCK = /^block:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const CALL_MS = 20_000;

// a pane can stay after its program ended: rex then names no program and keeps how it exited.
export const hasExited = found => !found?.child && Boolean(found?.last_exit);

export function createRex({ executable, env, cwd }) {
  const call = args => run(executable, args, { env, cwd, timeout: CALL_MS });
  const commandOf = args => `rex ${args.slice(0, 2).join(' ')}`;
  const failure = (args, result) => new Refusal(`${commandOf(args)} failed: ${redact(result.stderr.trim().split('\n')[0] || `exit ${result.code}`)}`);
  async function text(args) {
    const result = await call(args);
    if (result.code !== 0) throw failure(args, result);
    return result.stdout;
  }
  async function json(args) {
    const output = await text(args);
    try { return JSON.parse(output); }
    catch { throw new Refusal(`${commandOf(args)} returned invalid data`); }
  }
  const list = (value, key) => {
    if (!Array.isArray(value?.[key])) throw new Refusal('rex returned a list in an unexpected form');
    return value[key];
  };

  const sessions = async () => list(await json(['session', 'ls', '--json']), 'sessions');
  const blocks = async session => list(await json(['block', 'ls', '-s', session, '--json']), 'blocks');
  const windows = async session => list(await json(['window', 'ls', '-s', session, '--json']), 'windows');
  const processOf = (session, block) => json(['block', 'call', '-s', session, '-b', block, 'process']);
  const titleOf = (session, block) => json(['block', 'call', '-s', session, '-b', block, 'title']);

  // every block id of every session. an empty answer proves nothing, so it is refused.
  async function blockIds({ requireFullIds = false } = {}) {
    const output = await text(['block', 'ls', '-A', '-q', '--short=false']);
    const lines = output.replace(/\r?\n$/, '').split(/\r?\n/);
    const ids = new Set(lines.map(line => line.trim()).filter(Boolean));
    if (!ids.size) throw new Refusal('rex listed no block at all');
    if (requireFullIds && (lines.length !== ids.size || lines.some(line => !FULL_BLOCK.test(line)))) {
      throw new Refusal('rex returned malformed or duplicate block ids');
    }
    return ids;
  }

  // where a block is by now, since a human can move a pane to another tab or session; null when it is in no
  // session. it throws when that is unsure.
  async function locate(block) {
    if (!(await blockIds()).has(block)) return null;
    for (const { session_id: session, label } of await sessions()) {
      let found;
      try { found = await blocks(session); }
      catch { continue; }
      const entry = found.find(candidate => candidate.block_id === block);
      if (entry) return { session, window: entry.window_id, session_name: label };
    }
    throw new Refusal('the pane is listed, but the session that holds it is not found');
  }

  // only for a session that the caller's own launch created. rex keeps it after the last pane closes.
  // the block listing and kill are separate commands, so a new block could still arrive between them.
  async function endEmptySession(session, callerSessionId) {
    const isId = id => typeof id === 'string' && /^[^\s-][^\s]*$/.test(id);
    if (!isId(session) || !isId(callerSessionId)) return 'failed';
    try {
      const ids = (await sessions()).map(entry => entry?.session_id);
      // the caller's own session must still be listed.
      if (!ids.includes(callerSessionId) || !ids.every(isId) || new Set(ids).size !== ids.length) return 'failed';
      if (!ids.includes(session)) return 'gone';
      if (session === callerSessionId) return 'nonempty';

      const found = await blocks(session);
      if (!found.every(block => isId(block?.block_id))) return 'failed';
      if (found.length) return 'nonempty';
      return (await call(['kill', session])).code === 0 ? 'ended' : 'failed';
    } catch {
      return 'failed';
    }
  }

  async function terminalPanes({ verifyListing = false } = {}) {
    const result = [];
    const seen = new Set();
    for (const { session_id: sessionId, label: sessionLabel } of await sessions()) {
      let found;
      try { found = await blocks(sessionId); }
      catch (error) {
        // a session that is gone by now holds no pane.
        if (!(await sessions()).some(session => session.session_id === sessionId)) continue;
        throw error;
      }
      for (const block of found) {
        if (verifyListing && (!block.creator_name || !block.block_id || seen.has(block.block_id))) {
          throw new Refusal('rex returned an incomplete or duplicate block');
        }
        seen.add(block.block_id);
        if (block.creator_name !== TERMINAL) continue;
        result.push({ sessionId, sessionLabel, windowId: block.window_id, blockId: block.block_id, label: block.label || '' });
      }
    }
    if (verifyListing) {
      // all blocks count here, including non-terminal panes.
      const ids = await blockIds();
      if (seen.size !== ids.size || [...ids].some(id => !seen.has(id))) throw new Refusal('the two pane listings disagree');
    }
    return result;
  }

  const capture = (session, window, block) => text(['capture', '-s', session, '-w', window, '-b', block, '--trim', '--unwrap']);
  const environment = assignments => assignments.flatMap(assignment => ['--env', assignment]);

  // creating calls return the raw result: after any failure a pane may still exist.
  const openTab = ({ session, directory, label, env: assignments, command }) =>
    call(['run', '-s', session, '--focus=false', '-c', directory, ...environment(assignments), '--label', label, '--json', '--', ...command]);
  const openSession = ({ directory, label, env: assignments, command }) =>
    call(['new', label, '-c', directory, '--window', label, ...environment(assignments), '--json', '--', ...command]);

  const renameWindow = (session, window, label) => text(['window', 'rename', '-s', session, window, label]);
  const renameBlock = (session, window, block, label) => text(['block', 'rename', '-s', session, '-w', window, block, label]);
  const closeBlock = (session, window, block) => text(['block', 'close', '-s', session, '-w', window, block]);

  return {
    windows, processOf, titleOf, blockIds, locate, endEmptySession, terminalPanes, capture,
    openTab, openSession, renameWindow, renameBlock, closeBlock,
  };
}
