import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, lstatSync, mkdirSync, readFileSync, renameSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { releaseSession } from '../../config/dot_agents/bin/rex-sessions/release.mjs';
import { KEEP, REMOVE_WORKTREE } from '../../config/dot_agents/bin/rex-sessions/release-question.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { LAUNCH_MARK } from '../../config/dot_agents/bin/rex-sessions/workspace.mjs';
import { choose, quoted, skip } from './fixtures/harness.mjs';
import { plannerFixture } from './fixtures/planner.mjs';
import { ALL, LAUNCH, answering, aroundGit, CHOSEN, commit, ghCalls, launch, merged, pulls, readRecord, recordFile, release, why } from './fixtures/release.mjs';

const whats = list => list.map(entry => entry.what).join('\n');

test('row 7 keeps a replacement even at the same path, branch and tip', { skip }, async t => {
  for (const mark of ['missing', 'different']) {
    await t.test(mark, async tt => {
      const made = await merged(tt, { kind: 'independent' });
      const { world, folder, branch } = made;
      const { git_directory } = readRecord(world).place;
      const git = `${quoted(world.realGit)} -C ${quoted(world.repo)} worktree`;
      const replacement = [
        `${git} remove ${quoted(folder)}`, `${git} add --quiet ${quoted(folder)} ${quoted(branch)}`,
        mark === 'different' ? `echo another > ${quoted(join(git_directory, LAUNCH_MARK))}` : ':',
      ].join(' && ');
      // self-release sets acted only when removal starts. replace the checkout as git opens it for removal.
      await aroundGit(world, 'config --list', { after: `if [ "$2" = ${quoted(folder)} ] && grep -q '"acted":true' ${quoted(recordFile(world))}; then ${replacement}; fi` });
      const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
      assert.equal(answer.status, 'kept', JSON.stringify(answer));
      assert.match(answer.kept[0].reason, /the launch mark is missing or belongs to another launch/);
      assert.equal(world.git(folder, 'rev-parse', '--absolute-git-dir'), git_directory);
      assert.equal(readFileSync(join(folder, 'feature.txt'), 'utf8'), 'work\n');
      assert.equal(made.hasBranch(), true);
    });
  }
});

test('row 7 keeps an empty replacement after the worktree loses its registration', { skip }, async t => {
  const made = await merged(t, { kind: 'independent' });
  const { world, folder } = made;
  const git = `${quoted(world.realGit)} -C ${quoted(world.repo)} worktree`;
  await aroundGit(world, 'worktree list', {
    before: `if [ -f ${quoted(join(folder, '.git'))} ] && grep -q '"acted":true' ${quoted(recordFile(world))}; then ${git} remove ${quoted(folder)} && mkdir ${quoted(folder)}; fi`,
  });
  const answer = await release(made.connectChild(), { target: 'self', outcome: 'merged' });
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.match(answer.kept[0].reason, /the worktree registration is missing/);
  assert.equal(made.hasFolder(), true);
  assert.equal(made.hasBranch(), true);
  assert.equal(readRecord(world).place.made.folder, true);
});

test('row 7: a merged pull request at the tip of a clean worktree removes all that the launch made, without a question', { skip }, async t => {
  const { world, folder, brief, head, hasBranch, paneOpen, connectParent, records } = await merged(t);
  world.git(world.repo, 'update-ref', 'refs/remotes/origin/fix/retries', head());
  const parent = connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(parent.questions, []);
  assert.equal(paneOpen(), false);
  assert.equal(hasBranch(), false);
  assert.equal(world.git(world.repo, 'for-each-ref', '--format=%(refname)', 'refs/remotes/origin/fix'), 'refs/remotes/origin/fix/retries');
  assert.deepEqual(world.git(world.repo, 'worktree', 'list', '--porcelain').split('\n').filter(line => line.includes(folder)), []);
  assert.deepEqual([existsSync(folder), existsSync(brief)], [false, false]);
  assert.deepEqual(records(), []);
  assert.match(whats(answer.closed), /pane Trace retries/);
  assert.match(whats(answer.removed), /worktree .*fix-retries\n.*branch fix\/retries/);
  assert.deepEqual(answer.kept, []);
  assert.deepEqual(answer.report, { outcome: 'merged', summary: 'Traced it.' });
  const [{ args, cwd }] = ghCalls(world);
  assert.equal(args[args.indexOf('--repo') + 1], 'github.com/acme/widgets');
  assert.equal(args[args.indexOf('--head') + 1], 'fix/retries');
  assert.equal(cwd, world.home);
});

