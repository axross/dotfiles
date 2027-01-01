import { isDeepStrictEqual } from 'node:util';
import { Refusal } from './errors.mjs';
import { isTipQualified, unmergedCommits, worktreeState } from './loss.mjs';
import { isOpenElsewhere, isStillRunning, observePane } from './occupant.mjs';
import { COMMIT, readPull } from './pulls.mjs';
import { KEEP, REMOVE_ALL, REMOVE_WORKTREE, directoryEntries, lossDetails, shown } from './release-question.mjs';
import { blockerOf } from './removal.mjs';
import { BUILT_ON_ROW, decide, isGivenUp } from './table.mjs';
import { exists } from './workspace.mjs';

const HUMAN_STATES = { merged: 'merged', open: 'open', 'closed unmerged': 'closed' };
const NO_PULL = 'no pull request';
const UNKNOWN_STATE = 'unknown';
const MOVED = 'its pane was moved from where it was opened';
const STILL_RUNS = 'the program of its pane has not ended yet, so release again';
const made = record => record.place?.made ?? {};
const isBranchKept = resources => ['keep_branch', 'remove_worktree'].includes(resources);
const backgroundCommand = pane => ({ kind: 'process', key: `shell:${pane.pid}`, name: 'a background command runs in the session, and closing its pane ends it' });
// a stored label can be replaced by the launch id. names of losses must still be shown exactly.
export function sessionLabel(record) {
  try { return shown(record.label); }
  catch (error) {
    if (!(error instanceof Refusal)) throw error;
    return shown(record.launch_id);
  }
}

const sessionLine = record => `Session: ${sessionLabel(record)}`;
const placeLine = place => `${place.type === 'directory' ? 'Directory' : 'Worktree'}: ${shown(place.path)}`;

export const isLiveStart = (role, pane) => role === 'starter' && pane.state === 'ours';

async function observe(context, record, role, { isKept = false } = {}) {
  const { tools: { git }, platform } = context;
  const look = { things: { tree: [], branch: [] }, stashes: [], hasTree: false, hasBranch: false, isClean: true, keptTreeReason: null };
  look.pane = role === 'self' ? { state: 'own' } : await observePane(context, record);
  if (look.pane.state === 'unrecorded') throw new Refusal('a pane may exist that the record does not name, so everything is kept');
  if (role !== 'self' && await isOpenElsewhere(context, record, look.pane)) look.keptTreeReason = 'its conversation is open elsewhere';
  if (role !== 'self' && (record.pane?.moved || look.pane.isMoved)) look.keptTreeReason = MOVED;
  // a missing pane does not prove that its process has stopped using the workspace.
  if (['none', 'gone'].includes(look.pane.state)) {
    const program = record.release?.running ?? { pid: record.pane?.child_pid, started: record.pane?.child_started };
    if (program.pid && await isStillRunning(context, program)) look.keptTreeReason = STILL_RUNS;
  }
  if (look.pane.state === 'foreign') look.keptTreeReason = 'its pane does not provably run what the launch started there';
  look.isLive = isLiveStart(role, look.pane);

  const { place } = record;
  if (!place) return look;
  if (place.type === 'directory') {
    const state = made(record).folder && !isKept ? await directoryEntries(place) : { hasFolder: false, things: [] };
    look.hasTree = state.hasFolder;
    look.things.tree = state.things;
    return look;
  }
  if (!await exists(place.main)) {
    if (!isKept) look.keptTreeReason ??= 'its repository cannot be found';
    return look;
  }
  const state = await worktreeState(git, place, record.launch_id, platform, { isKept });
  look.state = state;
  look.hasTree = Boolean(made(record).folder) && (state.hasFolder || Boolean(state.tree));
  look.hasBranch = Boolean(made(record).branch) && Boolean(state.tip);
  look.isClean = state.isClean;
  look.things.tree = [...state.things, ...state.stashes];
  look.stashes = state.stashes;
  look.keptTreeReason = blockerOf(state, place) ?? look.keptTreeReason;
  return look;
}

async function pullOf(context, record, lookup, previous) {
  if (lookup.lookup !== 'unknown') return lookup;
  if (isDeepStrictEqual(previous?.found?.source, lookup)) return previous.found;
  const reply = await context.ask({
    title: 'What is the state of this branch\'s pull request?',
    details: [sessionLine(record), `Branch: ${shown(record.place.branch)}`,
      `It could not be read: ${shown(lookup.why)}.`, 'Give the state and the full head commit id of the pull request.'],
    choices: [UNKNOWN_STATE, ...Object.keys(HUMAN_STATES), NO_PULL], safe: UNKNOWN_STATE, unanswered: null,
    field: { name: 'head', title: 'Head commit id' }, signal: context.signal,
  });
  if (!reply || reply.choice === UNKNOWN_STATE) return { unanswered: 'the state of the pull request is not known' };
  if (reply.choice === NO_PULL) return { source: lookup, lookup: 'read', pull: null };
  const head = (reply.head ?? '').trim();
  const expected = record.place.base_commit?.length;
  if (!COMMIT.test(head) || (expected && head.length !== expected)) {
    return { unanswered: 'what was given as the head is not a commit id of the required length' };
  }
  return { source: lookup, lookup: 'read', pull: { state: HUMAN_STATES[reply.choice], head } };
}

