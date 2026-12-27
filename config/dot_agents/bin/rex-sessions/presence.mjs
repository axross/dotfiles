// what the Claude Code mod reports: that it runs in a conversation, and which conversation followed a /clear.
import { readFile, readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CONVERSATION_ID, MOVES, PRESENCE, PRESENCE_STALE_MS } from './contract.mjs';
import { Refusal } from './errors.mjs';
import { sleep } from './store.mjs';

const MOVE_BYTES = 1024;
const MOVES_FOLLOWED = 100;
const PRESENCE_POLL_MS = 200;

export async function isPresent(root, conversation) {
  if (!CONVERSATION_ID.test(conversation)) return false;
  try {
    const age = Date.now() - (await stat(join(root, PRESENCE, conversation))).mtimeMs;
    return age <= PRESENCE_STALE_MS;
  } catch { return false; }
}

// a mark goes stale while the machine sleeps, so the mod gets a moment to refresh it.
export async function requirePresence(root, conversation, graceMs) {
  const deadline = Date.now() + graceMs;
  while (!await isPresent(root, conversation)) {
    if (Date.now() >= deadline) throw new Refusal('the rex-sessions mod is not running in this Claude Code session, so these tools refuse; tell the human');
    await sleep(Math.min(PRESENCE_POLL_MS, graceMs));
  }
}

// the conversation that `id` followed by a /clear in the same process, or null.
async function movedFrom(root, id) {
  try {
    const file = join(root, MOVES, `${id}.json`);
    const info = await stat(file);
    if (info.size > MOVE_BYTES) return null;
    const { from, to } = JSON.parse(await readFile(file, 'utf8'));
    return to === id && CONVERSATION_ID.test(from) ? { from, at: info.mtimeMs } : null;
  } catch { return null; }
}

// the conversations that this one followed, newest first.
export async function predecessors(root, conversation) {
  const seen = [conversation];
  for (let current = conversation; seen.length <= MOVES_FOLLOWED;) {
    const move = await movedFrom(root, current);
    if (!move || seen.includes(move.from)) break;
    seen.push(move.from);
    current = move.from;
  }
  return seen.slice(1);
}

// the conversations that followed this one, newest move first.
export async function successors(root, conversation) {
  let names;
  try { names = await readdir(join(root, MOVES)); }
  catch { return []; }
  const moves = [];
  for (const name of names) {
    const to = name.replace(/\.json$/, '');
    if (!name.endsWith('.json') || !CONVERSATION_ID.test(to)) continue;
    const move = await movedFrom(root, to);
    if (move) moves.push({ ...move, to });
  }
  const found = [];
  const queue = [conversation];
  while (queue.length && found.length < MOVES_FOLLOWED) {
    const from = queue.shift();
    for (const move of moves) {
      if (move.from !== from || move.to === conversation || found.some(entry => entry.to === move.to)) continue;
      found.push(move);
      queue.push(move.to);
    }
  }
  return found.sort((a, b) => b.at - a.at).map(move => move.to);
}
