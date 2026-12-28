// releasing a launch: who may, what the clean-up table says, what would be lost, one question to the human,
// and then only what the record says that the launch created. every step is recorded, and a later call sees
// what is left by looking, so that a release can be repeated.
import { readdir } from 'node:fs/promises';
import { errorReason, redact, Refusal, reportFailure } from './errors.mjs';
import { isCaller } from './identity.mjs';
import { directoryLoss, movedTo, isTipQualified, unmergedCommits, worktreeState } from './loss.mjs';
import { closePane, conversationsOf, hasEnded, isOpenAnywhere, isOpenElsewhere, mayHavePane, observePane, isStillRunning } from './occupant.mjs';
import { isLookedAfter } from './others.mjs';
import { realPath, isSamePath } from './platform.mjs';
import { readPull } from './pulls.mjs';
import { KEEP, REMOVE_ALL, REMOVE_WORKTREE, lossDetails, shown } from './release-question.mjs';
import { COLUMNS, isAllowed } from './questions.mjs';
import { deleteBranch, removeBrief, removeDirectory, removeRoot, removeWorktree } from './removal.mjs';
import { decide } from './table.mjs';
import { exists, registration, reopenRepository } from './workspace.mjs';

// how often one call asks anew because there is more to lose than what the human answered about.
const MAX_QUESTIONS = 3;
const MAX_LOOKS = 8;
const NAMED_IGNORED = 5;
const HEAD = /^[0-9a-f]{7,64}$/i;
const HUMAN_STATES = { merged: 'merged', open: 'open', 'closed unmerged': 'closed' };
const NO_PULL = 'no pull request';
const UNKNOWN_STATE = 'unknown';
const REPORTED_SINCE = 'it sent its final report meanwhile, so release it again';
const UNRECORDED = 'a pane may exist that the record does not name, so nothing is removed; tell the human to look for it';
const CANCELLED = 'the call was cancelled, so no further step was started; release it again';
const MOVED = 'its pane was moved from where it was opened, so release again once it is closed';
const STILL_RUNS = 'the program of its pane has not ended yet, so release again';
const CALLER_KEPT = 'the caller chose to keep it';
const HUMAN_KEPT = 'the human chose to keep it';

const outcomeOf = record => record.kind === 'child' ? record.outcome ?? null : null;
// the human confirms the outcome that a parent proposes only where no report gives one, and one can arrive since.
const isReportedSince = (record, role, action) => role === 'parent' && action.outcome !== undefined && Boolean(record.outcome);
const paneName = record => `the pane ${record.pane.name} in the Rex session ${record.pane.session_name}`;
const workspaceName = place => place.type === 'directory' ? `the directory ${place.path}` : `the worktree ${place.path}`;
const made = record => record.place?.made ?? {};
const sessionLine = record => `Session: ${shown(record.label, COLUMNS - 9)}`;
const placeLine = place => `${place.type === 'directory' ? 'Directory' : 'Worktree'}: ${shown(place.path, 3 * COLUMNS - 11)}`;

// whether a launch still holds something that its session has to release first. a release that came to a
// decision, such as keeping a branch, has dealt with what it kept, but never with a pane.
const isHolding = record => Boolean(record.pane) || mayHavePane(record) ||
  (!record.release?.settled && Object.values(made(record)).some(Boolean));

function result(id, status, lists, extra = {}) {
  return { status, launch_id: id, closed: lists.closed, removed: lists.removed, kept: lists.kept, ...extra };
}
const emptyLists = () => ({ closed: [], removed: [], kept: [] });
const item = (what, reason) => ({ what: redact(what), reason: redact(reason) });

// what is left of a launch, as entries of the result. without `isPaneListed`, a session's own pane is left out,
// which it is told about in another way.
function leftOf(record, reason, { isPaneListed }) {
  const kept = [];
  if (record.pane && isPaneListed) kept.push(item(paneName(record), reason));
  if (record.place && made(record).folder) kept.push(item(workspaceName(record.place), reason));
  if (record.place && made(record).branch) kept.push(item(`the branch ${record.place.branch}`, reason));
  return kept;
}

function roleOf(record, caller) {
  if (isCaller(record.child, caller)) return 'self';
  if (isCaller(record.parent, caller)) {
    if (!record.child) return 'starter';
    if (record.kind === 'child') return 'parent';
    throw new Refusal('an accepted independent session releases itself; its starter releases nothing of it');
  }
  throw new Refusal('only its parent, the session itself or, before any session accepted it, its starter may release a launch');
}

async function launchOf(context, target) {
  if (target !== 'self') return target;
  const own = (await context.store.list()).find(record => isCaller(record.child, context.caller));
  const id = own?.launch_id ?? await context.store.releasedSession(context.caller);
  if (!id) throw new Refusal('no launch started this session, so these tools release nothing of it; tell the human what it created');
  return id;
}

