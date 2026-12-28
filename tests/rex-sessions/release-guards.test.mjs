// what happens between a look and the step that follows it: each case has the world change at that moment.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { accept, answering, aroundGit, CHILD, CHOSEN, commit, launch, LAUNCH, pulls, readRecord, recordFile, release, UNANSWERED, why } from './fixtures/release.mjs';

const ALL = 'remove everything named';
const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];
const at = (made, command, hook) => made.world.update(state => { state.behaviour.at = { [command]: hook }; });
const sessionFile = (made, pid) => join(made.world.home, '.claude', 'sessions', `${pid}.json`);

// a launch whose pull request is merged at the branch's tip, so that a release removes everything without asking.
async function merged(t, options) {
  const made = await launch(t, { outcome: 'merged', ...options });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'MERGED', head: made.head() });
  return made;
}

// a record of a launch of the child's own that still has its pane.
const ownLaunch = made => writeFileSync(recordFile(made.world, 'launch-00000000000000aa'), JSON.stringify({ ...readRecord(made.world),
  launch_id: 'launch-00000000000000aa', request_key: 'key-2', child: null, outcome: null,
  parent: { host: 'claude', conversation: CHILD }, place: null }));

describe('release guards', { concurrency: 4 }, () => {
  test('what is written as the pane closes is not lost: the human is asked about it', { skip }, async t => {
    const made = await merged(t);
    at(made, 'block close', { run: `echo late > '${made.folder}/late.txt'` });
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['needs_human', UNANSWERED]);
    assert.match(parent.questions[0].message, /file: late\.txt/);
    assert.equal(existsSync(join(made.folder, 'late.txt')), true);
  });

  test('a branch that moved as the pane closed is judged again where it is by then', { skip }, async t => {
    const made = await merged(t);
    at(made, 'block close', { run: `'${made.world.realGit}' -C '${made.folder}' reset --quiet --hard HEAD~1` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'released', JSON.stringify(answer));
    assert.deepEqual(everything(made), [false, false, false]);
  });

  test('a pane that changes while the state is looked up is not closed', { skip }, async t => {
    const made = await merged(t);
    made.world.update(state => { state.behaviour.atGh = `rm -f '${sessionFile(made, made.childSession.hostPid)}'`; });
    const answer = await release(made.connectParent());
    assert.match(answer.reason, /its pane changed/, JSON.stringify(answer));
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a session that accepts just before its pane would close is not closed', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    made.world.exit(made.childSession.blockId);
    const accepted = join(made.world.root, 'accepted.json');
    writeFileSync(accepted, JSON.stringify({ ...readRecord(made.world), stage: 'accepted', child: { host: 'claude', conversation: CHILD } }));
    // the worktree is looked at after the record was read for this look.
    await aroundGit(made.world, 'worktree list', { before: `cp '${accepted}' '${recordFile(made.world)}'` });
    const answer = await release(made.connectParent());
    assert.match(answer.reason, /accepted this launch meanwhile/, JSON.stringify(answer));
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a conversation that opens elsewhere as its pane closes keeps the worktree', { skip }, async t => {
    const made = await merged(t);
    at(made, 'block close', { processes: [{ pid: 5000, ppid: 1, name: 'claude' }], run: `printf '{"sessionId":"${CHILD}"}' > '${sessionFile(made, 5000)}'` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /open elsewhere/);
    assert.deepEqual(everything(made), [false, true, true]);
  });

  test('a branch that moves after the last look is not deleted', { skip }, async t => {
    const made = await merged(t);
    const moved = made.world.git(made.world.repo, 'commit-tree', '-p', made.head(), '-m', 'more', `${made.head()}^{tree}`);
    await aroundGit(made.world, 'worktree remove', { after: `'${made.world.realGit}' -C '${made.world.repo}' update-ref refs/heads/${made.branch} ${moved}` });
    const answer = await release(made.connectParent());
    assert.match(answer.kept[0].reason, /it moved/, JSON.stringify(answer));
    assert.equal(made.head(), moved);
  });

  test('a folder that becomes a link just before its removal is left, and so is where it leads', { skip }, async t => {
    // a session that releases itself writes that it acted only as its removal starts.
    const made = await merged(t, { kind: 'independent' });
    const other = join(made.world.root, 'elsewhere');
    const mark = join(made.world.root, 'swapped');
    await aroundGit(made.world, 'config --list', { before: `if grep -q '"acted":true' '${recordFile(made.world)}' 2>/dev/null && [ ! -e '${mark}' ]; then mv '${made.folder}' '${other}'; ln -s '${other}' '${made.folder}'; : > '${mark}'; fi` });
    const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
    assert.match(answer.kept[0].reason, /no longer leads where it did/, JSON.stringify(answer));
    assert.equal(readFileSync(join(other, 'feature.txt'), 'utf8'), 'work\n');
    assert.equal(made.hasBranch(), true);
  });

  test('a pane that runs the conversation in another process than the launch started is left', { skip }, async t => {
    const made = await merged(t);
    made.world.update(state => {
      const block = state.blocks.find(entry => entry.block_id === made.childSession.blockId);
      state.processes = state.processes.filter(entry => entry.pid !== block.child.pid);
      state.processes.push({ pid: 7000, ppid: 1, name: 'claude' });
      block.child = { pid: 7000, name: 'claude' };
    });
    writeFileSync(sessionFile(made, 7000), JSON.stringify({ sessionId: CHILD }));
    const answer = await release(made.connectParent());
    assert.match(answer.reason, /does not provably run/, JSON.stringify(answer));
    assert.equal(made.closed(), false);
  });

  test('a call cancelled while the worktree goes leaves the branch', { skip }, async t => {
    const made = await merged(t);
    const mark = join(made.world.root, 'removing');
    await aroundGit(made.world, 'worktree remove', { after: `: > '${mark}'; sleep 0.5` });
    const parent = made.connectParent();
    release(parent);
    await made.world.until(() => existsSync(mark), 'the removal');
    parent.input.write(`${JSON.stringify({ jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2 } })}\n`);
    await made.world.until(() => readRecord(made.world)?.place.made.folder === false, 'the record of the removal');
    await new Promise(resolve => setTimeout(resolve, 500));
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [false, true]);
  });

  test('a launch of the child\'s own that appears while the release asks stops it before the pane closes', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    const answer = await release(made.connectParent({ answer: () => { ownLaunch(made); return accept(ALL); } }));
    assert.match(answer.reason, /release them first: launch-00000000000000aa/, JSON.stringify(answer));
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('files added to a directory while the question is open are asked about again', { skip }, async t => {
    const made = await launch(t, { type: 'directory', outcome: 'done' });
    writeFileSync(join(made.folder, 'first.txt'), 'x');
    const parent = made.connectParent({ answer: answering(() => { writeFileSync(join(made.folder, 'late.txt'), 'x'); return accept(ALL); }, 'keep') });
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.match(parent.questions[1].message, /file: late\.txt/);
    assert.equal(existsSync(join(made.folder, 'late.txt')), true);
  });

  test('commits of a detached HEAD made while the question is open are asked about again', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    made.world.git(made.folder, 'checkout', '--quiet', '--detach');
    commit(made.world, made.folder, 'first.txt');
    const parent = made.connectParent({ answer: answering(() => { commit(made.world, made.folder, 'late.txt'); return accept(ALL); }, 'keep') });
    const answer = await release(parent);
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.match(parent.questions[1].message, /add late\.txt/);
    assert.equal(made.hasFolder(), true);
  });

  test('a branch that moves while the question is open is asked about again, also where less would be lost', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    commit(made.world, made.folder, 'first.txt');
    const parent = made.connectParent({ answer: answering(
      () => { made.world.git(made.folder, 'reset', '--quiet', '--hard', made.base); return accept(ALL); }, 'keep') });
    const answer = await release(parent, { resources: 'remove_all' });
    assert.deepEqual(why(answer), ['kept', CHOSEN]);
    assert.equal(parent.questions.length, 2);
    assert.equal(made.hasBranch(), true);
  });

  const reportsFailure = made => ({ ...readRecord(made.world), outcome: 'failed', summary: 'It failed.', reported_at: Date.now() });
  const REPORTED_SINCE = 'it sent its final report meanwhile, so release it again';

  test('a report that arrives while the human confirms the proposed outcome stops the release', { skip }, async t => {
    const made = await merged(t, { outcome: undefined });
    const parent = made.connectParent({ answer: () => { writeFileSync(recordFile(made.world), JSON.stringify(reportsFailure(made))); return accept('yes'); } });
    const answer = await release(parent, { outcome: 'merged' });
    assert.deepEqual(why(answer), ['kept', REPORTED_SINCE]);
    assert.deepEqual(answer.report, { outcome: 'failed', summary: 'It failed.' });
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a report that arrives while the pull request is read stops the release before the pane closes', { skip }, async t => {
    const made = await merged(t, { outcome: undefined });
    const file = join(made.world.root, 'reported.json');
    writeFileSync(file, JSON.stringify(reportsFailure(made)));
    made.world.update(state => { state.behaviour.atGh = `cp '${file}' '${recordFile(made.world)}'`; });
    const answer = await release(made.connectParent({ answer: answering('yes') }), { outcome: 'merged' });
    assert.deepEqual(why(answer), ['kept', REPORTED_SINCE]);
    assert.deepEqual([...everything(made), made.closed()], [true, true, true, false]);
  });

  test('a pane that is proven gone is no longer recorded, also when everything else is kept', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    made.endChild();
    const parent = made.connectParent({ answer: answering('keep') });
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.equal(readRecord(made.world).pane, null);
    assert.match(answer.closed[0].reason, /closed already/);
    assert.equal((await parent.call('list_sessions', {})).children[0].state, 'released');
  });
});
