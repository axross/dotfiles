import assert from 'node:assert/strict';
import { chmodSync, cpSync, existsSync, lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { commandFor, expectedCommand, launchPrompt, startedDuringCreation } from '../../config/dot_agents/bin/rex-sessions/launch.mjs';
import { isTipQualified, unmergedCommits, worktreeState } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { launchCommandDigest, launchStart, observePane } from '../../config/dot_agents/bin/rex-sessions/occupant.mjs';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { ERROR_PATTERN } from '../../config/dot_agents/bin/rex-sessions/start-check.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { LAUNCH_MARK, ensureWorktree, reasonToKeep, registration, registrations, removePlace } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { again, createWorld, LIMIT, logged, named, newRequest, onClaude, runs, skip, YES } from './fixtures/harness.mjs';
import { form } from './fixtures/messages.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

test('a single registration lookup stops before a later unresolvable worktree', { skip }, async t => {
  const world = await createWorld(t);
  const loop = join(world.home, 'loop');
  symlinkSync(loop, loop);
  const repository = { git: async () => `worktree ${world.repo}\0\0worktree ${loop}\0\0` };
  const place = { path: world.repo };
  assert.equal((await registration(repository, place)).path, place.path);
  await assert.rejects(registrations(repository, place), { code: 'ELOOP' });
});

test('a child is started in a new tab, accepts its assignment and only then is it started', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer, accepted, pane } = await world.startAndAccept(parent, newRequest({ forbid: ['push'], issue: '204' }));

  assert.equal(answer.status, 'started');
  assert.deepEqual([answer.agent.host, answer.agent.model, answer.agent.effort], ['codex', 'gpt-6.2-sol', 'high']);
  assert.match(answer.agent.reason, /weekly headroom/);
  const worktree = join(world.home, '.codex', 'worktrees');
  assert.ok(answer.worktree.startsWith(worktree) && answer.worktree.endsWith('/repo'));
  assert.equal(answer.branch, 'fix/retries');
  assert.equal(answer.session.name, 'Main');
  assert.equal(answer.tab.name, '#204 Trace retries');
  assert.equal(answer.pane.id, pane.block_id);
  assert.equal(accepted.task, 'Trace the retry storm and say why.');
  assert.equal(accepted.kind, 'child');
  assert.equal(accepted.base, 'origin/main');
  assert.equal(accepted.branch_existed, false);
  assert.equal(accepted.reply_language, 'Japanese');
  assert.match(accepted.limits, /forbids: push/);
  assert.match(accepted.report, /release your own children/);
  assert.match(accepted.messages, /reply language/);

  // a tab beside the caller, without taking the focus, with the fallback stopped and no relaxing flag.
  const run = world.read().log.find(args => args[0] === 'run');
  assert.deepEqual(run.slice(0, 5), ['run', '-s', 'session-1', '--focus=false', '-c']);
  assert.deepEqual(pane.env, ['CLAUDE_CODE_DISABLE_MODEL_ACCESS_FALLBACK=1']);
  assert.deepEqual(pane.command.slice(0, -1), [join(world.stubs, 'codex'), '-m', 'gpt-6.2-sol', '-c', 'model_reasoning_effort=high']);
  assert.equal(pane.command.at(-1), launchPrompt(answer.launch_id));
  assert.doesNotMatch(pane.command.join(' '), /dangerously|approval|sandbox|permission|retry storm/);
  assert.equal(world.read().windows.at(-1).label, '#204 Trace retries');

  // the new branch starts at origin's default branch and tracks nothing.
  assert.equal(world.git(answer.worktree, 'rev-parse', 'HEAD'), world.git(world.repo, 'rev-parse', 'origin/main'));
  assert.equal(world.git(world.repo, 'for-each-ref', '--format=%(upstream)', 'refs/heads/fix/retries'), '');
  assert.equal(readFileSync(join(answer.worktree, 'README.md'), 'utf8'), 'work\n');

  // private state.
  assert.equal(statSync(world.stateRoot).mode & 0o777, 0o700);
  assert.equal(statSync(join(world.stateRoot, 'records', `${answer.launch_id}.json`)).mode & 0o777, 0o600);
  const [record] = await world.records();
  assert.equal(record.stage, 'accepted');
  assert.equal(record.place.root, join(answer.worktree, '..'));
  const root = lstatSync(record.place.root, { bigint: true });
  assert.deepEqual(record.place.root_identity, { device: String(root.dev), inode: String(root.ino) });
  assert.equal(record.child.conversation, pane.conversation);
  assert.ok(!JSON.stringify(answer).includes(record.parent.conversation));
  assert.ok(!JSON.stringify(answer).includes(record.child.conversation));
});

