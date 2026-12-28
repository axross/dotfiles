// who may release what: the parent, the session itself, or the starter of a launch that nobody accepted.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { accept, ALL, answering, BY_CALLER, CHOSEN, everything, independent, launch, NO_PULL_REQUEST, readRecord, recordFile, release, why, writeRecord } from './fixtures/release.mjs';

const STRANGER = '99999999-9999-4999-8999-999999999999';
const self = (connection, extra) => release(connection, { target: 'self', ...extra });

test('a session that is neither the parent nor the child releases nothing', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const stranger = made.world.connect(made.world.addSession({ conversation: STRANGER }));
  assert.match((await release(stranger)).reason, /only its parent/);
  assert.match((await release(stranger, { target: 'launch-00000000000000ff' })).reason, /no launch of yours/);
  assert.match((await self(stranger)).reason, /no launch started this session/);
  assert.deepEqual(everything(made), [true, true, true]);
});

test('a child without a report is released only on the outcome that the human confirms', { skip }, async t => {
  const made = await launch(t);
  assert.match((await release(made.connectParent())).reason, /give the outcome that you propose/);
  const declined = made.connectParent({ answer: answering('no') });
  assert.deepEqual(why(await release(declined, { outcome: 'done' })), ['needs_human', 'the human did not confirm the outcome; nothing was changed']);
  assert.match(declined.questions[0].message, /sent no final report[\s\S]*Proposed outcome: done/);
  assert.equal(declined.questions[0].requestedSchema.properties.choice.default, 'no');
  assert.deepEqual(everything(made), [true, true, true]);
  const confirmed = await release(made.connectParent({ answer: answering('yes') }), { outcome: 'done' });
  assert.deepEqual(why(confirmed), ['kept', NO_PULL_REQUEST]);
  assert.deepEqual(everything(made), [false, false, true]);
});

test('a child with a report takes no other outcome', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  assert.match((await release(made.connectParent(), { outcome: 'failed' })).reason, /there is a final report/);
});

test('a child releases itself only when its parent is open nowhere and the human says it is gone', { skip }, async t => {
  for (const host of ['claude', 'codex']) {
    await t.test(host, async tt => {
      const made = await launch(tt, { host, parentHost: host });
      const child = made.connectChild({ answer: answering('no', 'yes') });
      assert.match((await self(child, { outcome: 'done' })).reason, /your parent session is open/);
      assert.deepEqual(child.questions, []);
      made.world.close(made.parentSession);
      assert.deepEqual(why(await self(child, { outcome: 'done' })), ['needs_human', 'the human did not confirm that the parent is gone and the work finished; nothing was changed']);
      assert.match(child.questions[0].message, /Is your parent gone and your work finished\?/);
      assert.equal(made.hasFolder(), true);
      const released = await self(child, { outcome: 'done' });
      assert.deepEqual(why(released), ['kept', NO_PULL_REQUEST]);
      assert.deepEqual(everything(made), [true, false, true]);
      assert.match(released.tell, /folder is gone[\s\S]*another working directory[\s\S]*Close this session's pane yourself: Rex session Main/);
    });
  }
});

test('a Codex parent releases its child', { skip }, async t => {
  const made = await launch(t, { outcome: 'done', host: 'codex', parentHost: 'codex' });
  assert.deepEqual(why(await release(made.connectParent())), ['kept', NO_PULL_REQUEST]);
  assert.deepEqual(everything(made), [false, false, true]);
});

test('an independent session releases its own worktree, and its pane stays', { skip }, async t => {
  const made = await launch(t, { kind: 'independent' });
  assert.match((await release(made.connectParent())).reason, /independent session releases itself/);
  assert.match((await self(made.connectChild())).reason, /give the outcome of your own work/);
  const parent = made.connectChild();
  const released = await self(parent, { outcome: 'done' });
  assert.deepEqual(why(released), ['kept', NO_PULL_REQUEST]);
  assert.deepEqual(parent.questions, []);
  assert.equal(made.closed(), false);
  assert.deepEqual(everything(made), [true, false, true]);
  assert.match(released.tell, /folder is gone/);
});

test('an independent session removes its own branch by choice, and hears on a repeat that it was released', { skip }, async t => {
  const made = await launch(t, { kind: 'independent' });
  const child = made.connectChild({ answer: answering(ALL) });
  const released = await self(child, { outcome: 'done', resources: 'remove_all' });
  assert.equal(released.status, 'released', JSON.stringify(released));
  assert.deepEqual(everything(made), [true, false, false]);
  const again = await self(child, { outcome: 'done' });
  assert.equal(again.status, 'released', JSON.stringify(again));
  assert.match(again.reason, /released before/);
});

test('a session whose folder stays is not told that it is gone', { skip }, async t => {
  const made = await launch(t, { kind: 'independent' });
  const released = await self(made.connectChild(), { outcome: 'done', resources: 'keep_all' });
  assert.deepEqual(why(released), ['kept', BY_CALLER]);
  assert.match(released.tell, /Close this session's pane yourself/);
  assert.doesNotMatch(released.tell, /gone/);
});

test('a child becomes independent only after the human\'s yes, and its parent then releases nothing', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  assert.match((await independent(made.connectParent())).reason, /no launch started this session/);
  const declined = made.connectChild({ answer: answering('no') });
  assert.deepEqual(why(await independent(declined)), ['needs_human', 'the human did not allow it; nothing changed']);
  assert.equal(readRecord(made.world).kind, 'child');
  const agreed = await independent(made.connectChild({ answer: answering('yes') }));
  assert.equal(agreed.status, 'independent', JSON.stringify(agreed));
  assert.match(agreed.reason, /can no longer message your parent/);
  assert.equal(readRecord(made.world).kind, 'independent');
  assert.match((await release(made.connectParent())).reason, /independent session releases itself/);
  assert.match((await independent(made.connectChild())).reason, /independent already/);
  assert.deepEqual(everything(made), [true, true, true]);
});

// a launch of the child's own, with a worktree that it recorded creating.
function grandchild(made, change = () => {}) {
  const id = 'launch-00000000000000aa';
  const record = { ...readRecord(made.world), launch_id: id, request_key: 'key-2', pane: null, child: null, outcome: null,
    parent: { host: 'claude', conversation: '33333333-3333-4333-8333-333333333333' },
    place: { type: 'directory', path: join(`${made.world.stateRoot}-work`, 'none'), made: { folder: true } } };
  change(record);
  writeFileSync(recordFile(made.world, id), JSON.stringify(record));
  return id;
}

test('a session releases its own children first', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  const id = grandchild(made);
  const answer = await release(made.connectParent());
  assert.match(answer.reason, new RegExp(`release them first: ${id}`));
  assert.deepEqual(everything(made), [true, true, true]);
  // a child whose release came to a decision no longer holds its parent back, whatever it kept.
  writeRecord(made.world, record => { record.release = { settled: true }; }, id);
  assert.deepEqual(why(await release(made.connectParent())), ['kept', NO_PULL_REQUEST]);
});

