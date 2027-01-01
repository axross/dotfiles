// one start: recorded first, then each stage is recorded as it completes, so that any later call can finish it.
import { realpath } from 'node:fs/promises';
import { join } from 'node:path';
import { HOSTS } from './contract.mjs';
import { Refusal, errorReason, redact } from './errors.mjs';
import { isCaller } from './identity.mjs';
import { chooseModel, checkNamed, quotaRecovery } from './models.mjs';
import { isPid, launchCommandDigest, launchProcessState, launchStart, waitForClose } from './occupant.mjs';
import { processName } from './platform.mjs';
import { COLUMNS, isAllowed, oneLine, pathQuestion } from './questions.mjs';
import { claimStart } from './release-guard.mjs';
import { hasExited } from './rex.mjs';
import { checkScreen, lastLines, recoveryFor } from './start-check.mjs';
import { digest, newLaunchId, sleep } from './store.mjs';
import {
  assertOwnedDirectory, checkBranches, checkPath, ensureDirectory, ensureWorktree, openRepository, placeFields, planDirectory, planWorktree,
  ownedCheckout, reasonToKeep, registration, removePlace, reopenRepository, resolveStart, untrustedByMise, writeBrief,
} from './workspace.mjs';

const CLEANUP_PROBES = 3;
const NO_START = 'do not start';
// the stages that a call which is out of time no longer begins: they can ask the human, fetch, check out or wait.
const LONG_STAGES = ['recorded', 'preparing', 'ready'];
const LAUNCH_ENV = ['CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK=1'];

// fixed wording only. it must not match the start check, which reads it on the new pane's screen.
export const launchPrompt = id => `You are a session started through the rex-sessions tools. First load what the machine agreement requires of a new session. Then call the accept_assignment tool of the rex-sessions server with launch_id ${id}. If you cannot find that tool, tell the human and stop.`;

function hostArguments({ host, model, effort }) {
  return host === 'codex' ? ['-m', model, '-c', `model_reasoning_effort=${effort}`] : ['--model', model, '--effort', effort];
}

// options that relax approvals or the sandbox, a short one also with its value attached, and the settings that do.
const RELAXING_OPTION = /^(--dangerously|--permission-mode|--allow-dangerously|--sandbox|--ask-for-approval|--full-auto|--yolo|--add-dir|-[sa])/;
const RELAXING_KEY = /^(approval_policy|sandbox_mode|sandbox_workspace_write|default_permissions|permissions)(\.|$)/;

// the setting that an argument names, on its own or behind `--config=` or `-c`, without the quotes and spaces
// that a key may be written with.
const settingOf = argument => argument.replace(/^(--config=|-c=?)/, '').split('=')[0].replace(/["'\s]/g, '');
const isRelaxing = argument => RELAXING_OPTION.test(argument) || RELAXING_KEY.test(settingOf(argument));

// arguments for live tests. they come from the registration, which is trusted. this catches only the usual options
// and settings that relax approvals or the sandbox, not every way, such as through a profile or a settings file.
export function checkTestArguments(value) {
  const result = {};
  for (const [host, args] of Object.entries(value ?? {})) {
    if (!HOSTS.includes(host) || !Array.isArray(args) || args.some(arg => typeof arg !== 'string' || isRelaxing(arg))) {
      throw new Error('the test launch arguments are not accepted');
    }
    result[host] = args;
  }
  return result;
}

// a value in a question takes two rows at most.
const field = (name, value) => `${name}: ${oneLine(value, 2 * COLUMNS - name.length - 2)}`;
const labelOf = ({ name, issue }) => issue ? `${/^#?\d+$/.test(issue) ? `#${issue.replace('#', '')}` : issue} ${name}` : name;
const isMine = (record, caller) => isCaller(record.parent, caller);
// another provider is tried once, and never in place of one that the human named or picked.
const isReplaceable = record => !record.pinned && !record.attempts.length;
const canonical = value => Array.isArray(value) ? value.map(canonical) : value && typeof value === 'object'
  ? Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]))
  : value;