test('row 1: an open change on the branch closes the pane and keeps the worktree and the branch', { skip }, async t => {
  const { hasBranch, hasFolder, paneOpen, connectParent, records } = await merged(t);
  const answer = await release(connectParent(), { builds_on: true });
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual([paneOpen(), hasFolder(), hasBranch()], [false, true, true]);
  assert.match(answer.kept[0].reason, /builds on the branch/);
  assert.equal(records().length, 1);
});

test('row 2: a failed report asks even where nothing would be lost, and says that an open pull request stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'failed' });
  pulls(made.world, { state: 'OPEN', head: made.head() });
  const parent = made.connectParent({ answer: answering(ALL) });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.match(parent.questions[0].message, /the report is failed, and the pull request is open and\s+stays open/);
  assert.equal(made.hasBranch(), false);
});

test('row 4: a contradiction keeps the pane, the worktree and the branch, and asks', { skip }, async t => {
  const made = await launch(t, { outcome: 'merged' });
  const parent = made.connectParent({ answer: answering(KEEP) });
  const answer = await release(parent);
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /the report is merged, and the branch has no pull request/);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch(), made.closed()], [true, true, true, false]);
});

test('row 4: only the human\'s choice of removal closes and removes', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  pulls(made.world, { state: 'OPEN', head: made.head() });
  const answer = await release(made.connectParent({ answer: answering(REMOVE_WORKTREE) }));
  assert.deepEqual(why(answer), ['kept', 'the human chose to keep it']);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, false, true]);
});

test('row 5: a closed report on a merged pull request asks', { skip }, async t => {
  const made = await merged(t, { outcome: 'closed' });
  const parent = made.connectParent({ answer: answering(KEEP) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /the report is closed, and the pull request was merged/);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [true, true, true]);
});

test('row 6: without a pull request a clean worktree goes and the branch stays', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  commit(made.world, made.folder, 'feature.txt');
  const parent = made.connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual(parent.questions, []);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, false, true]);
  assert.match(answer.kept[0].reason, /no pull request: the branch stays/);
  assert.equal(readRecord(made.world).place.made.folder, false);
});

