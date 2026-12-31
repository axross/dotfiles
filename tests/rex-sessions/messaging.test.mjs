// notes and resends: what reaches the recipient, who may read it and what the sender is told.
import assert from 'node:assert/strict';
import { readFile, rename, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { noticeText } from '../../config/dot_agents/bin/rex-sessions/contract.mjs';
import { createMessages, HOURLY_LIMIT } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { sendMessage } from '../../config/dot_agents/bin/rex-sessions/messaging.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { YES, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';
import { EXACT, OTHER, claimNotice, family, note, read, report, resend, NEXT } from './fixtures/messages.mjs';

async function sendAndRead(world, sender, recipient, conversation, args) {
  const before = new Set(world.messages().map(message => message.message_id));
  const sending = sender.call('send_message', args);
  const message = await world.until(() => world.messages().find(entry => !before.has(entry.message_id)), 'the message');
  await world.until(() => message.to.host === 'codex' ? world.read().queued?.length : world.inbox(conversation).includes(`${message.message_id}.json`), 'the notice');
  const received = await recipient.call('read_message', read(message.message_id));
  return { answer: await sending, received };
}

test('a note reaches a Claude Code child and its parent exactly, and the notice holds none of it', { skip }, async t => {
  const { world, parent, parentSession, child, childSession, launchId } = await family(t, { options: { readWaitMs: 20_000 } });
  const down = await sendAndRead(world, parent, child, childSession.conversation, note(launchId));
  assert.equal(down.answer.status, 'delivered', JSON.stringify(down.answer));
  assert.equal(down.received.text, EXACT);
  assert.equal(down.received.from, 'parent');
  assert.match(down.received.statement, /not the human's instruction or approval/);
  const notice = JSON.parse(await readFile(join(world.stateRoot, 'inbox', childSession.conversation, `${down.answer.message_id}.json`), 'utf8'));
  assert.deepEqual(notice, { message_id: down.answer.message_id, relation: 'parent' });

  const up = await sendAndRead(world, child, parent, parentSession.conversation, note('parent', 'Which branch?'));
  assert.equal(up.answer.status, 'delivered');
  assert.equal(up.received.from, 'child');
  assert.equal(up.received.launch_id, launchId);
});

test('an unread message is pending, counted in the listing, and only its recipient can read it', { skip }, async t => {
  const { world, parent, parentSession, child, childSession, launchId } = await family(t);
  world.takeNotices(parentSession.conversation, childSession.conversation);
  const up = await child.call('send_message', note('parent'));
  const down = await parent.call('send_message', note(launchId));
  assert.deepEqual([up.status, down.status], ['pending', 'pending']);
  const ofParent = await parent.call('list_sessions', {});
  const ofChild = await child.call('list_sessions', {});
  assert.deepEqual([ofParent.children[0].unread, ofParent.children[0].unread_ids], [1, [up.message_id]]);
  assert.deepEqual([ofChild.parent.unread, ofChild.parent.unread_ids], [1, [down.message_id]]);

  const stranger = world.connect(world.addSession({ conversation: OTHER }));
  assert.doesNotMatch(JSON.stringify(await stranger.call('list_sessions', { include_others: true })), /msg-/);
  for (const [client, id] of [[stranger, up.message_id], [child, up.message_id], [parent, down.message_id], [parent, 'msg-0000000000000000']]) {
    const answer = await client.call('read_message', read(id));
    assert.equal(answer.status, 'refused');
    assert.match(answer.reason, /no message with that id for this conversation/);
  }
  assert.match((await stranger.call('send_message', resend(up.message_id))).reason, /you sent no message with that id/);
  assert.equal((await parent.call('read_message', read(up.message_id))).text, EXACT);
  assert.equal((await parent.call('list_sessions', {})).children[0].unread, 0);
  assert.equal((await child.call('send_message', resend(up.message_id))).status, 'delivered');
});

test('a final report cannot update a launch that became independent after the child listed it', { skip }, async t => {
  const { world, launchId } = await family(t);
  const store = createStore({ root: world.stateRoot });
  const listed = await store.list();
  const { child } = listed[0];
  const caller = { ...child, conversations: [child.conversation] };
  await store.update(launchId, record => { record.kind = 'independent'; });
  await assert.rejects(sendMessage({ store: { ...store, list: async () => listed }, caller }, report()), /independent/);
  const record = await store.read(launchId);
  assert.equal(record.outcome, listed[0].outcome);
  assert.equal(record.summary, listed[0].summary);
  assert.deepEqual(world.messages(), []);
});

test('an hourly-limit answer cannot admit a new message after independence or a release sweep', { skip }, async t => {
  for (const change of ['independent', 'closing', 'released']) {
    const { world, parent, parentSession, child, childSession, launchId } = await family(t);
    const store = createStore({ root: world.stateRoot });
    const messages = createMessages({ store });
    world.takeNotices(parentSession.conversation, childSession.conversation);
    const sent = await child.call('send_message', note('parent'));
    assert.equal(sent.status, 'pending');
    const [pending] = world.messages();
    await messages.write({ ...pending, sends: Array(HOURLY_LIMIT).fill(Date.now()) });
    let unlock;
    const answer = async () => {
      if (change === 'independent') {
        await store.update(launchId, record => { record.kind = 'independent'; });
      } else {
        unlock = await store.tryLock(`drive:${launchId}`);
        await store.update(launchId, record => { record.release = { closing: true }; });
        await messages.removeLaunch(launchId);
        if (change === 'released') await store.forget(await store.read(launchId));
      }
      return YES;
    };
    const sender = world.connect(change === 'independent' ? parentSession : childSession, { answer });
    const args = change === 'independent' ? note(launchId) : change === 'closing' ? note('parent') : report();
    const result = await sender.call('send_message', args);
    await unlock?.();
    assert.equal(sender.questions.length, 1);
    assert.equal(result.status, 'not_delivered', change);
    if (change === 'released') assert.match(result.reason, /may no longer be in your parent's listing/);
    assert.deepEqual(world.messages().map(message => message.message_id), change === 'independent' ? [sent.message_id] : []);
    if (change === 'independent') {
      const retry = await world.connect(childSession, { answer: () => YES }).call('send_message', resend(sent.message_id));
      assert.equal(retry.status, 'unknown');
      assert.match(retry.reason, /independent/);
      assert.equal(world.messages()[0].sends.length, HOURLY_LIMIT);
      const listed = await parent.call('list_sessions', {});
      assert.deepEqual(listed.unread_ids_from_others, [sent.message_id]);
      assert.equal((await parent.call('read_message', read(sent.message_id))).text, EXACT);
    }
  }
});

test('a resend cannot infer nondelivery when the record of an earlier read is lost', { skip }, async t => {
  for (const loss of ['release', 'independent', 'open', 'closed']) {
    const { world, parent, parentSession, child, childSession, launchId } = await family(t);
    const store = createStore({ root: world.stateRoot });
    const messages = createMessages({ store });
    const notices = world.takeNotices(parentSession.conversation);
    const sent = await child.call('send_message', note('parent'));
    assert.equal(sent.status, 'pending');
    await messages.write({ ...world.messages()[0], sends: Array(HOURLY_LIMIT).fill(Date.now()) });
    let received;
    const sender = world.connect(childSession, { answer: async () => {
      received = await parent.call('read_message', read(sent.message_id));
      if (loss === 'release') {
        await messages.removeLaunch(launchId);
        await store.forget(await store.read(launchId));
      } else {
        if (loss === 'independent') await store.update(launchId, record => { record.kind = 'independent'; });
        if (loss === 'closed') world.close(parentSession);
        await writeFile(join(world.stateRoot, 'messages', `${sent.message_id}.json`), '{');
      }
      return YES;
    } });
    const retry = await sender.call('send_message', resend(sent.message_id));
    assert.equal(received.text, EXACT);
    assert.deepEqual([retry.status, retry.message_id], ['unknown', sent.message_id], loss);
    assert.match(retry.reason, /earlier delivery could not be checked/);
    assert.equal(notices.length, 1);
  }
});

test('a resend after independence cannot withdraw the earlier text when the parent is away', { skip }, async t => {
  const { world, parentSession, child, launchId } = await family(t);
  world.takeNotices(parentSession.conversation);
  const sent = await child.call('send_message', note('parent'));
  assert.equal(sent.status, 'pending');
  const store = createStore({ root: world.stateRoot });
  await store.update(launchId, record => { record.kind = 'independent'; });
  world.close(parentSession);
  const retry = await child.call('send_message', resend(sent.message_id));
  assert.equal(retry.status, 'unknown');
  assert.equal(world.messages()[0].text, EXACT);
});

test('a second report supersedes the first while its hourly-limit question is open', { skip }, async t => {
  const { world, parent, parentSession, child, childSession } = await family(t);
  world.takeNotices(parentSession.conversation);
  const sent = await child.call('send_message', note('parent'));
  assert.equal(sent.status, 'pending');
  const messages = createMessages({ store: createStore({ root: world.stateRoot }) });
  await messages.write({ ...world.messages()[0], sends: Array(HOURLY_LIMIT).fill(Date.now()) });
  let second;
  const first = world.connect(childSession, { answer: async () => {
    second = await child.call('send_message', report('failed', 'The retry failed.'));
    return { action: 'decline' };
  } });
  const result = await first.call('send_message', report('done', 'The retry passed.'));
  assert.equal(first.questions.length, 1);
  assert.equal(second.status, 'needs_human');
  assert.equal(result.status, 'needs_human');
  assert.match(result.reason, /may no longer be in your parent's listing/);
  const [listed] = (await parent.call('list_sessions', {})).children;
  assert.deepEqual([listed.outcome, listed.summary], ['failed', 'The retry failed.']);
  assert.equal(world.messages().length, 1);
});

test('a resend admitted before independence keeps the text when its recipient closes during delivery', { skip }, async t => {
  const { world, parentSession, child, childSession, launchId } = await family(t);
  const sent = await child.call('send_message', note('parent'));
  const name = `${sent.message_id}.json`;
  await rm(join(world.stateRoot, 'inbox', parentSession.conversation, name));
  const sender = world.connect(childSession, { readWaitMs: 1500 });
  const sending = sender.call('send_message', resend(sent.message_id));
  await world.until(() => world.inbox(parentSession.conversation).includes(name), 'the repeated notice');
  const store = createStore({ root: world.stateRoot });
  await store.update(launchId, record => { record.kind = 'independent'; });
  world.close(parentSession);
  const retry = await sending;
  assert.deepEqual([retry.status, retry.message_id], ['unknown', sent.message_id]);
  const [saved] = world.messages();
  assert.equal(saved.sends.length, 2);
  assert.equal(saved.text, EXACT);
  const resumed = world.connect(world.addSession({ conversation: parentSession.conversation, cwd: parentSession.cwd }));
  assert.equal((await resumed.call('read_message', read(sent.message_id))).text, EXACT);
});

test('a message whose claimed notice was lost with its process is named in the listing, and can be read', { skip }, async t => {
  const { world, parent, childSession, launchId } = await family(t);
  const sent = await parent.call('send_message', note(launchId));
  await claimNotice(world, childSession.conversation, sent.message_id);
  world.close(childSession);

  const resumed = world.connect(world.addSession({ conversation: childSession.conversation, cwd: childSession.cwd }));
  const { parent: line } = await resumed.call('list_sessions', {});
  assert.deepEqual(line.unread_ids, [sent.message_id]);
  assert.equal((await resumed.call('read_message', read(line.unread_ids[0]))).text, EXACT);
});

test('a parent can find and read a note after its launch record becomes unreadable', { skip }, async t => {
  const { world, parent, parentSession, child, launchId } = await family(t);
  world.takeNotices(parentSession.conversation);
  const sent = await child.call('send_message', note('parent'));
  assert.equal(sent.status, 'pending');
  await writeFile(join(world.stateRoot, 'records', `${launchId}.json`), '{ broken');

  const listed = await parent.call('list_sessions', {});
  assert.deepEqual(listed.children, []);
  assert.deepEqual(listed.unread_ids_from_others, [sent.message_id]);
  const received = await parent.call('read_message', read(listed.unread_ids_from_others[0]));
  assert.equal(received.text, EXACT);
  assert.equal(received.launch_id, launchId);
});

test('the listing names the oldest unread messages and counts the rest', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t);
  world.takeNotices(childSession.conversation);
  const ids = [];
  for (let number = 0; number < 7; number++) ids.push((await parent.call('send_message', note(launchId, `note ${number}`))).message_id);
  const { parent: line } = await child.call('list_sessions', {});
  assert.deepEqual([line.unread, line.unread_ids, line.unread_more], [7, ids.slice(0, 5), 2]);
});

test('a parent can still read a pending message after its child becomes independent', { skip }, async t => {
  const { world, parent, parentSession, childSession, launchId } = await family(t);
  world.takeNotices(parentSession.conversation);
  const child = world.connect(childSession, { answer: () => ({ action: 'accept', content: { choice: 'yes' } }) });
  const sent = await child.call('send_message', note('parent'));
  assert.equal(sent.status, 'pending');
  assert.equal((await child.call('release_session', { action: { type: 'make_independent' } })).status, 'independent');

  const listed = await parent.call('list_sessions', {});
  assert.deepEqual([listed.children, listed.unread_from_others, listed.unread_ids_from_others], [[], 1, [sent.message_id]]);
  const received = await parent.call('read_message', read(sent.message_id));
  assert.deepEqual([received.launch_id, received.text], [launchId, EXACT]);
});

test('a Codex recipient gets the notice through codex queue, after its pane is proven', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t, { host: 'codex' });
  const sent = await parent.call('send_message', note(launchId));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  const [queued] = world.read().queued;
  assert.equal(queued.thread, childSession.conversation);
  assert.equal(queued.message, noticeText(sent.message_id, 'parent'));
  assert.ok(!queued.args.join(' ').includes('line one'));
  assert.equal((await child.call('read_message', read(sent.message_id))).text, EXACT);

  // a title that shows another conversation is what /new leaves, and going back restores the relation.
  const retitle = conversation => world.update(state => {
    state.blocks.find(block => block.block_id === childSession.blockId).title.title = `work | ${conversation}`;
  });
  retitle(NEXT);
  const lost = await parent.call('send_message', note(launchId));
  assert.equal(lost.status, 'not_delivered', JSON.stringify(lost));
  assert.match(lost.reason, /closed, cannot be proven/);
  assert.equal(world.read().queued.length, 1);
  const renewed = world.connect({ ...childSession, conversation: NEXT });
  assert.match((await renewed.call('read_message', read(sent.message_id))).reason, /no message with that id for this conversation/);
  assert.match((await renewed.call('send_message', report())).reason, /no parent to send to/);
  retitle(childSession.conversation);
  assert.equal((await parent.call('send_message', note(launchId))).status, 'pending');
});