test('a High start runs Claude Code in the repository\'s worktree folder, and a brief names the worktree', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer, pane } = await world.startAndAccept(parent, newRequest({ agent: { mode: 'auto', complexity: 'high' } }));
  assert.deepEqual([answer.agent.host, answer.agent.model, answer.agent.effort], ['claude', 'claude-opus-5-6', 'medium']);
  assert.equal(answer.worktree, join(world.repo, '.claude', 'worktrees', 'fix-retries'));
  assert.deepEqual(pane.command.slice(0, -1), [join(world.stubs, 'claude'), '--model', 'claude-opus-5-6', '--effort', 'medium']);
  const brief = await readFile(`${answer.worktree}.brief.md`, 'utf8');
  assert.ok(brief.includes(`\nWorktree: ${answer.worktree}\n`));
  assert.ok(!brief.includes('retry storm'));
  // what a release follows when the worktree is moved.
  const [record] = await world.records();
  assert.equal(record.place.git_directory, world.git(answer.worktree, 'rev-parse', '--absolute-git-dir'));
  assert.equal(await readFile(join(record.place.git_directory, LAUNCH_MARK), 'utf8'), `${answer.launch_id}\n`);
});

const gitFor = world => createGit({
  executable: world.realGit, env: world.env, emptyHooks: join(world.stateRoot, 'empty-hooks'),
});

test('a replacement at the same path and branch cannot inherit ownership from a reused git directory', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 0 });
  const answer = await parent.call('start_session', newRequest());
  assert.equal(answer.status, 'unconfirmed');
  const [{ place }] = await world.records();
  const git = gitFor(world);
  const inspect = isKept => worktreeState(git, place, answer.launch_id, process.platform, { isKept });
  for (const isKept of [false, true]) {
    const original = await inspect(isKept);
    assert.deepEqual([original.unreadableReason, original.isClean, original.movedTo], [null, true, null]);
  }

  const saved = join(world.root, 'original');
  renameSync(place.path, saved);
  symlinkSync(saved, place.path);
  assert.equal((await inspect(false)).isRedirected, true);
  rmSync(place.path);
  cpSync(saved, place.path, { recursive: true });
  assert.match((await inspect(false)).unreadableReason, /directory was replaced/);
  await assert.rejects(ensureWorktree(git, place, answer.launch_id, assert.fail), /directory was replaced/);
  await assert.rejects(removePlace(git, place, answer.launch_id), /directory was replaced/);
  world.git(world.repo, 'worktree', 'remove', '--', place.path);
  const missing = await inspect(false);
  assert.deepEqual([missing.hasFolder, missing.tree, missing.unreadableReason], [false, null, null]);
  mkdirSync(place.path);
  assert.match((await inspect(false)).unreadableReason, /registration/);
  const unrelated = join(place.path, 'unrelated');
  writeFileSync(unrelated, 'keep');
  assert.match((await inspect(true)).unreadableReason, /registration/);
  assert.equal(readFileSync(unrelated, 'utf8'), 'keep');
  rmSync(unrelated);

  world.git(world.repo, 'worktree', 'add', '--quiet', '--', place.path, place.branch);
  assert.equal(world.git(place.path, 'rev-parse', '--absolute-git-dir'), place.git_directory);
  assert.equal(world.git(place.path, 'symbolic-ref', '--short', 'HEAD'), place.branch);
  assert.equal(world.git(place.path, 'rev-parse', 'HEAD'), place.base_commit);
  const mark = join(place.git_directory, LAUNCH_MARK);
  assert.equal(existsSync(mark), false);
  for (const replacement of [null, 'another launch\n']) {
    if (replacement) writeFileSync(mark, replacement);
    for (const isKept of [false, true]) assert.match((await inspect(isKept)).unreadableReason, /launch mark/);
    await assert.rejects(ensureWorktree(git, place, answer.launch_id, assert.fail), /launch mark/);
    await assert.rejects(removePlace(git, place, answer.launch_id), /launch mark/);
  }
  world.update(state => { state.blocks.find(block => block.command).screen = 'Invalid API key'; });
  const failed = await parent.call('start_session', again);
  assert.equal(failed.status, 'failed');
  assert.equal(failed.kept.length, 1);
  assert.equal(readFileSync(mark, 'utf8'), 'another launch\n');
  assert.equal(world.git(place.path, 'rev-parse', 'HEAD'), place.base_commit);
});

test('a replacement during a trust wait is never launched or claimed', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  world.update(state => { state.mise = 'untrusted'; });
  assert.equal((await parent.call('start_session', newRequest())).status, 'needs_human');
  const [{ place }] = await world.records();
  world.git(world.repo, 'worktree', 'remove', '--', place.path);
  world.git(world.repo, 'worktree', 'add', '--quiet', '--', place.path, place.branch);
  world.update(state => { state.mise = 'trusted'; });
  assert.match((await parent.call('start_session', again)).reason, /launch mark/);
  assert.equal(world.launched().length, 0);
  assert.equal(existsSync(join(place.git_directory, LAUNCH_MARK)), false);
});

async function launched(t) {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer } = await world.startAndAccept(parent, newRequest());
  const [{ place }] = await world.records();
  return { world, answer, place };
}