test('row 8: a commit that the merged pull request lacks is named, and stays unless the human chooses', { skip }, async t => {
  const made = await merged(t);
  commit(made.world, made.folder, 'later.txt');
  const parent = made.connectParent({ answer: answering(KEEP) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /1 unmerged commit\n[\s\S]*commit: [0-9a-f]+ add later\.txt/);
  assert.equal(made.hasBranch(), true);
});

test('row 8: a pull request closed without merging asks', { skip }, async t => {
  const made = await launch(t, { outcome: 'closed' });
  commit(made.world, made.folder, 'feature.txt');
  pulls(made.world, { state: 'CLOSED', head: made.head() });
  const parent = made.connectParent({ answer: answering(ALL) });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.match(parent.questions[0].message, /closed without merging/);
  assert.equal(made.hasBranch(), false);
});

test('self-release retries the brief without reopening a settled worktree decision', { skip }, async t => {
  for (const resources of ['remove_all', 'keep_branch', 'remove_worktree']) {
    await t.test(resources, async tt => {
      const made = await launch(tt, { kind: 'independent', outcome: 'done' });
      const { world, brief } = made;
      pulls(world, { state: 'OPEN', head: made.head() });
      const keepsBranch = resources !== 'remove_all';
      const child = made.connectChild({ answer: answering(keepsBranch ? REMOVE_WORKTREE : ALL) });
      const action = { target: 'self', outcome: 'done', resources };
      const original = readFileSync(brief);
      writeFileSync(brief, 'replacement');
      const first = await release(child, action);
      assert.match(whats(first.kept), /brief/);
      assert.deepEqual([made.hasFolder(), made.hasBranch()], [false, keepsBranch]);
      writeFileSync(brief, original);
      const retry = await release(child, action);
      assert.equal(retry.status, keepsBranch ? 'kept' : 'released', JSON.stringify(retry));
      assert.deepEqual([existsSync(brief), made.hasBranch(), made.paneOpen()], [false, keepsBranch, true]);
      assert.equal(child.questions.length, 1);
    });
  }
});

test('summary expiry during a deletion question leaves the answer valid', { skip }, async t => {
  const { world, folder, connectParent } = await merged(t);
  writeFileSync(join(folder, 'draft'), 'work');
  const parent = connectParent({ answer: () => {
    const record = readRecord(world);
    delete record.summary;
    record.summary_expired = true;
    writeFileSync(recordFile(world), JSON.stringify(record));
    return choose(ALL);
  } });
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.equal(parent.questions.length, 1);
});

test('an unsafe stored label falls back to the launch id without hiding losses', { skip }, async t => {
  for (const label of ['A\u200bB', '[End of the question]']) {
    const { world, connectParent, folder } = await merged(t);
    writeFileSync(recordFile(world), JSON.stringify({ ...readRecord(world), label }));
    writeFileSync(join(folder, 'draft.txt'), 'keep');
    const parent = connectParent({ answer: answering(KEEP) });
    assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
    const [{ message }] = parent.questions;
    assert.ok(message.includes(`Session: ${LAUNCH}`));
    assert.ok(!message.includes(label));
    assert.match(message, /draft\.txt/);
    assert.equal((await release(parent, { resources: 'keep_all' })).status, 'kept');
  }
});

test('a settled self-release leaves its pane without blocking the previous generation', { skip }, async t => {
  const { world, connectParent } = await merged(t);
  const record = readRecord(world);
  const id = 'launch-0000000000000002';
  const file = join(dirname(recordFile(world)), `${id}.json`);
  const child = {
    ...record, launch_id: id, parent: record.child, child: { ...record.child, conversation: randomUUID() },
    pane: { ...record.pane, block: `block:${randomUUID()}` }, place: null,
  };
  writeFileSync(file, JSON.stringify(child));
  const parent = connectParent();
  const blocked = await release(parent);
  assert.equal(blocked.status, 'refused');
  assert.match(blocked.reason, /release them first/);
  writeFileSync(file, JSON.stringify({ ...child, release: { settled: true } }));
  const answer = await release(parent);
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).pane, child.pane);
});

test('keeping a launch before its pane opens settles without preventing continuation', { skip }, async t => {
  const { world, folder, connectParent, childSession } = await launch(t, { accepted: false });
  world.close(childSession);
  world.update(state => { state.blocks = state.blocks.filter(block => block.block_id !== childSession.blockId); });
  writeFileSync(recordFile(world), JSON.stringify({ ...readRecord(world), stage: 'ready', pane: null }));
  writeFileSync(join(folder, 'draft'), 'keep');
  const answer = await release(connectParent({ answer: answering(KEEP) }));
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  const { release: state } = readRecord(world);
  assert.equal(state?.settled, true);
  assert.ok(!state.acted);
  assert.equal(readFileSync(join(folder, 'draft'), 'utf8'), 'keep');
});

