import { lstat, readdir } from 'node:fs/promises';
import { errorReason, redact, Refusal, reportFailure } from './errors.mjs';
import { isCaller } from './identity.mjs';
import { isExpired } from './messages.mjs';
import { closePane, hasEnded, isStillRunning, mayHavePane, observePane } from './occupant.mjs';
import { isAllowed } from './questions.mjs';
import { assertReleaseReady, CANCELLED, checkCancellation, REPORTED_SINCE, withReleaseGuard } from './release-guard.mjs';
import { approve, deletionQuestion, endedByClosing, finalLook, isBranchKept, isLiveStart, made, MOVED, needsDeletionQuestion, outcomeOf, placeLine, planRelease,
  sessionLabel, sessionLine, STILL_RUNS } from './release-plan.mjs';
import { KEEP } from './release-question.mjs';
import { removeDirectory, removeWorktree } from './removal.mjs';
import { BUILT_ON_ROW } from './table.mjs';
import { deleteBranch, exists, holdsOnlyWorkspace, matchesDirectoryIdentity, registration, removeBrief, removeRoot, reopenRepository } from './workspace.mjs';

const CHANGED_FOLDER = 'the leftover folder is no longer verifiably empty';
const MAX_QUESTIONS = 3;
const MAX_LOOKS = 8;
const NAMED_IGNORED = 5;
const UNRECORDED = 'a pane may exist that the record does not name, so nothing is removed; tell the human to look for it';
const CALLER_KEPT = 'the caller chose to keep it';
const HUMAN_KEPT = 'the human chose to keep it';

const sessionName = record => `the Rex session ${sessionLabel(record)}`;
const branchName = place => `the branch ${place.branch}`;
const briefName = place => `the brief ${place.brief}`;
const rootName = place => `the launch folder ${place.root}`;
const paneName = record => `the pane ${record.pane.name} in the Rex session ${record.pane.session_name}`;
const workspaceName = place => place.type === 'directory' ? `the directory ${place.path}` : `the worktree ${place.path}`;
const movedAndClosed = place => `its pane had been moved from where it was opened, so the ${place?.type === 'directory' ? 'directory' : 'worktree'} stays; release again to check what can be removed`;

function result(id, status, effects, extra = {}) {
  return { status, launch_id: id, closed: effects.closed, removed: effects.removed, kept: effects.kept, ...extra };
}
const emptyEffects = () => ({ closed: [], removed: [], kept: [] });
const item = (what, reason) => ({ what: redact(what), reason: redact(reason) });

function listRemaining(effects, record, role, reason) {
  const kept = [];
  if (record.pane && role !== 'self') {
    if (!record.release?.pane_gone) kept.push(item(paneName(record), reason));
    if (record.pane.created_session) kept.push(item(sessionName(record), reason));
  }
  if (record.place && made(record).folder) kept.push(item(workspaceName(record.place), reason));
  if (record.place && made(record).branch) kept.push(item(branchName(record.place), reason));
  if (made(record).brief) kept.push(item(briefName(record.place), reason));
  if (made(record).root) kept.push(item(rootName(record.place), reason));
  const named = new Set([...effects.closed, ...effects.removed, ...effects.kept].map(entry => entry.what));
  effects.kept.push(...kept.filter(entry => !named.has(entry.what)));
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
  if (!await context.store.isReleasedLaunch(id, context.caller)) throw new Refusal('there is no launch of yours with that id');
  return result(id, 'released', emptyEffects(), { reason: 'it was released before' });
}

const askYes = (context, title, details) => isAllowed(context.ask, { title, details }, context.signal);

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

function checkOutcome(record, role, outcome) {
  const reported = outcomeOf(record);
  if (role === 'starter') return;
  if (reported && outcome !== undefined) throw new Refusal('there is a final report, which gives the outcome, so give none');
  if (!reported && outcome === undefined) {
    throw new Refusal(role === 'parent' ? 'it sent no final report, so give the outcome that you propose; the human confirms it' : 'give the outcome of your own work');
  }
}

// writes into the record's release. `acted` there says that the pane is proven closed or that a removal has begun,
// after which the launch is neither continued nor accepted; `closing` holds that back while the pane is closed.
async function update(context, id, change) {
  return context.store.update(id, current => {
    current.release ??= {};
    return change(current);
  });
}