async function decisionRow(context, record, role, look, outcome, previous, isBranchOnly) {
  const { place } = record;
  if (role !== 'starter' && !look.state && look.hasTree && isGivenUp(outcome)) {
    return { row: decide({ outcome }) };
  }
  // a self-release leaves its pane open even after removing the worktree.
  const isCleanupOnly = !look.hasTree && (!look.hasBranch || isBranchOnly);
  if (role === 'starter' || !look.state || (isCleanupOnly && (role === 'self' || !record.pane))) {
    return { row: { isTreeRemoved: true, isBranchRemoved: true } };
  }
  const { repository, tip } = look.state;
  const lookup = await readPull(repository, place.branch, context.tools);
  if (isGivenUp(outcome)) {
    const row = decide({ outcome });
    if (lookup.pull?.state === 'open') row.ask += ', and the pull request is open and stays open';
    else if (lookup.lookup === 'unknown') row.ask += ', and any open pull request stays open';
    return { row, found: lookup };
  }
  const found = await pullOf(context, record, lookup, previous);
  if (found.unanswered) return { row: found };
  if (tip && found.pull && found.pull.head.length !== tip.length) {
    return { row: { unanswered: 'the pull request head is not a commit id of this repository' } };
  }
  const isQualified = found.pull?.state === 'merged' && await isTipQualified(repository, place.branch, tip, found.pull.head);
  const row = decide({ outcome, lookup: found.lookup, pull: found.pull, isClean: look.isClean, isTipQualified: isQualified });
  return { row, found };
}

export const outcomeOf = record => record.kind === 'child' ? record.outcome ?? null : null;

async function branchLossesOf(record, look, role, found) {
  return [...await unmergedOf(record, look, role, found), ...look.stashes];
}

async function unmergedOf(record, look, role, found) {
  const { tip, repository } = look.state;
  // nothing was committed on a branch that is still where the launch created it.
  if (role === 'starter' && tip === record.place.base_commit) return [];
  return unmergedCommits(repository, tip, found?.pull?.head);
}

function applyChoice(row, resources) {
  const plan = { isTreeRemoved: false, isBranchRemoved: false, isAllOffered: true, ...row };
  if (row.isPaneKept) plan.contradiction = row.ask;
  if (resources === 'keep_all') return { ...plan, ask: undefined, isTreeRemoved: false, isBranchRemoved: false, isKeptByCaller: true };
  if (resources === 'keep_branch') return { ...plan, isBranchRemoved: false, isAllOffered: false };
  const isBeyond = resources === 'remove_all' ? !(plan.isTreeRemoved && plan.isBranchRemoved) : resources === 'remove_worktree' && !plan.isTreeRemoved;
  if (isBeyond) plan.ask = plan.ask ?? `you asked for more to be removed than the table removes${plan.reason ? `: ${plan.reason}` : ''}`;
  if (resources === 'remove_worktree') return { ...plan, isTreeRemoved: true, isBranchRemoved: false, isAllOffered: false };
  if (resources === 'remove_all') return { ...plan, isTreeRemoved: true, isBranchRemoved: true };
  return plan;
}

function endedByClosing(look) {
  return [
    ...look.isLive ? [{ kind: 'process', key: `process:${look.pane.pid}`, name: 'the session still runs in its pane, and closing it ends it' }] : [],
    ...look.pane.hasBackgroundCommand ? [backgroundCommand(look.pane)] : [],
  ];
}

function lossOf(look, removes) {
  const things = endedByClosing(look);
  if (removes.isTreeRemoved && look.hasTree) things.push(...look.things.tree);
  if (removes.isBranchRemoved && look.hasBranch) things.push(...look.things.branch);
  return [...new Map(things.map(entry => [entry.key, entry])).values()];
}

function optionsFor(record, look, plan) {
  const options = new Map();
  if (plan.row === BUILT_ON_ROW && !plan.ask || plan.isKeptByCaller || look.keptTreeReason || plan.unanswered) return options;
  const isBranchRetained = record.place?.branch && (!look.hasBranch || !plan.isAllOffered);
  if (!isBranchRetained) options.set(REMOVE_ALL, { isTreeRemoved: look.hasTree, isBranchRemoved: look.hasBranch });
  if (look.hasTree && record.place?.branch) options.set(REMOVE_WORKTREE, { isTreeRemoved: true, isBranchRemoved: false });
  return options;
}

