// who may release what: the parent, the session itself, or the starter of a launch that nobody accepted.
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { skip } from './fixtures/harness.mjs';
import { accept, answering, independent, launch, readRecord, recordFile, release, writeRecord } from './fixtures/release.mjs';

const STRANGER = '99999999-9999-4999-8999-999999999999';
const self = (connection, extra) => release(connection, { target: 'self', ...extra });
const everything = made => [made.paneOpen(), made.hasFolder(), made.hasBranch()];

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
  assert.equal((await release(declined, { outcome: 'done' })).status, 'needs_human');
  assert.match(declined.questions[0].message, /sent no final report[\s\S]*Proposed outcome: done/);
  assert.equal(declined.questions[0].requestedSchema.properties.choice.default, 'no');
  assert.deepEqual(everything(made), [true, true, true]);
  const confirmed = await release(made.connectParent({ answer: answering('yes') }), { outcome: 'done' });
  assert.equal(confirmed.status, 'kept', JSON.stringify(confirmed));
  assert.deepEqual(everything(made), [false, false, true]);
});

test('a child with a report takes no other outcome', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  assert.match((await release(made.connectParent(), { outcome: 'failed' })).reason, /there is a final report/);
});

test('a child releases itself only when its parent is open nowhere and the human says it is gone', { skip }, async t => {
  const made = await launch(t);
  const child = made.connectChild({ answer: answering('no', 'yes') });
  assert.match((await self(child, { outcome: 'done' })).reason, /your parent session is open/);
  assert.deepEqual(child.questions, []);
  made.world.close(made.parentSession);
  assert.equal((await self(child, { outcome: 'done' })).status, 'needs_human');
  assert.match(child.questions[0].message, /Is your parent gone and your work finished\?/);
  assert.equal(made.hasFolder(), true);
  const released = await self(child, { outcome: 'done' });
  assert.equal(released.status, 'kept', JSON.stringify(released));
  assert.deepEqual(everything(made), [true, false, true]);
  assert.match(released.tell, /Close this session's pane yourself: Rex session Main/);
});

test('an independent session releases its own worktree and branch, and its pane stays', { skip }, async t => {
  const made = await launch(t, { kind: 'independent' });
  assert.match((await release(made.connectParent())).reason, /independent session releases itself/);
  assert.match((await self(made.connectChild())).reason, /give the outcome of your own work/);
  const parent = made.connectChild();
  const released = await self(parent, { outcome: 'done' });
  assert.equal(released.status, 'kept', JSON.stringify(released));
  assert.deepEqual(parent.questions, []);
  assert.equal(made.closed(), false);
  assert.deepEqual(everything(made), [true, false, true]);
  assert.match(released.tell, /pane/);
});

test('a child becomes independent only after the human\'s yes, and its parent then releases nothing', { skip }, async t => {
  const made = await launch(t, { outcome: 'done' });
  assert.match((await independent(made.connectParent())).reason, /no launch started this session/);
  const declined = made.connectChild({ answer: answering('no') });
  assert.equal((await independent(declined)).status, 'needs_human');
  assert.equal(readRecord(made.world).kind, 'child');
  const agreed = await independent(made.connectChild({ answer: answering('yes') }));
  assert.equal(agreed.status, 'independent', JSON.stringify(agreed));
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
  assert.equal((await release(made.connectParent())).status, 'kept');
});

test('the starter releases a launch that no session accepted, and only with a yes while its process runs', { skip }, async t => {
  for (const kind of ['child', 'independent']) {
    await t.test(kind, async tt => {
      const made = await launch(tt, { kind, accepted: false });
      const parent = made.connectParent({ answer: answering('keep', 'remove everything named') });
      assert.equal((await release(parent)).status, 'kept');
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
  assert.equal((await release(parent)).status, 'kept');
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

test('a launch that opened no pane and made nothing is forgotten', { skip }, async t => {
  const made = await launch(t, { accepted: false, stage: 'recorded' });
  writeRecord(made.world, record => { Object.assign(record, { pane: null, place: null }); });
  mkdirSync(join(made.world.stateRoot, 'messages'), { recursive: true });
  const answer = await release(made.connectParent());
  assert.equal(answer.status, 'released', JSON.stringify(answer));
  assert.deepEqual(made.records(), []);
});
