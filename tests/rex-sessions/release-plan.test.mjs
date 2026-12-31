import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { Refusal } from '../../config/dot_agents/bin/rex-sessions/errors.mjs';
import { createGit } from '../../config/dot_agents/bin/rex-sessions/git.mjs';
import { createAsker } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { assertReleaseReady, claimStart, withReleaseGuard } from '../../config/dot_agents/bin/rex-sessions/release-guard.mjs';
import { approve, deletionQuestion, planRelease } from '../../config/dot_agents/bin/rex-sessions/release-plan.mjs';
import { KEEP, REMOVE_ALL, REMOVE_WORKTREE } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { createRex } from '../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { newRequest, skip } from './fixtures/harness.mjs';
import { NEXT, report } from './fixtures/messages.mjs';
import { LAUNCH, launch, readRecord } from './fixtures/release.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

async function fixture(t, options) {
  const made = await launch(t, options);
  const { world, branch, folder } = made;
  const { env, home, stubs, realGit, repo } = world;
  const record = readRecord(world);
  if (record.child && !options?.parent) record.kind = 'independent';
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
  const pane = options?.parent || !record.child ? made.parentSession : made.childSession;
  const context = {
    caller: { host: 'claude', pane }, platform: process.platform, ask,
    store: { root: world.stateRoot },
    identity: { env, home, platform: process.platform, ...processTableOf(world.read) },
    tools: { git, env, home, rex: createRex({ executable: join(stubs, 'rex'), env, cwd: home }), find: async name => join(stubs, name) },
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

test('a changed final report invalidates approval even with the same closed pull request', { skip }, async t => {
  const { context, record, pulls, merged, question } = await fixture(t, { parent: true });
  pulls({ ...merged, state: 'CLOSED' });
  const plan = (outcome, previous) => planRelease(context, { ...record, outcome }, 'parent', {}, previous);
  const first = await plan('done');
  assert.equal(first.plan.row, 8);
  const approval = approve(first, REMOVE_ALL);
  assert.equal((await plan('done', approval)).approval, approval);
  const next = await plan('merged', approval);
  assert.equal(next.plan.row, 4);
  assert.equal(next.approval, null);
  assert.equal(next.plan.isPaneKept, true);
  assert.match(question(next).details.join('\n'), /report is merged/);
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
  const { record, context, pulls, merged, questions, question } = await fixture(t, { parent: true });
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
  const { context, record, hasFolder, hasBranch } = await fixture(t, { accepted: false });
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

test('a moved pane keeps the merged worktree after the pane and program are gone', { skip }, async t => {
  const { context, record, world, childSession, parentSession } = await fixture(t, { parent: true });
  record.outcome = 'merged';
  record.pane.moved = true;
  world.close(childSession);
  context.tools.rex = { locate: async () => null, blockIds: async () => new Set([parentSession.blockId]) };
  const { look, plan, options } = await planRelease(context, record, 'parent', {});
  assert.deepEqual([look.pane.state, plan.row], ['gone', 7]);
  assert.match(look.keptTreeReason, /moved/);
  assert.deepEqual([plan.isTreeRemoved, plan.isBranchRemoved, options.size], [false, false, 0]);
});

test('a missing pane does not release a running unaccepted launch, even on retry', { skip }, async t => {
  const { context, record, world, parentSession } = await fixture(t, { accepted: false });
  context.tools.rex = { locate: async () => null, blockIds: async () => new Set([parentSession.blockId]) };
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

// use the same record and locks as the server, with a stand-in for the final effects.
const request = newRequest({ request_key: 'next', workspace: { type: 'directory' } });

async function setup(t, options) {
  const made = await launch(t, options);
  const { world, childSession } = made;
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const identity = { ...processTableOf(world.read), env: world.env, home: world.home, platform: process.platform };
  const caller = { ...childSession, conversations: [childSession.conversation] };
  const context = { store, identity, caller };
  const record = readRecord(world);
  const guard = (role, effect) => store.withLock(`drive:${LAUNCH}`, () => withReleaseGuard(context, record, role, effect));
  return { ...made, store, record, context, guard };
}

async function refusedBeforeEffect(made, role, reason) {
  const effect = () => assert.fail('the effect ran');
  await assert.rejects(made.guard(role, effect), error => error instanceof Refusal && reason.test(error.message));
  assert.equal(readRecord(made.world).release?.closing, undefined);
  assert.equal(made.hasFolder(), true);
}

test('a changed outcome invalidates a decision, even after the pane is gone', { skip }, async t => {
  const made = await setup(t);
  const child = made.connectChild();
  await child.call('send_message', report('merged'));
  Object.assign(made.record, readRecord(made.world));
  assert.equal(made.record.outcome, 'merged');
  await child.call('send_message', report('closed'));
  made.world.close(made.childSession);
  await made.store.update(LAUNCH, current => { current.pane = null; });
  await refusedBeforeEffect(made, 'parent', /final report meanwhile/);
  assert.equal(readRecord(made.world).outcome, 'closed');
});

test('a report cannot replace the decision during closure or after removal starts', { skip }, async t => {
  const made = await setup(t);
  const child = made.connectChild();
  const send = () => child.call('send_message', report('closed'));
  await made.guard('parent', async () => {
    assert.match((await send()).reason, /being released/);
    assert.equal(readRecord(made.world).outcome, null);
    await made.store.update(LAUNCH, current => { current.release.acted = true; });
  });
  assert.match((await send()).reason, /was released/);
  assert.equal(readRecord(made.world).outcome, null);
  assert.deepEqual(made.world.messages(), []);
});

test('a closing flag left by a dead server does not block the final report', { skip }, async t => {
  const made = await setup(t);
  await made.store.update(LAUNCH, current => { current.release = { closing: true }; });
  const child = made.connectChild();
  const message = report('merged');
  await child.call('send_message', message);
  const record = readRecord(made.world);
  assert.deepEqual([record.outcome, record.summary], ['merged', message.message.text]);
});

test('an acceptance while the starter is deciding stops the effect', { skip }, async t => {
  const made = await setup(t, { accepted: false });
  assert.equal((await made.connectChild().call('accept_assignment', { launch_id: LAUNCH })).launch_id, LAUNCH);
  await refusedBeforeEffect(made, 'starter', /assignment changed/);
});

test('an unreadable record or a parent that reopens blocks self-release', { skip }, async t => {
  const made = await setup(t);
  made.world.close(made.parentSession);
  await assertReleaseReady(made.context, made.record, 'self');
  made.world.addSession({ conversation: made.parentSession.conversation });
  await refusedBeforeEffect(made, 'self', /parent session is open/);
  const id = 'launch-0000000000000002';
  const file = join(made.world.stateRoot, 'records', `${id}.json`);
  for (const content of ['{', JSON.stringify({ version: 1, launch_id: id, parent: {} })]) {
    writeFileSync(file, content);
    await refusedBeforeEffect(made, 'self', /unreadable/);
  }
});

test('a child with an array in its parent conversation blocks release', { skip }, async t => {
  const made = await setup(t);
  const started = await made.connectChild().call('start_session', request);
  await made.store.update(started.launch_id, current => {
    current.parent.conversation = [current.parent.conversation];
  });
  await refusedBeforeEffect(made, 'parent', /unreadable/);
});

test('a start during the question blocks release even before it has a folder', { skip }, async t => {
  const made = await setup(t);
  await assertReleaseReady(made.context, made.record, 'parent');
  const started = await made.connectChild().call('start_session', request);
  assert.equal(started.status, 'needs_human', JSON.stringify(started));
  assert.equal((await made.store.read(started.launch_id)).place, null);
  await refusedBeforeEffect(made, 'parent', new RegExp(`release them first: ${started.launch_id}`));
});

test('registration and a live drive each block the effect', { skip }, async t => {
  const made = await setup(t);
  const id = 'launch-0000000000000002';
  const { unlock } = await claimStart(made.context, async () => {
    await refusedBeforeEffect(made, 'parent', /starting a launch/);
    await made.store.write({ ...made.record, launch_id: id, parent: made.record.child, child: null, pane: null, place: null, stage: 'failed' });
    return id;
  });
  try { await refusedBeforeEffect(made, 'parent', /release them first/); }
  finally { await unlock(); }
  assert.equal(await made.guard('parent', () => 'ready'), 'ready');
});

test('a release excludes new starts and continuations across a clear, even when the effect fails', { skip }, async t => {
  const made = await setup(t);
  const { world, store, record } = made;
  const id = 'launch-0000000000000002';
  await store.write({ ...record, launch_id: id, parent: record.child, child: null, pane: null, place: null, stage: 'failed' });
  const child = world.connect(world.become(made.childSession, NEXT, { isCleared: true }));
  const change = async () => {
    for (const args of [request, { request: { action: 'continue', launch_id: id } }]) {
      assert.match((await child.call('start_session', args)).reason, /session is being released/);
    }
    assert.equal((await store.list()).length, 2);
    throw new Refusal('the effect stopped');
  };
  await assert.rejects(made.guard('parent', change), /effect stopped/);
  assert.equal(readRecord(world).release.closing, undefined);
  assert.equal((await child.call('start_session', request)).status, 'needs_human');
});

test('two starts can both wait for the human without holding each other back', { skip }, async t => {
  const made = await setup(t);
  const pending = Promise.withResolvers();
  const options = { answer: () => pending.promise, questionTimeoutMs: 20_000 };
  const first = made.connectChild(options);
  const second = made.connectChild(options);
  const starts = Promise.all([
    first.call('start_session', request),
    second.call('start_session', newRequest({ request_key: 'other', workspace: { type: 'directory' } })),
  ]);
  try {
    await made.world.until(() => first.questions.length && second.questions.length, 'both start questions');
  } finally {
    pending.resolve({ action: 'decline' });
  }
  const answers = await starts;
  assert.deepEqual(answers.map(answer => answer.status), ['needs_human', 'needs_human']);
  assert.notEqual(answers[0].launch_id, answers[1].launch_id);
  assert.deepEqual([first.questions.length, second.questions.length], [1, 1]);
});

test('a release can forget the record under the guard', { skip }, async t => {
  const made = await setup(t);
  const { store, record } = made;
  await made.guard('parent', () => store.forget(record));
  assert.equal(await store.read(LAUNCH), null);
  assert.equal(await store.releasedSession(made.context.caller), LAUNCH);
});

test('a refused release retry preserves the closing flag from an interrupted release', { skip }, async t => {
  const made = await setup(t);
  await made.store.update(LAUNCH, current => { current.release = { closing: true }; });
  await made.connectChild().call('start_session', request);
  await assert.rejects(made.guard('parent', () => assert.fail('the effect ran')), /release them first/);
  assert.equal(readRecord(made.world).release.closing, true);
});