async function removeWorkspace(context, place, approved, launchId) {
  const { tools: { git }, platform, stateRoot } = context;
  const keys = approved?.keys ?? new Set();
  return place.type === 'directory' ? removeDirectory(place, stateRoot, keys, platform)
    : removeWorktree(git, place, launchId, keys, platform);
}

// Windows removes what is in the folder that a session is in, and then fails on the folder itself, which stays
// empty. git has dropped the registration by then.
async function isVerifiablyEmpty(context, place) {
  let names;
  try { names = await readdir(place.path); }
  catch (error) {
    // the caller then answers with the failure of the removal.
    if (error.code !== 'ENOENT') reportFailure('a workspace folder cannot be listed');
    return false;
  }
  if (names.length || await isRegistered(context, place)) return false;
  return matchesDirectoryIdentity(place, context.platform);
}

function noteEmptyFolder(effects, place) {
  effects.isFolderLeftEmpty = true;
  effects.kept.push(item(`the empty folder ${place.path}`, 'delete it after closing this session if it is still empty'));
}

// once the decision is recorded, repeat the inventory before each removal. a late writer
// can change the losses even after the pane has gone or the worktree has been removed.
async function remove(context, record, role, decision, effects) {
  const { launch_id: id, place } = record;
  const { approval, plan, look } = decision;
  const removes = approval?.removes ?? plan;
  const start = async () => {
    checkCancellation(context);
    let hadActed;
    await update(context, id, current => {
      hadActed = current.release.acted;
      current.release.acted = true;
    });
    if (!hadActed && context.signal?.aborted) await update(context, id, current => { delete current.release.acted; });
    checkCancellation(context);
  };
  if (removes.isTreeRemoved) {
    const last = await finalLook(context, record, role, decision, removes);
    if (!last) return { isRepeat: true };
    if (last.keptTreeReason) return { reason: last.keptTreeReason };
    if (last.hasTree) {
      await start();
      try { await removeWorkspace(context, place, approval, id); }
      catch (error) {
        if (error instanceof Refusal || role !== 'self' || !await isVerifiablyEmpty(context, place) || context.platform !== 'win32') {
          effects.kept.push(item(workspaceName(place), errorReason(error)));
          return { hasFailed: true };
        }
        noteEmptyFolder(effects, place);
      }
      const ignored = last.state?.ignored ?? [];
      if (!effects.isFolderLeftEmpty) effects.removed.push(item(workspaceName(place), ignored.length
        ? `its ignored files went with it: ${ignored.slice(0, NAMED_IGNORED).join(', ')}${ignored.length > NAMED_IGNORED ? ` and ${ignored.length - NAMED_IGNORED} more` : ''}`
        : 'the launch created it'));
      await update(context, id, current => {
        current.place.made.folder = false;
        if (effects.isFolderLeftEmpty) current.release.emptied = true;
      });
    }
  }
  if (removes.isBranchRemoved) {
    if ((effects.isFolderLeftEmpty || record.release?.emptied) && await exists(place.path) && !await isVerifiablyEmpty(context, place)) {
      return { reason: CHANGED_FOLDER };
    }
    const last = await finalLook(context, await context.store.read(id), role, decision, removes);
    if (!last) return removes.isTreeRemoved ? { reason: 'it moved or the release decision changed, so release again' } : { isRepeat: true };
    if (last.keptTreeReason) return { reason: last.keptTreeReason };
    if (last.hasBranch) {
      const name = branchName(place);
      await start();
      try {
        if (!await deleteBranch(context.tools.git, place, look.state.tip, id, context.platform)) {
          effects.kept.push(item(name, 'it moved, or a checkout has it checked out, rebases it or bisects it'));
          return { hasFailed: true, isBranchHeld: true };
        }
      } catch (error) {
        effects.kept.push(item(name, error instanceof Refusal ? error.message : errorReason(error)));
        return { hasFailed: true, isBranchHeld: true };
      }
      effects.removed.push(item(name, 'the launch created it'));
      await update(context, id, current => { current.place.made.branch = false; });
    }
  }
  return {};
}

// git still names a worktree whose folder is gone, until it is removed.
async function isRegistered(context, place) {
  if (place.type !== 'worktree') return false;
  const repository = await reopenRepository(context.tools.git, place.main, context.platform);
  return Boolean(await registration(repository, place, context.platform));
}

