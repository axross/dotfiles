// what a release that stopped short leaves behind: what the session can still do, what a repeat waits for and
// what counts as decided.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { choose, continuing, quoted, skip } from './fixtures/harness.mjs';
import { ALL, answering, aroundGit, assertNothingGone, everything, idleSession, independent, launch, LAUNCH, merged, NO_PULL_REQUEST, readRecord, recordFile, release, sessionFile, why, writeRecord } from './fixtures/release.mjs';

const behave = (made, change) => made.world.update(state => { Object.assign(state.behaviour, change); });
const accepting = made => made.connectChild().call('accept_assignment', { launch_id: LAUNCH });
const childFile = made => sessionFile(made.world, made.childSession.hostPid);
const state = async parent => (await parent.call('list_sessions', {})).children[0].state;

// a launch of the child's own that still has its pane.
function ownLaunch(made) {
  const launchId = 'launch-00000000000000aa';
  const current = readRecord(made.world);
  const { host, conversation, blockId } = made.childSession;
  const record = {
    ...current, launch_id: launchId, request_key: 'key-2', stage: 'launched', child: null, place: null,
    parent: { host, conversation, session: current.pane.session, window: current.pane.window, block: blockId },
    pane: { ...current.pane, block: 'block:44444444-4444-4444-8444-444444444444' },
    outcome: null, summary: undefined, reported_at: undefined, release: undefined,
  };
  writeFileSync(recordFile(made.world, launchId), JSON.stringify(record));
}

