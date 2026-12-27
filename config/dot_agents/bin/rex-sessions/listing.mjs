// the caller's parent and children, and on request the other agent sessions on this machine.
import { redact } from './errors.mjs';
import { scanPanes } from './identity.mjs';
import { processName } from './platform.mjs';

function stateOf(record, blocks) {
  if (record.stage === 'accepted') return blocks.has(record.pane.block) ? 'running' : 'ended';
  if (record.stage === 'failed' || record.error) return 'failed';
  if (record.question || record.stage === 'ready') return 'needs_human';
  if (record.stage === 'launched' || record.stage === 'pane_unknown') return 'unconfirmed';
  return record.stage === 'failing' ? 'failing' : 'starting';
}

export async function listSessions({ store, caller, tools }, { include_others: includeOthers = false }) {
  const { rex } = tools;
  const records = await store.list();
  const blocks = await rex.blockIds();
  const isCaller = entry => entry && entry.host === caller.host && entry.conversation === caller.conversation;
  const own = records.find(record => isCaller(record.child));
  const sessionName = id => redact(caller.panes.find(pane => pane.sessionId === id)?.sessionLabel ?? '');

  const parent = own?.kind === 'child' ? {
    host: own.parent.host,
    launch_id: own.launch_id,
    open: blocks.has(own.parent.block),
    session: sessionName(own.parent.session) || undefined,
    pane: own.parent.block,
  } : undefined;

  // an independent launch is its starter's duty only until it was accepted.
  const children = records.filter(record => isCaller(record.parent) && (record.kind === 'child' || !record.child)).map(record => ({
    launch_id: record.launch_id,
    name: redact(record.label),
    kind: record.kind,
    state: stateOf(record, blocks),
    outcome: record.outcome ?? undefined,
    unread: 0,
    agent: record.choice ? `${record.choice.host} ${record.choice.model}` : undefined,
    session: record.pane ? redact(record.pane.session_name) : undefined,
    pane: record.pane?.block,
    worktree: record.place?.type === 'worktree' ? record.place.path : undefined,
    branch: record.place?.branch,
    directory: record.place?.type === 'directory' ? record.place.path : undefined,
  }));

  let others;
  if (includeOthers) {
    const related = new Set([caller.pane.blockId, own?.parent.block, ...records.filter(record => isCaller(record.parent)).map(record => record.pane?.block)]);
    const tabs = new Map();
    const tabName = async pane => {
      if (!tabs.has(pane.sessionId)) tabs.set(pane.sessionId, rex.windows(pane.sessionId).catch(() => []));
      return (await tabs.get(pane.sessionId)).find(window => window.window_id === pane.windowId)?.label;
    };
    others = await scanPanes(rex, caller.panes.filter(pane => !related.has(pane.blockId)), async pane => {
      const { foreground } = await rex.processOf(pane.sessionId, pane.blockId);
      const host = processName(foreground?.name);
      if (host !== 'claude' && host !== 'codex') return null;
      const name = [pane.sessionLabel, await tabName(pane), pane.label].filter(Boolean).join(' / ');
      return { name: redact(name), host, folder: foreground.cwd ? redact(foreground.cwd) : undefined };
    });
  }
  return { parent, children, others };
}