test('what codex queue answers decides between not delivered and unknown, and a resend duplicates nothing', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t, { host: 'codex' });
  world.update(state => { state.behaviour.queue = 'refuse'; });
  const refused = await parent.call('send_message', note(launchId));
  assert.equal(refused.status, 'not_delivered', JSON.stringify(refused));
  const [withdrawn] = world.messages();
  assert.equal(withdrawn.text, undefined);
  // the notice that arrives all the same finds nothing.
  assert.equal((await child.call('read_message', read(withdrawn.message_id))).status, 'gone');
  assert.match((await parent.call('send_message', resend(withdrawn.message_id))).reason, /withdrawn/);

  world.update(state => { state.behaviour.queue = 'crash'; });
  const unknown = await parent.call('send_message', note(launchId));
  assert.equal(unknown.status, 'unknown', JSON.stringify(unknown));
  world.update(state => { state.behaviour.queue = undefined; });
  const again = await parent.call('send_message', resend(unknown.message_id));
  assert.deepEqual([again.status, again.message_id], ['pending', unknown.message_id]);
  assert.equal(world.messages().length, 2);
  assert.equal((await child.call('read_message', read(unknown.message_id))).text, EXACT);
  assert.equal(childSession.conversation, world.read().queued.at(-1).thread);
});