export function approve({ launchId, outcome, look, found, options }, choice) {
  const removes = options.get(choice);
  if (!removes) throw new Refusal('the choice does not name an offered removal');
  const keys = new Set(lossOf(look, removes).map(entry => entry.key));
  return { launchId, outcome, choice, removes, keys, tip: look.state?.tip, found };
}

function isStillApproved({ outcome, look, found, options }, previous) {
  if (!previous || previous.outcome !== outcome || !isDeepStrictEqual(previous.found, found)) return false;
  const removes = options.get(previous.choice);
  if (!removes || removes.isBranchRemoved !== previous.removes.isBranchRemoved ||
      removes.isTreeRemoved !== previous.removes.isTreeRemoved || look.state?.tip !== previous.tip) return false;
  return lossOf(look, removes).every(entry => previous.keys.has(entry.key));
}

export async function planRelease(context, record, role, action, previous) {
  const isKept = action.resources === 'keep_all';
  const look = await observe(context, record, role, { isKept });
  if (previous?.launchId !== record.launch_id) previous = null;
  const isBranchOnly = look.hasBranch && !look.hasTree && isBranchKept(action.resources);
  const outcome = outcomeOf(record) ?? action.outcome;
  const { row, found } = action.builds_on
    ? { row: decide({ isBuiltOn: true }) }
    : await decisionRow(context, record, role, look, outcome, previous, isBranchOnly);
  if (look.hasBranch && !isKept && !row.unanswered) {
    look.things.branch = await branchLossesOf(record, look, role, found);
  }
  const plan = applyChoice(row, isBranchOnly ? 'keep_all' : action.resources);
  const decision = { launchId: record.launch_id, outcome, look, plan, found, options: optionsFor(record, look, plan) };
  const approval = isStillApproved(decision, previous) ? previous : null;
  // a changed lookup may now permit automatic deletion. never let that widen the human's choice.
  if ((previous?.choice || previous?.needsApproval) && !approval && decision.options.size) {
    plan.ask ??= 'the release decision changed after the answer';
  }
  if (look.keptTreeReason || plan.unanswered || !look.hasTree) plan.isTreeRemoved = false;
  if (look.keptTreeReason || plan.unanswered || !look.hasBranch) plan.isBranchRemoved = false;
  return { ...decision, approval };
}

export function needsDeletionQuestion({ look, plan, approval, options }) {
  return !approval && options.size > 0 && Boolean(plan.ask || lossOf(look, plan).length);
}

// the last look is under the release guard. it must never ask a question there.
export async function finalLook(context, record, role, { look, found, approval }, removes) {
  if (found && (removes.isTreeRemoved || removes.isBranchRemoved)) {
    const current = await readPull(look.state.repository, record.place.branch, context.tools);
    if (!isDeepStrictEqual(current, found.source ?? found)) return null;
  }
  const last = await observe(context, record, role);
  if (last.keptTreeReason) return last;
  if (last.hasBranch && removes.isBranchRemoved) {
    last.things.branch = await branchLossesOf(record, last, role, found);
  }
  if ((removes.isTreeRemoved || removes.isBranchRemoved) && last.state?.tip !== look.state?.tip) return null;
  if (lossOf(last, removes).some(entry => !approval?.keys.has(entry.key))) return null;
  return last;
}

export { endedByClosing, isBranchKept, made, MOVED, STILL_RUNS, sessionLine, placeLine };

export function deletionQuestion(context, record, { look, plan, found, options }) {
  const { place } = record;
  const choices = [KEEP, ...options.keys()];
  const widest = options.get(REMOVE_ALL) ?? options.get(REMOVE_WORKTREE);
  if (!widest) throw new Refusal('there is nothing to offer for removal');
  const things = lossOf(look, widest);
  const branch = options.has(REMOVE_ALL) ? 'Branch' : 'Branch (stays)';
  const title = place ? 'Remove what this session\'s launch created?' : 'Close a session that is still running?';
  const pull = found?.pull;
  const head = [
    sessionLine(record),
    ...plan.ask ? [`Why you are asked: ${shown(plan.ask)}.`] : [],
    ...place ? [placeLine(place)] : [],
    ...place?.branch ? [`${branch}: ${shown(place.branch)}${pull ? `, pull request ${pull.state}` : ''}`] : [],
  ];
  return { title, details: lossDetails(context.caller.host, title, head, things), choices, safe: KEEP, unanswered: null, signal: context.signal };
}