// the parent of `made` as a child of a session of its own, so that releasing it has to find what it holds.
const GRANDPARENT = '55555555-5555-4555-8555-555555555555';
const PARENT_LAUNCH = 'launch-00000000000000bb';
function withGrandparent(made) {
  const { conversation } = readRecord(made.world).parent;
  writeFileSync(recordFile(made.world, PARENT_LAUNCH), JSON.stringify({ ...readRecord(made.world), launch_id: PARENT_LAUNCH, request_key: 'key-0', pane: null, outcome: null,
    parent: { host: 'claude', conversation: GRANDPARENT }, child: { host: 'claude', conversation },
    place: { type: 'directory', path: join(`${made.world.stateRoot}-work`, 'none'), made: {} } }));
  made.world.close(made.parentSession);
  const grandparent = made.world.connect(made.world.addSession({ conversation: GRANDPARENT }));
  return () => release(grandparent, { target: PARENT_LAUNCH, outcome: 'done' });
}
const HELD = new RegExp(`release them first: launch-0000000000000001`);

for (const [name, arrange, options, isHeld] of [
  ['the human\'s choice to keep everything', made => writeFileSync(join(made.folder, 'work.txt'), 'x'), {}, true],
  ['keep_all, which closes the pane', () => {}, { resources: 'keep_all' }, false],
  ['a pane that runs something else by now', made => made.world.become(made.childSession, STRANGER), {}, true],
]) {
  test(`a session is held by a pane of its child, not by what was kept: ${name}`, { skip }, async t => {
    const made = await launch(t, { outcome: 'done' });
    arrange(made);
    const answer = await release(made.connectParent({ answer: answering('keep') }), options);
    assert.equal(answer.status, 'kept', JSON.stringify(answer));
    assert.equal(made.paneOpen(), isHeld);
    const next = await withGrandparent(made)();
    if (isHeld) assert.match(next.reason, HELD);
    else assert.doesNotMatch(next.reason, /release them first/);
  });
}