// the helpers deliberately leave a changed brief or a nonempty root in place.
// keep their flags until the paths have actually disappeared.
async function removeRest(context, record, role, decision, effects) {
  const { place, launch_id: id } = record;
  if (!place) return;
  checkCancellation(context);
  const last = await finalLook(context, record, role, decision, {});
  if (!last || last.keptTreeReason) return last?.keptTreeReason ?? 'the branch changed, so release again';
  const gone = {};
  if (made(record).branch && !last.hasBranch) gone.branch = false;
  if (made(record).folder && !last.hasTree && !await exists(place.path)) gone.folder = false;
  if (Object.keys(gone).length) await update(context, id, current => { Object.assign(current.place.made, gone); });
  if (last.hasTree) return;
  if (await exists(place.path)) {
    if (role !== 'self' || !record.release?.emptied) return;
    if (!await isVerifiablyEmpty(context, place)) return CHANGED_FOLDER;
    if (!effects.isFolderLeftEmpty) noteEmptyFolder(effects, place);
  }
  for (const key of ['brief', 'root']) {
    if (!made(record)[key]) continue;
    const name = key === 'brief' ? briefName(place) : rootName(place);
    checkCancellation(context);
    if (key === 'brief') await removeBrief(place, id);
    else if (effects.isFolderLeftEmpty && await holdsOnlyWorkspace(place) && await isVerifiablyEmpty(context, place)) {
      effects.kept.push(item(name, 'delete it if empty after deleting the workspace folder'));
      return;
    } else await removeRoot(place);
    if (await lstat(place[key]).catch(error => {
      if (error.code !== 'ENOENT') throw error;
    })) {
      const reason = key === 'brief' ? 'the brief could not be verified' : 'the folder is not empty or its identity could not be verified';
      effects.kept.push(item(name, reason));
      return reason;
    }
    effects.removed.push(item(name, 'the launch created it'));
    await update(context, id, current => { current.place.made[key] = false; });
  }
}

function keptReason(action, plan, approved, hasFailed) {
  if (hasFailed) return 'the removal stopped before it was reached';
  if (plan.isKeptByCaller || isBranchKept(action.resources)) return CALLER_KEPT;
  if (approved) return HUMAN_KEPT;
  return plan.reason ?? 'it could not be removed';
}

// writes down what was decided, or forgets the launch when nothing that it names is left. `isDecided` says that
// the human, the caller or the table chose to keep what is left; anything else is left for another release.
async function settle(context, id, role, effects, reason, { isBlocked, isDecided }) {
  const record = await context.store.read(id);
  const isGone = !isBlocked && !record.release?.running && (role === 'self' || !record.pane) && !Object.values(made(record)).some(Boolean) && !mayHavePane(record);
  if (isGone) {
    checkCancellation(context);
    await context.messages.removeLaunch(id);
    checkCancellation(context);
    await context.store.forget(record);
    return true;
  }
  await update(context, id, current => {
    if (isDecided) current.release.settled = true;
    else delete current.release.settled;
  });
  listRemaining(effects, record, role, reason);
  return false;
}

async function stop(context, id, role, status, reason, { effects = emptyEffects(), isFinished = false } = {}) {
  const record = await context.store.read(id);
  listRemaining(effects, record, role, reason);
  return result(id, status, effects, { reason, ...reportOf(record), ...await selfGuidance(context, record, role, effects, isFinished) });
}

function reportOf({ outcome, summary, reported_at: reportedAt }) {
  if (!outcome) return {};
  return { report: isExpired(reportedAt) ? { outcome } : { outcome, summary } };
}

async function folderState(record, effects) {
  if (record.place && !await exists(record.place.path).catch(() => {
    reportFailure('the working directory could not be checked');
    return true;
  })) return 'gone';
  return effects.isFolderLeftEmpty ? 'emptied' : null;
}

async function selfGuidance(context, record, role, effects, isFinished = false) {
  if (role !== 'self') return {};
  const state = await folderState(record, effects);
  const details = [];
  if (state) {
    const notice = state === 'gone' ? 'Your folder is gone' : 'Nothing is left in your folder';
    details.push(`${notice}, so a further command needs another working directory.`);
  }
  if (isFinished) {
    const { pane } = context.caller;
    const name = pane.label ? redact(pane.label) : pane.blockId;
    details.push(`Close this session's pane yourself: Rex session ${redact(pane.sessionLabel)}, pane ${name}.`);
  }
  return details.length ? { tell: details.join(' ') } : {};
}