test('an excluded sparse path does not prevent cleanup', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  world.git(place.path, 'sparse-checkout', 'set', '--no-cone', '!/README.md');
  assert.equal(existsSync(join(place.path, 'README.md')), false);
  assert.equal(await reasonToKeep(gitFor(world), place, answer.launch_id), null);
});

test('inspection reports locks with and without a reason during a merge', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  writeFileSync(join(place.git_directory, 'MERGE_HEAD'), `${place.base_commit}\n`);
  for (const reason of ['in use', '']) {
    world.git(world.repo, 'worktree', 'lock', ...reason ? ['--reason', reason] : [], place.path);
    const { things } = await worktreeState(gitFor(world), place, answer.launch_id);
    world.git(world.repo, 'worktree', 'unlock', place.path);
    assert.equal(things.find(entry => entry.kind === 'locked')?.name, `the worktree is locked: ${reason || 'no reason given'}`);
    assert.equal(things.find(entry => entry.kind === 'operation')?.name, 'a merge in progress');
  }
});

test('a missing folder leaves its staged work and branch in place', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const git = gitFor(world);
  world.git(place.path, 'switch', '--detach');
  world.git(place.path, 'commit', '--allow-empty', '-m', 'detached');
  writeFileSync(join(place.path, 'README.md'), 'saved');
  world.git(place.path, 'stash', 'push');
  writeFileSync(join(place.path, 'README.md'), 'staged\n');
  world.git(place.path, 'add', 'README.md');
  rmSync(place.path, { recursive: true });
  assert.equal((await worktreeState(git, place, answer.launch_id)).stashes.length, 1);
  const stale = error => {
    assert.match(error.message, /missing.*Keep the registration.*staged work and detached commits/);
    assert.match(error.message, /git worktree list --porcelain does not show staged files/);
    assert.ok(error.message.includes(place.main) && error.message.includes(place.path));
    return true;
  };
  await assert.rejects(ensureWorktree(git, place, answer.launch_id, assert.fail), stale);
  await assert.rejects(ensureWorktree(git, { ...place, made: {} }, 'another', assert.fail), stale);
  await assert.rejects(removePlace(git, place, answer.launch_id), stale);
  assert.ok(world.git(world.repo, 'worktree', 'list', '--porcelain').includes(place.path));
  assert.equal(world.git(world.repo, `--git-dir=${place.git_directory}`, 'show', ':README.md'), 'staged');
  assert.equal(world.git(world.repo, 'rev-parse', place.branch), place.base_commit);
});

test('inspection verifies ownership and reports nested worktrees and ignored files', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const git = gitFor(world);
  for (const git_directory of [undefined, join(world.root, 'other')]) {
    const state = await worktreeState(git, { ...place, git_directory }, answer.launch_id);
    assert.match(state.unreadableReason, /git directory/);
  }
  const nested = join(place.path, 'nested');
  world.git(world.repo, 'worktree', 'add', '--quiet', '--detach', nested);
  writeFileSync(join(place.path, '.gitignore'), 'ignored.txt\n');
  writeFileSync(join(place.path, 'ignored.txt'), 'private');
  const state = await worktreeState(git, place, answer.launch_id);
  assert.deepEqual(state.nestedWorktrees, [nested]);
  assert.deepEqual(state.ignored, ['ignored.txt']);
  const mark = join(place.git_directory, LAUNCH_MARK);
  rmSync(mark);
  mkdirSync(mark);
  assert.match((await worktreeState(git, place, answer.launch_id)).unreadableReason, /launch mark/);
});

test('a moved worktree keeps its launch mark when another launch takes its old path', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const { answer: original } = await world.startAndAccept(parent, newRequest());
  const { answer: replacement } = await world.startAndAccept(parent, newRequest({
    request_key: 'key-2', workspace: { type: 'new_branch', branch: 'other' },
  }));
  const records = await world.records();
  const place = records.find(record => record.launch_id === original.launch_id).place;
  const other = records.find(record => record.launch_id === replacement.launch_id).place;
  const git = gitFor(world);
  const moved = join(world.root, 'moved');
  world.git(world.repo, 'worktree', 'move', place.path, moved);
  const movedState = await worktreeState(git, place, original.launch_id);
  assert.equal(movedState.movedTo, moved);
  await assert.rejects(removePlace(git, place, original.launch_id), /missing/);
  assert.equal(world.git(moved, 'rev-parse', place.branch), place.base_commit);
  assert.equal(movedState.unreadableReason, null);
  assert.equal((await worktreeState(git, place, replacement.launch_id)).movedTo, null);

  world.git(world.repo, 'worktree', 'move', other.path, place.path);
  writeFileSync(join(place.path, 'other.txt'), 'another launch\n');
  const state = await worktreeState(git, place, original.launch_id);
  assert.equal(state.tree.branch, 'refs/heads/other');
  assert.match(state.unreadableReason, /git directory/);
  assert.equal(state.isClean, false);
  assert.deepEqual(state.things, []);
  assert.notEqual(place.git_directory, other.git_directory);
  for (const [path, directory, id] of [
    [moved, place.git_directory, original.launch_id],
    [place.path, other.git_directory, replacement.launch_id],
  ]) {
    assert.equal(world.git(path, 'rev-parse', '--absolute-git-dir'), directory);
    assert.equal(readFileSync(join(directory, LAUNCH_MARK), 'utf8'), `${id}\n`);
  }
  assert.equal(readFileSync(join(place.path, 'other.txt'), 'utf8'), 'another launch\n');
});