test('the starter releases a launch that no session accepted, and only with a yes while its process runs', { skip }, async t => {
  for (const kind of ['child', 'independent']) {
    await t.test(kind, async tt => {
      const made = await launch(tt, { kind, accepted: false });
      const parent = made.connectParent({ answer: answering('keep', ALL) });
      assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
      assert.match(parent.questions[0].message, /the session still runs in its pane/);
      assert.deepEqual(everything(made), [true, true, true]);
      const released = await release(parent);
      assert.equal(released.status, 'released', JSON.stringify(released));
      assert.deepEqual(everything(made), [false, false, false]);
    });
  }
});

test('a launch that no session accepted and whose program ended goes without a question', { skip }, async t => {
  const made = await launch(t, { accepted: false });
  made.world.exit(made.childSession.blockId);
  const parent = made.connectParent();
  const released = await release(parent);
  assert.equal(released.status, 'released', JSON.stringify(released));
  assert.deepEqual(parent.questions, []);
  assert.deepEqual(everything(made), [false, false, false]);
});

test('what a session that never accepted left in its worktree is asked about', { skip }, async t => {
  const made = await launch(t, { accepted: false });
  made.world.exit(made.childSession.blockId);
  writeFileSync(join(made.folder, 'work.txt'), 'x');
  const parent = made.connectParent({ answer: answering(accept('keep')['content'].choice) });
  assert.deepEqual(why(await release(parent)), ['kept', CHOSEN]);
  assert.match(parent.questions[0].message, /file: work\.txt/);
  assert.deepEqual(everything(made), [true, true, true]);
});

test('with a pane that may exist and is not recorded, nothing is removed', { skip }, async t => {
  for (const stage of ['creating', 'pane_unknown']) {
    await t.test(stage, async tt => {
      const made = await launch(tt, { accepted: false, stage });
      writeRecord(made.world, record => { record.pane = null; });
      const answer = await release(made.connectParent());
      assert.equal(answer.status, 'needs_human', JSON.stringify(answer));
      assert.match(answer.reason, /a pane may exist that the record does not name/);
      assert.deepEqual([made.hasFolder(), made.hasBranch(), made.closed()], [true, true, false]);
    });
  }
});

test('the human who finds no pane of such a launch lets it go on under the usual rules', { skip }, async t => {
  const made = await launch(t, { accepted: false, stage: 'pane_unknown' });
  writeRecord(made.world, record => { record.pane = null; });
  writeFileSync(join(made.folder, 'work.txt'), 'x');
  const parent = made.connectParent({ answer: answering('yes', 'keep') });
  const kept = await release(parent);
  assert.deepEqual(why(kept), ['kept', CHOSEN]);
  const [first, second] = parent.questions.map(question => question.message);
  assert.match(first, /Did you look for this launch's pane\?/);
  assert.match(first, /Session: Trace retries[\s\S]*Launch: launch-0000000000000001[\s\S]*a tab named Trace retries[\s\S]*Worktree: .*fix-retries/);
  assert.match(first, /closed it, or found none/);
  assert.equal(parent.questions[0].requestedSchema.properties.choice.default, 'no');
  assert.match(second, /file: work\.txt/);
  assert.equal(made.hasFolder(), true);
  // the answer is kept: it is not asked again.
  const again = made.connectParent({ answer: answering(ALL) });
  const released = await release(again);
  assert.equal(released.status, 'released', JSON.stringify(released));
  assert.equal(again.questions.length, 1);
  assert.deepEqual([made.hasFolder(), made.hasBranch(), made.records().length], [false, false, 0]);
});

test('anything but that yes keeps everything', { skip }, async t => {
  const made = await launch(t, { accepted: false, stage: 'creating' });
  writeRecord(made.world, record => { record.pane = null; });
  const parent = made.connectParent({ answer: answering('no') });
  assert.deepEqual(why(await release(parent)), ['needs_human', 'a pane may exist that the record does not name, so nothing is removed; tell the human to look for it']);
  assert.equal(parent.questions.length, 1);
  assert.equal(readRecord(made.world).release, undefined);
  assert.deepEqual([made.hasFolder(), made.hasBranch()], [true, true]);
});

test('a launch that opened no pane and made nothing is forgotten', { skip }, async t => {
  const made = await launch(t, { accepted: false, stage: 'recorded' });
  writeRecord(made.world, record => { Object.assign(record, { pane: null, place: null }); });
  mkdirSync(join(made.world.stateRoot, 'messages'), { recursive: true });
  const answer = await release(made.connectParent());
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(made.records(), []);
});