function answer(record, status, extra = {}) {
  const { pane, place, choice } = record;
  const named = (name, id) => ({ name: redact(name), id });
  return {
    status,
    launch_id: record.launch_id,
    request_key: record.request_key,
    kind: record.kind,
    agent: choice ? { host: choice.host, model: choice.model, effort: choice.effort, reason: choice.reason } : undefined,
    session: pane ? named(pane.session_name, pane.session) : undefined,
    tab: pane ? named(pane.name, pane.window) : undefined,
    pane: pane ? named(pane.name, pane.block) : undefined,
    ...placeFields(place),
    attempts: record.attempts.length ? record.attempts : undefined,
    ...extra,
  };
}

const FAILURES = {
  model: 'the model cannot be used, or another model was put in its place',
  sign_in: 'the sign-in of the new session failed',
  usage_limit: 'the account of the new session reached a usage limit',
  provider_error: 'the provider returned an error',
  missing_cli: 'the command of that host is not on PATH',
  foreign: 'the launch process could not be verified, so the pane and workspace are kept',
  ended: 'the session ended before it accepted its assignment',
  unavailable: 'no provider can be launched under the quota rules',
};

// nobody reads this answer of a cancelled call. the record stays as it is, for a later call to continue.
const cancelled = record => answer(record, 'unconfirmed', { reason: 'the call was cancelled, so nothing further was started; continue the launch' });

function failedAnswer(record) {
  const { failure = {}, kept } = record;
  return answer(record, 'failed', {
    reason: failure.reason ?? FAILURES[failure.category],
    pane_text_as_data: failure.lines?.length ? failure.lines : undefined,
    recovery: failure.recovery,
    kept: kept?.length ? kept : undefined,
  });
}

// compare the kernel timestamp without truncating to the milliseconds of the creation interval.
// Windows counts 100 ns ticks from 1601 and macOS counts microseconds from 1970.
export function startedDuringCreation(started, platform, requestedAt, answeredAt) {
  if (!/^\d+$/.test(started) || answeredAt < requestedAt) return false;
  const isWindows = platform === 'win32';
  const offset = isWindows ? 116_444_736_000_000_000n : 0n;
  const ticksPerMs = isWindows ? 10_000n : 1000n;
  const ticks = BigInt(started) - offset;
  return ticks >= BigInt(requestedAt) * ticksPerMs && ticks <= BigInt(answeredAt) * ticksPerMs;
}

// on the managed Macs mise replaces the shim with the installed program. bind both
// paths before asking rex to launch, without running a resolver in the project.
export async function expectedCommand(command, host, { platform, home }) {
  const [executable, ...args] = command;
  const root = join(home, '.local', 'share', 'mise');
  if (platform !== 'darwin' || executable !== join(root, 'shims', host)) {
    return { command: launchCommandDigest(command, platform) };
  }
  const latest = join(root, 'installs', host, 'latest');
  const invoked = host === 'codex' ? join(latest, 'bin', host) : join(latest, host);
  const installed = await realpath(invoked).catch(() => null);
  const variants = [invoked, installed].map(path => [
    digest(installed, path), launchCommandDigest([path, ...args], platform),
  ]);
  return { variants: installed ? Object.fromEntries(variants) : {} };
}

export function commandFor(expected, child) {
  return expected.command ?? expected.variants[digest(child.path, child.argv0)];
}

// the first probe may see a shell or a shim. retry using only the command and
// interval fixed before the first probe. never adopt a new pid once one was bound.
export async function identifyLaunch(identity, pane, host, child) {
  if (!isPid(child?.pid) || processName(child.name) !== host) return false;
  const { requested_at: requestedAt, answered_at: answeredAt, expected } = pane.pending_start;
  const command = commandFor(expected, child);
  if (!command) return false;
  const { started, mismatch } = await launchStart(identity, child.pid, command);
  if (!started && !mismatch) return false;
  if (mismatch || !startedDuringCreation(started, identity.platform, requestedAt, answeredAt)) pane.foreign = true;
  else Object.assign(pane, { child_pid: child.pid, command_digest: command, child_started: started });
  delete pane.pending_start;
  return true;
}