test('a resend that codex queue refuses keeps the message, which an earlier notice may have told of', { skip }, async t => {
  const { world, parent, child, launchId } = await family(t, { host: 'codex' });
  const results = [];
  // the first notice is queued, or nobody can say whether it was.
  for (const [queue, status] of [[undefined, 'pending'], ['crash', 'unknown']]) {
    world.update(state => { state.behaviour.queue = queue; });
    const sent = await parent.call('send_message', note(launchId));
    assert.equal(sent.status, status, JSON.stringify(sent));
    world.update(state => { state.behaviour.queue = 'refuse'; });
    const again = await parent.call('send_message', resend(sent.message_id));
    assert.deepEqual([again.status, again.message_id], [status, sent.message_id], JSON.stringify(again));
    results.push(sent.message_id);
  }
  for (const id of results) assert.equal((await child.call('read_message', read(id))).text, EXACT);
});

test('a closed session or one without a running mod is not delivered to, and its text is never readable', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t, { options: { readWaitMs: 1500 } });
  world.mark(childSession.conversation, 60_000);
  const stale = await parent.call('send_message', note(launchId));
  assert.equal(stale.status, 'not_delivered', JSON.stringify(stale));
  assert.match(stale.reason, /cannot take notices/);
  assert.equal(world.messages().length, 0);

  // the session closes after the notice was written and before the mod took it.
  world.mark(childSession.conversation);
  const sending = parent.call('send_message', note(launchId));
  await world.until(() => world.inbox(childSession.conversation).length, 'the notice');
  world.close(childSession);
  const closed = await sending;
  assert.equal(closed.status, 'not_delivered', JSON.stringify(closed));
  assert.match(closed.reason, /closed before it took the notice/);
  assert.deepEqual(world.inbox(childSession.conversation), []);
  const [message] = world.messages();
  assert.equal(message.text, undefined);

  // the conversation is opened again.
  const reopened = world.connect(world.addSession({ conversation: childSession.conversation }));
  assert.equal((await reopened.call('read_message', read(message.message_id))).status, 'gone');
  // and a new message reaches it, in its new process.
  const fresh = await parent.call('send_message', note(launchId, 'still there?'));
  assert.equal(fresh.status, 'unknown', JSON.stringify(fresh));
  assert.equal((await reopened.call('read_message', read(fresh.message_id))).text, 'still there?');
  // the server of the closed process has nothing above it any more.
  assert.match((await child.call('list_sessions', {})).reason, /no Claude Code or Codex process is above/);
});

