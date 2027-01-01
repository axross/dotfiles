import assert from 'node:assert/strict';
import { existsSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { REPORTED_SINCE } from '../../config/dot_agents/bin/rex-sessions/release-guard.mjs';
import { KEEP } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { choose, continuing, quoted, skip, YES } from './fixtures/harness.mjs';
import { ALL, answering, aroundGit, CHOSEN, commit, everything, launch, LAUNCH, merged, readRecord, recordFile, release, sessionFile, UNANSWERED, why, writeRecord } from './fixtures/release.mjs';

const atClose = (made, hook) => made.world.update(state => { state.behaviour.at = { 'block close': hook }; });

describe('release guards', { concurrency: 4 }, () => {
  test('keeping new losses at the last look leaves a ready launch resumable', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    made.endChild();
    const file = recordFile(made.world);
    writeRecord(made.world, record => { record.stage = 'ready'; record.pane = null; });
    await aroundGit(made.world, 'status', {
      before: `if grep -q '"closing":true' ${quoted(file)}; then echo late > ${quoted(join(made.folder, 'late.txt'))}; fi`,
    });
    const parent = made.connectParent({ answer: answering(KEEP) });
    const answer = await release(parent, { outcome: 'merged' });
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.match(parent.questions.at(-1).message, /late\.txt/);
    assert.ok(!readRecord(made.world).release?.acted);
    assert.equal(readFileSync(join(made.folder, 'late.txt'), 'utf8'), 'late\n');
    const resumed = await parent.call('start_session', continuing(LAUNCH));
    assert.equal(resumed.status, 'unconfirmed', JSON.stringify(resumed));
    const panes = made.world.launched();
    assert.equal(panes.length, 1);
    assert.equal(made.world.launchIdOf(panes[0]), LAUNCH);
    assert.equal(readRecord(made.world).pane.block, panes[0].block_id);
  });

  test('what is written as the pane closes is not lost: the human is asked about it', { skip }, async t => {
    const made = await merged(t);
    atClose(made, { run: `echo late > ${quoted(join(made.folder, 'late.txt'))}` });
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /file: late\.txt/);
    assert.deepEqual(everything(made), [false, true, true]);
    assert.equal(readFileSync(join(made.folder, 'late.txt'), 'utf8'), 'late\n');
  });

  test('a branch that moved as the pane closed is judged again where it is by then', { skip }, async t => {
    const made = await merged(t);
    const tip = join(made.world.root, 'tip');
    const git = `${quoted(made.world.realGit)} -C ${quoted(made.folder)}`;
    atClose(made, { run: `${git} reset --quiet --hard HEAD~1 && ${git} rev-parse HEAD > ${quoted(tip)}` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'released', JSON.stringify(answer));
    assert.equal(readFileSync(tip, 'utf8').trim(), made.base);
    assert.deepEqual(everything(made), [false, false, false]);
  });

  test('a missing session file during pull request lookup prevents pane closure', { skip }, async t => {
    const made = await merged(t);
    const childSessionFile = sessionFile(made.world, made.childSession.hostPid);
    made.world.update(state => { state.behaviour.atGh = `rm -f ${quoted(childSessionFile)}`; });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, /a running Claude Code session cannot be identified/);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
    made.world.update(state => { delete state.behaviour.atGh; });
    writeFileSync(childSessionFile, JSON.stringify({ sessionId: made.childSession.conversation, cwd: made.folder, status: 'idle' }));
    const retry = await release(made.connectParent());
    assert.equal(retry.status, 'released', JSON.stringify(retry));
    assert.deepEqual(everything(made), [false, false, false]);
  });

  test('a pane that switches conversations during pull request lookup stays open', { skip }, async t => {
    const made = await merged(t);
    const file = sessionFile(made.world, made.childSession.hostPid);
    const other = JSON.stringify({ sessionId: '44444444-4444-4444-8444-444444444444', cwd: made.folder, status: 'idle' });
    made.world.update(state => { state.behaviour.atGh = `printf %s ${quoted(other)} > ${quoted(file)}`; });
    const answer = await release(made.connectParent());
    assert.equal(readFileSync(file, 'utf8'), other);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.reason, /does not provably run/);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('an acceptance discovered after the child exits stops pane closure', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    made.world.exit(made.childSession.blockId);
    const accepted = join(made.world.root, 'accepted.json');
    const { host, conversation } = made.childSession;
    const child = { host, conversation, accepted_at: Date.now() };
    writeFileSync(accepted, JSON.stringify({ ...readRecord(made.world), stage: 'accepted', child }));
    await aroundGit(made.world, 'worktree list', { before: `cp ${quoted(accepted)} ${quoted(recordFile(made.world))}` });
    const answer = await release(made.connectParent());
    assert.match(answer.reason, /accepted this launch meanwhile/, JSON.stringify(answer));
    assert.deepEqual(readRecord(made.world).child, child);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a conversation that opens elsewhere as its pane closes keeps the worktree', { skip }, async t => {
    const made = await merged(t);
    const pid = 5000;
    const session = JSON.stringify({ sessionId: made.childSession.conversation });
    atClose(made, {
      processes: [{ pid, ppid: 1, name: 'claude' }],
      run: `printf %s ${quoted(session)} > ${quoted(sessionFile(made.world, pid))}`,
    });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /open elsewhere/);
    assert.deepEqual(everything(made), [false, true, true]);
    assert.equal(readFileSync(join(made.folder, 'feature.txt'), 'utf8'), 'work\n');
  });

  for (const [when, command, phase, reason] of [
    ['during worktree removal', 'worktree remove', 'after', /release decision changed/],
    ['at branch deletion', 'update-ref --no-deref -d', 'before', /it moved, or a checkout/],
  ]) {
    test(`a branch that moves ${when} is not deleted`, { skip }, async t => {
      const made = await merged(t);
      const moved = made.world.git(made.world.repo, 'commit-tree', '-p', made.head(), '-m', 'more', `${made.head()}^{tree}`);
      const ref = `refs/heads/${made.branch}`;
      await aroundGit(made.world, command, {
        [phase]: `${quoted(made.world.realGit)} -C ${quoted(made.world.repo)} update-ref ${quoted(ref)} ${quoted(moved)}`,
      });
      const answer = await release(made.connectParent());
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      assert.deepEqual(everything(made), [false, false, true]);
      assert.match(answer.kept[0].reason, reason, JSON.stringify(answer));
      assert.equal(made.head(), moved);
      assert.equal(made.world.git(made.world.repo, 'show', `${moved}:feature.txt`), 'work');
    });
  }

  test('a folder that becomes a link just before its removal is left, and so is where it leads', { skip }, async t => {
    const made = await merged(t, { kind: 'independent' });
    const other = join(made.world.root, 'elsewhere');
    const mark = join(made.world.root, 'swapped');
    await aroundGit(made.world, 'config --list', {
      before: `if grep -q '"acted":true' ${quoted(recordFile(made.world))} && [ ! -e ${quoted(mark)} ]; then
        mv ${quoted(made.folder)} ${quoted(other)} && ln -s ${quoted(other)} ${quoted(made.folder)} && : > ${quoted(mark)}
      fi`,
    });
    const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /no longer leads where it did/, JSON.stringify(answer));
    assert.equal(readFileSync(join(other, 'feature.txt'), 'utf8'), 'work\n');
    assert.equal(readlinkSync(made.folder), other);
    assert.equal(made.hasBranch(), true);
    assert.equal(existsSync(mark), true);
  });

  test('a pane that runs the conversation in another process than the launch started is left', { skip }, async t => {
    const made = await merged(t);
    const pid = 7000;
    made.world.update(state => {
      const block = state.blocks.find(entry => entry.block_id === made.childSession.blockId);
      state.processes = state.processes.filter(entry => entry.pid !== block.child.pid);
      state.processes.push({ pid, ppid: 1, name: 'claude' });
      block.child = { pid, name: 'claude' };
      block.foreground.pid = pid;
      block.title.owner.pid = pid;
    });
    writeFileSync(sessionFile(made.world, pid), JSON.stringify({ sessionId: made.childSession.conversation, cwd: made.folder, status: 'idle' }));
    const answer = await release(made.connectParent());
    assert.match(answer.reason, /does not provably run/, JSON.stringify(answer));
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a call cancelled while the worktree goes leaves the branch', { skip }, async t => {
    const made = await merged(t);
    const { world } = made;
    const removed = join(world.root, 'removed');
    const resume = join(world.root, 'resume');
    await aroundGit(world, 'worktree remove', {
      after: `: > ${quoted(removed)} || exit 1
        while [ ! -e ${quoted(resume)} ]; do
          [ -d ${quoted(world.root)} ] && sleep 0.01 || exit 1
        done`,
    });
    const parent = made.connectParent();
    const head = made.head();
    void release(parent);
    try {
      await world.until(() => existsSync(removed), 'worktree removal');
      assert.equal(made.hasFolder(), false);
      await parent.cancel();
    } finally {
      writeFileSync(resume, '');
      const store = createStore({ root: world.stateRoot });
      await store.withLock(`drive:${LAUNCH}`, async () => {
        assert.ok(!(await store.read(LAUNCH)).release.closing);
      });
    }
    assert.deepEqual(everything(made), [false, false, true]);
    assert.equal(made.head(), head);
    assert.deepEqual(readRecord(world).place.made, { folder: false, brief: true, branch: true });
  });

  test('a new launch by the child during the question stops release before the pane closes', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    const id = 'launch-00000000000000aa';
    const parent = made.connectParent({ answer: () => {
      const { host, conversation, blockId } = made.childSession;
      const { session, window } = readRecord(made.world).pane;
      const record = {
        version: 1, launch_id: id, request_key: 'key-2', request_hash: 'y', created_at: Date.now(), stage: 'recorded',
        kind: 'child', label: 'Check logs', placement: 'same_session', task: 'Check logs.', reply_language: 'Japanese',
        issue: null, forbid: [], agent: { mode: 'auto', complexity: 'moderate' }, workspace: { type: 'directory' },
        repository: null, own_repository: null, parent: { host, conversation, session, window, block: blockId },
        approvals: {}, attempts: [], choice: null, place: null, pane: null, child: null, outcome: null,
      };
      writeFileSync(recordFile(made.world, id), JSON.stringify(record));
      return choose(ALL);
    } });
    const answer = await release(parent);
    assert.ok(answer.reason.includes(`release them first: ${id}`), JSON.stringify(answer));
    assert.equal(readFileSync(join(made.folder, 'work.txt'), 'utf8'), 'x');
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('files added to a directory while the question is open are asked about again', { skip }, async t => {
    const made = await launch(t, { type: 'directory', outcome: 'done' });
    writeFileSync(join(made.folder, 'first.txt'), 'x');
    const parent = made.connectParent({ answer: answering(() => {
      writeFileSync(join(made.folder, 'late.txt'), 'x');
      return choose(ALL);
    }, KEEP) });
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.deepEqual([made.paneOpen(), made.closed()], [true, false]);
    assert.match(parent.questions[0].message, /file: first\.txt/);
    assert.match(parent.questions[1].message, /file: late\.txt/);
    assert.equal(readFileSync(join(made.folder, 'first.txt'), 'utf8'), 'x');
    assert.equal(readFileSync(join(made.folder, 'late.txt'), 'utf8'), 'x');
  });

  test('commits of a detached HEAD made while the question is open are asked about again', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.git(made.folder, 'checkout', '--quiet', '--detach');
    commit(made.world, made.folder, 'first.txt');
    const parent = made.connectParent({ answer: answering(() => {
      commit(made.world, made.folder, 'late.txt');
      return choose(ALL);
    }, KEEP) });
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
    assert.match(parent.questions[0].message, /add first\.txt/);
    assert.match(parent.questions[1].message, /add late\.txt/);
    assert.equal(readFileSync(join(made.folder, 'first.txt'), 'utf8'), 'work\n');
    assert.equal(readFileSync(join(made.folder, 'late.txt'), 'utf8'), 'work\n');
    assert.equal(made.world.git(made.folder, 'log', '-1', '--format=%s'), 'add late.txt');
  });

  test('a branch that moves while the question is open is asked about again, also where less would be lost', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    commit(made.world, made.folder, 'first.txt');
    const parent = made.connectParent({ answer: answering(() => {
      made.world.git(made.folder, 'reset', '--quiet', '--hard', made.base);
      return choose(ALL);
    }, KEEP) });
    const answer = await release(parent, { resources: 'remove_all' });
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.equal(parent.questions.length, 2);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
    assert.match(parent.questions[0].message, /add first\.txt/);
    assert.equal(made.head(), made.base);
    assert.equal(made.world.git(made.folder, 'rev-parse', 'HEAD'), made.base);
  });

  const reportsFailure = made => ({ ...readRecord(made.world), outcome: 'failed', summary: 'It failed.', reported_at: Date.now() });

  test('a report that arrives while the human confirms the proposed outcome stops the release', { skip }, async t => {
    const made = await merged(t, { outcome: undefined });
    const parent = made.connectParent({ answer: () => {
      writeFileSync(recordFile(made.world), JSON.stringify(reportsFailure(made)));
      return YES;
    } });
    const answer = await release(parent, { outcome: 'merged' });
    assert.deepEqual(why(answer), ['kept', REPORTED_SINCE]);
    assert.deepEqual(answer.report, { outcome: 'failed', summary: 'It failed.' });
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a report that arrives while the pull request is read stops the release before the pane closes', { skip }, async t => {
    const made = await merged(t, { outcome: undefined });
    const file = join(made.world.root, 'reported.json');
    writeFileSync(file, JSON.stringify(reportsFailure(made)));
    made.world.update(state => { state.behaviour.atGh = `cp ${quoted(file)} ${quoted(recordFile(made.world))}`; });
    const answer = await release(made.connectParent({ answer: answering('yes') }), { outcome: 'merged' });
    assert.deepEqual(why(answer), ['kept', REPORTED_SINCE]);
    assert.deepEqual(answer.report, { outcome: 'failed', summary: 'It failed.' });
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('keeping work settles a missing pane once and preserves the draft on retry', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    made.endChild();
    const parent = made.connectParent({ answer: answering(KEEP) });
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.equal(readRecord(made.world).pane, null);
    assert.match(answer.closed[0].reason, /closed already/);
    assert.equal((await parent.call('list_sessions', {})).children[0].state, 'released');
    const retry = await release(parent, { resources: 'keep_all' });
    assert.equal(retry.status, 'kept', JSON.stringify(retry));
    assert.equal(readRecord(made.world).pane, null);
    assert.deepEqual(retry.closed, []);
    assert.equal(readFileSync(join(made.folder, 'work.txt'), 'utf8'), 'x');
    assert.equal((await parent.call('list_sessions', {})).children[0].state, 'released');
  });
});