test('inspection reports staged, unstaged, untracked and unmerged work and leaves it in place', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const path = answer.worktree;
  const git = (...args) => world.git(path, ...args);
  writeFileSync(join(path, 'tracked.txt'), 'committed\n');
  git('add', 'tracked.txt');
  git('commit', '--quiet', '-m', 'local work');
  const tip = git('rev-parse', 'HEAD');
  const head = git('rev-parse', 'origin/main');
  writeFileSync(join(path, 'tracked.txt'), 'staged\n');
  git('add', 'tracked.txt');
  writeFileSync(join(path, 'README.md'), 'unstaged\n');
  writeFileSync(join(path, 'new.txt'), 'untracked\n');
  const status = git('status', '--porcelain=v1', '-z');

  const state = await worktreeState(gitFor(world), place, answer.launch_id);
  assert.equal(state.isClean, false);
  assert.equal(state.tip, tip);
  assert.deepEqual(state.things.map(({ kind, name, key }) => [kind, name, key.slice(5, 7)]), [
    ['file', 'README.md', ' M'], ['file', 'tracked.txt', 'M '], ['file', 'new.txt', '??'],
  ]);
  assert.deepEqual(await unmergedCommits(state.repository, state.tip, head), [
    { kind: 'commit', key: `commit:${tip}`, name: git('log', '-1', '--format=%h %s') },
  ]);
  assert.deepEqual(await unmergedCommits(state.repository, state.tip, tip), []);
  assert.equal(git('status', '--porcelain=v1', '-z'), status);
  assert.equal(git('rev-parse', `refs/heads/${place.branch}`), tip);
  assert.equal(git('show', ':tracked.txt'), 'staged');
  assert.equal(readFileSync(join(path, 'README.md'), 'utf8'), 'unstaged\n');
  assert.equal(readFileSync(join(path, 'new.txt'), 'utf8'), 'untracked\n');

  // replace just the staged version. both inspections see the same MM status and working file.
  writeFileSync(join(path, 'tracked.txt'), 'working copy\n');
  const inspect = async () => {
    const current = await worktreeState(gitFor(world), place, answer.launch_id);
    return current.things.find(entry => entry.name === 'tracked.txt').key;
  };
  const before = await inspect();
  const replacement = git('hash-object', '-w', 'new.txt');
  git('update-index', '--cacheinfo', '100644', replacement, 'tracked.txt');
  assert.notEqual(await inspect(), before);
  assert.equal(git('show', ':tracked.txt'), 'untracked');
  assert.equal(readFileSync(join(path, 'tracked.txt'), 'utf8'), 'working copy\n');

  git('commit', '--quiet', '-m', 'second commit');
  git('update-ref', 'refs/remotes/other/topic', tip);
  const latest = git('rev-parse', 'HEAD');
  const unmerged = await unmergedCommits(state.repository, latest, head);
  assert.deepEqual(unmerged.map(entry => entry.key), [`commit:${latest}`, `commit:${tip}`]);
  assert.equal(await isTipQualified(state.repository, place.branch, latest, latest), true);
  assert.equal(await isTipQualified(state.repository, place.branch, latest, head), false);
  git('symbolic-ref', '--delete', 'refs/remotes/origin/HEAD');
  world.git(world.repo, 'switch', '-c', 'stacked', latest);
  assert.deepEqual((await unmergedCommits(state.repository, latest)).map(entry => entry.key), [`commit:${latest}`]);
  git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
  git('branch', '-f', 'main', latest);
  assert.deepEqual(await unmergedCommits(state.repository, latest), []);
});

test('mode changes and deletions hidden by assume-unchanged are still reported', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const file = join(place.path, 'README.md');
  const inspect = () => worktreeState(gitFor(world), place, answer.launch_id);
  for (const mode of [0o644, 0o755]) {
    world.git(place.path, 'update-index', '--no-assume-unchanged', 'README.md');
    chmodSync(file, mode);
    world.git(place.path, 'add', 'README.md');
    world.git(place.path, 'commit', '--allow-empty', '-m', 'record mode');
    world.git(place.path, 'update-index', '--assume-unchanged', 'README.md');
    assert.equal((await inspect()).isClean, true);
    chmodSync(file, mode ^ 0o111);
    assert.equal((await inspect()).isClean, false);
  }
  rmSync(join(place.path, 'README.md'));
  const state = await worktreeState(gitFor(world), place, answer.launch_id);
  assert.equal(state.isClean, false);
  assert.deepEqual(state.things.map(entry => entry.name), ['README.md']);
});

