// nothing that a repository or its folder holds runs, and the mise rule knows the worktrees made here.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, rmdirSync, statSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { rename, symlink } from 'node:fs/promises';
import { delimiter, join } from 'node:path';
import test, { describe } from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { checkTestArguments } from '../../config/dot_agents/bin/rex-sessions/launch.mjs';
import { directoryLoss, worktreeState } from '../../config/dot_agents/bin/rex-sessions/loss.mjs';
import { CALLER_CONVERSATION, createWorld, failAfter, isStartedWorktree, named, newRequest, skip, YES, onClaude, continuing, again } from './fixtures/harness.mjs';
import { ROWS, rowsOf } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { form } from './fixtures/messages.mjs';
import { LAUNCH_MARK, briefText, ensureDirectory, ensureWorktree, projectFolders, reasonToKeep, removePlace, writeBrief } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';

const recordWorktree = place => async (what, found) => {
  Object.assign(place, found);
  place.made[what] = true;
};

function markedWorktree(world, path) {
  const git_directory = world.git(path, 'rev-parse', '--absolute-git-dir');
  writeFileSync(join(git_directory, LAUNCH_MARK), 'launch-0\n');
  const { dev, ino } = statSync(path, { bigint: true });
  return { git_directory, real: realpathSync(path), device: String(dev), inode: String(ino) };
}

// a program that leaves a mark when anything runs it.
async function trap(world, file) {
  const mark = join(world.root, 'ran');
  await world.script(file, `echo "$0" >> '${mark}'\ncat`);
  return mark;
}
const ran = mark => existsSync(mark) ? readFileSync(mark, 'utf8') : '';

// a checkout outside the home that keeps tools, such as Homebrew, with `name` moved into it from the stand-ins.
async function toolCheckout(world, name) {
  const prefix = join(world.root, 'prefix');
  mkdirSync(join(prefix, 'bin'), { recursive: true });
  world.git(world.root, 'init', '--quiet', prefix);
  await rename(join(world.stubs, name), join(prefix, 'bin', name));
  return { prefix, path: [join(prefix, 'bin'), world.env.PATH].join(delimiter) };
}

// commits what is staged and gives it to the origin, which a start fetches from.
function publish(world, message) {
  world.git(world.repo, 'commit', '--quiet', '-m', message);
  world.git(world.repo, 'push', '--quiet', 'origin', 'HEAD:main');
}

function filterEveryFile(world, filter) {
  writeFileSync(join(world.repo, '.gitattributes'), `* filter=${filter}\n`);
  world.git(world.repo, 'add', '.gitattributes');
  publish(world, 'attributes');
}

// gives the repository, and its origin, a submodule at `part`.
function addSubmodule(world) {
  const library = join(world.root, 'library');
  world.git(world.root, 'init', '--quiet', '--initial-branch=main', library);
  writeFileSync(join(library, 'a'), 'a\n');
  world.git(library, 'add', 'a');
  world.git(library, 'commit', '--quiet', '-m', 'a');
  world.git(world.repo, '-c', 'protocol.file.allow=always', 'submodule', 'add', '--quiet', library, 'part');
  publish(world, 'part');
}

const initialize = (world, tree) => world.git(tree, '-c', 'protocol.file.allow=always', 'submodule', 'update', '--quiet', '--init');

// initializes the submodule of `tree` and plants a filter in its own configuration, which git runs when it looks
// into the submodule for a change. returns the mark of the program.
async function plantInSubmodule(world, tree) {
  initialize(world, tree);
  const program = join(world.root, 'program');
  const mark = await trap(world, program);
  const part = join(tree, 'part');
  const module = world.git(part, 'rev-parse', '--absolute-git-dir');
  world.git(part, 'config', 'filter.planted.clean', program);
  mkdirSync(join(module, 'info'), { recursive: true });
  writeFileSync(join(module, 'info', 'attributes'), '* filter=planted\n');
  // the index no longer says whether the file changed, so git has to read it through the filter.
  utimesSync(join(part, 'a'), 0, 0);
  return mark;
}

// `count` folder names of 40 characters below `base`.
const deep = (base, count) => join(base, ...Array.from({ length: count }, (_, index) => `${String(index).padStart(2, '0')}-${'x'.repeat(37)}`));

