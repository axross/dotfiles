// a server that was killed, at whatever stage, is followed by one that goes on from the record.
import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createWorld, newRequest, skip } from './fixtures/harness.mjs';

const onClaude = newRequest({ agent: { mode: 'auto', complexity: 'high' } });
const again = { request: { action: 'continue', request_key: 'key-1' } };
const runs = world => world.read().log.filter(args => args[0] === 'run').length;

// kills a server once `reached` holds, then asks a new one to continue.
async function killAndContinue(t, { arrange, reached, repair, options }) {
  const world = await createWorld(t);
  await arrange(world);
  const caller = world.addSession();
  const first = world.spawnServer(caller, options);
  first.call('start_session', onClaude);
  await world.until(() => reached(world), 'the stage');
  await first.kill();
  await repair?.(world);
  return { world, caller, answer: () => world.connect(caller, { waitMs: 500 }).call('start_session', again) };
}

const logged = (word, verb) => world => world.read().log.some(args => args[0] === word && (!verb || args[1] === verb));

// a git that writes part of one file, leaves its index lock and stops, as a checkout cut off by a kill does.
const marker = world => join(world.root, 'checkout-reached');
const worktreeOf = world => join(world.repo, '.claude', 'worktrees', 'fix-retries');
const cutCheckout = {
  arrange: async world => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'),
      `case " $* " in *" read-tree "*) printf wo > "$2/README.md"; : > "$GIT_INDEX_FILE.lock"; : > '${marker(world)}'; sleep 30 ;; esac\nexec '${world.realGit}' "$@"`);
  },
  reached: world => existsSync(marker(world)),
  repair: async world => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'), `exec '${world.realGit}' "$@"`);
  },
};

test('a server killed during the checkout is followed by one that finishes the partial tree', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, cutCheckout);
  assert.equal(readFileSync(join(worktreeOf(world), 'README.md'), 'utf8'), 'wo');
  const result = await answer();
  assert.equal(result.status, 'unconfirmed', JSON.stringify(result));
  assert.equal(readFileSync(join(result.worktree, 'README.md'), 'utf8'), 'work\n');
  assert.equal(world.git(result.worktree, 'status', '--porcelain'), '');
  assert.equal(runs(world), 1);
  assert.equal((await world.records()).length, 1);
});

test('an index lock that is not of the launch\'s making keeps the partial tree as it is', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, cutCheckout);
  const lock = join(world.git(worktreeOf(world), 'rev-parse', '--absolute-git-dir'), 'index.lock');
  writeFileSync(lock, '');
  const result = await answer();
  assert.equal(result.status, 'failed', JSON.stringify(result));
  assert.match(result.reason, /index\.lock is not of this launch's making; everything is kept/);
  assert.ok(existsSync(lock));
  assert.equal(readFileSync(join(worktreeOf(world), 'README.md'), 'utf8'), 'wo');
  assert.equal(runs(world), 0);
  await rm(lock);
  assert.equal((await answer()).status, 'unconfirmed');
});

test('a server killed before the pane leaves a launch that the next call opens once', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: world => world.update(state => { state.mise = 'hang'; }),
    reached: world => existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries.brief.md')),
    repair: world => world.update(state => { state.mise = 'trusted'; }),
  });
  assert.equal((await answer()).status, 'unconfirmed');
  assert.equal(runs(world), 1);
});

for (const mode of ['hang-before', 'hang-after']) {
  test(`a server killed while rex opened the pane (${mode}) keeps everything and opens no second one`, { skip }, async t => {
    const { world, answer } = await killAndContinue(t, {
      arrange: world => world.update(state => { state.behaviour.run = mode; }),
      reached: logged('run'),
      repair: world => world.update(state => { state.behaviour.run = undefined; }),
    });
    const panes = world.launched().length;
    for (let call = 0; call < 2; call++) {
      const result = await answer();
      assert.equal(result.status, 'unconfirmed');
      assert.match(result.reason, /pane may exist/);
      assert.ok(existsSync(result.worktree));
    }
    assert.equal(runs(world), 1);
    assert.equal(world.launched().length, panes);
    assert.equal(world.read().log.filter(args => args[1] === 'close').length, 0);
  });
}

test('a server killed while it waited is followed by one that finds the acceptance', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: () => {},
    reached: logged('capture'),
    options: { waitMs: 20_000 },
  });
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: world.launchIdOf(pane) });
  assert.equal((await answer()).status, 'started');
  assert.equal(runs(world), 1);
});

test('a server killed during the clean-up is finished by the next call', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: world => world.update(state => { state.behaviour = { screens: { claude: '  Usage limit reached' }, close: 'hang' }; }),
    reached: logged('block', 'close'),
    repair: world => world.update(state => { state.behaviour.close = undefined; }),
  });
  const result = await answer();
  assert.equal(result.status, 'unconfirmed');
  assert.equal(result.agent.host, 'codex');
  assert.equal(result.attempts.length, 1);
  assert.equal(world.launched().length, 1);
  assert.ok(!existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries')));
});

test('a branch whose making the record does not hold is kept, and the launch says why', { skip }, async t => {
  const stub = async (world, body) => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'), body);
  };
  const { world, answer } = await killAndContinue(t, {
    arrange: world => stub(world, `case " $* " in *" update-ref "*) '${world.realGit}' "$@"; : > '${marker(world)}'; sleep 30 ;; esac\nexec '${world.realGit}' "$@"`),
    reached: world => existsSync(marker(world)),
    repair: world => stub(world, `exec '${world.realGit}' "$@"`),
  });
  const result = await answer();
  assert.equal(result.status, 'failed', JSON.stringify(result));
  assert.match(result.reason, /no record of making it/);
  assert.deepEqual(world.branches(), ['fix/retries', 'main']);
  assert.ok(!existsSync(worktreeOf(world)));
});