async function alreadyReleased(context, id) {
  const entry = await context.store.releasedLaunch(id, context.caller);
  if (!entry) throw new Refusal('there is no launch of yours with that id');
  return result(id, 'released', emptyLists(), { reason: 'it was released before' });
}

// a session releases its own children first.
async function assertNoHoldings(context, id, releasee) {
  if (!releasee) return;
  const held = (await context.store.list())
    .filter(record => record.launch_id !== id && isLookedAfter(record, releasee) && isHolding(record))
    .map(record => record.launch_id);
  if (held.length) throw new Refusal(`its own launches still hold resources, so release them first: ${held.join(', ')}`);
}

const askYes = (context, title, details) => isAllowed(context.ask, { title, details }, context.signal);

// the confirmations that a release without a report, or without a parent, needs before anything is looked at.
async function confirmRelease(context, record, role, outcome) {
  const session = sessionLine(record);
  if (role === 'parent' && !record.outcome) {
    return await askYes(context, 'Release your child that sent no final report?', [session, `Launch: ${record.launch_id}`, `Proposed outcome: ${outcome}`,
      'Say yes only if its task has ended with that outcome.']) ? null : 'the human did not confirm the outcome';
  }
  if (role === 'self' && record.kind === 'child') {
    return await askYes(context, 'Is your parent gone and your work finished?', [session, 'The parent session is open in no pane that could be found.',
      'Say yes only if it is gone for good and this session\'s work is finished.']) ? null : 'the human did not confirm that the parent is gone and the work finished';
  }
  return null;
}

// what the caller gives for each role, checked before anything is asked.
function checkOutcome(record, role, outcome) {
  const reported = outcomeOf(record);
  if (role === 'starter') return;
  if (reported && outcome !== undefined) throw new Refusal('there is a final report, which gives the outcome, so give none');
  if (!reported && outcome === undefined) {
    throw new Refusal(role === 'parent' ? 'it sent no final report, so give the outcome that you propose; the human confirms it' : 'give the outcome of your own work');
  }
}

// the look at the pane, the workspace and, for a worktree, the branch. `isKept` says that the caller keeps the
// workspace and the branch, so that what would be lost with them is not read.
async function observe(context, record, role, { isKept = false } = {}) {
  const { tools: { git }, platform } = context;
  const look = { things: { tree: [], branch: [] }, stashes: [], hasTree: false, hasBranch: false, isClean: true, keptTreeReason: null };
  look.pane = role === 'self' ? { state: 'own' } : await observePane(context, record);
  if (role !== 'self' && await isOpenElsewhere(context, record, look.pane)) look.keptTreeReason = 'its conversation is open elsewhere';
  if (role !== 'self' && look.pane.isMoved) look.keptTreeReason = MOVED;
  // an earlier call closed the pane and saw its program still running.
  if (role !== 'self' && record.release?.running && ['none', 'gone'].includes(look.pane.state) && await isStillRunning(context, record.release.running)) {
    look.keptTreeReason = STILL_RUNS;
  }
  if (look.pane.state === 'foreign') look.keptTreeReason = 'its pane does not provably run what the launch started there';
  look.isLive = role === 'starter' && look.pane.state === 'ours';

  const { place } = record;
  if (!place) return look;
  if (place.type === 'directory') {
    const state = made(record).folder && !isKept ? await directoryLoss(place) : { hasFolder: false, things: [] };
    look.hasTree = state.hasFolder;
    look.things.tree = state.things.map(entry => ({ ...entry, kind: 'entry' }));
    return look;
  }
  if (!await exists(place.main)) {
    look.keptTreeReason = 'its repository cannot be found';
    return look;
  }
  const state = await worktreeState(git, place, platform, { isKept });
  look.state = state;
  look.hasTree = Boolean(made(record).folder) && (state.hasFolder || Boolean(state.tree));
  look.hasBranch = Boolean(made(record).branch) && Boolean(state.tip);
  look.isClean = state.isClean;
  look.things.tree = [...state.things, ...state.stashes];
  look.stashes = state.stashes;
  if (state.movedTo) look.keptTreeReason = `it was moved to ${redact(state.movedTo)}, so it is not removed`;
  else if (state.isRedirected) look.keptTreeReason = 'the worktree folder no longer leads where it did';
  else if (state.unreadableReason) look.keptTreeReason = `it cannot be read as a worktree of its own (${state.unreadableReason})`;
  else if (state.nestedWorktrees.length) look.keptTreeReason = `another worktree lies inside it (${redact(state.nestedWorktrees[0])})`;
  // a checkout that someone made at this path since is on a branch of its own.
  else if (state.tree?.branch && state.tree.branch !== `refs/heads/${place.branch}`) {
    look.keptTreeReason = `it is on the branch ${redact(state.tree.branch.replace(/^refs\/heads\//, ''))}, so it is not taken for the launch's worktree`;
  }
  return look;
}

