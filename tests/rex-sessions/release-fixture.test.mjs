import assert from 'node:assert/strict';
import { join } from 'node:path';
import test from 'node:test';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { observePane } from '../../config/dot_agents/bin/rex-sessions/occupant.mjs';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { ownedCheckout, ownsBranch, ownsDirectory, registration } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { skip } from './fixtures/harness.mjs';
import { LAUNCH, launch, readRecord } from './fixtures/release.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

test('the release fixture owns its checkout but only a branch the launch created', { skip }, async t => {
  for (const existing of [false, true]) {
    const { world } = await launch(t, { existing, github: false });
    const { place } = readRecord(world);
    const git = createGit({ executable: world.realGit, env: world.env, emptyHooks: join(world.root, 'no-hooks') });
    const repository = await git.open(world.repo);
    const tree = await registration(repository, place, process.platform);
    const checkout = await ownedCheckout(git, place, LAUNCH, process.platform, tree);
    assert.equal(await ownsBranch(checkout, place, LAUNCH), !existing);
    assert.equal(await ownsBranch(checkout, place, 'launch-0000000000000002'), false);
  }
});

test('the release fixture records the private directory identity', { skip }, async t => {
  const { world } = await launch(t, { type: 'directory', github: false });
  const { place } = readRecord(world);
  assert.equal(await ownsDirectory(place), true);
  assert.equal(await ownsDirectory({ ...place, inode: '0' }), false);
});

for (const host of ['claude', 'codex']) {
  test(`the release fixture identifies the ${host} pane before and after acceptance`, { skip }, async t => {
    const { world, parentSession, childSession, connectChild } = await launch(t, { host, accepted: false, github: false });
    const { env, home, stubs, read } = world;
    const context = {
      store: { root: world.stateRoot },
      caller: { pane: parentSession },
      identity: { env, home, platform: process.platform, ...processTableOf(read) },
      tools: { rex: createRex({ executable: join(stubs, 'rex'), env, cwd: home }) },
    };
    const record = readRecord(world);
    assert.equal(record.child, null);
    assert.equal((await observePane(context, record)).state, 'ours');
    const assignment = await connectChild().call('accept_assignment', { launch_id: LAUNCH });
    assert.equal(assignment.launch_id, LAUNCH);
    const accepted = readRecord(world);
    assert.equal(accepted.child.conversation, childSession.conversation);
    const seen = await observePane(context, accepted);
    assert.equal(seen.state, 'ours');
    assert.equal(seen.isBusy, false);
  });
}
