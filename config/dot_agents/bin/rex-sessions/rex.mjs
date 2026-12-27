// the only place that knows the rex command line.
import { run } from './exec.mjs';
import { Refusal, redact } from './errors.mjs';

const TERMINAL = 'com.superlogical.terminal';
const UNKNOWN_BLOCK = 3;

// a pane can stay after its program ended: rex then names no program and keeps how it exited.
export const hasExited = found => !found?.child && Boolean(found?.last_exit);

export function createRex({ executable, env, cwd, timeout = 20_000 }) {
  const call = args => run(executable, args, { env, cwd, timeout });
  const failure = (args, result) => new Refusal(`rex ${args.slice(0, 2).join(' ')} failed: ${redact(result.stderr.trim().split('\n')[0] || `exit ${result.code}`)}`);
  async function text(args) {
    const result = await call(args);
    if (result.code !== 0) throw failure(args, result);
    return result.stdout;
  }
  async function json(args) {
    const output = await text(args);
    try { return JSON.parse(output); }
    catch { throw new Refusal(`rex ${args.slice(0, 2).join(' ')} returned invalid data`); }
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
  async function blockIds() {
    const ids = (await text(['block', 'ls', '-A', '-q', '--short=false'])).split('\n').map(line => line.trim()).filter(Boolean);
    if (!ids.length) throw new Refusal('rex listed no block at all');
    return new Set(ids);
  }

  // true or false only when rex says so; anything else throws.
  async function exists(session, block) {
    const args = ['block', 'inspect', '-s', session, block, '--json'];
    const result = await call(args);
    if (result.code === 0) return true;
    if (result.code === UNKNOWN_BLOCK) return false;
    throw failure(args, result);
  }

  async function terminalPanes() {
    const result = [];
    for (const { session_id: sessionId, label: sessionLabel } of await sessions()) {
      let found;
      try { found = await blocks(sessionId); }
      catch (error) {
        // a session that is gone by now holds no pane.
        if (!(await sessions()).some(session => session.session_id === sessionId)) continue;
        throw error;
      }
      for (const block of found) {
        if (block.creator_name !== TERMINAL) continue;
        result.push({ sessionId, sessionLabel, windowId: block.window_id, blockId: block.block_id, label: block.label || '' });
      }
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
    sessions, blocks, windows, processOf, titleOf, blockIds, exists, terminalPanes, capture,
    openTab, openSession, renameWindow, renameBlock, closeBlock,
  };
}