// the pull request of the branch, or what the human says of it; { unanswered } when nothing says.
async function pullOf(context, record, look, cache) {
  cache.pull ??= await readPull(look.state.repository, record.place.branch, context.tools);
  if (cache.pull.lookup !== 'unknown') return cache.pull;
  if (cache.human) return cache.human;
  const reply = await context.ask({
    title: 'What is the state of this branch\'s pull request?',
    details: [sessionLine(record), `Branch: ${shown(record.place.branch, COLUMNS - 8)}`,
      `It could not be read: ${shown(cache.pull.why, COLUMNS - 22)}.`, 'Give the state, and the head commit id of the pull request.'],
    choices: [UNKNOWN_STATE, ...Object.keys(HUMAN_STATES), NO_PULL], safe: UNKNOWN_STATE, unanswered: null,
    field: { name: 'head', title: 'Head commit id' }, signal: context.signal,
  });
  if (!reply || reply.choice === UNKNOWN_STATE) return { unanswered: 'the state of the pull request is not known' };
  if (reply.choice === NO_PULL) return cache.human = { lookup: 'read', pull: null };
  const head = reply.head.trim();
  if (head && !HEAD.test(head)) return { unanswered: 'what was given as the head is not a commit id' };
  return cache.human = { lookup: 'read', pull: { state: HUMAN_STATES[reply.choice], head: head || undefined } };
}

// what the table, and then the caller's stated choice, say about the pane, the worktree and the branch.
async function planFor(context, record, role, look, action, cache) {
  const { place } = record;
  const outcome = outcomeOf(record) ?? action.outcome;
  let row;
  if (role === 'starter') {
    // a launch that no session accepted goes as far as nothing would be lost.
    row = action.builds_on ? { row: 1, isTreeRemoved: false, isBranchRemoved: false, reason: 'an open change builds on the branch' } : { isTreeRemoved: true, isBranchRemoved: true };
  } else if (place?.type !== 'worktree' || !look.state || (!record.pane && !look.hasTree && !look.hasBranch)) {
    // a directory has no branch, and where nothing is left there is nothing for the table to decide.
    row = { isTreeRemoved: true, isBranchRemoved: true };
  } else {
    // these decide without the pull request; a question that follows still says what its state is.
    const isSettledByReport = action.builds_on || outcome === 'failed' || outcome === 'abandoned';
    const found = isSettledByReport ? { lookup: 'skipped', pull: null } : await pullOf(context, record, look, cache);
    if (found.unanswered) return found;
    cache.found = found;
    const head = found.pull?.head;
    cache.qualifications ??= new Map();
    const key = `${look.state.tip} ${head}`;
    if (!cache.qualifications.has(key)) cache.qualifications.set(key, await isTipQualified(look.state.repository, place.branch, look.state.tip, head));
    row = decide({ outcome, isBuiltOn: action.builds_on, lookup: found.lookup, pull: found.pull, isClean: look.isClean, isTipQualified: cache.qualifications.get(key) });
    if (row.row === 2) {
      cache.pull ??= await readPull(look.state.repository, place.branch, context.tools);
      if (cache.pull.pull?.state === 'open') row.ask += ', and the pull request is open and stays open';
      cache.found = cache.pull;
    }
  }
  if (look.hasBranch && action.resources !== 'keep_all') {
    look.things.branch = [...await unmergedOf(record, look, role, cache), ...look.stashes];
  }
  // once the worktree is gone, a choice about the worktree alone leaves only the branch, which it does not name.
  const isBranchOnly = look.hasBranch && !look.hasTree && ['keep_branch', 'remove_worktree'].includes(action.resources);
  return applyChoice(row, isBranchOnly ? 'keep_all' : action.resources);
}

async function unmergedOf(record, look, role, cache) {
  const { tip, repository } = look.state;
  // nothing was committed on a branch that is still where the launch created it.
  if (role === 'starter' && tip === record.place.base_commit) return [];
  return unmergedCommits(repository, tip, cache.found?.pull?.head ?? cache.pull?.pull?.head);
}