async function retryBrief(t, options) {
  const { world, brief, connectParent, records } = await merged(t);
  const original = readFileSync(brief);
  writeFileSync(brief, 'replacement');
  const parent = connectParent({ answer: answering(ALL) });
  const answer = await release(parent, options);
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.match(whats(answer.kept), /brief/);
  assert.equal(readFileSync(brief, 'utf8'), 'replacement');
  assert.equal(readRecord(world).place.made.brief, true);
  if (options) writeFileSync(brief, original);
  else unlinkSync(brief);
  assert.equal((await release(parent, options)).status, 'released');
  assert.equal(existsSync(brief), false);
  assert.equal(parent.questions.length, options ? 1 : 0);
  assert.deepEqual(records(), []);
}

test('a changed brief stays tracked until it is gone', { skip }, t => retryBrief(t));
test('a dependent branch removed by approval leaves a retryable brief', { skip }, t =>
  retryBrief(t, { builds_on: true, resources: 'remove_all' }));

function trackRoot(world, root) {
  const { dev, ino } = lstatSync(root, { bigint: true });
  const record = readRecord(world);
  record.place.root = root;
  record.place.root_identity = { device: String(dev), inode: String(ino) };
  record.place.made.root = true;
  writeFileSync(recordFile(world), JSON.stringify(record));
}

test('self-release hands off only a verified empty folder and its otherwise empty root', { skip }, async t => {
  for (const obstacle of ['none', 'sibling', 'contents', 'brief']) {
    await t.test(obstacle, async tt => {
      const { world, folder, brief, connectChild, hasBranch } = await merged(tt, { kind: 'independent', host: 'codex' });
      const root = dirname(folder);
      trackRoot(world, root);
      // reproduce the checkpoint after Windows dropped the registration but left the directory.
      world.git(world.repo, 'worktree', 'remove', folder);
      mkdirSync(folder);
      const { dev, ino } = lstatSync(folder, { bigint: true });
      const record = readRecord(world);
      Object.assign(record.place, { device: String(dev), inode: String(ino) });
      record.place.made.folder = false;
      record.release = { acted: true, emptied: true };
      writeFileSync(recordFile(world), JSON.stringify(record));
      const child = connectChild();
      const action = { target: 'self', outcome: 'merged' };
      if (obstacle !== 'none') {
        const file = obstacle === 'brief' ? brief : join(obstacle === 'contents' ? folder : root, 'other');
        const original = readFileSync(brief);
        writeFileSync(file, 'preserve');
        const blocked = await release(child, action);
        assert.equal(blocked.status, 'kept', JSON.stringify(blocked));
        const reasons = { sibling: /folder is not empty/, contents: /no longer verifiably empty/, brief: /brief could not be verified/ };
        assert.match(blocked.kept.map(entry => entry.reason).join('\n'), reasons[obstacle]);
        assert.doesNotMatch(blocked.tell ?? '', /Close this session/);
        assert.equal(readFileSync(file, 'utf8'), 'preserve');
        if (obstacle === 'contents') assert.equal(hasBranch(), true);
        assert.ok(!readRecord(world).release.settled);
        if (file === brief) writeFileSync(file, original);
        else unlinkSync(file);
      }
      const answer = await release(child, action);
      assert.match(answer.tell, /Close this session/, JSON.stringify(answer));
      assert.equal(readRecord(world).release.settled, true);
      assert.match(whats(answer.kept), /empty folder/);
      assert.match(whats(answer.kept), /launch folder/);
      assert.deepEqual([existsSync(folder), existsSync(brief), hasBranch()], [true, false, false]);
    });
  }
});