test('ignored files are listed with every submodule prefix and do not make a checkout dirty', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const outer = join(place.path, 'vendor/outer');
  const inner = join(outer, 'libs/inner');
  for (const [root, name] of [[place.path, 'vendor/outer'], [outer, 'libs/inner']]) {
    world.git(root, '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', world.repo, name);
  }
  world.git(outer, 'commit', '--quiet', '-m', 'add inner submodule');
  world.git(place.path, 'add', 'vendor/outer');
  world.git(place.path, 'commit', '--quiet', '-m', 'add outer submodule');
  for (const root of [place.path, outer, inner]) {
    const directory = world.git(root, 'rev-parse', '--path-format=absolute', '--git-common-dir');
    mkdirSync(join(directory, 'info'), { recursive: true });
    writeFileSync(join(directory, 'info', 'exclude'), 'cache/\n');
    mkdirSync(join(root, 'cache'));
    writeFileSync(join(root, 'cache', 'local file'), 'private');
  }
  const state = await worktreeState(gitFor(world), place, answer.launch_id);
  assert.equal(state.isClean, true, JSON.stringify(state.things));
  assert.deepEqual(state.ignored, ['cache/local file', 'vendor/outer/cache/local file', 'vendor/outer/libs/inner/cache/local file']);
  assert.deepEqual(state.things.map(entry => entry.kind), ['submodule', 'submodule']);
});

test('a deinitialized submodule retains its own data alongside an active one', { skip }, async t => {
  const { world, answer, place } = await launched(t);
  const git = (...args) => world.git(place.path, ...args);
  for (const name of ['vendor/active', 'inactive']) {
    git('-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', world.repo, name);
  }
  git('commit', '--quiet', '-m', 'add submodules');
  world.git(join(place.path, 'inactive'), 'commit', '--quiet', '--allow-empty', '-m', 'local work');
  git('submodule', '--quiet', 'deinit', '-f', 'inactive');
  const state = await worktreeState(gitFor(world), place, answer.launch_id);
  assert.equal(state.isClean, false);
  assert.deepEqual(state.things.map(entry => entry.name), ['vendor/active', 'submodule data of this worktree (inactive)']);
  rmSync(join(place.path, 'inactive'), { recursive: true });
  writeFileSync(join(place.path, 'inactive'), 'keep me');
  const replaced = await worktreeState(gitFor(world), place, answer.launch_id);
  assert.equal(replaced.isClean, false);
  assert.ok(replaced.things.some(entry => entry.kind === 'file' && entry.name === 'inactive'));
});

test('a Low start uses the Low row', { skip }, async t => {
  const world = await createWorld(t);
  const answer = await world.connect(world.addSession()).call('start_session', newRequest({ agent: { mode: 'auto', complexity: 'low' } }));
  assert.deepEqual([answer.agent.host, answer.agent.model, answer.agent.effort], ['codex', 'gpt-6.1-terra', 'high']);
});

test('a named host, model and effort are used as given, without trying the other provider', { skip }, async t => {
  const world = await createWorld(t);
  const agent = { mode: 'named', host: 'claude', model: 'claude-fable-5-2[1m]', effort: 'max' };
  const answer = await world.connect(world.addSession()).call('start_session', newRequest({ agent }));
  assert.equal(answer.status, 'unconfirmed');
  assert.deepEqual(answer.agent, { host: 'claude', model: agent.model, effort: 'max', reason: 'named by the human' });
});

test('a model of the other host, or an effort the host lacks, is refused before anything is created', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  for (const [agent, reason] of [
    [{ ...named('claude'), model: 'gpt-6.2-sol' }, /gpt-6\.2-sol is not a model of claude/],
    [{ ...named('codex'), model: 'claude-sonnet-5-6' }, /claude-sonnet-5-6 is not a model of codex/],
    [{ ...named('claude'), effort: 'ultra' }, /claude has no effort ultra/],
    [{ ...named('codex'), model: 'gpt-6; rm' }, /gpt-6; rm is not a model of codex/],
  ]) {
    const answer = await parent.call('start_session', newRequest({ agent }));
    assert.equal(answer.status, 'refused');
    assert.match(answer.reason, reason);
  }
  assert.deepEqual(await world.records(), []);
  assert.equal(world.launched().length, 0);
});

test('a waiting launch answers unconfirmed and keeps its pane; continuing turns it into started', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const first = await parent.call('start_session', newRequest());
  assert.equal(first.status, 'unconfirmed');
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: first.launch_id });
  for (const request of [{ action: 'continue', launch_id: first.launch_id }, { action: 'continue', request_key: 'key-1' }]) {
    const answer = await parent.call('start_session', { request });
    assert.equal(answer.status, 'started');
    assert.equal(answer.launch_id, first.launch_id);
    assert.equal(answer.warning, undefined);
  }
  assert.equal(world.launched().length, 1);
});