// only the human can say that no pane is left of a start that recorded none. their yes is kept, and lets the
// launch go on as one whose pane is gone.
async function confirmNoPane(context, record) {
  const { launch_id: id, place, placement } = record;
  const where = placement === 'new_session' ? 'a Rex session named' : 'a tab named';
  const isConfirmed = await askYes(context, 'Did you look for this launch\'s pane?', [
    sessionLine(record), `Launch: ${id}`,
    `Its pane would be ${where} ${sessionLabel(record)}.`,
    ...place ? [placeLine(place)] : [],
    'Say yes only if you looked for it and closed it, or found none.',
  ]);
  if (!isConfirmed) return null;
  return withReleaseGuard(context, record, 'starter', () => update(context, id, current => {
    Object.assign(current.release, { acted: true, pane_gone: true });
  }));
}

async function closeLaunchPane(context, record, role, look, keys, effects) {
  const id = record.launch_id;
  const seen = await observePane(context, record);
  if (look.pane.state === 'gone' && seen.state !== 'gone') return { stopReason: 'the pane reappeared, so it is left as it is' };
  if (seen.state === 'foreign' || (seen.isBusy && role === 'parent')) return { stopReason: 'its pane changed, so it is left as it is' };
  if (endedByClosing({ pane: seen, isLive: isLiveStart(role, seen) }).some(entry => !keys?.has(entry.key))) {
    return { isRepeat: true };
  }
  // a missing pane can leave its program running. keep its identity even after dropping the pane.
  const pid = seen.pid ?? look.pane.pid ?? record.pane.child_pid;
  if (role === 'starter' && seen.state === 'gone' && !pid && look.pane.state !== 'gone') return { isRepeat: true };
  if (pid && !record.release?.running) {
    const started = seen.pid ? await context.identity.launchStartedAt(pid) : record.pane.child_started;
    checkCancellation(context);
    await update(context, id, current => { current.release.running = { pid, started }; });
  }
  checkCancellation(context);
  if (seen.state !== 'gone' && !await closePane(context, record, seen)) return { stopReason: 'the pane could not be proven closed, so everything is kept' };
  effects.closed.push(item(paneName(record), seen.state === 'gone' ? 'it was closed already' : 'the launch opened it'));
  await update(context, id, current => { Object.assign(current.release, { acted: true, pane_gone: true }); });
  if (record.pane.created_session) {
    checkCancellation(context);
    const cleanup = await context.tools.rex.endEmptySession(record.pane.created_session, context.caller.pane.sessionId);
    if (cleanup === 'failed') return { stopReason: 'the created Rex session could not be checked or ended; release again' };
    const name = sessionName(record);
    if (cleanup === 'nonempty') effects.kept.push(item(name, 'it still holds another pane'));
    else effects.closed.push(item(name, cleanup === 'gone' ? 'it was closed already' : 'the launch left it empty'));
  }
  await update(context, id, current => {
    current.pane = null;
    delete current.release.pane_gone;
  });
  if (!await hasEnded(context, pid)) return { reason: STILL_RUNS };
  if (seen.isMoved || look.pane.isMoved) return { reason: movedAndClosed(record.place) };
  return {};
}