async function retryRoot(t, options) {
  const { world, folder, connectParent, records, hasBranch } = await merged(t);
  const root = dirname(folder);
  const other = join(root, 'other.txt');
  writeFileSync(other, 'unrelated work');
  trackRoot(world, root);
  const parent = connectParent();
  const first = await release(parent, options);
  assert.equal(first.status, 'kept', JSON.stringify(first));
  assert.match(whats(first.kept), /launch folder/);
  assert.equal(readRecord(world).place.made.root, true);
  assert.equal(readFileSync(other, 'utf8'), 'unrelated work');
  unlinkSync(other);
  const retry = await release(parent, options);
  assert.equal(existsSync(root), false);
  assert.equal(hasBranch(), Boolean(options));
  if (options) {
    assert.equal(retry.status, 'kept', JSON.stringify(retry));
    assert.equal(readRecord(world).place.made.root, false);
    assert.equal(readRecord(world).release.settled, true);
  } else {
    assert.equal(retry.status, 'released');
    assert.deepEqual(records(), []);
  }
}

test('a nonempty launch folder stays tracked for another release', { skip }, t => retryRoot(t));
test('keep_branch still removes the launch folder once empty', { skip }, t => retryRoot(t, { resources: 'keep_branch' }));

test('keep_all settles without the repository when nothing else blocks release', { skip }, async t => {
  const { world, connectParent, paneOpen } = await merged(t);
  renameSync(world.repo, `${world.repo}-away`);
  const answer = await release(connectParent(), { resources: 'keep_all' });
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.equal(paneOpen(), false);
  assert.equal(readRecord(world).release.settled, true);
  assert.deepEqual(answer.removed, []);
});

test('a later release clears the earlier decision before removal can be interrupted', { skip }, async t => {
  const { world, connectParent, hasFolder } = await merged(t);
  const parent = connectParent();
  await release(parent, { resources: 'keep_all' });
  assert.equal(readRecord(world).release.settled, true);
  const snapshot = join(world.root, 'during-removal');
  await aroundGit(world, 'worktree remove', { before: `cp ${quoted(recordFile(world))} ${quoted(snapshot)}; exit 1` });
  assert.equal((await release(parent)).status, 'kept');
  assert.equal(JSON.parse(readFileSync(snapshot, 'utf8')).release.settled, undefined);
  assert.equal(readRecord(world).release.settled, undefined);
  assert.equal(hasFolder(), true);
});

test('a failed close does not make self-release wait for the caller to exit', { skip }, async t => {
  const made = await merged(t);
  made.world.update(state => { state.behaviour.close = 'ignore'; });
  assert.equal((await release(made.connectParent())).status, 'kept');
  assert.equal(readRecord(made.world).release.running.pid, made.childSession.hostPid);
  const child = made.connectChild({ answer: answering('yes') });
  assert.equal((await child.call('release_session', { action: { type: 'make_independent' } })).status, 'independent');
  const answer = await release(child, { target: 'self', outcome: 'merged' });
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [true, false, false]);
});

test('keep_all settles a contradiction after the closed pane’s program exits', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  pulls(made.world, { state: 'OPEN', head: made.head() });
  made.world.update(state => { state.behaviour.close = 'linger'; });
  const parent = made.connectParent({ answer: answering(ALL) });
  assert.equal((await release(parent)).status, 'kept');
  assert.equal(readRecord(made.world).release.settled, undefined);
  made.exitChild();
  const retry = await release(parent, { resources: 'keep_all' });
  assert.equal(retry.status, 'kept', JSON.stringify(retry));
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'released');
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [false, true, true]);
});

test('only a completed self-release names the unlabelled pane to close', { skip }, async t => {
  const { world, parentSession, childSession, connectChild, paneOpen } = await launch(t, { type: 'directory' });
  world.close(parentSession);
  world.update(state => { state.blocks.find(block => block.block_id === childSession.blockId).label = ''; });
  const action = { target: 'self', outcome: 'done', resources: 'keep_all' };
  const declined = await release(connectChild({ answer: answering('no') }), action);
  assert.equal(declined.status, 'needs_human', JSON.stringify(declined));
  assert.equal(declined.tell, undefined);
  const kept = await release(connectChild({ answer: answering('yes') }), action);
  assert.equal(kept.status, 'kept', JSON.stringify(kept));
  assert.ok(kept.tell.endsWith(`pane ${childSession.blockId}.`), kept.tell);
  assert.equal(paneOpen(), true);
});