// the caller's choice keeps or removes otherwise than the table; what it removes beyond the table is asked.
// `worktree` and `branch` say what the plan removes, `ask` why the human is asked in any case.
function applyChoice(row, resources) {
  const plan = { row: row.row, ask: row.ask, reason: row.reason, isPaneKept: row.isPaneKept, contradiction: row.isPaneKept ? row.ask : undefined, isTreeRemoved: row.isTreeRemoved ?? false, isBranchRemoved: row.isBranchRemoved ?? false, isAllOffered: true };
  if (resources === 'keep_all') return { ...plan, ask: undefined, isTreeRemoved: false, isBranchRemoved: false, isKeptByCaller: true };
  if (resources === 'keep_branch') return { ...plan, isBranchRemoved: false, isAllOffered: false };
  const isBeyond = resources === 'remove_all' ? !(plan.isTreeRemoved && plan.isBranchRemoved) : resources === 'remove_worktree' && !plan.isTreeRemoved;
  if (isBeyond) plan.ask = plan.ask ?? `you asked for more to be removed than the table removes${plan.reason ? `: ${plan.reason}` : ''}`;
  if (resources === 'remove_worktree') return { ...plan, isTreeRemoved: true, isBranchRemoved: false, isAllOffered: false };
  if (resources === 'remove_all') return { ...plan, isTreeRemoved: true, isBranchRemoved: true };
  return plan;
}

// what a removal as `removes` says would lose, and the process that closing would end.
function lossOf(look, removes) {
  const things = [...removes.isTreeRemoved && look.hasTree ? look.things.tree : [], ...removes.isBranchRemoved && look.hasBranch ? look.things.branch : []];
  if (look.isLive) things.push({ kind: 'process', key: `process:${look.pane.pid}`, name: 'the session still runs in its pane, and closing it ends it' });
  return [...new Map(things.map(entry => [entry.key, entry])).values()];
}

// what is removed once the human chose, or what the plan says without a question.
function removalsOf(plan, look, approved) {
  if (approved?.choice === KEEP) return { isTreeRemoved: false, isBranchRemoved: false };
  if (approved) return { isTreeRemoved: true, isBranchRemoved: approved.choice === REMOVE_ALL && look.hasBranch };
  return { isTreeRemoved: plan.isTreeRemoved, isBranchRemoved: plan.isBranchRemoved && look.hasBranch };
}

function questionOf(context, record, look, plan, cache) {
  const { place } = record;
  const canDeleteBranch = look.hasBranch && plan.isAllOffered;
  const choices = [KEEP, ...canDeleteBranch || !look.hasBranch ? [REMOVE_ALL] : [], ...look.hasTree && look.hasBranch ? [REMOVE_WORKTREE] : []];
  const things = lossOf(look, { isTreeRemoved: true, isBranchRemoved: choices.includes(REMOVE_ALL) });
  const title = place ? 'Remove what this session\'s launch created?' : 'Close a session that is still running?';
  const pull = cache.found?.pull;
  const head = [
    sessionLine(record),
    ...plan.ask ? [`Why you are asked: ${shown(plan.ask, 2 * COLUMNS - 19)}.`] : [],
    ...place ? [placeLine(place)] : [],
    ...place?.branch ? [`Branch: ${shown(place.branch, COLUMNS - 8)}${pull ? `, pull request ${pull.state}` : ''}`] : [],
  ];
  return { title, details: lossDetails(context.caller.host, title, head, things), choices, safe: KEEP, unanswered: null, signal: context.signal };
}

// writes into the record's release. `acted` there says that the pane is proven closed or that a removal has begun,
// after which the launch is neither continued nor accepted; `closing` holds that back while the pane is closed.
async function update(context, id, change) {
  return context.store.update(id, current => {
    current.release ??= {};
    return change(current);
  });
}

// one step of a removal. what was removed before a failing one stays reported, and the rest is left for another
// release.
async function attempted(lists, what, step) {
  try { return await step() !== false; }
  catch (error) {
    lists.kept.push(item(what, error instanceof Refusal ? error.message : errorReason(error)));
    return false;
  }
}

// removes the launch's directory or worktree.
async function removeWorkspace(context, place, look, approved) {
  const { tools: { git }, platform, stateRoot } = context;
  if (place.type === 'directory') return removeDirectory(place, stateRoot, platform);
  // force only for what the human chose to lose, or for a worktree whose checkout never ran.
  const hasLoss = look.state.things.some(entry => ['file', 'submodule'].includes(entry.kind));
  const forceCount = approved && look.state.things.some(entry => entry.kind === 'locked') ? 2 : look.state.isUnpopulated || (approved && hasLoss) ? 1 : 0;
  return removeWorktree(git, place, forceCount, platform);
}

// Windows removes what is in the folder that a session is in, and then fails on the folder itself, which stays
// empty. git has dropped the registration by then.
async function isEmptied(context, place) {
  let names;
  try { names = await readdir(place.path); }
  catch (error) {
    // the caller then answers with the failure of the removal.
    if (error.code !== 'ENOENT') reportFailure('a workspace folder cannot be listed');
    return false;
  }
  return !names.length && !await isRegistered(context, place);
}