// each test has a world of its own, so a few run at once.
describe('what a repository cannot make a start do', { concurrency: 4 }, () => {
  test('planted hooks, git configuration programs and filters do not run', { skip }, async t => {
    const world = await createWorld(t);
    filterEveryFile(world, 'planted');

    let mark;
    for (const hook of ['post-checkout', 'reference-transaction', 'post-index-change', 'pre-auto-gc']) {
      mark = await trap(world, join(world.repo, '.git', 'hooks', hook));
    }
    const program = join(world.root, 'program');
    await trap(world, program);
    const hooks = join(world.root, 'hooks');
    mkdirSync(hooks);
    await trap(world, join(hooks, 'post-checkout'));
    for (const [key, value] of [
      ['core.hooksPath', hooks], ['core.fsmonitor', program], ['core.pager', program],
      ['filter.planted.clean', program], ['filter.planted.smudge', program], ['filter.planted.process', program],
      ['hook.planted.command', program], ['hook.planted.event', 'post-checkout'],
      ['hook.other.command', program], ['hook.other.event', 'reference-transaction'],
    ]) world.git(world.repo, 'config', key, value);
    assert.equal(ran(mark), '');

    const answer = await world.connect(world.addSession()).call('start_session', onClaude());
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(ran(mark), '');
    assert.equal(readFileSync(join(answer.worktree, 'README.md'), 'utf8'), 'work\n');
  });

  test('a required filter and a configured program that cannot be switched off refuse the repository', { skip }, async t => {
    const world = await createWorld(t);
    const program = join(world.root, 'program');
    const mark = await trap(world, program);
    const parent = world.connect(world.addSession());
    for (const [key, value] of [
      ['core.sshCommand', program], ['credential.helper', program], ['remote.origin.uploadpack', program],
      ['url.ext::sh.insteadOf', 'https://'], ['remote.origin.pushurl', `ext::${program}`],
    ]) {
      world.git(world.repo, 'config', key, value);
      const answer = await parent.call('start_session', onClaude());
      assert.equal(answer.status, 'refused', key);
      assert.match(answer.reason, /would run a program/);
      world.git(world.repo, 'config', '--unset', key);
    }
    assert.deepEqual(await world.records(), []);

    filterEveryFile(world, 'needed');
    world.git(world.repo, 'config', 'filter.needed.smudge', program);
    world.git(world.repo, 'config', 'filter.needed.required', 'true');
    const answer = await parent.call('start_session', onClaude());
    assert.equal(answer.status, 'failed', JSON.stringify(answer));
    assert.match(answer.reason, /filter/);
    assert.equal(ran(mark), '');
    assert.equal(world.launched().length, 0);
    assert.deepEqual(world.branches(), ['main']);
    assert.equal((await parent.call('list_sessions', {})).children[0].state, 'failed');
  });

  test('a filter that is required by a setting without a value refuses the repository', { skip }, async t => {
    const world = await createWorld(t);
    filterEveryFile(world, 'needed');
    // git reads a name without `=` as true.
    writeFileSync(join(world.repo, '.git', 'config'), `${readFileSync(join(world.repo, '.git', 'config'), 'utf8')}[filter "needed"]\n\trequired\n`);
    assert.equal(world.git(world.repo, 'config', '--type=bool', 'filter.needed.required'), 'true');
    const answer = await world.connect(world.addSession()).call('start_session', onClaude());
    assert.equal(answer.status, 'failed', JSON.stringify(answer));
    assert.match(answer.reason, /needs the needed filter/);
    assert.equal(world.launched().length, 0);
  });

  test('programs in the project folder are never run, however PATH names them', { skip }, async t => {
    const world = await createWorld(t);
    const inside = join(world.repo, 'bin');
    mkdirSync(inside);
    let mark;
    for (const name of ['rex', 'git', 'mise', 'claude', 'codex']) {
      mark = await trap(world, join(inside, name));
      await trap(world, join(world.repo, name));
    }
    const PATH = [inside, world.repo, '.', 'bin', world.env.PATH].join(delimiter);
    const answer = await world.connect(world.addSession(), { env: { PATH } }).call('start_session', onClaude());
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(world.launched()[0].command[0], join(world.stubs, 'claude'));
    assert.equal(ran(mark), '');
  });

  test('a worktree outside the usual folders needs the human\'s yes, also through a link', { skip }, async t => {
    const world = await createWorld(t);
    const outside = join(world.root, 'elsewhere');
    mkdirSync(outside);
    await symlink(outside, join(world.repo, 'link'));
    const workspace = parent => ({ type: 'new_branch', branch: 'topic', worktree_parent: parent });

    const declined = world.connect(world.addSession());
    for (const [key, parent] of [['direct', outside], ['linked', join(world.repo, 'link')]]) {
      const answer = await declined.call('start_session', onClaude({ request_key: key, workspace: workspace(parent) }));
      assert.equal(answer.status, 'needs_human', JSON.stringify(answer));
    }
    assert.equal(declined.questions.length, 2);
    const question = form(declined.questions[1].message);
    assert.equal(question.title, 'Create the worktree outside the usual folders?');
    assert.ok(question.details.startsWith(`Path: ${join(outside, 'topic')}\n`), question.details);
    assert.ok(rowsOf(question.details) <= ROWS);
    assert.ok(!existsSync(join(outside, 'topic')));
    assert.deepEqual(world.branches(), ['main']);

    const allowed = world.connect(world.addSession({ conversation: '22222222-2222-4222-8222-222222222222' }), { answer: () => YES });
    const answer = await allowed.call('start_session', onClaude({ workspace: workspace(join(world.repo, 'link')) }));
    assert.equal(answer.status, 'unconfirmed');
    assert.ok(existsSync(join(outside, 'topic', 'README.md')));
  });

  test('another repository needs the human\'s yes, once per conversation', { skip }, async t => {
    const world = await createWorld(t);
    const other = join(world.root, 'other');
    execFileSync(world.realGit, ['clone', '--quiet', world.origin, other], { env: world.env });
    const workspace = branch => ({ type: 'new_branch', branch, repository: other });
    const caller = world.addSession();

    const declined = world.connect(caller);
    const waiting = await declined.call('start_session', onClaude({ workspace: workspace('a') }));
    assert.equal(waiting.status, 'needs_human');
    const { title, details } = form(declined.questions[0].message);
    assert.equal(title, 'Start a session in another repository?');
    assert.match(details, /^Session: Trace retries\nRepository: \//);
    assert.equal(world.launched().length, 0);
    assert.ok(!existsSync(join(other, '.claude')));

    const allowed = world.connect(caller, { answer: () => YES });
    assert.equal((await allowed.call('start_session', continuing(waiting.launch_id))).status, 'unconfirmed');
    assert.equal((await allowed.call('start_session', onClaude({ request_key: 'key-2', workspace: workspace('b') }))).status, 'unconfirmed');
    assert.equal(allowed.questions.length, 1);
  });

  test('a directory workspace without a yes creates nothing', { skip }, async t => {
    const world = await createWorld(t);
    for (const options of [{}, { capabilities: {} }, { answer: () => ({ action: 'accept', content: {} }) }, { answer: () => null, questionTimeoutMs: 100 }]) {
      const answer = await world.connect(world.addSession(), options).call('start_session', newRequest({ workspace: { type: 'directory' } }));
      assert.equal(answer.status, 'needs_human', JSON.stringify(answer));
      assert.ok(!existsSync(`${world.stateRoot}-work`));
    }
    assert.equal(world.launched().length, 0);
  });

  for (const type of ['directory', 'new_branch']) test(`a replaced ${type} is neither resumed nor removed`, { skip }, async t => {
    const world = await createWorld(t);
    const parent = world.connect(world.addSession(), { answer: () => YES });
    world.update(state => { state.mise = 'untrusted'; });
    const workspace = type === 'directory' ? { type } : { type, branch: 'topic' };
    assert.equal((await parent.call('start_session', newRequest({ workspace }))).status, 'needs_human');
    const [{ place, launch_id: id }] = await world.records();
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    if (type === 'directory') {
      mkdirSync(join(place.path, 'notes'));
      writeFileSync(join(place.path, 'notes', 'draft'), 'keep');
      assert.deepEqual((await directoryLoss(place)).things.map(entry => entry.name), ['notes/draft']);
      renameSync(place.path, `${place.path}-moved`);
      mkdirSync(place.path);
      await assert.rejects(directoryLoss(place), /no longer belongs/);
      const refused = error => /directory identity/.test(error.message) && error.message.includes(place.path);
      await assert.rejects(ensureDirectory(git, place, assert.fail), refused);
      await assert.rejects(removePlace(git, place, id), refused);
    } else {
      world.git(place.path, 'branch', '-m', 'saved');
      world.git(place.path, 'switch', '-c', place.branch);
      assert.match((await worktreeState(git, place, id)).unreadableReason, /branch creation/);
      await assert.rejects(ensureWorktree(git, place, id, assert.fail), /branch creation/);
      world.git(place.path, 'switch', 'saved');
      world.git(place.path, 'branch', '-C', 'saved', place.branch);
      world.git(place.path, 'switch', place.branch);
      await assert.rejects(ensureWorktree(git, place, id, assert.fail), /branch creation/);
    }
    world.update(state => { state.mise = 'trusted'; });
    assert.equal((await parent.call('start_session', again)).status, 'failed');
    assert.equal(world.launched().length, 0);
    await assert.rejects(removePlace(git, place, id), /identity|branch creation/);
    assert.ok(existsSync(place.path));
    if (place.branch) assert.equal(world.git(place.path, 'rev-parse', place.branch), place.base_commit);
  });

  test('test launch arguments with a usual option or setting that relaxes approvals or the sandbox are refused', () => {
    for (const args of [
      ['--dangerously-skip-permissions'], ['--permission-mode', 'bypassPermissions'], ['--sandbox', 'danger-full-access'], ['-s', 'x'],
      ['--ask-for-approval', 'never'], ['-a', 'never'], ['--full-auto'], ['--yolo'], ['--add-dir', '/'], ['-c', 'approval_policy=never'],
      ['-c', 'sandbox_mode="danger-full-access"'], ['--dangerously-bypass-approvals-and-sandbox'],
      ['--config=approval_policy="never"'], ['--config=sandbox_mode=danger-full-access'], ['-capproval_policy=never'],
      ['-c=sandbox_mode=danger-full-access'], ['-sdanger-full-access'], ['-anever'], ['--sandbox=danger-full-access'],
      ['-c', '"approval_policy"="never"'], ['-c', " 'sandbox_mode' = 'danger-full-access'"],
      ['-c', 'sandbox_workspace_write . network_access=true'], ['--config', '"permissions".workspace={}'],
    ]) assert.throws(() => checkTestArguments({ codex: args }), JSON.stringify(args));
    assert.throws(() => checkTestArguments({ other: [] }));
    for (const args of [['--plugin-dir', '/tmp/mod'], ['--settings-note=sandbox'], ['-c', 'tui.theme="permissions"'], ['--config=model_verbosity=low']]) {
      assert.deepEqual(checkTestArguments({ claude: args }), { claude: args });
    }
  });

  test('the registration\'s test arguments are added to the host they name', { skip }, async t => {
    const world = await createWorld(t);
    const client = world.connect(world.addSession(), { testLaunchArgs: { claude: ['--plugin-dir', '/x'], codex: ['--never'] } });
    await client.call('start_session', newRequest({ agent: named('claude') }));
    const [pane] = world.launched();
    assert.deepEqual(pane.command.slice(5, -1), ['--plugin-dir', '/x']);
  });

  test('the mise rule recognises a worktree made here as a started session\'s', { skip }, async t => {
    const world = await createWorld(t);
    const parent = world.connect(world.addSession(), { answer: () => YES });
    const own = join(world.root, 'own');
    world.git(world.repo, 'worktree', 'add', '--quiet', '-b', 'own', own);
    for (const [key, overrides] of [
      ['claude', {}],
      ['codex', { agent: named('codex') }],
      ['chosen', { workspace: { type: 'new_branch', branch: 'chosen', worktree_path: join(world.root, 'deep', 'chosen') } }],
      ['directory', { workspace: { type: 'directory' } }],
    ]) {
      const answer = await parent.call('start_session', onClaude({ request_key: key, workspace: { type: 'new_branch', branch: key }, ...overrides }));
      assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
      assert.equal(isStartedWorktree(world, answer.worktree ?? answer.directory), true, key);
    }
    assert.equal(isStartedWorktree(world, own), false);
    assert.equal(isStartedWorktree(world, world.repo), false);
  });

  test('a project below a tool\'s own checkout keeps the tools of that checkout usable', { skip }, async t => {
    const world = await createWorld(t);
    const { prefix, path } = await toolCheckout(world, 'rex');
    const nested = join(prefix, 'taps', 'mine');
    world.git(world.root, 'init', '--quiet', nested);
    const parent = world.connect(world.addSession({ cwd: nested }), { env: { PATH: path } });
    assert.deepEqual((await parent.call('list_sessions', {})).children, []);
  });

  test('no launch record stops a call or takes away a tool that the call needs', { skip }, async t => {
    const world = await createWorld(t);
    const { prefix, path } = await toolCheckout(world, 'rex');
    const locked = join(world.root, 'locked');
    mkdirSync(join(locked, 'repo'), { recursive: true });
    const record = (id, conversation, repository) => writeFileSync(join(world.stateRoot, 'records', `launch-${id}.json`), JSON.stringify({
      version: 1, launch_id: `launch-${id}`, created_at: 1, stage: 'failed', kind: 'child', label: 'Old', attempts: [], repository,
      parent: { host: 'claude', conversation, session: 'session-1', window: 'window-1', block: 'block-0' },
    }));
    const parent = world.connect(world.addSession(), { env: { PATH: path } });
    await parent.call('list_sessions', {});
    // one of another conversation and one of this one, each of a repository that cannot be read, and one of a
    // repository below the checkout that holds rex.
    record('0000000000000001', '22222222-2222-4222-8222-222222222222', join(locked, 'repo'));
    record('0000000000000002', CALLER_CONVERSATION, join(locked, 'repo'));
    record('0000000000000003', CALLER_CONVERSATION, join(prefix, 'taps', 'mine'));
    chmodSync(locked, 0o000);
    try {
      const listed = await parent.call('list_sessions', {});
      assert.equal(listed.children?.length, 2, JSON.stringify(listed));
    } finally { chmodSync(locked, 0o700); }
  });

  test('the folders of a project reach its superproject, and every checkout above it inside the home', { skip }, async t => {
    const world = await createWorld(t);
    const make = (path, marker) => {
      mkdirSync(path, { recursive: true });
      if (marker) writeFileSync(join(path, '.git'), marker);
      else mkdirSync(join(path, '.git'), { recursive: true });
      return path;
    };
    const tools = make(join(world.root, 'tools'));
    const outer = make(join(tools, 'outer'));
    const submodule = make(join(outer, 'sub'), 'gitdir: ../.git/modules/sub\n');
    assert.deepEqual(await projectFolders(submodule, world.home), [submodule, submodule, outer]);
    const work = make(join(world.home, 'work'));
    const clone = make(join(work, 'vendor', 'clone'));
    assert.deepEqual(await projectFolders(clone, world.home), [clone, clone, work]);
  });

  test('a repository that was swapped while the human was asked about it gets no worktree', { skip }, async t => {
    const world = await createWorld(t);
    const [other, third] = ['other', 'third'].map(name => {
      const folder = join(world.root, name);
      execFileSync(world.realGit, ['clone', '--quiet', world.origin, folder], { env: world.env });
      return folder;
    });
    const parent = world.connect(world.addSession(), {
      answer: () => {
        renameSync(other, `${other}-was`);
        symlinkSync(third, other);
        return YES;
      },
    });
    const answer = await parent.call('start_session', onClaude({ workspace: { type: 'new_branch', branch: 'topic', repository: other } }));
    assert.equal(answer.status, 'failed', JSON.stringify(answer));
    assert.match(answer.reason, /no longer leads to the repository that was chosen/);
    assert.equal(world.launched().length, 0);
    assert.equal(world.git(third, 'for-each-ref', '--format=%(refname:short)', 'refs/heads'), 'main');
  });

  test('a file that marks a checkout and cannot be read stops the search for project folders', { skip: skip || process.getuid?.() === 0 }, async t => {
    const world = await createWorld(t);
    const folder = join(world.home, 'locked');
    mkdirSync(folder);
    writeFileSync(join(folder, '.git'), 'gitdir: elsewhere\n', { mode: 0o000 });
    await assert.rejects(projectFolders(folder, world.home), { code: 'EACCES' });
  });

  test('a brief that cannot be read is not taken for another\'s, and stops the call', { skip: skip || process.getuid?.() === 0 }, async t => {
    const world = await createWorld(t);
    const path = join(realpathSync(world.home), 'gone');
    const brief = `${path}.brief.md`;
    writeFileSync(brief, 'of nobody\n', { mode: 0o000 });
    const place = { type: 'directory', path, real: path, brief, made: { brief: true } };
    await assert.rejects(removePlace(null, place, 'launch-0'), { code: 'EACCES' });
    await assert.rejects(writeBrief(place, 'launch-0', async () => {}), { code: 'EACCES' });
    // one that is gone meanwhile is no brief of this launch, and nothing is left to remove.
    rmSync(brief);
    await removePlace(null, place, 'launch-0');
  });

  test('a question about a path shows the whole path, and one that it cannot show whole is refused', { skip }, async t => {
    const world = await createWorld(t);
    const parent = world.connect(world.addSession());
    const ask = (key, workspace) => parent.call('start_session', onClaude({ request_key: key, workspace: { type: 'new_branch', branch: key, ...workspace } }));

    // several rows of a worktree folder and of a repository.
    const folder = deep(join(world.root, 'elsewhere'), 6);
    assert.equal((await ask('a', { worktree_path: folder })).status, 'needs_human');
    assert.ok(form(parent.questions.at(-1).message).details.startsWith(`Path: ${folder}\n`), parent.questions.at(-1).message);
    const other = deep(join(world.root, 'repositories'), 6);
    execFileSync(world.realGit, ['clone', '--quiet', world.origin, other], { env: world.env });
    assert.equal((await ask('b', { repository: other })).status, 'needs_human');
    assert.ok(form(parent.questions.at(-1).message).details.endsWith(`\nRepository: ${other}`), parent.questions.at(-1).message);

    const hidden = await ask('c', { worktree_path: join(world.root, 'else\u200bwhere') });
    assert.equal(hidden.status, 'refused', JSON.stringify(hidden));
    assert.match(hidden.reason, /Path holds a character that a question cannot show/);
    assert.equal(parent.questions.length, 2);
    assert.equal((await world.records()).length, 2);
  });

  test('a worktree folder that leads elsewhere by the time it is made is refused', { skip }, async t => {
    const world = await createWorld(t);
    const allowed = join(world.root, 'allowed');
    const elsewhere = join(world.root, 'elsewhere');
    mkdirSync(allowed);
    mkdirSync(elsewhere);
    // while the branch is fetched, the allowed folder becomes a link to another one.
    await world.script(join(world.stubs, 'git'),
      `case " $* " in *" fetch "*) rmdir '${allowed}' && ln -s '${elsewhere}' '${allowed}' ;; esac\nexec '${world.realGit}' "$@"`);
    const parent = world.connect(world.addSession(), { answer: () => YES });
    const answer = await parent.call('start_session', onClaude({ workspace: { type: 'new_branch', branch: 'topic', worktree_parent: allowed } }));
    assert.equal(answer.status, 'failed', JSON.stringify(answer));
    assert.match(answer.reason, /no longer leads where/);
    assert.ok(!existsSync(join(elsewhere, 'topic')));
    assert.deepEqual(world.branches(), ['main']);
    assert.equal(world.launched().length, 0);
  });

  test('a branch or a folder that someone else made while the launch waited is neither used nor removed', { skip }, async t => {
    const world = await createWorld(t);
    let reply = { action: 'decline' };
    const parent = world.connect(world.addSession(), { answer: () => reply });
    const workspace = { type: 'new_branch', branch: 'fix/one', worktree_path: join(world.root, 'one') };
    assert.equal((await parent.call('start_session', newRequest({ workspace }))).status, 'needs_human');
    world.git(world.repo, 'branch', '--no-track', 'fix/one', 'origin/main');
    reply = YES;
    const branchThere = await parent.call('start_session', again);
    assert.equal(branchThere.status, 'failed', JSON.stringify(branchThere));
    assert.match(branchThere.reason, /the branch fix\/one exists and this launch has no record of making it; everything is kept/);

    // a folder that appears after it was chosen and before it is made.
    const folder = join(world.root, 'two');
    await world.script(join(world.stubs, 'git'), `case " $* " in *" fetch "*) mkdir -p '${folder}' ;; esac\nexec '${world.realGit}' "$@"`);
    const later = { type: 'new_branch', branch: 'fix/two', worktree_path: folder };
    const folderThere = await parent.call('start_session', newRequest({ request_key: 'key-2', workspace: later }));
    assert.equal(folderThere.status, 'failed', JSON.stringify(folderThere));
    assert.match(folderThere.reason, /holds something this launch did not make/);
    assert.deepEqual(world.branches(), ['fix/one', 'main']);
    assert.deepEqual(readdirSync(folder), []);
    assert.equal(world.launched().length, 0);
  });

  test('a clean-up runs nothing of an initialized submodule, and keeps the worktree', { skip }, async t => {
    const world = await createWorld(t);
    addSubmodule(world);
    let mark;
    const failed = await failAfter(world, async tree => { mark = await plantInSubmodule(world, tree); });
    assert.equal(failed.status, 'failed', JSON.stringify(failed));
    assert.equal(ran(mark), '');
    assert.match(failed.kept?.[0] ?? '', /because something in it was added, changed/);
    // a removal that was asked for all the same is refused by git, which runs nothing either.
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const [{ place }] = await world.records();
    await assert.rejects(removePlace(git, place, failed.launch_id), /containing submodules/);
    assert.equal(ran(mark), '');
    assert.ok(existsSync(join(failed.worktree, 'part', 'a')));
  });

  test('a continued checkout runs nothing of an initialized submodule', { skip }, async t => {
    const world = await createWorld(t);
    addSubmodule(world);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const path = join(world.root, 'tree');
    world.git(world.repo, 'update-ref', '--create-reflog', '-m', 'rex-sessions launch-0', 'refs/heads/fix/kept', 'HEAD', '');
    world.git(world.repo, 'worktree', 'add', '--quiet', path, 'fix/kept');
    const mark = await plantInSubmodule(world, path);
    const place = {
      ...markedWorktree(world, path),
      type: 'worktree', main: world.repo, path, branch: 'fix/kept', new_branch: true, made: { folder: true, branch: true },
      base_commit: world.git(world.repo, 'rev-parse', 'HEAD'),
    };
    await assert.rejects(ensureWorktree(git, place, 'launch-0', async () => {}), /the worktree was changed before a session used it/);
    assert.equal(ran(mark), '');
  });

  test('an untouched submodule is no change, and anything in it or of it is one', { skip }, async t => {
    const world = await createWorld(t);
    addSubmodule(world);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const commit = world.git(world.repo, 'rev-parse', 'HEAD');
    const changes = {
      nothing: () => {},
      'assume unchanged': tree => world.git(tree, 'update-index', '--assume-unchanged', 'README.md'),
      'skip worktree': tree => world.git(tree, 'update-index', '--skip-worktree', 'README.md'),
      'a file in its folder': tree => writeFileSync(join(tree, 'part', 'mine'), 'mine\n'),
      'its folder deleted': tree => rmdirSync(join(tree, 'part')),
      'its removal staged': tree => world.git(tree, 'rm', '--quiet', '--cached', 'part'),
      'another commit staged for it': tree => world.git(tree, 'update-index', '--cacheinfo', `160000,${commit},part`),
      'initialized and then emptied': tree => {
        initialize(world, tree);
        world.git(tree, 'submodule', 'deinit', '--quiet', '--force', 'part');
      },
    };
    for (const [index, [name, change]] of Object.entries(changes).entries()) {
      const path = join(realpathSync(world.root), `tree-${index}`);
      const place = { type: 'worktree', main: world.repo, path, real: path, branch: `fix/${index}`, new_branch: true, base_commit: commit, made: {} };
      await ensureWorktree(git, place, 'launch-0', recordWorktree(place));
      change(path);
      assert.equal(await reasonToKeep(git, place, 'launch-0') === null, name === 'nothing', name);
      // the untouched one is removed like any other worktree.
      if (name === 'nothing') await removePlace(git, place, 'launch-0');
      assert.equal(existsSync(path), name !== 'nothing', name);
    }
  });

  test('a failed add can reuse only its own empty worktree folder', { skip }, async t => {
    const world = await createWorld(t);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const path = join(realpathSync(world.root), 'retry');
    const place = { type: 'worktree', main: world.repo, path, real: path, branch: 'main', base_commit: world.git(world.repo, 'rev-parse', 'HEAD'), made: {} };
    const prepare = () => ensureWorktree(git, place, 'launch-0', recordWorktree(place));
    await assert.rejects(prepare);
    assert.ok(place.made.folder && !place.git_directory);
    world.git(world.repo, 'switch', '-c', 'other');
    if (existsSync(path)) {
      writeFileSync(join(path, 'unrelated'), 'keep');
      await assert.rejects(prepare, /did not make/);
      rmSync(join(path, 'unrelated'));
    }
    await prepare();
    assert.equal(world.git(path, 'branch', '--show-current'), 'main');
  });

  test('interrupted cleanup checks for another checkout before deleting the remaining branch', { skip }, async t => {
    const world = await createWorld(t);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const path = join(realpathSync(world.root), 'resume');
    const place = { type: 'worktree', main: world.repo, path, real: path, branch: 'retry', new_branch: true, base_commit: world.git(world.repo, 'rev-parse', 'HEAD'), made: {} };
    await ensureWorktree(git, place, 'launch-0', recordWorktree(place));
    world.git(world.repo, 'worktree', 'remove', '--', path);
    const unchanged = async () => await reasonToKeep(git, place, 'launch-0') === null;
    assert.equal(await unchanged(), false);
    place.removing = true;
    world.git(world.repo, 'switch', 'retry');
    assert.equal(await unchanged(), false);
    world.git(world.repo, 'switch', 'main');
    assert.equal(await unchanged(), true);
    await removePlace(git, place, 'launch-0');
    assert.deepEqual(world.branches(), ['main']);
    assert.equal(await unchanged(), true);
    const directory = { type: 'directory', path, made: { folder: true } };
    assert.notEqual(await reasonToKeep(git, directory, 'launch-0'), null);
    directory.removing = true;
    assert.equal(await reasonToKeep(git, directory, 'launch-0'), null);
    await removePlace(git, directory, 'launch-0');
  });

  test('a log runs no program that checks signatures', { skip }, async t => {
    const world = await createWorld(t);
    const program = join(world.root, 'program');
    const mark = await trap(world, program);
    const signed = execFileSync(world.realGit, ['-C', world.repo, 'hash-object', '-t', 'commit', '-w', '--stdin'], {
      env: world.env,
      input: `tree ${world.git(world.repo, 'rev-parse', 'HEAD^{tree}')}\nauthor t <t@invalid> 0 +0000\ncommitter t <t@invalid> 0 +0000\n`
        + 'gpgsig -----BEGIN PGP SIGNATURE-----\n \n -----END PGP SIGNATURE-----\n\nsigned\n',
    }).toString().trim();
    world.git(world.repo, 'config', 'log.showSignature', 'true');
    world.git(world.repo, 'config', 'gpg.program', program);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    await (await git.open(world.repo)).git(['log', '-1', signed]);
    assert.equal(ran(mark), '');
  });

  test('a clean-up removes only what the record says the launch made', { skip }, async t => {
    const world = await createWorld(t);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const root = join(world.root, 'holder');
    const path = join(root, 'tree');
    world.git(world.repo, 'update-ref', '--create-reflog', '-m', 'rex-sessions launch-0', 'refs/heads/fix/kept', 'HEAD', '');
    world.git(world.repo, 'worktree', 'add', '--quiet', path, 'fix/kept');
    const place = {
      ...markedWorktree(world, path),
      type: 'worktree', main: world.repo, path, brief: `${path}.brief.md`, root, branch: 'fix/kept', new_branch: true,
      base_commit: world.git(world.repo, 'rev-parse', 'HEAD'),
    };
    const { dev, ino } = statSync(root, { bigint: true });
    place.root_identity = { device: String(dev), inode: String(ino) };
    writeFileSync(place.brief, briefText(place, 'launch-0'));
    await removePlace(git, place, 'launch-0');
    assert.ok(existsSync(path) && existsSync(place.brief));
    assert.deepEqual(world.branches(), ['fix/kept', 'main']);
    await removePlace(git, { ...place, made: { folder: true, branch: true, brief: true, root: true } }, 'launch-0');
    assert.ok(!existsSync(root));
    assert.deepEqual(world.branches(), ['main']);
  });

  test('a clean-up runs no program that only the worktree\'s own configuration names', { skip }, async t => {
    const world = await createWorld(t);
    filterEveryFile(world, 'own');
    world.git(world.repo, 'config', 'extensions.worktreeConfig', 'true');
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const path = join(realpathSync(world.root), 'tree');
    const place = {
      type: 'worktree', main: world.repo, path, real: path, branch: 'fix/own', new_branch: true,
      base_commit: world.git(world.repo, 'rev-parse', 'HEAD'), made: {},
    };
    await ensureWorktree(git, place, 'launch-0', recordWorktree(place));
    const program = join(world.root, 'program');
    const mark = await trap(world, program);
    world.git(path, 'config', '--worktree', 'core.sshCommand', program);
    await assert.rejects(removePlace(git, place, 'launch-0'), /would run a program/);
    assert.ok(existsSync(path));
    world.git(path, 'config', '--worktree', '--unset', 'core.sshCommand');
    world.git(path, 'config', '--worktree', 'filter.own.clean', program);
    // git has to read a file whose date changed through the filter to say whether it changed.
    utimesSync(join(path, 'README.md'), 0, 0);
    await removePlace(git, place, 'launch-0');
    assert.equal(ran(mark), '');
    assert.ok(!existsSync(path));
    assert.deepEqual(world.branches(), ['main']);
  });

  test('the checkout has far longer than the other git calls', { skip }, async t => {
    const world = await createWorld(t);
    const real = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const timeouts = {};
    const git = {
      open: async directory => {
        const at = await real.open(directory);
        const run = (args, options) => {
          timeouts[args[0]] = options?.timeout;
          return at.git(args, options);
        };
        return { ...at, git: run };
      },
    };
    const path = join(world.root, 'tree');
    const place = {
      type: 'worktree', main: world.repo, path, real: path, root: null, branch: 'fix/long', new_branch: true,
      base_commit: world.git(world.repo, 'rev-parse', 'HEAD'),
    };
    await ensureWorktree(git, place, 'launch-0', async () => {});
    assert.ok(timeouts['read-tree'] >= 10 * 60_000, `${timeouts['read-tree']}`);
  });

  test('a fetch URL that git would hand to a program of its own refuses the repository', { skip }, async t => {
    const world = await createWorld(t);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const opening = url => {
      world.git(world.repo, 'config', 'remote.other.url', url);
      return git.open(world.repo);
    };
    for (const url of ['planted://host/repo', 'planted::repo', 'ftp://host/repo', 'git+ssh://host/repo', 'HTTPS://host/repo', 'C://repo']) {
      await assert.rejects(opening(url), /remote\.other\.url, which would run a program/, url);
    }
    for (const url of [
      'https://host/repo.git', 'http://host/repo', 'ssh://user@host:22/repo', 'git://host/repo', 'file:///srv/repo', 'git@host:owner/repo.git',
      'host:repo', '[::1]:repo', '/srv/repo', '../repo', 'C:\\srv\\repo', 'C:/srv/repo', '\\\\server\\share\\repo', './a://b',
    ]) await assert.doesNotReject(opening(url), url);
  });
});
