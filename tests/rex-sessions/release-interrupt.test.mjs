// a release that is stopped, cancelled or raced: every step is left for a later call to see and finish.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { LAUNCH, accept, commit, launch, pulls, readRecord, release } from './fixtures/release.mjs';

const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];

// a launch on GitHub whose pull request is merged at the branch's tip, so that a release removes everything.
async function merged(t, options) {
  const made = await launch(t, { outcome: 'merged', ...options });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  return made;
}

// a git that stops at the command that matches, as a server that is killed there would.
async function hangGit(made, pattern) {
  const { world } = made;
  const marker = join(world.root, 'reached');
  const plain = async body => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'), body);
  };
  await plain(`case " $* " in *" ${pattern} "*) : > '${marker}'; sleep 30 ;; esac\nexec '${world.realGit}' "$@"`);
  return { reached: () => existsSync(marker), repair: () => plain(`exec '${world.realGit}' "$@"`) };
}

async function killAt(made, { reached, repair, arrange }) {
  await arrange?.();
  const server = made.world.spawnServer(made.parentSession);
  server.call('release_session', { action: { type: 'release', target: LAUNCH } });
  await made.world.until(reached, 'the step');
  await server.kill();
  await repair?.();
}

const finishes = async made => {
  const parent = made.connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(parent.questions, []);
  assert.deepEqual([...everything(made), existsSync(made.brief), made.records().length], [false, false, false, false, 0]);
  return answer;
};

for (const [name, pattern] of [
  ['before the worktree is removed', 'worktree remove'],
  ['between the worktree and the branch', 'update-ref -d'],
  ['between the branch and the brief', '--remove-section'],
]) {
  test(`a server killed ${name} is followed by one that finishes`, { skip }, async t => {
    const made = await merged(t);
    const git = await hangGit(made, pattern);
    await killAt(made, git);
    assert.equal(made.paneOpen(), false);
    assert.equal(readRecord(made.world).release.acted, true);
    await finishes(made);
  });
}

test('a server killed while it closes the pane or reads the state is followed by one that finishes', { skip }, async t => {
  // what the record says of the release as the server dies: nothing yet, or that the pane is being closed.
  for (const [name, behaviour, reached, left] of [
    ['gh', 'gh', made => () => existsSync(`${join(made.world.root, 'world.json')}.gh`), undefined],
    ['close', 'close', made => () => made.world.read().log.some(args => args[1] === 'close'), ['closing', 'running']],
  ]) {
    await t.test(name, async tt => {
      const made = await merged(tt);
      await killAt(made, {
        arrange: () => made.world.update(state => { state.behaviour[behaviour] = 'hang'; }),
        reached: reached(made),
        repair: () => made.world.update(state => { delete state.behaviour[behaviour]; }),
      });
      assert.deepEqual([...everything(made), readRecord(made.world).release && Object.keys(readRecord(made.world).release).sort()], [true, true, true, left]);
      await finishes(made);
    });
  }
});

test('a cancelled call starts no further step, and says what is left to a repeat', { skip }, async t => {
  const made = await merged(t);
  commit(made.world, made.folder, 'later.txt');
  let parent;
  parent = made.connectParent({ answer: () => {
    parent.input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2 } })}\n`);
    return accept('remove everything named');
  } });
  release(parent);
  await made.world.until(() => parent.questions.length, 'the question');
  await new Promise(resolve => setTimeout(resolve, 300));
  assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  assert.equal(readRecord(made.world).release, undefined);
});