async function finish(context, record, role, action, decision, keys, effects) {
  const { launch_id: id } = record;
  const { look, plan, approval } = decision;
  let reason = look.keptTreeReason;
  if (role !== 'self' && record.pane) {
    const removes = approval?.removes ?? plan;
    if (removes.isTreeRemoved || removes.isBranchRemoved) {
      const last = await finalLook(context, record, role, decision, removes);
      if (!last || last.keptTreeReason) return null;
    }
    const closing = await closeLaunchPane(context, record, role, look, keys, effects);
    if (closing.isRepeat) return null;
    if (closing.stopReason) return stop(context, id, role, 'kept', closing.stopReason, { effects });
    if (!reason || reason === MOVED) reason = closing.reason ?? reason;
  }
  const current = await context.store.read(id);
  if (current.release?.running) {
    const isCallerProcess = role === 'self' && current.release.running.pid === context.caller.pane.childPid;
    if (!isCallerProcess && await isStillRunning(context, current.release.running)) reason = STILL_RUNS;
    else await update(context, id, next => { delete next.release.running; });
  }
  let hasFailed = false;
  if (!reason) {
    const removal = await remove(context, current, role, decision, effects);
    if (removal.isRepeat) return null;
    ({ reason, hasFailed } = removal);
    const isRetry = ['remove_worktree', 'remove_all'].includes(action.resources) && !made(record).folder && record.release?.acted;
    const isBuiltOn = plan.row === BUILT_ON_ROW && !approval && !isRetry;
    if (!reason && (!hasFailed || removal.isBranchHeld) && action.resources !== 'keep_all' && !isBuiltOn) {
      reason = await removeRest(context, await context.store.read(id), role, decision, effects);
    }
  }
  checkCancellation(context);
  const isChosen = Boolean(approval || plan.reason) || isBranchKept(action.resources);
  const isBlocked = Boolean(hasFailed || reason);
  const isDecided = !isBlocked && (plan.isKeptByCaller || isChosen || effects.isFolderLeftEmpty);
  if (plan.isKeptByCaller && plan.contradiction && reason) reason = `${plan.contradiction}, and ${reason}; everything is kept`;
  const isGone = await settle(context, id, role, effects, reason ?? keptReason(action, plan, approval, hasFailed), { isBlocked, isDecided });
  const tell = await selfGuidance(context, record, role, effects, isGone || isDecided);
  return result(id, isGone && !effects.kept.length ? 'released' : 'kept', effects, { ...reportOf(record), ...tell });
}

async function releaseLaunch(context, id, action) {
  let record = await context.store.read(id);
  if (!record) return alreadyReleased(context, id);
  const role = roleOf(record, context.caller);
  if (!record.pane && mayHavePane(record)) {
    record = await confirmNoPane(context, record);
    if (!record) return stop(context, id, role, 'needs_human', UNRECORDED);
  }
  checkOutcome(record, role, action.outcome);
  await assertReleaseReady(context, record, role);
  if (role === 'parent' && (await observePane(context, record)).isBusy) {
    throw new Refusal('the child is in the middle of a turn or waits for its human, so nothing is closed; release it when it is at rest');
  }
  const unconfirmed = await confirmRelease(context, record, role, action.outcome);
  if (unconfirmed) return stop(context, id, role, 'needs_human', `${unconfirmed}; nothing was changed`);

  const effects = emptyEffects();
  try { return await decideRelease(context, record, role, action, effects); }
  catch (error) {
    if (!effects.closed.length && !effects.removed.length && !effects.isFolderLeftEmpty) throw error;
    const reason = `${errorReason(error)}; release again to check what remains`;
    const current = await context.store.read(id).catch(() => null);
    if (current) listRemaining(effects, current, role, reason);
    const tell = await selfGuidance(context, record, role, effects);
    return result(id, 'kept', effects, { reason, ...reportOf(current ?? record), ...tell });
  }
}

function keepEverything(context, record, role, decision, effects, guarded) {
  const id = record.launch_id;
  const { look } = decision;
  const reason = 'the human chose to keep everything';
  if (role !== 'self' && look.pane.state !== 'gone' && record.pane) {
    return stop(context, id, role, 'kept', reason, { effects });
  }
  return guarded(async () => {
    const last = await finalLook(context, record, role, decision, {});
    if (last.keptTreeReason) return stop(context, id, role, 'kept', last.keptTreeReason, { effects });
    if (look.pane.state === 'gone') {
      const closing = await closeLaunchPane(context, record, role, look, null, effects);
      const blocked = closing.stopReason ?? closing.reason;
      if (blocked || closing.isRepeat) return stop(context, id, role, 'kept', blocked ?? reason, { effects });
    }
    checkCancellation(context);
    await update(context, id, current => {
      if (look.pane.state === 'gone') delete current.release.running;
      current.release.settled = true;
    });
    return stop(context, id, role, 'kept', reason, { effects, isFinished: true });
  });
}

