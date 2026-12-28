// the other agent sessions open on this machine, each with a reference that reveals no conversation id.
import { readdir } from 'node:fs/promises';
import { CONVERSATION_ID, HOSTS, REFERENCE_DIGITS } from './contract.mjs';
import { redact } from './errors.mjs';
import { claudeSessionFile, isCaller, paneProcesses, scanPanes, titleShows, titleTail } from './identity.mjs';
import { pathFor, processName } from './platform.mjs';
import { COLUMNS, oneLine } from './questions.mjs';
import { digest } from './store.mjs';

const CUT_TITLE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{5,11}\.\.\.$/i;
const HISTORY_FILE = /^rollout-.*-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/;

const referenceOf = (blockId, host, conversation) => `peer-${digest(blockId, host, conversation).slice(0, REFERENCE_DIGITS)}`;

const twoDigits = number => String(number).padStart(2, '0');

// whether the caller still looks after a launch of its own: its child, or a session that none has accepted yet.
// an accepted independent session and its starter are unrelated.
export const isLookedAfter = (record, caller) => isCaller(record.parent, caller) && (record.kind === 'child' || !record.child);

// the panes of the caller, of its parent and of the launches it looks after: none of them is another session.
export const relatedPanes = (caller, records) => new Set([
  caller.pane.blockId,
  ...records.filter(record => record.kind === 'child' && isCaller(record.child, caller)).map(record => record.parent.block),
  ...records.filter(record => isLookedAfter(record, caller)).map(record => record.pane?.block),
]);

// the ids in the names of Codex's history files of the days around the start time that a cut id holds. only
// names are listed: no file is opened. a folder that is there and cannot be listed could hide a second match,
// so it leaves none at all.
async function historyIds({ codexHome, platform }, cut) {
  // a UUIDv7 begins with its start time in milliseconds.
  if (cut[14] !== '7') return [];
  const started = new Date(Number.parseInt(cut.slice(0, 8) + cut.slice(9, 13), 16));
  const ids = new Set();
  for (const offset of [-1, 0, 1]) {
    // the folders are named after local days.
    const day = new Date(started.getFullYear(), started.getMonth(), started.getDate() + offset);
    const folder = pathFor(platform).join(codexHome, 'sessions', String(day.getFullYear()), twoDigits(day.getMonth() + 1), twoDigits(day.getDate()));
    let names;
    try { names = await readdir(folder); }
    catch (error) {
      if (error.code === 'ENOENT') continue;
      return [];
    }
    for (const name of names) {
      const id = HISTORY_FILE.exec(name)?.[1];
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

// a Codex title holds the id cut short. it is completed from the launch records, or else from the history.
async function codexConversationOf(context, pane, pids, known) {
  const { rex } = context.tools;
  const reply = await rex.titleOf(pane.sessionId, pane.blockId);
  const last = titleTail(reply);
  if (CONVERSATION_ID.test(last)) return titleShows(reply, last, pids) ? last : undefined;
  if (!CUT_TITLE_ID.test(last)) return undefined;
  const shown = ids => ids.filter(id => titleShows(reply, id, pids));
  let matching = shown(known);
  if (!matching.length) matching = shown(await historyIds(context, last));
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
    const window = (await tabs.get(pane.sessionId)).find(entry => entry.window_id === pane.windowId);
    return window && (window.label ?? '');
  };
  const panes = context.caller.panes.filter(pane => !exclude.has(pane.blockId));
  const processes = paneProcesses(context.identity);
  return scanPanes(rex, panes, async pane => {
    const { foreground } = await rex.processOf(pane.sessionId, pane.blockId);
    const host = processName(foreground?.name);
    if (!HOSTS.includes(host)) return null;
    const conversation = host === 'claude'
      // Claude Code publishes its session under its own process, not under a shim that started it.
      ? await claudeConversationOf(await processes.program(foreground.pid), context.identity)
      : await codexConversationOf(context, pane, await processes.ends(foreground.pid), known);
    // a label is shown in a question to the human, so it stays one line that fits its row.
    const label = value => oneLine(redact(value ?? ''), COLUMNS - 'Rex session: '.length);
    const tab = await tabName(pane);
    // no tab name at all says that rex did not give it, which a question has to say.
    const names = { session: label(pane.sessionLabel), tab: tab === undefined ? undefined : label(tab), pane: label(pane.label) };
    return {
      host, conversation, ...names,
      name: [names.session, names.tab, names.pane].filter(Boolean).join(' / '),
      folder: foreground.cwd ? redact(foreground.cwd) : undefined,
      reference: conversation ? referenceOf(pane.blockId, host, conversation) : undefined,
    };
  });
}
