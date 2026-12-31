import assert from 'node:assert/strict';
import { appendFileSync, renameSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Refusal } from '../../config/dot_agents/bin/rex-sessions/errors.mjs';
import { approve, planRelease } from '../../config/dot_agents/bin/rex-sessions/release-plan.mjs';
import { KEEP, REMOVE_ALL } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { skip } from './fixtures/harness.mjs';
import { plannerFixture } from './fixtures/planner.mjs';

async function fixture(t, options) {
  const made = await plannerFixture(t, { ...options, parent: true });
  const { context, record } = made;
  if (record.child) record.outcome = 'merged';
  const role = record.child ? 'parent' : 'starter';
  const plan = previous => planRelease(context, record, role, {}, previous);
  return { ...made, plan };
}

function assertKept(decision, reason) {
  const { look, plan, options } = decision;
  assert.match(look.keptTreeReason, reason);
  assert.equal(plan.isTreeRemoved, false);
  assert.equal(plan.isBranchRemoved, false);
  assert.equal(options.size, 0);
  assert.throws(() => approve(decision, REMOVE_ALL), Refusal);
}

test('a moved worktree keeps the branch even when the original path is gone', { skip }, async t => {
  const { world, folder, plan } = await fixture(t);
  const moved = join(world.root, 'relocated');
  world.git(world.repo, 'worktree', 'move', folder, moved);
  const decision = await plan();
  assert.equal(decision.plan.row, 7);
  assertKept(decision, /moved to .*relocated/);
});

test('a redirected worktree path offers no removal', { skip }, async t => {
  const { world, folder, plan } = await fixture(t);
  const other = join(world.root, 'other');
  renameSync(folder, other);
  symlinkSync(other, folder);
  assertKept(await plan(), /folder no longer leads where it did/);
});

test('a clean worktree on another branch blocks both removals', { skip }, async t => {
  const { world, folder, plan } = await fixture(t);
  world.git(folder, 'switch', '-c', 'other');
  const decision = await plan();
  assert.equal(decision.plan.row, 7);
  assertKept(decision, /on the branch other/);
});

test('a checkout that falls back to the enclosing repository offers no removal', { skip }, async t => {
  const { folder, plan } = await fixture(t);
  unlinkSync(join(folder, '.git'));
  assertKept(await plan(), /cannot be read as a worktree of its own/);
});

test('an ignored nested worktree blocks removal even when the outer worktree is clean', { skip }, async t => {
  const { world, folder, plan } = await fixture(t);
  appendFileSync(join(world.repo, '.git', 'info', 'exclude'), '\n/nested/\n');
  world.git(world.repo, 'worktree', 'add', '--quiet', '-b', 'other', join(folder, 'nested'));
  const decision = await plan();
  assert.equal(decision.plan.row, 7);
  assertKept(decision, /another worktree lies inside it .*nested/);
});

test('a child pane moved to another window blocks removal while still present', { skip }, async t => {
  const { world, childSession, plan } = await fixture(t);
  world.update(state => {
    const pane = state.blocks.find(block => block.block_id === childSession.blockId);
    pane.window_id = 'window-2';
    state.windows.push({ session_id: pane.session_id, window_id: pane.window_id, label: 'Other' });
  });
  const decision = await plan();
  assert.equal(decision.look.pane.state, 'ours');
  assertKept(decision, /pane was moved/);
});

test('a different conversation in the recorded pane blocks removal', { skip }, async t => {
  const { world, childSession, parentSession, plan } = await fixture(t);
  const file = join(world.home, '.claude', 'sessions', `${childSession.hostPid}.json`);
  writeFileSync(file, JSON.stringify({ sessionId: parentSession.conversation, cwd: childSession.cwd, status: 'idle' }));
  const decision = await plan();
  assert.equal(decision.look.pane.state, 'foreign');
  assertKept(decision, /pane does not provably run what the launch started/);
});

test('the same conversation open elsewhere blocks removal even in its original pane', { skip }, async t => {
  const { world, childSession, plan } = await fixture(t);
  world.addSession({ conversation: childSession.conversation });
  const decision = await plan();
  assert.equal(decision.look.pane.state, 'ours');
  assertKept(decision, /conversation is open elsewhere/);
});

test('the deletion question names the live process of an unaccepted launch', { skip }, async t => {
  const { plan, question, record } = await fixture(t, { accepted: false });
  assert.equal(record.outcome, null);
  const decision = await plan();
  assert.ok(question(decision).details.includes('- the session still runs in its pane, and closing it ends it'));
  assert.equal(question(decision).safe, KEEP);
  assert.ok(question(decision).choices.includes(KEEP));
  assert.throws(() => approve(decision, KEEP), Refusal);
  const approval = approve(decision, REMOVE_ALL);
  assert.deepEqual((await plan(approval)).approval, approval);
});

test('a new background command invalidates approval and is named in the next question', { skip }, async t => {
  const { world, childSession, record, plan, question } = await fixture(t);
  record.outcome = 'closed';
  const first = await plan();
  assert.equal(first.plan.row, 5);
  const approval = approve(first, REMOVE_ALL);
  assert.deepEqual((await plan(approval)).approval, approval);

  const file = join(world.home, '.claude', 'sessions', `${childSession.hostPid}.json`);
  writeFileSync(file, JSON.stringify({ sessionId: childSession.conversation, cwd: childSession.cwd, status: 'shell' }));
  const next = await plan(approval);
  assert.equal(next.approval, null);
  assert.ok(question(next).details.includes('- a background command runs in the session, and closing its pane ends it'));
  const renewed = approve(next, REMOVE_ALL);
  assert.deepEqual((await plan(renewed)).approval, renewed);
});
