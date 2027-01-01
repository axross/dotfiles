// a start publishes its record and takes its drive lock before the release can check for children.
import { CONVERSATION_ID, HOSTS } from './contract.mjs';
import { Refusal } from './errors.mjs';
import { conversationsOf, isOpenAnywhere, mayHavePane } from './occupant.mjs';
import { isLookedAfter } from './others.mjs';
import { predecessors } from './presence.mjs';

export const REPORTED_SINCE = 'it sent its final report meanwhile, so release it again';
export const CANCELLED = 'the call was cancelled, so no further step was started; release it again';

export function checkCancellation({ signal }) {
  if (signal?.aborted) throw new Refusal(CANCELLED);
}

// a /clear keeps the same launches, including when it happens between a check and a start.
async function sessionKey(store, { host, conversation }) {
  const previous = host === 'claude' ? await predecessors(store.root, conversation) : [];
  return `${host}:${previous.at(-1) ?? conversation}`;
}

export async function claimStart({ store, caller }, find) {
  const key = await sessionKey(store, caller);
  let unlock;
  try {
    const id = await store.withLock(`start:${key}`, async () => {
      if (await store.isLocked(`release:${key}`)) throw new Refusal('your session is being released, so no launch starts or continues');
      const launchId = await find();
      unlock = await store.tryLock(`drive:${launchId}`);
      return launchId;
    });
    return { id, unlock };
  } catch (error) {
    await unlock?.();
    throw error;
  }
}

// once a release has acted there is no assignment to accept or report on. a closing flag alone
// may belong to a dead server, so it holds both operations back only while the drive lock is held.
export async function assertNotReleasing(store, record) {
  if (record.release?.acted || record.release?.closing && await store.isLocked(`drive:${record.launch_id}`)) {
    throw new Refusal('this launch is being released, or was released');
  }
}

function holdsResources(record) {
  // a session that released itself leaves its pane for the human to close.
  if (record.release?.settled) return false;
  if (record.pane || mayHavePane(record)) return true;
  // the pane can be gone while its conversation is still open elsewhere.
  if (record.release?.acted) return true;
  return Object.values(record.place?.made ?? {}).some(Boolean) || !['accepted', 'failed'].includes(record.stage);
}

export async function assertReleaseReady(context, record, role) {
  if (role === 'starter') return;
  const { store } = context;
  const releasee = { host: record.child.host, conversations: await conversationsOf(store, record.child) };
  const { records, unreadable } = await store.scan();
  // the store recognizes a record by its header. for release we also have to know whose launch it is.
  const isInvalidParent = ({ parent }) => !HOSTS.includes(parent.host) ||
    typeof parent.conversation !== 'string' || !CONVERSATION_ID.test(parent.conversation);
  if (unreadable.length || records.some(isInvalidParent)) {
    throw new Refusal('a launch record is unreadable, so the session may still have children to release');
  }
  const held = [];
  for (const other of records) {
    if (other.launch_id === record.launch_id || !isLookedAfter(other, releasee)) continue;
    if (holdsResources(other) || await store.isLocked(`drive:${other.launch_id}`)) held.push(other.launch_id);
  }
  if (held.length) throw new Refusal(`its own launches still hold resources, so release them first: ${held.join(', ')}`);
  if (role === 'self' && record.kind === 'child') {
    const parents = await conversationsOf(store, record.parent);
    if (await isOpenAnywhere(context, record.parent.host, parents)) {
      throw new Refusal('your parent session is open, so it releases you; send it your final report');
    }
  }
}

// the caller holds the launch's drive lock. a start and a release each take their own lock before
// checking the other's, so neither waits for the other while asking the human or running a program.
async function reserveRelease(store, child) {
  const key = await sessionKey(store, child);
  const unlock = await store.tryLock(`release:${key}`);
  if (!unlock) throw new Refusal('another call is releasing this session; try again later');
  try {
    if (await store.isLocked(`start:${key}`)) throw new Refusal('this session is starting a launch; try again later');
    return unlock;
  } catch (error) {
    await unlock();
    throw error;
  }
}

// use the record that the decision was made on. a report or acceptance that won the record lock
// first invalidates it, and one that comes later sees closing. never hold this guard across a question.
export async function withReleaseGuard(context, record, role, effect) {
  const { store } = context;
  const id = record.launch_id;
  let wasClosing;
  const unlock = record.child && await reserveRelease(store, record.child);
  try {
    await store.update(id, current => {
      if (current.child?.host !== record.child?.host || current.child?.conversation !== record.child?.conversation || current.kind !== record.kind) {
        throw new Refusal('the assignment changed meanwhile, so release it again');
      }
      if (current.outcome !== record.outcome) throw new Refusal(REPORTED_SINCE);
      current.release ??= {};
      // a previous server may have closed the pane before it could record the result.
      wasClosing = current.release.closing;
      delete current.release.settled;
      current.release.closing = true;
    });
    try {
      await assertReleaseReady(context, record, role);
      checkCancellation(context);
      return await effect();
    } finally {
      if (!wasClosing && await store.read(id)) await store.update(id, current => { delete current.release.closing; });
    }
  } finally {
    await unlock?.();
  }
}