export function createLauncher(context) {
  const { store, caller, tools, platform, stateRoot, codexHome, signal, waitMs, pollMs, testLaunchArgs, probeOptions } = context;
  let { callExpiredAt } = context;
  const { rex, git } = tools;

  // the human's time to answer is not taken from the call's.
  async function ask(question) {
    const askedAt = Date.now();
    try { return await context.ask(question); }
    finally { callExpiredAt += Date.now() - askedAt; }
  }

  const confirm = question => isAllowed(ask, question, signal);
  const repositoryQuestion = (label, repository) => pathQuestion(caller.host, 'Start a session in another repository?',
    { before: [field('Session', label)], name: 'Repository', path: repository });
  const outsideQuestion = path => pathQuestion(caller.host, 'Create the worktree outside the usual folders?',
    { name: 'Path', path, after: ['It lies outside the repository and the hosts\' worktree folders.'] });

  async function needsHuman(record, question, extra) {
    const updated = await store.update(record.launch_id, current => { current.question = question; });
    return answer(updated, 'needs_human', { reason: question, ...extra });
  }

  async function fail(record, failure) {
    const updated = await store.update(record.launch_id, current => { current.failure = failure; current.stage = 'failed'; });
    return failedAnswer(updated);
  }

  // checks the request against the repository and writes nothing but the record.
  async function describeRequest(request) {
    const spec = request.workspace;
    if (request.agent.mode === 'named') checkNamed(request.agent);
    if (spec.type === 'directory') return { repository: null, own_repository: null };
    for (const key of ['repository', 'worktree_parent', 'worktree_path']) if (spec[key] !== undefined) checkPath(spec[key], key, platform);
    const folder = spec.repository ?? caller.cwd;
    if (!folder) throw new Refusal('the calling session\'s folder is unknown, so name the repository');
    const repository = await openRepository(git, folder, platform);
    let own = null;
    if (caller.cwd) {
      try { own = (await openRepository(git, caller.cwd, platform)).main; }
      catch (error) { if (!(error instanceof Refusal)) throw error; }
    }
    await checkBranches(repository, spec);
    // a path that the human could not be asked about is refused before anything is recorded.
    if (spec.worktree_path !== undefined || spec.worktree_parent !== undefined) {
      const place = await planWorktree(spec, { repository, host: caller.host, codexHome, stateRoot, platform });
      if (place.outside) outsideQuestion(place.real);
    }
    if (repository.main !== own) repositoryQuestion(labelOf(request), repository.main);
    return { repository: repository.main, own_repository: own };
  }

  async function findOrCreate(request) {
    const { action, request_key: key, ...rest } = request;
    // a default that is left out and one that is written out make the same request.
    const asked = { ...rest, placement: rest.placement ?? 'same_session', forbid: rest.forbid ?? [] };
    const hash = digest(canonical(asked));
    const existing = await findByKey(key);
    if (existing) {
      if (existing.request_hash !== hash) throw new Refusal(`the request key ${key} was already used for another request (${existing.launch_id})`);
      return existing.launch_id;
    }
    const released = await store.releasedKey(caller, key);
    if (released) throw new Refusal(`the request key was used for ${released}, which was released; a new start takes a new key`);
    const repositories = await describeRequest(request);
    const record = {
      version: 1, launch_id: newLaunchId(), request_key: key, request_hash: hash, created_at: Date.now(), stage: 'recorded',
      kind: request.kind, label: labelOf(request), placement: asked.placement,
      task: request.task, reply_language: request.reply_language, issue: request.issue ?? null, forbid: asked.forbid,
      agent: request.agent, workspace: request.workspace, ...repositories,
      parent: { host: caller.host, conversation: caller.conversation, session: caller.pane.sessionId, window: caller.pane.windowId, block: caller.pane.blockId },
      approvals: {}, attempts: [], choice: null, place: null, pane: null, child: null, outcome: null,
    };
    await store.write(record);
    return record.launch_id;
  }

  // the request of an unreadable record is unknown, so a repeated key cannot be told from a new one.
  function assertNoUnreadable([file]) {
    if (file) throw new Refusal(`the launch record ${file} is unreadable, so a repeated request cannot be ruled out; it is left in place, so tell the human to look at it`);
  }

  async function findByKey(key) {
    const { records, unreadable } = await store.scan();
    const record = records.find(entry => isMine(entry, caller) && entry.request_key === key);
    if (!record) assertNoUnreadable(unreadable);
    return record;
  }

  async function findMine({ request_key: key, launch_id: id }) {
    const record = id ? await store.read(id) : await findByKey(key);
    if (!record) {
      const released = id ? (await store.isReleasedLaunch(id, caller) && id) : await store.releasedKey(caller, key);
      if (released) throw new Refusal(`${released} was released`);
    }
    if (!record || !isMine(record, caller)) throw new Refusal(`this conversation started no launch with that ${id ? 'launch id' : 'request key'}`);
    return record.launch_id;
  }

  async function approveWorkspace(record) {
    if (record.workspace.type === 'directory') {
      if (record.approvals.directory) return null;
      const directory = [field('Session', record.label), 'It would run outside any repository.'];
      if (!await confirm({ title: 'Start a session in a new private directory?', details: directory })) {
        return needsHuman(record, 'the human has to allow a session in a private directory');
      }
      await store.update(record.launch_id, current => { current.approvals.directory = true; });
    } else if (record.repository !== record.own_repository && !record.approvals.repository) {
      const isApproved = (await store.list()).some(other => isMine(other, caller) && other.approvals.repository && other.repository === record.repository);
      if (!isApproved && !await confirm(repositoryQuestion(record.label, record.repository))) {
        return needsHuman(record, 'the human has to allow a session in another repository');
      }
      await store.update(record.launch_id, current => { current.approvals.repository = true; });
    }
    return null;
  }

  async function chooseAgent(record) {
    const selection = await chooseModel({ agent: record.agent, exclude: record.exclude }, probeOptions);
    if (selection.status === 'selected') return { choice: selection.choice, pinned: record.agent.mode === 'named' };
    if (selection.status === 'unsupported') return { result: await fail(record, { category: 'effort', lines: [], reason: selection.reason }) };
    const recovery = quotaRecovery(selection.lines);
    if (selection.status === 'unavailable') {
      return { result: await fail(record, { category: 'unavailable', lines: [], reason: `${FAILURES.unavailable}: ${selection.lines.join('; ')}`, recovery }) };
    }
    const hosts = selection.offered.map(offer => offer.host);
    const chosen = await ask({
      title: 'Which provider should start this session?',
      details: [field('Session', record.label), 'The quota does not decide.', ...selection.lines.map(line => oneLine(line, 2 * COLUMNS))],
      choices: [NO_START, ...hosts], safe: NO_START, signal,
    });
    const offer = selection.offered.find(entry => entry.host === chosen);
    if (!offer) return { result: await needsHuman(record, 'the quota is unknown and the human did not choose a provider', { quota: selection.lines, recovery }) };
    // a provider that the human picked by name is not replaced afterwards.
    return { choice: { ...offer, reason: 'chosen by the human while the quota was unknown' }, pinned: true };
  }

  async function decide(record) {
    const waiting = await approveWorkspace(record);
    if (waiting) return waiting;
    const { choice, pinned, result } = await chooseAgent(record);
    if (result) return result;
    const place = record.workspace.type === 'directory'
      ? planDirectory(record.label, { stateRoot, platform })
      : await planWorktree(record.workspace, {
        repository: await reopenRepository(git, record.repository, platform), host: choice.host, codexHome, stateRoot, platform,
      });
    if (place.outside && record.approvals.outside !== place.real) {
      if (!await confirm(outsideQuestion(place.real))) {
        return needsHuman(record, 'the human has to allow a worktree outside the usual folders');
      }
    }
    await store.update(record.launch_id, current => {
      if (place.outside) current.approvals.outside = place.real;
      Object.assign(current, { choice, pinned, place, question: null, stage: 'preparing' });
    });
    return null;
  }

  async function prepare(record) {
    let { place } = record;
    const keep = async (what, found) => {
      place = { ...place, ...found, made: { ...place.made, [what]: true } };
      await store.update(record.launch_id, current => { current.place = place; });
    };
    if (place.type === 'directory') await ensureDirectory(git, place, keep, platform);
    else {
      if (!place.base_commit) {
        place = await resolveStart(await reopenRepository(git, place.main, platform), place, record.workspace.base);
        await store.update(record.launch_id, current => { current.place = place; });
      }
      await ensureWorktree(git, place, record.launch_id, keep, platform);
    }
    await writeBrief(place, record.launch_id, keep);
    await store.update(record.launch_id, current => { current.stage = 'ready'; });
  }

  async function verifyWorkspace(record) {
    const { place, launch_id: launchId } = record;
    if (place.type === 'worktree') {
      const repository = await reopenRepository(git, place.main, platform);
      await ownedCheckout(git, place, launchId, platform, await registration(repository, place, platform));
    } else await assertOwnedDirectory(place, platform);
  }

  async function checkTrust(record) {
    await verifyWorkspace(record);
    const mise = await tools.find('mise');
    const untrusted = mise ? await untrustedByMise(mise, record.place.path, tools) : null;
    if (untrusted && !untrusted.length) return null;
    return needsHuman(record, untrusted ? 'mise lists an untrusted configuration' : 'the mise trust check could not run', {
      untrusted: untrusted ?? undefined,
      recovery: `The human checks ${record.place.path} and trusts it with mise, then this launch is continued.`,
    });
  }

  // `sessionId` is the rex session that a new tab was asked for in.
  function createdPane(result, placement, sessionId) {
    if (result.code !== 0) return null;
    try {
      const value = JSON.parse(result.stdout);
      const opened = placement === 'new_session' ? value.initial_windows[0] : value;
      const created = { session: placement === 'new_session' ? value.session_id : sessionId, window: opened.window_id, block: opened.block_ids[0] };
      return Object.values(created).every(id => typeof id === 'string' && id) ? created : null;
    } catch { return null; }
  }

  async function openPane(record) {
    const { launch_id: id, choice, label, placement } = record;
    const executable = await tools.find(choice.host);
    if (!executable) {
      await store.update(id, current => {
        current.failure = { category: 'missing_cli', lines: [], retry: isReplaceable(current) };
        current.stage = 'failing';
      });
      return null;
    }
    // where the caller is now: a human can have moved its pane while a question was open. rex answers, too, so a
    // creation that fails from here on is uncertain.
    const own = (await rex.terminalPanes()).find(pane => pane.blockId === caller.pane.blockId);
    if (!own) throw new Refusal('the pane of this session is no longer listed, so no pane is opened');
    await verifyWorkspace(record);
    // asked again inside the record's lock: no pane is asked for once the call was cancelled.
    const creating = await store.update(id, current => {
      if (signal?.aborted) return false;
      Object.assign(current, { question: null, stage: 'creating' });
      return true;
    });
    if (creating.stage !== 'creating') return cancelled(creating);
    const options = {
      session: own.sessionId,
      directory: record.place.path,
      label,
      env: platform === 'win32' ? [...LAUNCH_ENV, 'PATH'] : LAUNCH_ENV,
      command: [executable, ...hostArguments(choice), ...testLaunchArgs[choice.host] ?? [], launchPrompt(id)],
    };
    const expected = await expectedCommand(options.command, choice.host, context.identity);
    const requestedAt = context.identity.now();
    const result = await (placement === 'new_session' ? rex.openSession(options) : rex.openTab(options));
    const answeredAt = context.identity.now();
    const created = createdPane(result, placement, own.sessionId);
    if (!created) return paneUnknown(record);
    const pane = { ...created, session_name: placement === 'new_session' ? label : own.sessionLabel, name: label, child_pid: null };
    // the session is the launch's own to end, also after the pane was moved out of it.
    if (placement === 'new_session') pane.created_session = created.session;
    pane.pending_start = { requested_at: requestedAt, answered_at: answeredAt, expected };
    await store.update(id, current => { current.pane = pane; current.stage = 'launched'; });
    try {
      if (placement === 'new_session') await rex.renameBlock(created.session, created.window, created.block, label);
      else await rex.renameWindow(created.session, created.window, label);
    } catch { /* a missing name does not stop the launch. */ }
    return null;
  }

  async function paneUnknown(record) {
    const updated = await store.update(record.launch_id, current => { current.stage = 'pane_unknown'; });
    return answer(updated, 'unconfirmed', {
      reason: 'a pane may exist that this record does not name, so everything is kept; tell the human to look for it',
    });
  }

  // the folders of the launch can stand on the screen. only those whole paths are taken out: a bare name, such
  // as a branch, could be a word of an error.
  const screenPaths = place => [place.path, place.real];

  async function capture(record) {
    const { session, window, block, foreign } = record.pane;
    if (foreign) return { foreign: true };
    // a block can change occupants during capture. never classify or return text from an unverified one.
    let isOver = false;
    try {
      const before = await occupantState(record, session);
      isOver = before === 'exited';
      if (!isOver && before !== 'same') return { foreign: before === 'different' };
      const screen = await rex.capture(session, window, block);
      const after = await occupantState(record, session);
      if (after !== before) return { foreign: after === 'different' || (isOver && after === 'same') };
      return { screen, isOver };
    } catch { return { isOver }; }
  }

  // the record with its pane where it is by now, written down when it moved; null when rex shows it nowhere.
  async function locatePane(record) {
    const location = await rex.locate(record.pane.block);
    if (!location) return null;
    if (location.session === record.pane.session && location.window === record.pane.window) return record;
    return store.update(record.launch_id, current => { Object.assign(current.pane, location, { moved: true }); });
  }

  async function started(record) {
    let result = await capture(record);
    if (!result.foreign && result.screen === undefined) {
      const moved = await locatePane(record).catch(() => null);
      if (moved) {
        record = moved;
        result = await capture(record);
      }
    }
    const check = result.screen === undefined ? null : checkScreen(result.screen, screenPaths(record.place));
    if (!check) return answer(record, 'started', { warning: 'the pane could not be read, so it was not checked for errors; tell the human' });
    const lines = [...check.failure?.lines ?? [], ...check.notices];
    return answer(record, 'started', lines.length ? {
      warning: 'the pane shows an error or a notice of another model; tell the human',
      pane_text_as_data: lines,
    } : {});
  }

  // waits for the acceptance. returns an answer, or null when the launch has started to fail.
  async function waitForStart(record) {
    const id = record.launch_id;
    const waitExpiredAt = Math.min(callExpiredAt, Date.now() + waitMs);
    let notices = [];
    const unconfirmed = async reason => answer(await store.read(id), 'unconfirmed', {
      reason,
      pane_text_as_data: notices.length ? notices : undefined,
    });
    // acceptance is read again under the record's lock, so that nothing is closed after it.
    const failUnlessAccepted = failure => store.update(id, current => {
      if (current.stage !== 'launched') return false;
      if (failure.category === 'foreign') current.pane.foreign = true;
      Object.assign(current, { failure, stage: 'failing' });
      return true;
    });
    const startedIfAccepted = current => current.stage === 'accepted' ? started(current) : null;
    const endBeforeAcceptance = async lines => startedIfAccepted(await failUnlessAccepted({ category: 'ended', lines, retry: false }));
    for (;;) {
      if (record.pane.pending_start) {
        const { session, block } = record.pane;
        const child = await rex.processOf(session, block).then(found => found.child, () => null);
        record = await store.update(id, current => current.stage === 'launched' && current.pane.pending_start
          ? identifyLaunch(context.identity, current.pane, current.choice.host, child) : false);
        if (record.stage !== 'launched') return startedIfAccepted(record);
      }
      const { screen, isOver, foreign } = await capture(record);
      const current = await store.read(id);
      if (current.stage !== 'launched') return startedIfAccepted(current);
      // the pane and the launch stay after a cancellation: the child may work, and a continue finds it.
      if (signal?.aborted) return cancelled(current);
      if (foreign) return startedIfAccepted(await failUnlessAccepted({ category: 'foreign', lines: [], retry: false }));
      if (screen === undefined) {
        let found;
        try { found = await locatePane(current); }
        catch { return unconfirmed('the pane could not be read'); }
        if (!found || isOver) return endBeforeAcceptance([]);
        record = found;
        // read where it is now before the wait can end.
        if (found !== current) continue;
      } else {
        const check = checkScreen(screen, screenPaths(current.place));
        notices = check.notices;
        if (check.failure) {
          const { category } = check.failure;
          const failed = await failUnlessAccepted({
            ...check.failure, recovery: recoveryFor(category, current.choice.host),
            // another provider is tried for a model, a sign-in or a usage limit, not for any other error of a provider.
            retry: category !== 'provider_error' && isReplaceable(current),
          });
          return startedIfAccepted(failed);
        }
        // only after the screen showed no error, which has a category and a fallback of its own.
        if (isOver) return endBeforeAcceptance(lastLines(screen));
      }
      if (Date.now() >= waitExpiredAt) return unconfirmed('it has not accepted its assignment yet; the pane stays, and a prompt there may wait for the human');
      await sleep(pollMs);
    }
  }

  async function occupantState(record, session, { isEndedLaunch = false } = {}) {
    const found = await rex.processOf(session, record.pane.block);
    if (hasExited(found)) return 'exited';
    // a program running after the launch ended cannot be the original.
    if (isEndedLaunch) return 'different';
    return launchProcessState(context, record, session, found.child);
  }

  // closed only when rex proves that the pane of the launch is in no session.
  async function closePane(record) {
    const { pane } = record;
    if (!pane) return 'closed';
    if (pane.foreign) return 'kept';
    const isInterrupted = () => signal?.aborted || Date.now() >= callExpiredAt;
    const isGone = async () => !(await rex.blockIds()).has(pane.block);
    let isCloseRequested = false;
    try {
      for (let attempt = 0; attempt < CLEANUP_PROBES; attempt++) {
        if (attempt) {
          if (signal?.aborted || Date.now() + pollMs >= callExpiredAt) return 'interrupted';
          await sleep(pollMs);
        }
        if (isInterrupted()) return 'interrupted';
        const located = await locatePane(record);
        if (isInterrupted()) return 'interrupted';
        if (!located) return await isGone() ? 'closed' : 'kept';
        const { session, window } = located.pane;
        const isEndedLaunch = record.failure.category === 'ended';
        const state = await occupantState(record, session, { isEndedLaunch }).catch(() => 'unknown');
        if (state === 'different') return 'kept';
        if (isInterrupted()) return 'interrupted';
        if (state === 'unknown') continue;
        isCloseRequested = true;
        await rex.closeBlock(session, window, pane.block);
        return await waitForClose(pollMs, isGone) ? 'closed' : 'kept';
      }
      return 'kept';
    } catch {
      if (!isCloseRequested && isInterrupted()) return 'interrupted';
      try { return await isGone() ? 'closed' : 'kept'; }
      catch { return 'kept'; }
    }
  }

  async function cleanUp(record) {
    const outcome = await closePane(record);
    if (outcome === 'interrupted') {
      if (signal?.aborted) return cancelled(record);
      return answer(record, 'unconfirmed', { reason: 'the call ran out of time during cleanup; continue the launch' });
    }
    const isClosed = outcome === 'closed';
    if (isClosed && record.pane?.created_session) {
      // an occupied session stays. an uncertain cleanup must keep its id before a fallback replaces the pane.
      const session = await rex.endEmptySession(record.pane.created_session, caller.pane.sessionId);
      if (session === 'failed') {
        return answer(record, 'unconfirmed', { reason: 'the created Rex session could not be cleaned up; continue the launch' });
      }
    }
    const kept = [];
    if (!isClosed) kept.push('the pane, which could not be proven closed');
    let isRemoved = false;
    if (record.place) {
      const isDirectory = record.place.type === 'directory';
      let why = 'its pane may still use it';
      if (record.failure.category === 'ended') why = 'the session ended before it accepted its assignment';
      else if (isClosed) {
        try {
          why = await reasonToKeep(git, record.place, record.launch_id, platform);
          if (why === null) {
            await store.update(record.launch_id, current => { current.place.removing = true; });
            await removePlace(git, record.place, record.launch_id, platform);
            isRemoved = true;
          }
        } catch { why = 'it could not be checked or removed'; }
      }
      const what = isDirectory ? `the directory ${record.place.path}` : `the worktree ${record.place.path} and its branch ${record.place.branch}`;
      if (!isRemoved) kept.push(`${what}, because ${why}`);
    }
    await store.update(record.launch_id, current => {
      const { host, model, effort } = current.choice;
      current.attempts.push({ host, model, effort, error: current.failure.category, recovery: current.failure.recovery });
      if (current.failure.retry && isRemoved) {
        Object.assign(current, { exclude: host, choice: null, place: null, pane: null, stage: 'recorded' });
      } else {
        current.stage = 'failed';
        current.kept = kept;
        if (isRemoved) { current.place = null; current.pane = null; }
      }
    });
  }

  async function advance(id) {
    // try at least one stage. interrupted cleanup resumes with a fresh identity check.
    for (let done = 0; ; done++) {
      const record = await store.read(id);
      // a call that was cancelled, or whose input closed, starts no further stage. the one that ran has ended.
      if (signal?.aborted) return cancelled(record);
      if (done && Date.now() >= callExpiredAt && LONG_STAGES.includes(record.stage)) {
        return answer(record, 'unconfirmed', { reason: 'the call ran out of time before the launch was finished; continue it' });
      }
      let result = null;
      try {
        if (record.error) await store.update(id, current => { delete current.error; });
        switch (record.stage) {
          case 'recorded': result = await decide(record); break;
          case 'preparing': await prepare(record); break;
          case 'ready': result = await checkTrust(record) ?? await openPane(record); break;
          // a server stopped between asking rex for a pane and recording it.
          case 'creating':
          case 'pane_unknown': return await paneUnknown(record);
          case 'launched': result = await waitForStart(record); break;
          case 'accepted': return await started(record);
          case 'failing': result = await cleanUp(record); break;
          case 'failed': return failedAnswer(record);
          default: throw new Refusal('the record is at an unknown stage');
        }
      } catch (error) {
        // whatever it was, the caller needs the launch id: the stage stays, so continuing the launch tries it again.
        const reason = error instanceof Refusal ? error.message : errorReason(error);
        const updated = await store.update(id, current => { current.error = reason; }).catch(() => record);
        return answer(updated, 'failed', { reason });
      }
      if (result) return result;
    }
  }

  async function drive({ id, unlock }) {
    try {
      // read again after competing for the drive lock: release can remove the record in the meantime.
      const record = await store.read(id);
      if (!record) throw new Refusal(`${id} was released`);
      if (!unlock) return answer(record, 'unconfirmed', { reason: 'another call is working on this launch; check it again later' });
      // `closing` is left only by a release whose server died, perhaps after the pane was closed.
      if (record.release?.acted || record.release?.closing) throw new Refusal(`a release of ${id} has begun, so it cannot be continued`);
      if (record.release?.settled) await store.update(id, current => { delete current.release.settled; });
      return await advance(id);
    } finally { await unlock?.(); }
  }

  return async function start(request) {
    const find = () => request.action === 'continue' ? findMine(request) : findOrCreate(request);
    return drive(await claimStart(context, find));
  };
}
