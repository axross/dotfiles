// the other agent sessions open on this machine, each with a reference that reveals no conversation id.
import { readFile, readdir, stat } from 'node:fs/promises';
import { CONVERSATION_ID } from './contract.mjs';
import { redact } from './errors.mjs';
import { claudeSessionFile, scanPanes, titleShows } from './identity.mjs';
import { pathFor, processName } from './platform.mjs';
import { digest } from './store.mjs';

const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f-\u009f]/g;
// characters that reorder or hide text where a human reads it. U+200C and U+200D stay: emoji and some scripts
// need them.
export const HIDING_CHARACTERS = /[\u061c\u200b\u200e\u200f\u202a-\u202e\u2028\u2029\u2060-\u2064\u2066-\u206f\ufeff\u{e0000}-\u{e007f}]/u;
const UNSHOWABLE = new RegExp(`${CONTROL_CHARACTERS.source}|${HIDING_CHARACTERS.source}`, 'gu');
const CUT_TITLE_ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{5,11}\.\.\.$/i;
const HISTORY_FILE = /^rollout-.*-([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\.jsonl$/;

export const referenceOf = (blockId, host, conversation) => `peer-${digest(blockId, host, conversation).slice(0, 12)}`;

const twoDigits = number => String(number).padStart(2, '0');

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
async function codexConversationOf(context, pane, pid, known) {
  const { rex } = context.tools;
  const reply = await rex.titleOf(pane.sessionId, pane.blockId);
  const last = String(reply?.title ?? '').split(' | ').at(-1);
  if (CONVERSATION_ID.test(last)) return titleShows(reply, last, pid) ? last : undefined;
  if (!CUT_TITLE_ID.test(last)) return undefined;
  const shown = ids => ids.filter(id => titleShows(reply, id, pid));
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
    return (await tabs.get(pane.sessionId)).find(window => window.window_id === pane.windowId)?.label;
  };
  const panes = context.caller.panes.filter(pane => !exclude.has(pane.blockId));
  return scanPanes(rex, panes, async pane => {
    const { foreground } = await rex.processOf(pane.sessionId, pane.blockId);
    const host = processName(foreground?.name);
    if (host !== 'claude' && host !== 'codex') return null;
    const conversation = host === 'claude'
      ? await claudeConversationOf(foreground.pid, context.identity)
      : await codexConversationOf(context, pane, foreground.pid, known);
    // a label is shown in a question to the human, so it stays one line.
    const label = value => redact(value ?? '').replace(UNSHOWABLE, ' ');
    const names = { session: label(pane.sessionLabel), tab: label(await tabName(pane)), pane: label(pane.label) };
    return {
      host, conversation, ...names,
      name: [names.session, names.tab, names.pane].filter(Boolean).join(' / '),
      folder: foreground.cwd ? redact(foreground.cwd) : undefined,
      reference: conversation ? referenceOf(pane.blockId, host, conversation) : undefined,
    };
  });
}
