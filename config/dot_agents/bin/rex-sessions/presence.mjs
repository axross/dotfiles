// what the Claude Code mod reports: that it runs in a conversation, and which conversation followed a /clear.
import { readFile, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CONVERSATION_ID, MOVES, PRESENCE, PRESENCE_STALE_MS } from './contract.mjs';
import { Refusal, reportFailure } from './errors.mjs';
import { namesIn, sleep } from './store.mjs';

const MOVE_BYTES = 1024;
const MARKER_BATCH = 16;
const PRESENCE_POLL_MS = 200;

export async function isPresent(root, conversation) {
  if (!CONVERSATION_ID.test(conversation)) return false;
  try {
    const ageMs = Date.now() - (await stat(join(root, PRESENCE, conversation))).mtimeMs;
    return ageMs <= PRESENCE_STALE_MS;
  } catch (error) {
    if (error.code !== 'ENOENT') reportFailure('a presence mark cannot be read');
    return false;
  }
}

// a mark goes stale while the machine sleeps, so the mod gets a moment to refresh it.
export async function requirePresence(root, conversation, graceMs) {
  const expiredAt = Date.now() + graceMs;
  while (!await isPresent(root, conversation)) {
    if (Date.now() >= expiredAt) throw new Refusal('the rex-sessions mod is not running in this Claude Code session, so these tools refuse; tell the human');
    await sleep(Math.min(PRESENCE_POLL_MS, graceMs));
  }
}

// the conversation that `id` followed by a /clear in the same process, or null.
async function movedFrom(root, id) {
  try {
    const file = join(root, MOVES, `${id}.json`);
    const info = await stat(file);
    if (info.size <= MOVE_BYTES) {
      const { from, to } = JSON.parse(await readFile(file, 'utf8'));
      if (to === id && CONVERSATION_ID.test(from)) return { from, movedAt: info.mtimeMs };
    }
  } catch (error) {
    if (error.code === 'ENOENT') return null;
  }
  reportFailure('a move record is unreadable');
  return null;
}

// the conversations that this one followed, newest first.
export async function predecessors(root, conversation) {
  const seen = new Set([conversation]);
  for (let current = conversation; ;) {
    const move = await movedFrom(root, current);
    if (!move || seen.has(move.from)) break;
    seen.add(move.from);
    current = move.from;
  }
  return [...seen].slice(1);
}

async function allMoves(root) {
  const moves = [];
  for (const name of await namesIn(join(root, MOVES))) {
    const to = name.replace(/\.json$/, '');
    if (!name.endsWith('.json') || !CONVERSATION_ID.test(to)) continue;
    const move = await movedFrom(root, to);
    if (move) moves.push({ ...move, to });
  }
  return moves;
}

// only moves from named conversations, released parties or their successors can change who a caller
// or recipient is taken to be after /clear. released parties survive only as digests.
export async function pruneMoves(root, named, hasReleasedMove, ageMs) {
  const moves = await allMoves(root);
  const cutoff = Date.now() - ageMs;
  if (!moves.some(move => move.movedAt <= cutoff)) return;
  const needed = new Set(named);
  const sources = [...new Set(moves.map(move => move.from))].filter(from => !needed.has(from));
  for (let start = 0; start < sources.length; start += MARKER_BATCH) {
    await Promise.all(sources.slice(start, start + MARKER_BATCH).map(async from => {
      if (await hasReleasedMove(from)) needed.add(from);
    }));
  }
  for (let size = 0; size !== needed.size;) {
    size = needed.size;
    for (const { from, to } of moves) if (needed.has(from)) needed.add(to);
  }
  for (const { from, to, movedAt } of moves) {
    if (!needed.has(from) && movedAt <= cutoff) await rm(join(root, MOVES, `${to}.json`), { force: true });
  }
}

// the conversations that followed this one, newest move first.
export async function successors(root, conversation) {
  const moves = await allMoves(root);
  const seen = new Set([conversation]);
  const found = [];
  const queue = [conversation];
  for (const from of queue) {
    for (const move of moves) {
      if (move.from !== from || seen.has(move.to)) continue;
      seen.add(move.to);
      found.push(move);
      queue.push(move.to);
    }
  }
  return found.sort((a, b) => b.movedAt - a.movedAt).map(move => move.to);
}