// removes what the plan or the human's choice says, after the pane is dealt with. `lists` collects it. false
// when something that was to go stayed.
async function remove(context, record, role, look, removes, approved, lists) {
  const { tools: { git }, platform, signal } = context;
  const id = record.launch_id;
  const { place } = record;
  const removeTree = async () => {
    await update(context, id, current => { current.release.acted = true; });
    try { await removeWorkspace(context, place, look, approved); }
    catch (error) {
      if (role !== 'self' || !await isEmptied(context, place)) throw error;
      lists.isEmptied = true;
      lists.kept.push(item(`the empty folder ${place.path}`, 'this session is in it, so it cannot be deleted; tell the human to delete it after closing the session'));
    }
    await update(context, id, current => { current.place.made.folder = false; });
    const ignored = look.state?.ignored ?? [];
    if (!lists.isEmptied) lists.removed.push(item(workspaceName(place), ignored.length
      ? `its ignored files went with it: ${ignored.slice(0, NAMED_IGNORED).join(', ')}${ignored.length > NAMED_IGNORED ? ` and ${ignored.length - NAMED_IGNORED} more` : ''}`
      : 'the launch created it'));
  };
  const removeBranch = async () => {
    await update(context, id, current => { current.release.acted = true; });
    if (!await deleteBranch(git, place, removes.tip, platform)) {
      lists.kept.push(item(`the branch ${place.branch}`, 'it moved, or a checkout has it checked out, rebases it or bisects it'));
      return false;
    }
    await update(context, id, current => { current.place.made.branch = false; });
    lists.removed.push(item(`the branch ${place.branch}`, 'the launch created it'));
  };
  if (removes.isTreeRemoved && look.hasTree && !signal?.aborted && !await attempted(lists, workspaceName(place), removeTree)) return false;
  return !removes.isBranchRemoved || signal?.aborted || attempted(lists, `the branch ${place.branch}`, removeBranch);
}

const repositoryOf = (context, place) => reopenRepository(context.tools.git, place.main, context.platform);

// git still names a worktree whose folder is gone, until it is removed.
async function isRegistered(context, place, repository) {
  if (place.type !== 'worktree') return false;
  return Boolean(await registration(repository ?? await repositoryOf(context, place), place, context.platform));
}

// the brief goes only once the workspace is gone, and then the folder that the launch made for it.
async function removeRest(context, record) {
  const { place } = record;
  if (!place || context.signal?.aborted) return record;
  if (place.type === 'worktree' && !await exists(place.main)) return record;
  const repository = place.type === 'worktree' ? await repositoryOf(context, place) : null;
  if (made(record).folder && (await exists(place.path) || await isRegistered(context, place, repository))) return record;
  // a worktree that was moved is still the launch's, so that its brief stays.
  if (made(record).folder && repository && await movedTo(repository, place, context.platform)) return record;
  const gone = {};
  if (made(record).brief) {
    await removeBrief(place, record.launch_id);
    gone.brief = false;
  }
  if (made(record).root) {
    await removeRoot(place);
    gone.root = false;
  }
  // a folder that is gone without this release, or a branch that someone else deleted, is no longer the launch's.
  gone.folder = false;
  if (made(record).branch) {
    if (!(await repository.attempt(['rev-parse', '--verify', '--quiet', `refs/heads/${place.branch}`])).stdout.trim()) gone.branch = false;
  }
  return update(context, record.launch_id, current => { Object.assign(current.place.made, gone); });
}

// why what is left stays, once a call has done all that it does.
function keptReason(action, plan, look, approved, hasFailed) {
  if (look.keptTreeReason) return look.keptTreeReason;
  if (hasFailed) return 'the removal stopped before it was reached';
  if (plan.isKeptByCaller || ['keep_branch', 'remove_worktree'].includes(action.resources)) return CALLER_KEPT;
  if (approved && approved.choice !== KEEP) return HUMAN_KEPT;
  return plan.reason ?? (approved ? HUMAN_KEPT : 'it could not be removed');
}

// writes down what was decided, or forgets the launch when nothing that it names is left. `isDecided` says that
// the human, the caller or the table chose to keep what is left; anything else is left for another release.
async function settle(context, id, role, lists, reason, isDecided) {
  const record = await context.store.read(id);
  const isGone = (role === 'self' || !record.pane) && !Object.values(made(record)).some(Boolean) && !mayHavePane(record);
  if (isGone) {
    await context.messages.removeLaunch(id);
    await context.store.forget(record);
    return true;
  }
  await update(context, id, current => {
    if (isDecided) current.release.settled = true;
    else delete current.release.settled;
  });
  const named = new Set(lists.kept.map(entry => entry.what));
  lists.kept.push(...leftOf(record, reason, { isPaneListed: role !== 'self' }).filter(entry => !named.has(entry.what)));
  return false;
}

