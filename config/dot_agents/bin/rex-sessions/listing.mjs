// the caller's parent and children, and on request the other agent sessions on this machine.
import { redact } from './errors.mjs';
import { isCaller } from './identity.mjs';
import { otherSessions } from './others.mjs';
import { hasExited } from './rex.mjs';

// the state of a launch that was not accepted.
function stateOf(record) {
  if (record.stage === 'failed' || record.error) return 'failed';
  if (record.question || record.stage === 'ready') return 'needs_human';
  if (record.stage === 'launched' || record.stage === 'pane_unknown') return 'unconfirmed';
  return record.stage === 'failing' ? 'failing' : 'starting';
}

// unread and expired unread messages that are addressed to the caller and belong to `launchId`.
function mailOf(messages, caller, launchId) {
  const mine = messages.filter(message => message.launch_id === launchId && !message.read_at && isCaller(message.to, caller));
  const expired = mine.filter(message => message.gone === 'expired').length;
  return { unread: mine.filter(message => !message.gone).length, expired: expired || undefined };
}

export async function listSessions(context, { include_others: includeOthers = false }) {
  const { store, caller, tools: { rex } } = context;
  const records = await store.list();
  const messages = await context.messages.list();
  const blocks = await rex.blockIds();
  const own = records.find(record => isCaller(record.child, caller));
  // where a pane is by now: a human can have moved it from the tab or rex session that the record names.
  const paneOf = block => caller.panes.find(pane => pane.blockId === block);
  // a pane that is gone, or that stayed after its program ended, runs nothing.
  const isRunning = async (session, block) => blocks.has(block) && !hasExited(await rex.processOf(paneOf(block)?.sessionId ?? session, block).catch(() => null));

  const parent = own?.kind === 'child' ? {
    host: own.parent.host,
    launch_id: own.launch_id,
    open: await isRunning(own.parent.session, own.parent.block),
    session: redact(paneOf(own.parent.block)?.sessionLabel ?? '') || undefined,
    pane: own.parent.block,
    ...mailOf(messages, caller, own.launch_id),
  } : undefined;

  // an independent launch is its starter's duty only until it was accepted.
  const mine = records.filter(record => isCaller(record.parent, caller) && (record.kind === 'child' || !record.child));
  const stateNow = async record => record.stage !== 'accepted' ? stateOf(record)
    : await isRunning(record.pane.session, record.pane.block) ? 'running' : 'ended';
  const children = await Promise.all(mine.map(async record => ({
    launch_id: record.launch_id,
    name: redact(record.label),
    kind: record.kind,
    state: await stateNow(record),
    outcome: record.outcome ?? undefined,
    // the child's own words, as data.
    summary: record.summary,
    summary_expired: record.summary_expired,
    ...mailOf(messages, caller, record.launch_id),
    agent: record.choice ? `${record.choice.host} ${record.choice.model}` : undefined,
    session: record.pane ? redact(paneOf(record.pane.block)?.sessionLabel ?? record.pane.session_name) : undefined,
    pane: record.pane?.block,
    worktree: record.place?.type === 'worktree' ? record.place.path : undefined,
    branch: record.place?.branch,
    directory: record.place?.type === 'directory' ? record.place.path : undefined,
  })));

  // messages from sessions that are neither: they have no line of their own.
  const unreadFromOthers = messages.filter(message => !message.launch_id && !message.read_at && !message.gone && isCaller(message.to, caller)).length;

  let others;
  if (includeOthers) {
    const related = new Set([caller.pane.blockId, own?.parent.block, ...records.filter(record => isCaller(record.parent, caller)).map(record => record.pane?.block)]);
    others = (await otherSessions(context, records, related))
      .map(({ name, host, folder, reference }) => ({ to: reference, name, host, folder }));
  }
  return { parent, children, unread_from_others: unreadFromOthers || undefined, others };
}
