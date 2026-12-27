// the other agent sessions open on this machine, each with a reference that reveals no conversation id.
import { readFile, stat } from 'node:fs/promises';
import { CONVERSATION_ID } from './contract.mjs';
import { redact } from './errors.mjs';
import { claudeSessionFile, scanPanes, titleShows } from './identity.mjs';
import { processName } from './platform.mjs';
import { digest } from './store.mjs';

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;
const CUT_TITLE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{5,11}\.\.\.$/i;

export const referenceOf = (blockId, host, conversation) => `peer-${digest(blockId, host, conversation).slice(0, 12)}`;

// a Codex title holds the id cut short. it is whole only for a conversation that a launch record names.
async function codexConversationOf(rex, pane, pid, known) {
  const reply = await rex.titleOf(pane.sessionId, pane.blockId);
  const last = String(reply?.title ?? '').split(' | ').at(-1);
  if (CONVERSATION_ID.test(last)) return titleShows(reply, last, pid) ? last : undefined;
  if (!CUT_TITLE_ID.test(last)) return undefined;
  const matching = known.filter(conversation => titleShows(reply, conversation, pid));
  return matching.length === 1 ? matching[0] : undefined;
}

async function claudeConversationOf(pid, context) {
  try {
    const session = await claudeSessionFile(pid, context);
    return CONVERSATION_ID.test(session?.sessionId ?? '') ? session.sessionId : undefined;
  } catch { return undefined; }
}

const knownCodex = records => [...new Set(records.flatMap(record => [record.parent, record.child])
  .filter(entry => entry?.host === 'codex').map(entry => entry.conversation))];

// every terminal pane outside `exclude` that runs an agent.
export async function otherSessions(context, records, exclude) {
  const { rex } = context.tools;
  const known = knownCodex(records);
  const tabs = new Map();
  const tabName = async pane => {
    if (!tabs.has(pane.sessionId)) tabs.set(pane.sessionId, rex.windows(pane.sessionId).catch(() => []));
    return (await tabs.get(pane.sessionId)).find(window => window.window_id === pane.windowId)?.label;
  };
  const panes = context.caller.panes.filter(pane => !exclude.has(pane.blockId));
  return scanPanes(rex, panes, async pane => {
    const { foreground } = await rex.processOf(pane.sessionId, pane.blockId);
    const host = processName(foreground?.name);
    if (host !== 'claude' && host !== 'codex') return null;
    const conversation = host === 'claude'
      ? await claudeConversationOf(foreground.pid, context.identity)
      : await codexConversationOf(rex, pane, foreground.pid, known);
    // a label is shown in a question to the human, so it stays one line.
    const label = value => redact(value ?? '').replace(CONTROL_CHARACTERS, ' ');
    const names = { session: label(pane.sessionLabel), tab: label(await tabName(pane)), pane: label(pane.label) };
    return {
      host, conversation, ...names,
      name: [names.session, names.tab, names.pane].filter(Boolean).join(' / '),
      folder: foreground.cwd ? redact(foreground.cwd) : undefined,
      reference: conversation ? referenceOf(pane.blockId, host, conversation) : undefined,
    };
  });
}