async function decideRelease(context, record, role, action, effects) {
  const id = record.launch_id;
  const reportedSince = () => stop(context, id, role, 'kept', REPORTED_SINCE, { effects });
  const guarded = effect => withReleaseGuard(context, record, role,
    async () => await hasReportChanged(context, record, role) ? reportedSince() : effect());
  let hasConfirmedExit = false;
  let previous;
  let closingKeys;
  let questionCount = 0;
  for (let lookCount = 0; lookCount < MAX_LOOKS; lookCount++) {
    if (context.signal?.aborted) return stop(context, id, role, 'kept', CANCELLED, { effects });
    if (await hasReportChanged(context, record, role)) return reportedSince();
    await assertReleaseReady(context, record, role);
    const decision = await planRelease(context, record, role, action, previous);
    const { look, plan, approval, found, options } = decision;
    if (role === 'starter' && look.pane.state === 'gone' && !record.pane.child_pid && !record.release?.running?.pid && !hasConfirmedExit) {
      hasConfirmedExit = await askYes(context, 'Did you verify that the launch process has ended?', [
        sessionLine(record), `Launch: ${id}`, ...record.place ? [placeLine(record.place)] : [],
        'The pane disappeared before its process was identified. Say yes only after checking that the process has stopped.',
      ]);
      if (!hasConfirmedExit) return stop(context, id, role, 'needs_human', 'the process may still be running, so everything is kept', { effects });
      continue;
    }
    if (plan.unanswered) return stop(context, id, role, 'needs_human', `${plan.unanswered}; everything is kept`, { effects });
    // a human answer about the pull request also needs a fresh look before any effect.
    if (found?.source && previous?.found !== found) {
      previous = { ...decision, needsApproval: Boolean(previous?.choice || previous?.needsApproval) };
      continue;
    }
    if (look.pane.state === 'foreign' || look.pane.isBusy) {
      return stop(context, id, role, 'kept', look.keptTreeReason ?? 'its pane changed, so it is left as it is', { effects });
    }
    if (plan.isPaneKept && !approval && !options.size && !(plan.isKeptByCaller && ['gone', 'none'].includes(look.pane.state))) {
      const reason = look.keptTreeReason ? `${plan.contradiction}, and ${look.keptTreeReason}` : plan.contradiction;
      return stop(context, id, role, plan.isKeptByCaller ? 'kept' : 'needs_human', `${reason}; everything is kept`, { effects });
    }
    const ended = endedByClosing(look);
    const askToClose = !options.size && ended.some(entry => !closingKeys?.has(entry.key));
    if (askToClose || needsDeletionQuestion(decision)) {
      if (questionCount++ === MAX_QUESTIONS) break;
      if (askToClose) {
        const details = [sessionLine(record), ...ended.map(entry => entry.name), 'Its worktree or directory and its branch stay.'];
        if (!await askYes(context, 'Close a session that is still running?', details)) {
          return stop(context, id, role, 'needs_human', 'the human did not allow closing the running session; everything is kept', { effects });
        }
        closingKeys = new Set(ended.map(entry => entry.key));
        previous = decision;
        continue;
      }
      const choice = await context.ask(deletionQuestion(context, record, decision));
      if (!choice) return stop(context, id, role, 'needs_human', 'the question was not answered, so everything is kept', { effects });
      if (choice === KEEP) return keepEverything(context, record, role, decision, effects, guarded);
      previous = approve(decision, choice);
      continue;
    }
    if (await hasReportChanged(context, record, role)) return reportedSince();
    const answer = await guarded(() => finish(context, record, role, action, decision, approval?.keys ?? closingKeys, effects));
    if (answer) return answer;
    record = await context.store.read(id);
    previous = approval ?? decision;
  }
  return stop(context, id, role, 'needs_human', 'there was more to lose after each answer, so everything is kept', { effects });
}

async function hasReportChanged(context, record, role) {
  const current = await context.store.read(record.launch_id);
  if (role === 'starter' && current.child) throw new Refusal('a session accepted this launch meanwhile, so it is now released as a session that was accepted');
  return current.outcome !== record.outcome || current.reported_at !== record.reported_at ||
    (!current.summary_expired && current.summary !== record.summary);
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
      checkCancellation(context);
      if (current.kind !== 'child' || !isCaller(current.child, caller)) throw new Refusal('the assignment changed meanwhile');
      if (current.release?.acted) throw new Refusal('a release of this session has begun');
      current.kind = 'independent';
    });
    return { status: 'independent', launch_id: own.launch_id, reason: 'you can no longer message your parent, so ask the human to tell it not to wait for a report' };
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