test('keeping after a manual close settles only a pane that stays gone', { skip }, async t => {
  for (const reappears of [false, true]) {
    const { world, childSession, folder, connectParent, paneOpen, closed } = await merged(t);
    writeFileSync(join(folder, 'draft'), 'keep');
    world.close(childSession);
    const block = world.update(state => state.blocks.splice(state.blocks.findIndex(b => b.block_id === childSession.blockId), 1)[0]);
    const parent = connectParent({ answer: () => {
      if (reappears) world.update(state => state.blocks.push(block));
      return choose(KEEP);
    } });
    const answer = await release(parent);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.deepEqual([paneOpen(), closed(), Boolean(readRecord(world).pane)], [reappears, false, reappears]);
    assert.equal(Boolean(readRecord(world).release?.settled), !reappears);
    assert.equal(readFileSync(join(folder, 'draft'), 'utf8'), 'keep');
  }
});

test('keeping on a retry settles the launch after its pane closed', { skip }, async t => {
  const made = await merged(t);
  const parent = made.connectParent({ answer: answering(KEEP) });
  made.world.update(state => { state.behaviour.close = 'linger'; });
  assert.equal((await release(parent)).status, 'kept');
  assert.equal(readRecord(made.world).pane, null);
  made.exitChild();
  writeFileSync(join(made.folder, 'late.txt'), 'keep');
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'released');
  assert.equal(readFileSync(join(made.folder, 'late.txt'), 'utf8'), 'keep');
});

