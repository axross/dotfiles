// Inspect a release without closing a pane or removing a resource. Every pass reads the pull request again.
import { isDeepStrictEqual } from 'node:util';
import { redact, Refusal } from './errors.mjs';
import { isTipQualified, unmergedCommits, worktreeState } from './loss.mjs';
import { isOpenElsewhere, isStillRunning, observePane } from './occupant.mjs';
import { readPull } from './pulls.mjs';
import { couldEndQuestion, oneLine } from './questions.mjs';
import { KEEP, REMOVE_ALL, directoryEntries, lossDetails } from './release-question.mjs';
import { decide } from './table.mjs';
import { exists } from './workspace.mjs';

const REMOVE_WORKTREE = 'remove the worktree, keep the branch';
const REDIRECTED = 'the worktree folder no longer leads where it did';

export function shown(value) {
  if (!value || oneLine(value, Infinity) !== value || couldEndQuestion(value)) {
    throw new Refusal('a name cannot be shown safely in the question, so everything is kept');
  }
  return value;
}

const HEAD = /^[0-9a-f]{7,64}$/i;
const HUMAN_STATES = { merged: 'merged', open: 'open', 'closed unmerged': 'closed' };
const NO_PULL = 'no pull request';
const UNKNOWN_STATE = 'unknown';
export const MOVED = 'its pane was moved from where it was opened';
export const STILL_RUNS = 'the program of its pane has not ended yet, so release again';
const made = record => record.place?.made ?? {};
export const isBranchKept = resources => ['keep_branch', 'remove_worktree'].includes(resources);
export const backgroundCommand = pane => ({ kind: 'process', key: `shell:${pane.pid}`, name: 'a background command runs in the session, and closing its pane ends it' });
export const sessionLine = record => `Session: ${shown(record.label)}`;
const placeLine = place => `${place.type === 'directory' ? 'Directory' : 'Worktree'}: ${shown(place.path)}`;

// `isKept` says that the caller keeps the workspace and the branch, so that what would be lost with them is not read.
export async function observe(context, record, role, { isKept = false } = {}) {
  const { tools: { git }, platform } = context;
  const look = { things: { tree: [], branch: [] }, stashes: [], hasTree: false, hasBranch: false, isClean: true, keptTreeReason: null };
  look.pane = role === 'self' ? { state: 'own' } : await observePane(context, record);
  if (role !== 'self' && await isOpenElsewhere(context, record, look.pane)) look.keptTreeReason = 'its conversation is open elsewhere';
  if (role !== 'self' && look.pane.isMoved) look.keptTreeReason = MOVED;
  // A missing pane does not prove that its process has stopped using the workspace.
  if (['none', 'gone'].includes(look.pane.state)) {
    const program = record.release?.running ?? { pid: record.pane?.child_pid, started: record.pane?.child_started };
    if (program.pid && await isStillRunning(context, program)) look.keptTreeReason = STILL_RUNS;
  }
  if (look.pane.state === 'foreign') look.keptTreeReason = 'its pane does not provably run what the launch started there';
  look.isLive = role === 'starter' && look.pane.state === 'ours';

  const { place } = record;
  if (!place) return look;
  if (place.type === 'directory') {
    const state = made(record).folder && !isKept ? await directoryEntries(place) : { hasFolder: false, things: [] };
    look.hasTree = state.hasFolder;
    look.things.tree = state.things;
    return look;
  }
  if (!await exists(place.main)) {
    look.keptTreeReason = 'its repository cannot be found';
    return look;
  }
  const state = await worktreeState(git, place, record.launch_id, platform, { isKept });
  look.state = state;
  look.hasTree = Boolean(made(record).folder) && (state.hasFolder || Boolean(state.tree));
  look.hasBranch = Boolean(made(record).branch) && Boolean(state.tip);
  look.isClean = state.isClean;
  look.things.tree = [...state.things, ...state.stashes];
  look.stashes = state.stashes;
  if (state.movedTo) look.keptTreeReason = `it was moved to ${redact(state.movedTo)}, so it is not removed`;
  else if (state.isRedirected) look.keptTreeReason = REDIRECTED;
  // a checkout that someone made at this path since is on a branch of its own.
  else if (state.tree?.branch && state.tree.branch !== `refs/heads/${place.branch}`) {
    look.keptTreeReason = `it is on the branch ${redact(state.tree.branch.replace(/^refs\/heads\//, ''))}, so it is not taken for the launch's worktree`;
  } else if (state.unreadableReason) look.keptTreeReason = `it cannot be read as a worktree of its own (${state.unreadableReason})`;
  else if (state.nestedWorktrees.length) look.keptTreeReason = `another worktree lies inside it (${redact(state.nestedWorktrees[0])})`;
  return look;
}

async function pullOf(context, record, lookup, previous) {
  if (lookup.lookup !== 'unknown') return lookup;
  if (previous?.found?.lookup === 'read' && previous.found.why === lookup.why) return previous.found;
  const reply = await context.ask({
    title: 'What is the state of this branch\'s pull request?',
    details: [sessionLine(record), `Branch: ${shown(record.place.branch)}`,
      `It could not be read: ${shown(lookup.why)}.`, 'Give the state, and the head commit id of the pull request.'],
    choices: [UNKNOWN_STATE, ...Object.keys(HUMAN_STATES), NO_PULL], safe: UNKNOWN_STATE, unanswered: null,
    field: { name: 'head', title: 'Head commit id' }, signal: context.signal,
  });
  if (!reply || reply.choice === UNKNOWN_STATE) return { unanswered: 'the state of the pull request is not known' };
  if (reply.choice === NO_PULL) return { why: lookup.why, lookup: 'read', pull: null };
  const head = (reply.head ?? '').trim();
  if (!HEAD.test(head)) return { unanswered: 'what was given as the head is not a commit id' };
  return { why: lookup.why, lookup: 'read', pull: { state: HUMAN_STATES[reply.choice], head } };
}