test('new_session opens a named Rex session', { skip }, async t => {
  const world = await createWorld(t);
  const answer = await world.connect(world.addSession()).call('start_session', newRequest({ placement: 'new_session', issue: 'ABC-12' }));
  assert.equal(answer.status, 'unconfirmed');
  const state = world.read();
  const create = state.log.find(args => args[0] === 'new');
  assert.deepEqual(create.slice(0, 3), ['new', 'ABC-12 Trace retries', '-c']);
  assert.equal(create[create.indexOf('--window') + 1], 'ABC-12 Trace retries');
  assert.equal(state.sessions.at(-1).label, 'ABC-12 Trace retries');
  assert.equal(answer.session.name, 'ABC-12 Trace retries');
  assert.equal(world.launched()[0].label, 'ABC-12 Trace retries');
});

test('an existing branch, a named base and a chosen folder are honoured', { skip }, async t => {
  const world = await createWorld(t);
  world.git(world.repo, 'switch', '--quiet', '-c', 'unmerged');
  world.git(world.repo, 'commit', '--quiet', '--allow-empty', '-m', 'unmerged work');
  const unmerged = world.git(world.repo, 'rev-parse', 'HEAD');
  world.git(world.repo, 'switch', '--quiet', 'main');
  world.git(world.repo, 'branch', 'existing', 'origin/main');
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });

  const stacked = await world.startAndAccept(parent, newRequest({
    workspace: { type: 'new_branch', branch: 'stacked', base: 'unmerged', worktree_parent: join(world.repo, 'trees') },
  }));
  assert.equal(stacked.answer.worktree, join(world.repo, 'trees', 'stacked'));
  assert.equal(stacked.accepted.base, 'unmerged');
  assert.equal(world.git(stacked.answer.worktree, 'rev-parse', 'HEAD'), unmerged);

  const reused = await world.startAndAccept(parent, newRequest({
    request_key: 'key-2', workspace: { type: 'existing_branch', branch: 'existing', worktree_path: join(world.repo, 'exact') },
  }));
  assert.equal(reused.answer.worktree, join(world.repo, 'exact'));
  assert.equal(reused.accepted.branch_existed, true);
  assert.equal(reused.accepted.base, undefined);
  assert.equal(world.git(reused.answer.worktree, 'symbolic-ref', '--short', 'HEAD'), 'existing');

  for (const [workspace, reason] of [
    [{ type: 'new_branch', branch: 'existing' }, /the branch existing already exists/],
    [{ type: 'existing_branch', branch: 'absent' }, /no local branch absent/],
    [{ type: 'existing_branch', branch: 'main' }, /a worktree already uses the branch main/],
    [{ type: 'new_branch', branch: '../escape' }, /^branch is not an accepted branch name/],
    [{ type: 'new_branch', branch: '-x' }, /^branch is not an accepted branch name/],
    [{ type: 'new_branch', branch: 'ok', base: '--upload-pack=x' }, /^base is not an accepted branch name/],
    [{ type: 'new_branch', branch: 'ok', worktree_path: 'relative' }, /worktree_path must be an absolute path/],
    [{ type: 'new_branch', branch: 'ok', worktree_path: join(world.repo, 'exact') }, /the worktree folder .* already exists/],
    [{ type: 'new_branch', branch: 'ok', worktree_path: join(world.stateRoot, 'inside') }, /directory of the launch records/],
    [{ type: 'new_branch', branch: 'ok', worktree_path: world.home }, /directory of the launch records/],
    [{ type: 'new_branch', branch: 'ok', repository: world.root }, /is not in a git repository/],
  ]) {
    const answer = await parent.call('start_session', newRequest({ request_key: 'key-3', workspace }));
    assert.equal(answer.status, 'refused', JSON.stringify(workspace));
    assert.match(answer.reason, reason);
  }
  assert.equal((await world.records()).length, 2);
  assert.equal(world.launched().length, 2);
});

test('a directory start asks first and gives a private directory outside any checkout', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000, answer: () => YES });
  const { answer, accepted } = await world.startAndAccept(parent, newRequest({ kind: 'independent', workspace: { type: 'directory' } }));
  assert.equal(answer.status, 'started');
  assert.equal(parent.questions.length, 1);
  const { title, details } = form(parent.questions[0].message);
  assert.equal(title, 'Start a session in a new private directory?');
  assert.equal(details, 'Session: Trace retries\nIt would run outside any repository.');
  assert.ok(answer.directory.startsWith(`${world.stateRoot}-work/Trace-retries-`));
  assert.equal(statSync(answer.directory).mode & 0o777, 0o700);
  assert.equal(accepted.directory, answer.directory);
  assert.equal(accepted.branch, undefined);
  assert.match(accepted.report, /report to nobody/);
});