test('keeping work completes self-release and leaves the pane to its owner', { skip }, async t => {
  const made = await launch(t, { kind: 'independent', type: 'directory' });
  writeFileSync(join(made.folder, 'draft'), 'keep');
  const child = made.connectChild({ answer: answering(KEEP) });
  const answer = await release(child, { target: 'self', outcome: 'done' });
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.match(answer.tell, /Close this session's pane yourself/);
  assert.deepEqual([made.paneOpen(), made.hasFolder()], [true, true]);
});

test('a missing pane keeps its workspace until the child process exits', { skip }, async t => {
  const { world, childSession, connectParent, hasFolder, hasBranch, brief, exitChild } = await merged(t);
  world.update(state => { state.blocks = state.blocks.filter(block => block.block_id !== childSession.blockId); });
  const parent = connectParent();
  const answer = await release(parent);
  assert.equal(answer.status, 'kept', JSON.stringify(answer));
  assert.deepEqual([hasFolder(), hasBranch(), existsSync(brief)], [true, true, true]);
  exitChild();
  assert.equal((await release(parent)).status, 'released');
  assert.deepEqual([hasFolder(), hasBranch(), existsSync(brief)], [false, false, false]);
});

test('a vanished pane without a recorded process needs the human to verify exit', { skip }, async t => {
  const { world, childSession, connectParent, hasFolder, hasBranch, brief } = await launch(t, { accepted: false });
  const record = readRecord(world);
  Object.assign(record.pane, { child_pid: null, pending_start: {} });
  writeFileSync(recordFile(world), JSON.stringify(record));
  world.update(state => { state.blocks = state.blocks.filter(block => block.block_id !== childSession.blockId); });
  const parent = connectParent();
  for (let attempt = 0; attempt < 2; attempt++) {
    assert.equal((await release(parent)).status, 'needs_human');
    assert.deepEqual(readRecord(world).pane, record.pane);
    assert.deepEqual([hasFolder(), hasBranch(), existsSync(brief)], [true, true, true]);
  }
});

test('a failed session kill can be retried after the pane closes', { skip }, async t => {
  const { world, childSession, connectParent, paneOpen, hasFolder, records } = await merged(t);
  world.move(childSession.blockId);
  const { session_id: session, window_id: window } = world.read().blocks.find(block => block.block_id === childSession.blockId);
  const record = readRecord(world);
  record.placement = 'new_session';
  Object.assign(record.pane, { session, window, created_session: session, session_name: 'Elsewhere' });
  writeFileSync(recordFile(world), JSON.stringify(record));
  const rex = join(world.stubs, 'rex');
  const standIn = join(world.stubs, 'stand-in-rex');
  renameSync(rex, standIn);
  await world.script(rex, `
if [ "$1" = kill ] && [ ! -f failed ]; then
  touch failed
  exit 1
fi
exec ${quoted(standIn)} "$@"
`);
  const parent = connectParent();
  const first = await release(parent);
  assert.equal(first.status, 'kept', JSON.stringify(first));
  assert.match(whats(first.closed), /pane Trace retries/);
  assert.match(whats(first.kept), /Rex session Trace retries/);
  assert.doesNotMatch(whats(first.kept), /pane Trace retries/);
  assert.equal(paneOpen(), false);
  assert.equal(hasFolder(), true);
  assert.equal(readRecord(world).pane.created_session, session);
  assert.equal((await parent.call('list_sessions', {})).children[0].state, 'releasing');

  assert.equal((await release(parent)).status, 'released');
  assert.deepEqual(world.read().sessions.map(entry => entry.session_id), ['session-1']);
  assert.equal(world.read().log.filter(args => args[0] === 'block' && args[1] === 'close').length, 1);
  assert.deepEqual(records(), []);
});

test('keep_all stays unsettled while the conversation is open elsewhere', { skip }, async t => {
  const { world, childSession, connectParent, paneOpen, hasFolder, hasBranch } = await merged(t);
  const other = world.addSession({ conversation: childSession.conversation });
  world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === other.blockId);
    other.blockId = block.block_id = `block:${randomUUID()}`;
  });
  const parent = connectParent();
  const keep = { resources: 'keep_all' };
  const first = await release(parent, keep);
  assert.equal(first.status, 'kept', JSON.stringify(first));
  assert.match(first.kept[0].reason, /conversation is open elsewhere/);
  assert.deepEqual([paneOpen(), hasFolder(), hasBranch()], [false, true, true]);
  assert.equal(readRecord(world).release.settled, undefined);

  world.close(other);
  assert.equal((await release(parent, keep)).status, 'kept');
  assert.equal(readRecord(world).release.settled, true);
});

test('cancelling while recording the process prevents the close', { skip }, async t => {
  const { context, world, parentSession, paneOpen, hasFolder, hasBranch } = await plannerFixture(t, { parent: true, outcome: 'merged' });
  const store = createStore({ root: world.stateRoot, env: world.env });
  await store.init();
  const controller = new AbortController();
  context.signal = controller.signal;
  context.caller = { ...parentSession, conversations: [parentSession.conversation] };
  context.store = { ...store, update: async (id, change) => {
    const result = await store.update(id, change);
    if (readRecord(world).release?.running) controller.abort();
    return result;
  } };
  await assert.rejects(releaseSession(context, { action: { type: 'release', target: LAUNCH } }), /cancelled/);
  assert.deepEqual([paneOpen(), hasFolder(), hasBranch()], [true, true, true]);
});

test('a pull request that changes during the deletion question requires another choice', { skip }, async t => {
  const made = await merged(t, { outcome: 'closed' });
  let changed = false;
  const parent = made.connectParent({ answer: () => {
    if (changed) return choose(KEEP);
    changed = true;
    pulls(made.world, { state: 'OPEN', head: made.head() });
    return choose(ALL);
  } });
  const answer = await release(parent);
  assert.equal(parent.questions.length, 2);
  assert.match(parent.questions[1].message, /open/);
  assert.deepEqual(why(answer), ['kept', CHOSEN]);
  assert.deepEqual([made.paneOpen(), made.hasFolder(), made.hasBranch()], [true, true, true]);
});