async function decisionRow(context, record, role, look, action, previous) {
  const outcome = record.kind === 'child' ? record.outcome ?? action.outcome : action.outcome;
  const { place } = record;
  if (action.builds_on) return { row: decide({ isBuiltOn: true }) };
  if (role === 'starter' || !look.state || (!record.pane && !look.hasTree && !look.hasBranch)) {
    return { row: { isTreeRemoved: true, isBranchRemoved: true } };
  }
  const { repository, tip } = look.state;
  const lookup = await readPull(repository, place.branch, context.tools);
  if (outcome === 'failed' || outcome === 'abandoned') {
    const row = decide({ outcome });
    if (lookup.pull?.state === 'open') row.ask += ', and the pull request is open and stays open';
    return { row, found: lookup };
  }
  const found = await pullOf(context, record, lookup, previous);
  if (found.unanswered) return { row: found };
  const qualified = found.pull?.state === 'merged' && await isTipQualified(repository, place.branch, tip, found.pull.head);
  const row = decide({ outcome, lookup: found.lookup, pull: found.pull, isClean: look.isClean, isTipQualified: qualified });
  return { row, found };
}

export async function unmergedOf(record, look, role, found) {
  const { tip, repository } = look.state;
  // nothing was committed on a branch that is still where the launch created it.
  if (role === 'starter' && tip === record.place.base_commit) return [];
  return unmergedCommits(repository, tip, found?.pull?.head);
}

// what a caller's choice removes beyond the table is asked.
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

export function endedByClosing(look) {
  return [
    ...look.isLive ? [{ kind: 'process', key: `process:${look.pane.pid}`, name: 'the session still runs in its pane, and closing it ends it' }] : [],
    ...look.pane.hasBackgroundCommand ? [backgroundCommand(look.pane)] : [],
  ];
}

export function lossOf(look, removes) {
  const things = endedByClosing(look);
  if (removes.isTreeRemoved && look.hasTree) things.push(...look.things.tree);
  if (removes.isBranchRemoved && look.hasBranch) things.push(...look.things.branch);
  return [...new Map(things.map(entry => [entry.key, entry])).values()];
}

// Each option names exactly the resources it covers, for both display and the subsequent check.
function optionsFor(record, look, plan) {
  const options = new Map();
  if (plan.isKeptByCaller || look.keptTreeReason || plan.unanswered) return options;
  const keepBranch = record.place?.branch && (!look.hasBranch || !plan.isAllOffered);
  if (!keepBranch) options.set(REMOVE_ALL, { isTreeRemoved: look.hasTree, isBranchRemoved: look.hasBranch });
  if (look.hasTree && record.place?.branch) options.set(REMOVE_WORKTREE, { isTreeRemoved: true, isBranchRemoved: false });
  return options;
}

export function approve({ launchId, look, found, options }, choice) {
  const removes = options.get(choice);
  if (!removes) throw new Refusal('the choice does not name an offered removal');
  const keys = new Set(lossOf(look, removes).map(entry => entry.key));
  return { launchId, choice, removes, keys, tip: look.state?.tip, found };
}

function stillApproved({ look, found, options }, previous) {
  if (!previous || !isDeepStrictEqual(previous.found, found)) return false;
  const removes = options.get(previous.choice);
  if (!removes || removes.isBranchRemoved !== previous.removes.isBranchRemoved ||
      removes.isTreeRemoved !== previous.removes.isTreeRemoved || look.state?.tip !== previous.tip) return false;
  return lossOf(look, removes).every(entry => previous.keys.has(entry.key));
}

export async function planRelease(context, record, role, action, previous) {
  const isKept = action.resources === 'keep_all';
  const look = await observe(context, record, role, { isKept });
  if (previous?.launchId !== record.launch_id) previous = null;
  const { row, found } = await decisionRow(context, record, role, look, action, previous);
  if (look.hasBranch && !isKept && !row.unanswered) {
    look.things.branch = [...await unmergedOf(record, look, role, found), ...look.stashes];
  }
  const branchOnly = look.hasBranch && !look.hasTree && isBranchKept(action.resources);
  const plan = applyChoice(row, branchOnly ? 'keep_all' : action.resources);
  const decision = { launchId: record.launch_id, look, plan, found, options: optionsFor(record, look, plan) };
  const approval = stillApproved(decision, previous) ? previous : null;
  // A changed lookup may now permit automatic deletion. Never let that widen the human's choice.
  if (previous && !approval && decision.options.size) plan.ask ??= 'the release decision changed after the answer';
  if (look.keptTreeReason || plan.unanswered || !look.hasTree) plan.isTreeRemoved = false;
  if (look.keptTreeReason || plan.unanswered || !look.hasBranch) plan.isBranchRemoved = false;
  return { ...decision, approval };
}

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