// ends a call that closes and removes nothing further. `isDecided` says that keeping is what was decided.
async function stop(context, id, role, status, reason, { isDecided = false, lists = emptyLists() } = {}) {
  if (isDecided) await update(context, id, current => { current.release.settled = true; });
  const record = await context.store.read(id);
  lists.kept.push(...leftOf(record, reason, { isPaneListed: role !== 'self' }));
  return result(id, status, lists, { reason, ...reportOf(record), ...role === 'self' && await isFolderGone(record) ? { tell: ownTab(context, 'gone') } : {} });
}

const reportOf = record => record.outcome ? { report: { outcome: record.outcome, summary: record.summary } } : {};

const isFolderGone = async record => Boolean(record.place) && !await exists(record.place.path);

// what a session that releases itself has to know: its pane stays, and its working directory may not. `folder`
// is 'gone' or 'emptied' where it cannot be worked in.
function ownTab(context, state) {
  const { pane } = context.caller;
  const folder = state ? `${state === 'gone' ? 'Your folder is gone' : 'Nothing is left in your folder'}, so a further command needs another working directory. ` : '';
  return redact(`${folder}Close this session's pane yourself: Rex session ${pane.sessionLabel}, pane ${pane.label || pane.blockId}.`);
}

// only the human can say that no pane is left of a start that recorded none. their yes is kept, and lets the
// launch go on as one whose pane is gone.
async function confirmNoPane(context, record) {
  const { launch_id: id, label, place, placement } = record;
  const where = placement === 'new_session' ? 'a Rex session named' : 'a tab named';
  const isConfirmed = await askYes(context, 'Did you look for this launch\'s pane?', [
    sessionLine(record), `Launch: ${id}`,
    `Its pane would be ${where} ${shown(label, COLUMNS - 32)}.`,
    ...place ? [placeLine(place)] : [],
    'Say yes only if you looked for it and closed it, or found none.',
  ]);
  if (!isConfirmed) return null;
  return update(context, id, current => { Object.assign(current.release, { acted: true, pane_gone: true }); });
}

// writes `mark` into the release under the lock that accepting takes, so that no session accepts in between.
// false when a session that the starter releases nothing of accepted meanwhile.
async function markRelease(context, id, role, mark) {
  let isAccepted = false;
  await update(context, id, current => {
    isAccepted = role === 'starter' && Boolean(current.child);
    if (isAccepted) return false;
    Object.assign(current.release, mark);
    return true;
  });
  return !isAccepted;
}

// a pane that is proven gone is no longer recorded.
async function dropPane(context, record, lists, how) {
  if (record.pane.created_session) await context.tools.rex.endEmptySession(record.pane.created_session);
  lists.closed.push(item(paneName(record), how));
  return update(context, record.launch_id, current => { current.pane = null; });
}

// closes the launch's pane, once it still shows what the look showed. `stopReason` says why everything stays as it
// is, `isRepeat` that the look has to be repeated, and `stayReason` why the workspace stays with the pane closed.
async function closeLaunchPane(context, record, role, action, look, releasee, lists) {
  const id = record.launch_id;
  if (look.pane.state === 'foreign') return { stopReason: look.keptTreeReason };
  if (!await markRelease(context, id, role, { closing: true })) return { isRepeat: true };
  try {
    if (context.signal?.aborted) return { stopReason: CANCELLED };
    const seen = await observePane(context, record);
    if (seen.state === 'foreign' || (seen.isBusy && role === 'parent')) return { stopReason: 'its pane changed, so it is left as it is' };
    // asked again, because it can have started a session while this release looked and asked.
    await assertNoHoldings(context, id, releasee);
    if (isReportedSince(await context.store.read(id), role, action)) return { stopReason: REPORTED_SINCE };
    // a pane that went since the look had a program, which may still run.
    const pid = seen.pid ?? look.pane.pid;
    // written before the pane goes, so that a repeat still knows what to wait for.
    const program = pid ? { pid, started: await context.identity.processStartedAt(pid) } : null;
    if (program) await update(context, id, current => { current.release.running = program; });
    if (seen.state !== 'gone' && !await closePane(context, record, seen)) return { stopReason: 'the pane could not be proven closed, so everything is kept' };
    await update(context, id, current => { current.release.acted = true; });
    const closed = await dropPane(context, record, lists, seen.state === 'gone' ? 'it was closed already' : 'the launch opened it');
    // a program that still runs can still write, so the workspace waits for it to end.
    if (!await hasEnded(context, pid)) return { record: closed, stayReason: STILL_RUNS };
    const ended = await update(context, id, current => { delete current.release.running; });
    return { record: ended, stayReason: seen.isMoved ? MOVED : null };
  } finally {
    await update(context, id, current => { delete current.release.closing; });
  }
}