describe('release that stopped short', { concurrency: 4 }, () => {
  for (const [name, arrange, why] of [
    ['could not prove the pane closed', made => behave(made, { close: 'ignore' }), /could not be proven closed/],
    ['found its pane changed', made => {
      const other = idleSession('44444444-4444-4444-8444-444444444444', made.folder);
      behave(made, { atGh: `printf %s ${quoted(other)} > ${quoted(childFile(made))}` });
    }, /its pane does not provably run/],
  ]) {
    test(`a release that ${name} leaves the session its assignment and its independence`, { skip }, async t => {
      const made = await merged(t);
      arrange(made);
      const answer = await release(made.connectParent());
      assert.match(answer.reason, why, JSON.stringify(answer));
      assert.equal(readRecord(made.world).release.closing, undefined);
      writeFileSync(childFile(made), idleSession(made.childSession.conversation, made.folder));
      assert.equal((await accepting(made)).launch_id, LAUNCH);
      assert.equal((await independent(made.connectChild({ answer: answering('yes') }))).status, 'independent');
    });
  }

  test('a release that is refused for the child\'s own launches leaves it its independence', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    const answer = await release(made.connectParent({ answer: () => { ownLaunch(made); return choose(ALL); } }));
    assert.match(answer.reason, /release them first/, JSON.stringify(answer));
    assert.equal(readRecord(made.world).release?.closing, undefined);
    assert.equal((await accepting(made)).launch_id, LAUNCH);
    assert.equal((await independent(made.connectChild({ answer: answering('yes') }))).status, 'independent');
  });

  test('a starter\'s release that stopped leaves the launch to be accepted', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    behave(made, { close: 'ignore' });
    const answer = await release(made.connectParent({ answer: answering(ALL) }));
    assert.match(answer.reason, /could not be proven closed/, JSON.stringify(answer));
    const continued = await made.connectParent().call('start_session', continuing(LAUNCH));
    assert.doesNotMatch(continued.reason ?? '', /a release of/, JSON.stringify(continued));
    assert.equal((await accepting(made)).launch_id, LAUNCH);
    assert.equal(readRecord(made.world).stage, 'accepted');
  });

  test('a release holds acceptance back while it closes, and no longer once its server is gone', { skip }, async t => {
    const made = await merged(t);
    behave(made, { close: 'hang' });
    const server = made.world.spawnServer(made.parentSession);
    server.call('release_session', { action: { type: 'release', target: LAUNCH } });
    await made.world.until(() => made.closed(), 'the close');
    assert.match((await accepting(made)).reason, /being released/);
    await server.kill();
    // the pane may be closed by now, so a start is not continued over it.
    const continued = await made.connectParent().call('start_session', continuing(LAUNCH));
    assert.match(continued.reason, /a release of launch-0000000000000001 has begun/, JSON.stringify(continued));
    assert.equal((await accepting(made)).launch_id, LAUNCH);
    assert.equal((await independent(made.connectChild({ answer: answering('yes') }))).status, 'independent');
  });

  test('once a removal has begun, the session is neither accepted nor made independent', { skip }, async t => {
    const made = await merged(t);
    made.world.close(made.parentSession);
    await aroundGit(made.world, 'worktree remove', { before: 'exit 1' });
    const answer = await release(made.connectChild({ answer: answering('yes') }), { target: 'self' });
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match((await accepting(made)).reason, /being released/);
    assert.match((await independent(made.connectChild({ answer: answering('yes') }))).reason, /a release of this session has begun/);
    assert.equal(readRecord(made.world).kind, 'child');
  });

  test('continuing a ready launch clears an earlier keep decision', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    made.endChild();
    writeRecord(made.world, record => { record.stage = 'ready'; record.pane = null; });
    const parent = made.connectParent();
    const first = await release(parent, { resources: 'keep_all' });
    assert.equal(first.status, 'kept', JSON.stringify(first));
    assert.equal(readRecord(made.world).release.settled, true);
    const resumed = await parent.call('start_session', continuing(LAUNCH));
    assert.equal(resumed.status, 'unconfirmed', JSON.stringify(resumed));
    const record = readRecord(made.world);
    assert.equal(record.release.settled, undefined);
    assert.equal(record.pane.block, made.world.launched()[0].block_id);
  });

  test('a repeat waits for the program that the first call waited for, and not for another with its number', { skip }, async t => {
    const made = await merged(t);
    const pid = made.childSession.hostPid;
    const start = started => made.world.update(value => { Object.assign(value.processes.find(entry => entry.pid === pid), { startedAt: started }); });
    start('Mon Dec 28 07:00:00 2026');
    behave(made, { close: 'linger' });
    const parent = made.connectParent();
    for (let call = 0; call < 2; call++) {
      const answer = await release(parent);
      assert.match(answer.kept[0].reason, /has not ended yet/, JSON.stringify(answer));
      assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
    }
    // a program on its way out no longer says which conversation it runs.
    rmSync(sessionFile(made.world, pid), { force: true });
    const unknown = await release(parent);
    assert.equal(unknown.status, 'refused', JSON.stringify(unknown));
    assert.match(unknown.reason, /a running Claude Code session cannot be identified/);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
    assert.equal(readRecord(made.world).release.running.pid, pid);
    start('Mon Dec 28 07:05:00 2026');
    writeFileSync(sessionFile(made.world, pid), idleSession('44444444-4444-4444-8444-444444444444', made.folder));
    const answer = await release(parent);
    assert.equal(answer.status, 'released', JSON.stringify(answer));
  });

  test('a pane that moves while the pull request is looked up keeps the worktree', { skip }, async t => {
    const made = await merged(t);
    const file = join(made.world.root, 'world.json');
    const move = `const fs=require("fs");const w=JSON.parse(fs.readFileSync(process.argv[1]));w.windows.push({window_id:"window-9",session_id:"session-1",label:""});w.blocks.find(b=>b.block_id==="${made.childSession.blockId}").window_id="window-9";fs.writeFileSync(process.argv[1],JSON.stringify(w))`;
    behave(made, { atGh: `${quoted(process.execPath)} -e ${quoted(move)} ${quoted(file)}` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /pane had been moved .*release again to check what can be removed/);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
  });

  test('a background command that starts after the look is asked about, and not ended with the pane', { skip }, async t => {
    const made = await merged(t);
    const session = childFile(made);
    const state = JSON.stringify({ sessionId: made.childSession.conversation, cwd: made.folder, status: 'shell' });
    behave(made, { atGh: `printf %s ${quoted(state)} > ${quoted(session)}` });
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.equal(answer.status, 'needs_human', JSON.stringify(answer));
    assert.match(parent.questions[0].message, /a background command runs in the session/);
    assertNothingGone(made);
  });

  test('a vanished pane and an unidentified program block removal during the pull request lookup', { skip }, async t => {
    const made = await merged(t);
    const file = join(made.world.root, 'world.json');
    const vanish = `const fs=require("fs");const w=JSON.parse(fs.readFileSync(process.argv[1]));w.blocks=w.blocks.filter(b=>b.block_id!=="${made.childSession.blockId}");fs.writeFileSync(process.argv[1],JSON.stringify(w))`;
    const session = childFile(made);
    behave(made, { atGh: `${quoted(process.execPath)} -e ${quoted(vanish)} ${quoted(file)} && rm -f ${quoted(session)}` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'refused', JSON.stringify(answer));
    assert.match(answer.reason, /running Claude Code session cannot be identified/);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
  });

  test('the caller\'s choice to keep is unsettled where a contradiction and the worktree\'s state both hold', { skip }, async t => {
    const made = await launch(t, { outcome: 'merged' });
    made.world.git(made.folder, 'checkout', '--quiet', '-b', 'other');
    made.endChild();
    const parent = made.connectParent();
    const answer = await release(parent, { resources: 'keep_all' });
    assert.deepEqual(why(answer), ['kept', 'the report is merged, and the branch has no pull request, and it is on the branch other, so it is not taken for the launch\'s worktree; everything is kept']);
    assert.equal(readRecord(made.world).release.settled, undefined);
    assert.equal(await state(parent), 'releasing');
  });

  for (const [name, arrange, reasons] of [
    ['a program that has not ended', made => behave(made, { close: 'linger' }), ['the program of its pane has not ended yet, so release again']],
    ['a conversation that is open elsewhere', made => made.world.addSession({ conversation: made.childSession.conversation, cwd: made.folder }), ['its conversation is open elsewhere']],
    ['a removal that failed', made => aroundGit(made.world, 'worktree remove', { before: 'exit 1' }), ['git worktree failed: exit 1', 'the removal stopped before it was reached']],
  ]) {
    test(`${name} leaves a launch unfinished, which its starter still has to release`, { skip }, async t => {
      const made = await merged(t);
      await arrange(made);
      const parent = made.connectParent();
      assert.deepEqual(why(await release(parent)), ['kept', ...reasons]);
      assert.ok(!readRecord(made.world).release.settled);
      if (!made.paneOpen()) assert.equal(await state(parent), 'releasing');
    });
  }

  test('what the human or the table decided to keep is finished', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    const parent = made.connectParent();
    assert.deepEqual(why(await release(parent)), ['kept', NO_PULL_REQUEST]);
    assert.equal(readRecord(made.world).release.settled, true);
    assert.equal(await state(parent), 'released');
  });

  test('a launch that nobody accepted and that an open change builds on is closed by a yes, and keeps both', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    const parent = made.connectParent({ answer: answering('yes') });
    const answer = await release(parent, { builds_on: true });
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(parent.questions[0].message, /Close a session that is still running\?/);
    assert.deepEqual(parent.questions[0].requestedSchema.properties.choice.enum, ['no', 'yes']);
    assert.deepEqual(everything(made), [false, true, true]);
    assert.deepEqual(answer.kept.map(entry => entry.reason), Array(3).fill('an open change builds on the branch'));
  });

  test('the record of a release holds nothing that nothing reads', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    await release(made.connectParent());
    assert.deepEqual(Object.keys(readRecord(made.world).release).sort(), ['acted', 'settled']);
  });
});
