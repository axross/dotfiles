// what a release that stopped short leaves behind: what the session can still do, what a repeat waits for and
// what counts as decided.
import assert from 'node:assert/strict';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { accept, ALL, answering, aroundGit, CHILD, everything, independent, launch, LAUNCH, merged, NO_PULL_REQUEST, readRecord, recordFile, release, sessionFile, why } from './fixtures/release.mjs';

const behave = (made, change) => made.world.update(state => { Object.assign(state.behaviour, change); });
const accepting = made => made.connectChild().call('accept_assignment', { launch_id: LAUNCH });
const state = async parent => (await parent.call('list_sessions', {})).children[0].state;

// a launch of the child's own that still has its pane.
const ownLaunch = made => writeFileSync(recordFile(made.world, 'launch-00000000000000aa'), JSON.stringify({ ...readRecord(made.world),
  launch_id: 'launch-00000000000000aa', request_key: 'key-2', child: null, outcome: null, release: undefined,
  parent: { host: 'claude', conversation: CHILD }, place: null }));

describe('release that stopped short', { concurrency: 4 }, () => {
  for (const [name, arrange, why] of [
    ['could not prove the pane closed', made => behave(made, { close: 'ignore' }), /could not be proven closed/],
    ['found its pane changed', made => behave(made, { atGh: `rm -f '${made.childSessionFile}'` }), /its pane changed/],
  ]) {
    test(`a release that ${name} leaves the session its assignment and its independence`, { skip }, async t => {
      const made = await merged(t);
      arrange(made);
      const answer = await release(made.connectParent());
      assert.match(answer.reason, why, JSON.stringify(answer));
      assert.equal(readRecord(made.world).release.closing, undefined);
      writeFileSync(made.childSessionFile, JSON.stringify({ sessionId: CHILD }));
      assert.equal((await accepting(made)).launch_id, LAUNCH);
      assert.equal((await independent(made.connectChild({ answer: answering('yes') }))).status, 'independent');
    });
  }

  test('a release that is refused for the child\'s own launches leaves it its independence', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    writeFileSync(join(made.folder, 'work.txt'), 'x');
    const answer = await release(made.connectParent({ answer: () => { ownLaunch(made); return accept(ALL); } }));
    assert.match(answer.reason, /release them first/, JSON.stringify(answer));
    assert.equal(readRecord(made.world).release.closing, undefined);
    assert.equal((await accepting(made)).launch_id, LAUNCH);
    assert.equal((await independent(made.connectChild({ answer: answering('yes') }))).status, 'independent');
  });

  test('a starter\'s release that stopped leaves the launch to be accepted', { skip }, async t => {
    const made = await launch(t, { accepted: false });
    behave(made, { close: 'ignore' });
    const answer = await release(made.connectParent({ answer: answering(ALL) }));
    assert.match(answer.reason, /could not be proven closed/, JSON.stringify(answer));
    const continued = await made.connectParent().call('start_session', { request: { action: 'continue', launch_id: LAUNCH } });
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
    const continued = await made.connectParent().call('start_session', { request: { action: 'continue', launch_id: LAUNCH } });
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
      // a program on its way out no longer says which conversation it runs.
      rmSync(sessionFile(made.world, pid), { force: true });
    }
    start('Mon Dec 28 07:05:00 2026');
    const answer = await release(parent);
    assert.equal(answer.status, 'released', JSON.stringify(answer));
  });

  test('a pane that moves while the pull request is looked up keeps the worktree', { skip }, async t => {
    const made = await merged(t);
    const file = join(made.world.root, 'world.json');
    const move = `const fs=require("fs");const w=JSON.parse(fs.readFileSync(process.argv[1]));w.windows.push({window_id:"window-9",session_id:"session-1",label:""});w.blocks.find(b=>b.block_id==="${made.childSession.blockId}").window_id="window-9";fs.writeFileSync(process.argv[1],JSON.stringify(w))`;
    behave(made, { atGh: `'${process.execPath}' -e '${move}' '${file}'` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /pane had been moved .*another release removes it/);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
  });

  test('a background command that starts after the look is asked about, and not ended with the pane', { skip }, async t => {
    const made = await merged(t);
    const session = made.childSessionFile;
    const state = JSON.stringify({ sessionId: CHILD, cwd: made.folder, status: 'shell' });
    behave(made, { atGh: `printf '%s' '${state}' > '${session}'` });
    const parent = made.connectParent();
    const answer = await release(parent);
    assert.equal(answer.status, 'needs_human', JSON.stringify(answer));
    assert.match(parent.questions[0].message, /a background command runs in the session/);
    assert.deepEqual([made.paneOpen(), made.closed(), made.hasFolder()], [true, false, true]);
  });

  test('a program is waited for also where its pane went while the pull request was looked up', { skip }, async t => {
    const made = await merged(t);
    const file = join(made.world.root, 'world.json');
    const vanish = `const fs=require("fs");const w=JSON.parse(fs.readFileSync(process.argv[1]));w.blocks=w.blocks.filter(b=>b.block_id!=="${made.childSession.blockId}");fs.writeFileSync(process.argv[1],JSON.stringify(w))`;
    const session = made.childSessionFile;
    behave(made, { atGh: `'${process.execPath}' -e '${vanish}' '${file}'; rm -f '${session}'` });
    const answer = await release(made.connectParent());
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.match(answer.kept[0].reason, /has not ended yet/);
    assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
  });

  test('the caller\'s choice to keep is finished also where a contradiction and the worktree\'s state both hold', { skip }, async t => {
    const made = await launch(t, { outcome: 'merged' });
    made.world.git(made.folder, 'checkout', '--quiet', '-b', 'other');
    made.endChild();
    const parent = made.connectParent();
    const answer = await release(parent, { resources: 'keep_all' });
    assert.deepEqual(why(answer), ['kept', 'the report is merged, and the branch has no pull request, and it is on the branch other, so it is not taken for the launch\'s worktree; everything is kept']);
    assert.equal(readRecord(made.world).release.settled, true);
    assert.equal(await state(parent), 'released');
  });

  for (const [name, arrange, reasons] of [
    ['a program that has not ended', made => behave(made, { close: 'linger' }), ['the program of its pane has not ended yet, so release again']],
    ['a conversation that is open elsewhere', made => made.world.addSession({ conversation: CHILD, cwd: made.folder }), ['its conversation is open elsewhere']],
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
    assert.deepEqual(answer.kept.map(entry => entry.reason), ['an open change builds on the branch', 'an open change builds on the branch']);
  });

  test('the record of a release holds nothing that nothing reads', { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    await release(made.connectParent());
    assert.deepEqual(Object.keys(readRecord(made.world).release).sort(), ['acted', 'settled']);
  });
});