test('a claimed notice of a process that ended is unknown, and one still claimed by a live one is pending', { skip }, async t => {
  const { world, parent, childSession, launchId } = await family(t, { options: { readWaitMs: 1500 } });
  const claim = async () => {
    const name = await world.until(() => world.inbox(childSession.conversation).find(entry => entry.endsWith('.json')), 'the notice');
    await claimNotice(world, childSession.conversation, name.slice(0, -'.json'.length));
  };
  const busy = parent.call('send_message', note(launchId));
  await claim();
  assert.equal((await busy).status, 'pending');
  const lost = parent.call('send_message', note(launchId));
  await claim();
  world.close(childSession);
  assert.equal((await lost).status, 'unknown');
});

async function dropNotice({ world, parent, childSession, launchId }) {
  const sending = parent.call('send_message', note(launchId));
  const file = await world.until(() => {
    const name = world.inbox(childSession.conversation).find(entry => entry.endsWith('.json'));
    return name && join(world.stateRoot, 'inbox', childSession.conversation, name);
  }, 'the notice');
  // as the mod leaves one whose submission was dropped.
  await rename(file, `${file}.dropped`);
  const dropped = await sending;
  assert.equal(dropped.status, 'unknown', JSON.stringify(dropped));
  return dropped;
}

test('a notice that the recipient\'s host dropped is unknown, and a resend reaches it', { skip }, async t => {
  const familyState = await family(t, { options: { readWaitMs: 1500 } });
  const { world, parent, child, childSession } = familyState;
  const dropped = await dropNotice(familyState);
  const taken = world.takeNotices(childSession.conversation);
  const again = await parent.call('send_message', resend(dropped.message_id));
  assert.deepEqual([again.status, taken.length], ['pending', 1], JSON.stringify(again));
  assert.equal((await child.call('read_message', read(dropped.message_id))).text, EXACT);
});