test('only the pane that the launch opened can accept, once, and the same conversation again', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const parent = world.connect(caller);
  const first = await parent.call('start_session', newRequest({ agent: named('claude') }));
  const launchId = first.launch_id;
  const [pane] = world.launched();

  const other = world.addSession({ conversation: '22222222-2222-4222-8222-222222222222' });
  for (const client of [parent, world.connect(other)]) {
    assert.match((await client.call('accept_assignment', { launch_id: launchId })).reason, /pane that this launch opened/);
  }
  // the right pane, but the other host.
  const codex = world.sessionIn(pane.block_id);
  world.update(state => {
    const entry = state.blocks.find(block => block.block_id === pane.block_id);
    entry.foreground.name = 'codex';
    entry.title.title = `work | ${entry.conversation}`;
    state.processes.find(process => process.pid === entry.child.pid).name = 'codex';
  });
  assert.match((await world.connect({ ...codex, host: 'codex' }).call('accept_assignment', { launch_id: launchId })).reason, /pane that this launch opened/);
  world.update(state => { state.processes.find(process => process.pid === codex.hostPid).name = 'claude'; });

  const child = world.connect(world.sessionIn(pane.block_id));
  assert.equal((await child.call('accept_assignment', { launch_id: launchId })).launch_id, launchId);
  assert.equal((await child.call('accept_assignment', { launch_id: launchId })).launch_id, launchId);
  // the same pane after its conversation changed cannot take the assignment over.
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).conversation = '33333333-3333-4333-8333-333333333333'; });
  const cleared = world.sessionIn(pane.block_id);
  writeFileSync(join(world.home, '.claude', 'sessions', `${cleared.hostPid}.json`), JSON.stringify({ sessionId: cleared.conversation, cwd: cleared.cwd }));
  world.mark(cleared.conversation);
  assert.match((await world.connect(cleared).call('accept_assignment', { launch_id: launchId })).reason, /another conversation/);
  assert.match((await child.call('accept_assignment', { launch_id: 'launch-0000000000000000' })).reason, /no launch/);
});

test('the launch prompt and labels hold nothing that the start check reads as an error', () => {
  assert.doesNotMatch(launchPrompt('launch-0123456789abcdef'), ERROR_PATTERN);
});

test('a mise shim binds the executable behind latest before the pane opens', { skip }, async t => {
  const { home } = await createWorld(t);
  const root = join(home, '.local', 'share', 'mise');
  for (const host of ['codex', 'claude']) {
    const dir = join(root, 'installs', host);
    const relative = host === 'codex' ? 'bin/codex' : 'claude';
    const installed = join(dir, '1', relative);
    mkdirSync(join(dir, '1', 'bin'), { recursive: true });
    writeFileSync(installed, '');
    symlinkSync('1', join(dir, 'latest'));
    const argv0 = join(dir, 'latest', relative);
    const path = realpathSync(installed);
    const expected = await expectedCommand([join(root, 'shims', host), 'prompt'], host, { platform: 'darwin', home });
    assert.equal(commandFor(expected, { argv0, path }), launchCommandDigest([argv0, 'prompt'], 'darwin'));
    assert.ok(!commandFor(expected, { argv0, path: '/tmp/other' }));
    assert.ok(!commandFor(expected, { argv0: 'other', path }));
  }
});

test('the launch must start inside the creation interval at the precision of each clock', () => {
  assert.equal(startedDuringCreation('1500123', 'darwin', 1500, 1600), true);
  assert.equal(startedDuringCreation('1600001', 'darwin', 1500, 1600), false);
  assert.equal(startedDuringCreation('1499999', 'darwin', 1500, 1600), false);
  assert.equal(startedDuringCreation('116444736000010000', 'win32', 1, 1), true);
  assert.equal(startedDuringCreation('116444736000010001', 'win32', 0, 1), false);
  assert.equal(startedDuringCreation('unknown', 'win32', 0, 1), false);
});

test('a stable process must match the entire command prepared before opening the pane', async () => {
  const id = 'launch-0123456789abcdef';
  const prompt = launchPrompt(id);
  const probe = (args, starts = ['100', '100']) => launchStart({
    launchStartedAt: async () => starts.shift(),
    processArgs: async () => args,
  }, 123, launchCommandDigest(['claude', prompt], 'win32'));
  assert.deepEqual(await probe(`claude "${prompt}"`), { started: '100' });
  assert.deepEqual(await probe(`claude --resume other "${prompt}"`), { mismatch: true });
  assert.deepEqual(await probe(`claude "${prompt}" extra`), { mismatch: true });
  assert.deepEqual(await probe(`claude "${prompt}"`, ['100', '101']), { mismatch: true });
  assert.deepEqual(await probe(`claude "${prompt}"`, [null]), {});
});