async function releaseLaunch(context, id, action) {
  const { store, caller } = context;
  let record = await store.read(id);
  if (!record) return alreadyReleased(context, id);
  const role = roleOf(record, caller);
  if (!record.pane && mayHavePane(record)) {
    record = await confirmNoPane(context, record);
    if (!record) return stop(context, id, role, 'needs_human', UNRECORDED);
  }
  if (role === 'self' && record.kind === 'child') {
    const parents = await conversationsOf(store, record.parent);
    if (await isOpenAnywhere(context, record.parent.host, parents)) throw new Refusal('your parent session is open, so it releases you; send it your final report');
  }
  checkOutcome(record, role, action.outcome);
  const releasee = role === 'self' ? caller
    : record.child ? { host: record.child.host, conversations: await conversationsOf(store, record.child) } : null;
  await assertNoHoldings(context, id, releasee);
  if (role === 'parent' && (await observePane(context, record)).isBusy) {
    throw new Refusal('the child is in the middle of a turn or waits for its human, so nothing is closed; release it when it is at rest');
  }
  const unconfirmed = await confirmRelease(context, record, role, action.outcome);
  if (unconfirmed) return stop(context, id, role, 'needs_human', `${unconfirmed}; nothing was changed`);

  const lists = emptyLists();
  const cache = {};
  const isKept = action.resources === 'keep_all';
  let approved = null;
  let questionCount = 0;
  for (let lookCount = 0; lookCount < MAX_LOOKS; lookCount++) {
    if (context.signal?.aborted) return stop(context, id, role, 'kept', CANCELLED);
    record = await store.read(id);
    if (role === 'starter' && record.child) throw new Refusal('a session accepted this launch meanwhile, so it is now released as a session that was accepted');
    if (isReportedSince(record, role, action)) return stop(context, id, role, 'kept', REPORTED_SINCE, { lists });
    const look = await observe(context, record, role, { isKept });
    // nothing is left of a pane that is gone and whose program ended, whatever becomes of the rest.
    if (role !== 'self' && record.pane && look.pane.state === 'gone') {
      if (!await markRelease(context, id, role, { acted: true })) continue;
      record = await dropPane(context, record, lists, 'it was closed already');
    }
    const plan = await planFor(context, record, role, look, action, cache);
    if (plan.unanswered) return stop(context, id, role, 'needs_human', `${plan.unanswered}; everything is kept`, { lists });

    // where the workspace has to stay anyway, there is nothing to ask about it.
    if (look.keptTreeReason) Object.assign(plan, { ask: plan.isPaneKept ? plan.ask : undefined, isTreeRemoved: false, isBranchRemoved: false });
    const removes = removalsOf(plan, look, approved);
    const loss = lossOf(look, removes);
    const hasQuestion = look.keptTreeReason ? look.isLive : Boolean(plan.ask) || (!plan.isKeptByCaller && loss.length > 0) || look.isLive;
    if (look.keptTreeReason && plan.isPaneKept) return stop(context, id, role, plan.isKeptByCaller ? 'kept' : 'needs_human', `${plan.contradiction}, and ${look.keptTreeReason}; everything is kept`, { isDecided: plan.isKeptByCaller, lists });
    // the branch that was chosen for removal is the one at the commit that it was at then.
    const isStale = approved?.choice === REMOVE_ALL && look.hasBranch && look.state.tip !== approved.tip;
    if (isStale || (hasQuestion && !(approved && loss.every(entry => approved.keys.has(entry.key))))) {
      if (questionCount === MAX_QUESTIONS) break;
      questionCount++;
      // where nothing is to be removed and only the running session is asked about.
      if (plan.isKeptByCaller || look.keptTreeReason || (!plan.ask && !plan.isTreeRemoved && !plan.isBranchRemoved)) {
        const session = [sessionLine(record), 'Its worktree or directory and its branch stay.'];
        if (!await askYes(context, 'Close a session that is still running?', session)) {
          return stop(context, id, role, 'needs_human', 'the human did not allow closing the running session; everything is kept', { lists });
        }
        approved = { choice: KEEP, keys: new Set(loss.map(entry => entry.key)) };
        continue;
      }
      const question = questionOf(context, record, look, plan, cache);
      const choice = await context.ask(question);
      if (!choice) return stop(context, id, role, 'needs_human', 'the question was not answered, so everything is kept', { lists });
      if (choice === KEEP) return stop(context, id, role, 'kept', 'the human chose to keep everything', { isDecided: true, lists });
      const chosen = { isTreeRemoved: true, isBranchRemoved: choice === REMOVE_ALL && look.hasBranch };
      approved = { choice, keys: new Set(lossOf(look, chosen).map(entry => entry.key)), tip: look.state?.tip };
      continue;
    }

    const isAllKept = approved?.choice === KEEP;
    const final = isAllKept || look.keptTreeReason || plan.isKeptByCaller ? { isTreeRemoved: false, isBranchRemoved: false } : removes;
    // a contradiction keeps the pane, unless the human chose a removal or the caller keeps it on purpose.
    if (plan.isPaneKept && !approved) return stop(context, id, role, plan.isKeptByCaller ? 'kept' : 'needs_human', `${plan.contradiction}; everything is kept`, { isDecided: plan.isKeptByCaller, lists });

    if (role !== 'self' && record.pane) {
      const closing = await closeLaunchPane(context, record, role, action, look, releasee, lists);
      if (closing.isRepeat) continue;
      if (closing.stopReason) return stop(context, id, role, 'kept', closing.stopReason, { lists });
      record = closing.record;
      if (closing.stayReason) {
        Object.assign(final, { isTreeRemoved: false, isBranchRemoved: false });
        look.keptTreeReason ??= closing.stayReason;
      }
    }

    // a last look once the session is gone: nothing that was added since is lost.
    let hasFailed = false;
    if (final.isTreeRemoved || final.isBranchRemoved) {
      if (context.signal?.aborted) return stop(context, id, role, 'kept', CANCELLED, { lists });
      const last = await observe(context, record, role === 'self' ? role : 'closed');
      if (last.keptTreeReason) look.keptTreeReason = last.keptTreeReason;
      else {
        if (last.hasBranch) last.things.branch = [...await unmergedOf(record, last, role, cache), ...last.stashes];
        const now = lossOf(last, final);
        const isMore = now.some(entry => !approved?.keys.has(entry.key)) || (final.isBranchRemoved && last.state?.tip !== look.state?.tip);
        // more to lose than before: everything stays, and the human is asked about what is there now.
        if (isMore) continue;
        // the branch is deleted only at the tip that was judged, not at one that it has moved to since.
        hasFailed = !await remove(context, record, role, last, { ...final, tip: look.state?.tip }, approved, lists);
      }
    }
    record = await removeRest(context, await store.read(id));
    if (context.signal?.aborted) return stop(context, id, role, 'kept', CANCELLED, { lists });
    const reason = keptReason(action, plan, look, approved, hasFailed);
    const isChosen = Boolean(approved || plan.reason) || ['keep_branch', 'remove_worktree'].includes(action.resources);
    const report = reportOf(record);
    const isGone = await settle(context, id, role, lists, reason, plan.isKeptByCaller || (!look.keptTreeReason && !hasFailed && isChosen));
    const folder = await isFolderGone(record) ? 'gone' : lists.isEmptied ? 'emptied' : null;
    const tell = role === 'self' ? { tell: ownTab(context, folder) } : {};
    return result(id, isGone && !lists.kept.length ? 'released' : 'kept', lists, { ...report, ...tell });
  }
  return stop(context, id, role, 'needs_human', 'there was more to lose after each answer, so everything is kept', { lists });
}