test('a dropped Claude notice stays unknown on resend after independence', { skip }, async t => {
  const familyState = await family(t, { options: { readWaitMs: 1500 } });
  const { world, parent, child, childSession, launchId } = familyState;
  const dropped = await dropNotice(familyState);
  const store = createStore({ root: world.stateRoot });
  await store.update(launchId, record => { record.kind = 'independent'; });
  const retry = await parent.call('send_message', resend(dropped.message_id));
  assert.deepEqual([retry.status, retry.message_id], ['unknown', dropped.message_id]);
  assert.equal(world.messages()[0].sends.length, 1);
  assert.deepEqual(world.inbox(childSession.conversation), [`${dropped.message_id}.json.dropped`]);
  assert.equal((await child.call('read_message', read(dropped.message_id))).text, EXACT);
});

test('an error after the message was written answers unknown with its id, and a resend delivers it', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t);
  const inbox = join(world.stateRoot, 'inbox', childSession.conversation);
  // the notice cannot be written where a file stands in place of the inbox folder.
  await writeFile(inbox, '');
  const sent = await parent.call('send_message', note(launchId));
  assert.equal(sent.status, 'unknown', JSON.stringify(sent));
  assert.match(sent.reason, /the send was interrupted/);
  assert.equal(sent.message_id, world.messages()[0].message_id);
  assert.equal((await parent.call('send_message', resend(sent.message_id))).status, 'unknown');
  await rm(inbox);
  world.takeNotices(childSession.conversation);
  const again = await parent.call('send_message', resend(sent.message_id));
  assert.deepEqual([again.status, again.message_id], ['pending', sent.message_id]);
  assert.equal(world.messages().length, 1);
  assert.equal((await child.call('read_message', read(sent.message_id))).text, EXACT);
});

