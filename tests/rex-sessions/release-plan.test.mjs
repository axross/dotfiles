import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Refusal } from '../../config/dot_agents/bin/rex-sessions/errors.mjs';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { createAsker } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { approve, deletionQuestion, planRelease } from '../../config/dot_agents/bin/rex-sessions/release-plan.mjs';
import { KEEP, REMOVE_ALL } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { skip } from './fixtures/harness.mjs';
import { launch, readRecord } from './fixtures/release.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

const REMOVE_WORKTREE = 'remove the worktree, keep the branch';

async function fixture(t, options) {
  const made = await launch(t, options);
  const { world, branch, folder } = made;
  const { env, home, stubs, realGit, repo } = world;
  const record = readRecord(world);
  if (record.child) record.kind = 'independent';
  writeFileSync(join(home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
  const git = createGit({ executable: realGit, env, emptyHooks: join(world.root, 'no-hooks') });
  const questions = [];
  const answers = [];
  const ask = createAsker({
    clientCapabilities: { elicitation: {} },
    request: async (method, question) => {
      questions.push(question);
      return answers.shift();
    },
  }, { host: 'claude' });
  const context = {
    caller: { host: 'claude', pane: made.childSession }, platform: process.platform, ask,
    tools: { git, env, home, find: async name => join(stubs, name) },
  };
  const pulls = (...list) => world.update(state => { state.pulls = list.map(pull => ({ branch, ...pull })); });
  const merged = { state: 'MERGED', head: made.head() };
  pulls(merged);
  const write = (name, text = 'draft') => writeFileSync(join(folder, name), text);
  const plan = previous => planRelease(context, record, 'self', { outcome: 'merged' }, previous);
  const question = decision => deletionQuestion(context, record, decision);
  return { ...made, context, record, questions, answers, pulls, merged, write, plan, question };
}

test('an unchanged dirty worktree keeps its approval, but a new or edited file needs another answer', { skip }, async t => {
  const { plan, question, write } = await fixture(t);
  write('draft.txt');
  const first = await plan();
  assert.equal(first.plan.row, 8);
  assert.ok(question(first).details.includes('file: draft.txt'));
  const approval = approve(first, REMOVE_ALL);
  assert.deepEqual((await plan(approval)).approval, approval);

  write('later.txt');
  const added = await plan(approval);
  assert.equal(added.approval, null);
  assert.deepEqual(question(added).details.filter(line => line.startsWith('file: ')), ['file: draft.txt', 'file: later.txt']);
  const renewed = approve(added, REMOVE_ALL);
  write('later.txt', 'different contents');
  assert.equal((await plan(renewed)).approval, null);
});

test('a changed pull request state invalidates approval even with the same head and losses', { skip }, async t => {
  const { plan, question, write, pulls, merged } = await fixture(t);
  write('draft.txt');
  const approval = approve(await plan(), REMOVE_ALL);
  pulls({ ...merged, state: 'CLOSED' });
  const next = await plan(approval);
  assert.equal(next.approval, null);
  assert.equal(next.plan.row, 4);
  assert.equal(next.plan.isPaneKept, true);
  assert.match(question(next).details.join('\n'), /closed without merging/);
});

test('a merge cannot widen an earlier choice to keep the branch without asking again', { skip }, async t => {
  const { plan, question, pulls, merged } = await fixture(t);
  pulls({ ...merged, state: 'CLOSED' });
  const first = await plan();
  assert.equal(first.plan.row, 4);
  const approval = approve(first, REMOVE_WORKTREE);
  pulls(merged);
  const next = await plan(approval);
  assert.equal(next.plan.row, 7);
  assert.equal(next.approval, null);
  assert.ok(next.plan.ask);
  assert.deepEqual(question(next).choices, [KEEP, REMOVE_ALL, REMOVE_WORKTREE]);
});

test('a changed pull request head invalidates approval even when both heads contain the same tip', { skip }, async t => {
  const { world, folder, plan, write, pulls, merged } = await fixture(t);
  world.git(folder, 'commit', '--allow-empty', '-m', 'later');
  const later = world.git(folder, 'rev-parse', 'HEAD');
  world.git(folder, 'reset', '--soft', merged.head);
  write('draft.txt');
  const approval = approve(await plan(), REMOVE_ALL);
  pulls({ ...merged, head: later });
  const next = await plan(approval);
  assert.equal(next.found.pull.head, later);
  assert.equal(next.plan.row, 8);
  assert.deepEqual(next.look.things.branch, []);
  assert.equal(next.approval, null);
});

test('a second pull request requires a human answer even after deletion was approved', { skip }, async t => {
  const { plan, questions, pulls, merged, write, hasFolder, hasBranch } = await fixture(t);
  write('draft.txt');
  const approval = approve(await plan(), REMOVE_ALL);
  pulls(merged, { ...merged, state: 'OPEN' });
  const next = await plan(approval);
  assert.equal(next.approval, null);
  assert.ok(next.plan.unanswered);
  assert.equal(questions.length, 1);
  assert.match(questions[0].message.replace(/\s+/g, ' '), /several pull requests share the branch/);
  assert.equal(questions[0].requestedSchema.properties.head.title, 'Head commit id');
  assert.throws(() => approve(next, REMOVE_ALL), Refusal);
  assert.ok(hasFolder() && hasBranch());
});

test('only the same ambiguity can reuse a human answer about the pull request', { skip }, async t => {
  const { world, plan, pulls, merged, answers, questions, write } = await fixture(t);
  write('draft.txt');
  pulls(merged, { ...merged, state: 'OPEN' });
  answers.push({ action: 'accept', content: { choice: 'merged', head: merged.head } });
  const first = await plan();
  assert.equal(first.plan.row, 8);
  const approval = approve(first, REMOVE_ALL);
  assert.deepEqual((await plan(approval)).approval, approval);
  assert.equal(questions.length, 1);

  world.update(state => { state.behaviour.gh = 'fail'; });
  const changed = await plan(approval);
  assert.equal(changed.approval, null);
  assert.ok(changed.plan.unanswered);
  assert.equal(questions.length, 2);
  assert.match(questions[1].message.replace(/\s+/g, ' '), /gh could not list the pull requests/);
});

test('a changed pull request on either remote invalidates an ambiguous answer', { skip }, async t => {
  for (const scenario of ['unrelated fork', 'failed lookup', 'malformed listing']) {
    await t.test(scenario, async tt => {
      const { world, plan, merged, answers, questions, write } = await fixture(tt);
      world.git(world.repo, 'remote', 'add', 'upstream', 'https://github.com/team/widgets.git');
      write('draft.txt');
      const listing = (state, login = 'acme') => JSON.stringify([
        { number: 1, state, headRefOid: merged.head, headRepositoryOwner: { login } },
      ]);
      const respond = async state => {
        const isFork = scenario === 'unrelated fork';
        const first = isFork ? listing('OPEN', 'outside') : listing(state);
        const second = isFork ? `echo '${listing(state)}'` : scenario === 'failed lookup' ? 'exit 1' : 'echo invalid';
        await world.script(join(world.stubs, 'gh'), `case "$4" in
          github.com/acme/widgets) echo '${first}' ;;
          github.com/team/widgets) ${second} ;;
          *) exit 2 ;;
        esac`);
      };
      await respond('MERGED');
      answers.push({ action: 'accept', content: { choice: 'merged', head: merged.head } });
      const approval = approve(await plan(), REMOVE_ALL);
      assert.ok((await plan(approval)).approval);
      await respond('OPEN');
      const next = await plan(approval);
      assert.equal(next.approval, null);
      assert.ok(next.plan.unanswered);
      assert.equal(questions.length, 2);
    });
  }
});

test('a changed head on one of several pull requests requires a new human answer', { skip }, async t => {
  const { world, plan, pulls, merged, answers, questions, write } = await fixture(t);
  write('draft.txt');
  const open = { ...merged, state: 'OPEN' };
  pulls(merged, open);
  answers.push({ action: 'accept', content: { choice: 'merged', head: merged.head } });
  const approval = approve(await plan(), REMOVE_ALL);

  world.git(world.repo, 'commit', '--allow-empty', '-m', 'later');
  const head = world.git(world.repo, 'rev-parse', 'HEAD');
  pulls(merged, { ...open, head });
  const changed = await plan(approval);
  assert.equal(questions.length, 2);
  assert.match(questions[1].message.replace(/\s+/g, ' '), /several pull requests share the branch/);
  assert.ok(changed.plan.unanswered);
  assert.equal(changed.approval, null);
});

test('a pull request state with a missing, empty or blank head cannot authorize removal', { skip }, async t => {
  const { plan, pulls, merged, answers, questions } = await fixture(t);
  pulls(merged, { ...merged, state: 'OPEN' });
  for (const content of [{ choice: 'merged' }, { choice: 'open', head: '' }, { choice: 'closed unmerged', head: '  ' }]) {
    answers.push({ action: 'accept', content });
    const decision = await plan();
    assert.ok(decision.plan.unanswered);
    assert.equal(decision.approval, null);
    assert.throws(() => approve(decision, REMOVE_ALL), Refusal);
  }
  assert.equal(questions.length, 3);
  answers.push({ action: 'accept', content: { choice: 'no pull request' } });
  assert.equal((await plan()).plan.row, 4);
});

test('a short hex branch name pointing at the local tip cannot stand in for the pull request head', { skip }, async t => {
  const { world, folder, plan, pulls, merged, answers, questions, question } = await fixture(t);
  world.git(folder, 'commit', '--allow-empty', '-m', 'local work');
  world.git(folder, 'branch', 'abcdef1', 'HEAD');
  const shortTip = world.git(folder, 'rev-parse', '--short', 'HEAD');
  pulls(merged, { ...merged, state: 'CLOSED' });
  for (const head of ['abcdef1', shortTip]) {
    answers.push({ action: 'accept', content: { choice: 'merged', head } });
    const incomplete = await plan();
    assert.ok(incomplete.plan.unanswered);
    assert.equal(incomplete.plan.isBranchRemoved, false);
    assert.equal(incomplete.options.size, 0);
  }

  answers.push({ action: 'accept', content: { choice: 'merged', head: merged.head } });
  const complete = await plan();
  assert.equal(questions.length, 3);
  assert.equal(complete.plan.row, 8);
  assert.equal(complete.found.pull.head, merged.head);
  const prompt = question(complete);
  assert.ok(prompt.details.includes('- 1 unmerged commit'));
  assert.ok(prompt.details.includes(`commit: ${shortTip} local work`));
});

test('a failed report warns that an open pull request stays open even when several share the branch', { skip }, async t => {
  const { world, record, context, parentSession, pulls, merged, questions, question } = await fixture(t);
  const { env, home, stubs, read } = world;
  context.caller = { host: 'claude', pane: parentSession };
  context.store = { root: world.stateRoot };
  context.identity = { env, home, platform: process.platform, ...processTableOf(read) };
  context.tools.rex = createRex({ executable: join(stubs, 'rex'), env, cwd: home });
  record.kind = 'child';
  record.outcome = 'failed';
  pulls(merged, { ...merged, state: 'OPEN' });
  const decision = await planRelease(context, record, 'parent', {});
  assert.equal(decision.plan.row, 2);
  assert.deepEqual(questions, []);
  const prompt = question(decision);
  assert.match(prompt.details.join('\n'), /the report is failed/);
  assert.match(prompt.details.join('\n'), /any open pull request stays open/);
});

test('an existing branch is named as staying and cannot be selected for deletion', { skip }, async t => {
  const { plan, question, write, branch } = await fixture(t, { existing: true });
  write('draft.txt');
  const decision = await plan();
  const prompt = question(decision);
  assert.deepEqual(prompt.choices, [KEEP, REMOVE_WORKTREE]);
  assert.ok(prompt.details.includes(`Branch (stays): ${branch}, pull request merged`));
  assert.throws(() => approve(decision, REMOVE_ALL), Refusal);
  const approval = approve(decision, REMOVE_WORKTREE);
  assert.deepEqual(approval.removes, { isTreeRemoved: true, isBranchRemoved: false });
  assert.deepEqual((await plan(approval)).approval, approval);
});

test('an unrecorded pane blocks even a clean starter release until its absence is confirmed', { skip }, async t => {
  const { context, record, parentSession, hasFolder, hasBranch } = await fixture(t, { accepted: false });
  context.caller = { host: 'claude', pane: parentSession };
  record.pane = null;
  const inspect = () => planRelease(context, record, 'starter', {});
  for (const stage of ['creating', 'pane_unknown']) {
    record.stage = stage;
    record.release = {};
    await assert.rejects(inspect(), error => {
      assert.ok(error instanceof Refusal);
      assert.match(error.message, /a pane may exist that the record does not name/);
      return true;
    });
    assert.ok(hasFolder() && hasBranch());
    record.release.pane_gone = true;
    const decision = await inspect();
    assert.equal(decision.look.pane.state, 'none');
    assert.equal(decision.look.isClean, true);
    assert.equal(decision.plan.isTreeRemoved, true);
    assert.equal(decision.plan.isBranchRemoved, true);
  }
});

test('a missing pane does not release a running unaccepted launch, even on retry', { skip }, async t => {
  const { context, record, world, parentSession } = await fixture(t, { accepted: false });
  context.caller = { host: 'claude', pane: parentSession };
  context.tools.rex = { locate: async () => null, blockIds: async () => new Set([parentSession.blockId]) };
  context.identity = processTableOf(world.read);
  const inspect = () => planRelease(context, record, 'starter', {});
  for (let attempt = 0; attempt < 2; attempt++) {
    const decision = await inspect();
    assert.equal(decision.look.pane.state, 'gone');
    assert.match(decision.look.keptTreeReason, /has not ended yet/);
    assert.equal(decision.plan.isTreeRemoved, false);
    assert.equal(decision.options.size, 0);
    assert.throws(() => approve(decision, REMOVE_ALL), Refusal);
  }
  world.update(state => { state.processes = state.processes.filter(entry => entry.pid !== record.pane.child_pid); });
  assert.equal((await inspect()).look.keptTreeReason, null);
});

test('caller choices can preserve more, but widening removal requires a question', { skip }, async t => {
  const { context, record, merged, pulls } = await fixture(t);
  const decide = action => planRelease(context, record, 'self', { outcome: 'merged', ...action });
  const kept = await decide({ resources: 'keep_all' });
  assert.deepEqual([kept.plan.isTreeRemoved, kept.plan.isBranchRemoved, kept.options.size], [false, false, 0]);
  const branch = await decide({ resources: 'keep_branch' });
  assert.deepEqual([branch.plan.isTreeRemoved, branch.plan.isBranchRemoved], [true, false]);
  assert.equal(branch.options.has(REMOVE_ALL), false);

  const built = await decide({ builds_on: true });
  assert.deepEqual([built.plan.row, built.plan.isTreeRemoved, built.plan.isBranchRemoved], [1, false, false]);
  const beyond = await decide({ builds_on: true, resources: 'remove_worktree' });
  assert.match(beyond.plan.ask, /more to be removed/);
  assert.deepEqual([...beyond.options.keys()], [REMOVE_WORKTREE]);

  pulls({ ...merged, state: 'CLOSED' });
  const all = await decide({ outcome: 'closed', resources: 'remove_all' });
  assert.match(all.plan.ask, /closed without merging/);
  assert.equal(all.approval, null);
  assert.equal(all.options.has(REMOVE_ALL), true);
});

test('a directory question names its file and a second file invalidates the choice', { skip }, async t => {
  const { folder, world } = await launch(t, { type: 'directory' });
  const record = readRecord(world);
  record.kind = 'independent';
  const context = { caller: { host: 'claude' }, tools: {}, platform: process.platform };
  const plan = previous => planRelease(context, record, 'self', { outcome: 'done' }, previous);
  writeFileSync(join(folder, 'draft.txt'), 'draft');
  const first = await plan();
  const prompt = deletionQuestion(context, record, first);
  assert.deepEqual(prompt.choices, [KEEP, REMOVE_ALL]);
  assert.ok(prompt.details.includes('file: draft.txt'));
  const approval = approve(first, REMOVE_ALL);
  writeFileSync(join(folder, 'later.txt'), 'later');
  assert.equal((await plan(approval)).approval, null);
});