async function makeIndependent(context) {
  const { store, caller, signal } = context;
  const own = (await store.list()).find(record => isCaller(record.child, caller));
  if (!own) throw new Refusal('no launch started this session');
  if (own.kind !== 'child') throw new Refusal('this session is independent already');
  return withDrive(context, own.launch_id, async () => {
    if (!await askYes(context, 'Make this child session independent?', [sessionLine(own),
      'It sends no final report, and its parent can no longer release it.', 'It releases itself when you say that its work is finished.'])) {
      return { status: 'needs_human', launch_id: own.launch_id, reason: 'the human did not allow it; nothing changed' };
    }
    if (signal?.aborted) return { status: 'needs_human', launch_id: own.launch_id, reason: 'the call was cancelled; nothing changed' };
    await store.update(own.launch_id, current => {
      if (current.release?.acted) throw new Refusal('a release of this session has begun');
      current.kind = 'independent';
    });
    return { status: 'independent', launch_id: own.launch_id, reason: 'tell your parent that it no longer waits for a report' };
  });
}

// a release, a resume of the same launch and another release exclude each other by the launch's lock.
async function withDrive(context, id, action) {
  const unlock = await context.store.tryLock(`drive:${id}`);
  if (!unlock) throw new Refusal('another call is working on this launch; try again later');
  let answer;
  try { answer = await action(); }
  finally { await unlock(); }
  if (!await context.store.read(id)) await context.store.retire(`drive:${id}`, async () => {});
  return answer;
}

export async function releaseSession(context, { action }) {
  if (action.type === 'make_independent') return makeIndependent(context);
  const id = await launchOf(context, action.target);
  const record = await context.store.read(id);
  if (!record) return alreadyReleased(context, id);
  roleOf(record, context.caller);
  return withDrive(context, id, () => releaseLaunch(context, id, action));
}