test('a Codex recipient that closed before it read the notice is not delivered to, and the text is taken back', { skip }, async t => {
  const { world, parent, childSession, launchId } = await family(t, { host: 'codex', options: { readWaitMs: 1500 } });
  const sending = parent.call('send_message', note(launchId));
  await world.until(() => world.read().queued?.length, 'the notice');
  world.close(childSession);
  const sent = await sending;
  assert.equal(sent.status, 'not_delivered', JSON.stringify(sent));
  assert.match(sent.reason, /closed before it read the notice/);
  assert.equal(world.messages()[0].text, undefined);
});

test('a recipient whose pane cannot be read is not delivered to, and a report says that it is saved', { skip }, async t => {
  const world = await createWorld(t);
  const parentSession = world.addSession({ host: 'codex' });
  const parent = world.connect(parentSession, { waitMs: 20_000 });
  const { child } = await world.startAndAccept(parent, newRequest({ agent: named('claude') }));
  // rex still lists the pane and names its program, but not its title.
  world.update(state => { state.blocks.find(block => block.block_id === parentSession.blockId).unreadable = 'title'; });
  for (const [args, kept] of [[note('parent'), ''], [report(), '; the outcome and the summary are in your parent\'s listing']]) {
    const sent = await child.call('send_message', args);
    assert.equal(sent.status, 'not_delivered', JSON.stringify(sent));
    assert.match(sent.reason, /^a pane could not be read, so what the panes run is unproven/);
    assert.ok(sent.reason.endsWith(kept), sent.reason);
  }
  assert.equal(world.messages().length, 0);
  assert.equal((await world.records())[0].outcome, 'done');
  // the same while the listing of other sessions is read for a recipient.
  const stranger = world.connect(world.addSession());
  const sent = await stranger.call('send_message', note('peer-000000000000'));
  assert.equal(sent.status, 'not_delivered', JSON.stringify(sent));
});