const later = '1000001';
const privateLine = 'private text from a different session';
const foreignScreen = `${LIMIT} ${privateLine}`;
for (const [scenario, initial, unknown = false] of [
  ['another session before the first probe', { extraArgs: ['--resume', 'other'] }],
  ['a later replay of the command', { launchProcess: { startedAt: later } }],
  ['missing arguments', { launchProcess: { args: '' } }, true],
  ['a missing start time', { launchProcess: { startedAt: null } }, true],
  ['a reused pid'],
  ['different arguments at the same start time'],
  ['a missing recorded pid', undefined, true],
]) {
  test(`startup refuses assignment and keeps the pane and worktree with ${scenario}`, { skip }, async t => {
    const world = await createWorld(t);
    const parent = world.connect(world.addSession());
    if (initial) world.update(state => Object.assign(state.behaviour, initial, { screen: foreignScreen }));
    const task = 'A private assignment for the original session.';
    const first = await parent.call('start_session', onClaude({ task }));
    assert.equal(first.status, initial && !unknown ? 'failed' : 'unconfirmed');
    const [record] = await world.records();
    const [pane] = world.launched();
    const rex = createRex({ executable: join(world.stubs, 'rex'), env: world.env, cwd: world.home });
    const observe = current => observePane({ tools: { rex }, identity: processTableOf(world.read) }, current);
    assert.equal((await observe(record)).state, initial ? 'foreign' : 'ours');
    assert.ok(!JSON.stringify(record).includes(launchPrompt(first.launch_id)));
    const captures = () => world.read().log.filter(args => args[0] === 'capture').length;
    const before = captures();
    if (initial) assert.equal(before, 0);
    else {
      if (scenario === 'a missing recorded pid') {
        const store = createStore({ root: world.stateRoot, env: world.env });
        await store.update(record.launch_id, current => { current.pane.child_pid = null; });
      }
      world.update(state => {
        const entry = state.processes.find(item => item.pid === pane.child.pid);
        if (scenario === 'a reused pid') entry.startedAt = later;
        if (scenario === 'different arguments at the same start time') entry.args = `claude ${launchPrompt('launch-0000000000000000')}`;
        state.blocks.find(item => item.block_id === pane.block_id).screen = foreignScreen;
      });
    }
    const child = world.connect(world.sessionIn(pane.block_id));
    const reply = await child.call('accept_assignment', { launch_id: first.launch_id });
    assert.ok(reply.status === 'refused' && !JSON.stringify(reply).includes(task));
    if (unknown) assert.match(reply.reason, /accept_assignment again/);
    else assert.doesNotMatch(reply.reason, /accept_assignment again/);
    assert.equal((await world.records())[0].child, null);
    const answer = initial ? first : await parent.call('start_session', again);
    const [failed] = await world.records();
    assert.equal(failed.child, null);
    if (unknown) {
      assert.equal(answer.status, 'unconfirmed');
      assert.ok(!failed.pane.foreign);
    } else {
      assert.equal(answer.status, 'failed');
      assert.match(answer.kept[0], /pane/);
      assert.equal(failed.failure.retry, false);
      assert.equal(failed.failure.category, 'foreign');
    }
    for (const value of [first, reply, answer, failed]) {
      const text = JSON.stringify(value);
      assert.ok(!text.includes(privateLine) && !text.includes(LIMIT.trim()));
    }
    assert.equal(captures(), before);
    assert.equal(runs(world), 1);
    assert.equal(logged('block', 'close')(world), false);
    assert.equal(world.launched()[0].block_id, pane.block_id);
    assert.ok(existsSync(record.place.path));
    assert.ok(world.branches().includes(record.place.branch));
    if (initial?.extraArgs) world.exit(pane.block_id);
    assert.equal((await observe(failed)).state, 'foreign');
  });
}

test('a launch can prove its original command after an unavailable first probe', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.launchProcess = { args: '' }; });
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude());
  assert.equal(waiting.status, 'unconfirmed');
  const [pane] = world.launched();
  world.update(state => {
    state.processes.find(entry => entry.pid === pane.child.pid).args = pane.command.join(' ');
  });
  assert.equal((await parent.call('start_session', again)).status, 'unconfirmed');
  const child = world.connect(world.sessionIn(pane.block_id));
  const accepted = await child.call('accept_assignment', { launch_id: waiting.launch_id });
  assert.equal(accepted.task, onClaude().request.task);
});

for (const acceptFirst of [true, false]) {
  test(`a missed initial process lookup recovers during ${acceptFirst ? 'acceptance' : 'continuation'}`, { skip }, async t => {
    const world = await createWorld(t);
    world.update(state => { state.behaviour.missedProbes = 1; });
    const parent = world.connect(world.addSession(), { waitMs: 0 });
    const waiting = await parent.call('start_session', onClaude());
    assert.equal(waiting.status, 'unconfirmed');
    assert.equal(logged('capture')(world), false);
    if (!acceptFirst) assert.equal((await parent.call('start_session', again)).status, 'unconfirmed');
    const [pane] = world.launched();
    const child = world.connect(world.sessionIn(pane.block_id));
    const accepted = await child.call('accept_assignment', { launch_id: waiting.launch_id });
    assert.equal(accepted.task, onClaude().request.task);
    assert.equal((await parent.call('start_session', again)).status, 'started');
    assert.equal(runs(world), 1);
  });
}
