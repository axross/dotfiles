// the main checkout of a submodule or of `--separate-git-dir` is found and proven, and nothing is made in a git directory.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { openRepository, planWorktree, projectFolders } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

// one world holding every form of checkout: where a session stands, and the main checkout and git directory there.
async function checkouts(t) {
  const world = await createWorld(t);
  const origin = join(world.root, 'origin.git');
  const at = (...parts) => join(world.root, ...parts);
  world.git(world.root, 'init', '--quiet', '--initial-branch=main', at('super'));
  world.git(at('super'), '-c', 'protocol.file.allow=always', 'submodule', '--quiet', 'add', origin, 'vendor/lib');
  world.git(world.root, 'clone', '--quiet', '--separate-git-dir', at('store'), origin, at('apart'));
  const submodule = at('super', 'vendor', 'lib');
  const modules = at('super', '.git', 'modules', 'vendor', 'lib');
  for (const [repository, name] of [[world.repo, 'linked'], [submodule, 'module-linked'], [at('apart'), 'apart-linked']]) {
    world.git(repository, 'worktree', 'add', '--quiet', '-b', name, at(name));
  }
  const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: at('no-hooks') });
  const forms = {
    ordinary: { directory: world.repo, main: world.repo, common: join(world.repo, '.git') },
    linked: { directory: at('linked'), main: world.repo, common: join(world.repo, '.git') },
    submodule: { directory: submodule, main: submodule, common: modules },
    'linked submodule': { directory: at('module-linked'), main: submodule, common: modules },
    'separate git dir': { directory: at('apart'), main: at('apart'), common: at('store') },
  };
  return { world, git, at, forms, modules, submodule };
}

test('the main checkout is the checkout in every form, never a git directory', { skip }, async t => {
  const { world, git, at, forms, modules, submodule } = await checkouts(t);
  for (const [name, { directory, main, common }] of Object.entries(forms)) {
    const repository = await openRepository(git, directory);
    assert.deepEqual([repository.main, repository.common], [main, common], name);
  }
  mkdirSync(join(submodule, 'deep'));
  assert.equal((await openRepository(git, join(submodule, 'deep'))).main, submodule);
  assert.equal((await openRepository(git, modules)).main, submodule);
  assert.equal((await openRepository(git, join(world.repo, '.git'))).main, world.repo);

  // git keeps no way back from a `--separate-git-dir` directory, and a name that leads elsewhere proves nothing.
  const unproven = /main checkout of this repository cannot be proven/;
  await assert.rejects(openRepository(git, at('apart-linked')), unproven);
  await assert.rejects(openRepository(git, at('store')), unproven);
  world.git(submodule, 'config', 'core.worktree', world.repo);
  await assert.rejects(openRepository(git, at('module-linked')), unproven);
});

test('no worktree is planned inside a git directory, by the default place, a parent, a path or a link', { skip }, async t => {
  const { world, git, at, forms } = await checkouts(t);
  const codexHome = join(world.home, '.codex');
  for (const [name, { directory, main, common }] of Object.entries(forms)) {
    const repository = await openRepository(git, directory);
    const plan = extra => planWorktree({ type: 'new_branch', branch: 'fix/retries', ...extra },
      { repository, host: 'claude', codexHome, stateRoot: at('state'), platform: process.platform });
    const place = await plan({});
    assert.deepEqual([place.path, place.outside, place.main], [join(main, '.claude', 'worktrees', 'fix-retries'), false, main], name);

    symlinkSync(common, at(`${name} link`));
    for (const extra of [
      { worktree_path: join(common, 'tree') }, { worktree_parent: common }, { worktree_path: join(at(`${name} link`), 'tree') },
      { worktree_path: join(main, '.git', 'tree') }, { worktree_parent: at('super', '.git') },
    ]) await assert.rejects(plan(extra), /cannot lie inside a git directory/, `${name} ${JSON.stringify(extra)}`);
  }
});

const isStarted = (world, directory) => {
  const guide = readFileSync(join(import.meta.dirname, '..', '..', 'config', 'dot_agents', 'docs', 'mise-disposable-directories.md.tmpl'), 'utf8');
  const helpers = guide.split('```sh\n').map(part => part.split('```')[0]).find(part => part.includes('started_worktree() ('));
  try {
    execFileSync('/bin/bash', ['-c', `scratch=\n${helpers}\nstarted_worktree "$1"`, 'bash', directory], { env: world.env });
    return true;
  } catch { return false; }
};

// each form has a world of its own, so they run side by side.
describe('a worktree is made in the main checkout, continued and cleaned up', { concurrency: true, skip }, () => {
  for (const name of ['linked', 'submodule', 'linked submodule', 'separate git dir']) test(name, async t => {
    const { world, forms } = await checkouts(t);
    const { directory, main, common } = forms[name];
    // no wait for an acceptance that no test gives, which keeps the stand-ins few.
    const parent = world.connect(world.addSession({ cwd: directory }), { waitMs: 0 });
    const tree = join(main, '.claude', 'worktrees', 'fix-retries');

    const answer = await parent.call('start_session', newRequest({ agent: named('claude') }));
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(answer.worktree, tree);
    assert.equal(parent.questions.length, 0);
    assert.equal(world.git(tree, 'rev-parse', '--path-format=absolute', '--git-common-dir'), common);
    assert.equal(isStarted(world, tree), true);
    const again = await parent.call('start_session', { request: { action: 'continue', request_key: 'key-1' } });
    assert.deepEqual([again.status, again.worktree], ['unconfirmed', tree], JSON.stringify(again));

    world.update(state => { state.blocks.find(block => block.command).screen = 'Please run /login to sign in'; });
    const failed = await parent.call('start_session', { request: { action: 'continue', request_key: 'key-1' } });
    assert.equal(failed.status, 'failed', JSON.stringify(failed));
    assert.equal(failed.kept, undefined);
    assert.ok(!existsSync(tree) && !existsSync(`${tree}.brief.md`));
    assert.equal(world.git(main, 'branch', '--list', 'fix/retries'), '');
  });
});

test('a repository whose main checkout cannot be proven starts nothing', { skip }, async t => {
  const { world, at } = await checkouts(t);
  const parent = world.connect(world.addSession({ cwd: at('apart-linked') }));
  const answer = await parent.call('start_session', newRequest({ agent: named('claude') }));
  assert.equal(answer.status, 'refused', JSON.stringify(answer));
  assert.match(answer.reason, /main checkout of this repository cannot be proven/);
  assert.equal(world.launched().length, 0);
  assert.ok(!existsSync(at('store', '.claude')));
});

test('programs of the checkouts behind a linked worktree of a submodule are left out', { skip }, async t => {
  const { world, at, submodule } = await checkouts(t);
  const linked = at('module-linked');
  assert.deepEqual(await projectFolders(linked, world.home), [linked, linked, submodule, at('super')]);
});
