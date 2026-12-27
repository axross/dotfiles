// notes, reports and resends: what reaches the recipient, who may read it and what the sender is told.
import assert from 'node:assert/strict';
import { readFile, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { stateRoot } from '../../config/dot_claude/mods/rex-sessions/hooks/state-root.mjs';
import { noticeText } from '../../config/dot_agents/bin/rex-sessions/contract.mjs';
import { UNRELATED_TEXT_LIMIT } from '../../config/dot_agents/bin/rex-sessions/messaging.mjs';
import { createMessages } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { defaultStateRoot } from '../../config/dot_agents/bin/rex-sessions/platform.mjs';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { CALLER_CONVERSATION, YES, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const EXACT = 'line one\nline "two"\tand \'three\' cost $HOME `x`\r\nend\n';
const note = (to, text = EXACT) => ({ message: { type: 'note', to, text } });
const report = (outcome = 'done', text = 'Traced it.') => ({ message: { type: 'report', outcome, text } });
const resend = id => ({ message: { type: 'resend', message_id: id } });
const read = id => ({ message_id: id });
const OTHER = '22222222-2222-4222-8222-222222222222';
const NEXT = '77777777-7777-4777-8777-777777777777';
const DAY_MS = 24 * 60 * 60 * 1000;

// a parent and the child that it started, both connected.
async function family(t, { host = 'claude', options } = {}) {
  const world = await createWorld(t);
  const parentSession = world.addSession();
  const parent = world.connect(parentSession, { waitMs: 20_000, ...options });
  const started = await world.startAndAccept(parent, newRequest({ agent: named(host) }));
  assert.equal(started.answer.status, 'started', JSON.stringify(started.answer));
  const child = world.connect(started.session, options);
  return { world, parent, parentSession, child, childSession: started.session, launchId: started.answer.launch_id };
}

// waits for the notice, then reads it as the recipient would.
async function sendAndRead(world, sender, recipient, conversation, args) {
  const before = new Set(world.messages().map(message => message.message_id));
  const sending = sender.call('send_message', args);
  const message = await world.until(() => world.messages().find(entry => !before.has(entry.message_id)), 'the message');
  await world.until(() => message.to.host === 'codex' ? world.read().queued?.length : world.inbox(conversation).includes(`${message.message_id}.json`), 'the notice');
  const received = await recipient.call('read_message', read(message.message_id));
  return { answer: await sending, received };
}

test('the server and the mod agree on the state directory', () => {
  assert.equal(stateRoot('/Users/me', false), defaultStateRoot('/Users/me', 'darwin'));
  assert.equal(stateRoot('C:\\Users\\me', true), defaultStateRoot('C:\\Users\\me', 'win32'));
});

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
  assert.equal((await parent.call('list_sessions', {})).children[0].unread, 1);
  assert.equal((await child.call('list_sessions', {})).parent.unread, 1);

  const stranger = world.connect(world.addSession({ conversation: OTHER }));
  for (const [client, id] of [[stranger, up.message_id], [child, up.message_id], [parent, down.message_id], [parent, 'msg-0000000000000000']]) {
    const answer = await client.call('read_message', read(id));
    assert.equal(answer.status, 'refused');
    assert.match(answer.reason, /no message with that id for this conversation/);
  }
  assert.equal((await stranger.call('send_message', resend(up.message_id))).status, 'refused');
  assert.equal((await parent.call('read_message', read(up.message_id))).text, EXACT);
  assert.equal((await parent.call('list_sessions', {})).children[0].unread, 0);
  assert.equal((await child.call('send_message', resend(up.message_id))).status, 'delivered');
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
  assert.equal(world.read().queued.length, 1);
  const renewed = world.connect({ ...childSession, conversation: NEXT });
  assert.equal((await renewed.call('read_message', read(sent.message_id))).status, 'refused');
  assert.equal((await renewed.call('send_message', report())).status, 'refused');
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

test('a closed session or one without a running mod is not delivered to, and its text is never readable', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t, { options: { readWaitMs: 1500 } });
  world.mark(childSession.conversation, 60_000);
  const stale = await parent.call('send_message', note(launchId));
  assert.equal(stale.status, 'not_delivered', JSON.stringify(stale));
  assert.equal(world.messages().length, 0);

  // the session closes after the notice was written and before the mod took it.
  world.mark(childSession.conversation);
  const sending = parent.call('send_message', note(launchId));
  await world.until(() => world.inbox(childSession.conversation).length, 'the notice');
  world.close(childSession);
  const closed = await sending;
  assert.equal(closed.status, 'not_delivered', JSON.stringify(closed));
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
  assert.equal((await child.call('list_sessions', {})).status, 'refused');
});

test('a claimed notice of a process that ended is unknown, and one still claimed by a live one is pending', { skip }, async t => {
  const { world, parent, childSession, launchId } = await family(t, { options: { readWaitMs: 1500 } });
  const claim = async () => {
    const [name] = await world.until(() => world.inbox(childSession.conversation).filter(entry => entry.endsWith('.json')).length && world.inbox(childSession.conversation).filter(entry => entry.endsWith('.json')), 'the notice');
    const file = join(world.stateRoot, 'inbox', childSession.conversation, name);
    await writeFile(`${file}.claimed`, await readFile(file));
    await (await import('node:fs/promises')).rm(file);
  };
  const busy = parent.call('send_message', note(launchId));
  await claim();
  assert.equal((await busy).status, 'pending');
  const lost = parent.call('send_message', note(launchId));
  await claim();
  world.close(childSession);
  assert.equal((await lost).status, 'unknown');
});

test('a Claude Code session keeps its relations over a /clear and not over a resume', { skip }, async t => {
  const { world, parent, parentSession, childSession, launchId } = await family(t);
  const taken = world.takeNotices(parentSession.conversation, childSession.conversation, NEXT, '88888888-8888-4888-8888-888888888888', OTHER);
  const noticed = (conversation, id) => taken.some(notice => notice.conversation === conversation && notice.message_id === id);
  const before = await parent.call('send_message', note(launchId, 'sent before the clear'));
  const cleared = world.become(childSession, NEXT, { isCleared: true });
  const child = world.connect(cleared);
  assert.equal((await child.call('list_sessions', {})).parent.unread, 1);
  assert.equal((await child.call('read_message', read(before.message_id))).text, 'sent before the clear');
  assert.equal((await child.call('accept_assignment', { launch_id: launchId })).launch_id, launchId);
  const after = await parent.call('send_message', note(launchId));
  assert.equal(after.status, 'pending', JSON.stringify(after));
  assert.ok(noticed(NEXT, after.message_id));
  assert.equal((await child.call('send_message', report())).status, 'pending');

  // the parent clears too: its child stays its child.
  const nextParent = world.connect(world.become(parentSession, '88888888-8888-4888-8888-888888888888', { isCleared: true }));
  assert.equal((await nextParent.call('list_sessions', {})).children[0].outcome, 'done');
  assert.equal((await nextParent.call('send_message', note(launchId))).status, 'pending');

  // back in the earlier conversation the relation is the recorded one again.
  const back = world.become(cleared, childSession.conversation);
  const earlier = await nextParent.call('send_message', note(launchId));
  assert.ok(noticed(childSession.conversation, earlier.message_id));
  assert.equal((await world.connect(back).call('read_message', read(earlier.message_id))).status, 'read');

  // a conversation that was only opened there is nobody's child.
  const resumed = world.become(back, OTHER);
  assert.equal((await world.connect(resumed).call('send_message', report())).status, 'refused');
  assert.equal((await nextParent.call('send_message', note(launchId))).status, 'not_delivered');
});

test('a report stays with the parent even when it cannot be delivered, and only a child sends one', { skip }, async t => {
  const { world, parent, parentSession, child, launchId } = await family(t);
  world.close(parentSession);
  const answer = await child.call('send_message', report('failed', 'The fix does not hold.'));
  assert.equal(answer.status, 'not_delivered', JSON.stringify(answer));
  assert.match(answer.reason, /in your parent's listing/);
  const listed = await world.connect(world.addSession()).call('list_sessions', {});
  assert.deepEqual([listed.children[0].outcome, listed.children[0].summary], ['failed', 'The fix does not hold.']);
  assert.equal(listed.children[0].launch_id, launchId);
  const stranger = world.connect(world.addSession({ conversation: OTHER }));
  for (const args of [report(), note('parent'), note(launchId)]) assert.equal((await stranger.call('send_message', args)).status, 'refused');
  assert.equal((await parent.call('send_message', report())).status, 'refused');
});

test('a text that is too long or holds a control character is refused with the reason', { skip }, async t => {
  const { world, parentSession, child } = await family(t);
  world.takeNotices(parentSession.conversation);
  assert.match((await child.call('send_message', note('parent', 'x'.repeat(8001)))).reason, /longer than 8000 characters/);
  for (const character of ['\u0000', '\u0007', '\u001b', '\u007f', '\u0085', '\f']) {
    assert.match((await child.call('send_message', note('parent', `a${character}b`))).reason, /control character/);
  }
  assert.equal(world.messages().length, 0);
  assert.equal((await child.call('send_message', note('parent', '\u{1F600}'.repeat(8000)))).status, 'pending');
});

// the notices of the last hour between two sessions, as stored messages.
async function fill(world, one, count) {
  const sends = Array(count).fill(Date.now() - 60_000);
  const message = { ...one, message_id: 'msg-00000000000000ff', sends };
  await writeFile(join(world.stateRoot, 'messages', `${message.message_id}.json`), JSON.stringify(message));
}

test('over the hourly limit a message waits for the human\'s yes, also with two senders at once', { skip }, async t => {
  const { world, parent, parentSession, child, childSession, launchId } = await family(t);
  world.takeNotices(parentSession.conversation, childSession.conversation);
  const first = await child.call('send_message', note('parent'));
  await fill(world, world.messages()[0], 18);
  // the twentieth and the twenty-first, from both sides at once.
  const answers = await Promise.all([parent.call('send_message', note(launchId)), child.call('send_message', note('parent'))]);
  assert.deepEqual(answers.map(answer => answer.status).sort(), ['needs_human', 'pending']);
  assert.equal(parent.questions.length + child.questions.length, 1);
  assert.equal(first.status, 'pending');
  assert.equal(world.messages().flatMap(message => message.sends).length, 20);
});

test('the question over the limit sends only on a yes', { skip }, async t => {
  const world = await createWorld(t);
  let reply = { action: 'decline' };
  const parent = world.connect(world.addSession(), { waitMs: 20_000, answer: () => reply });
  const started = await world.startAndAccept(parent, newRequest({ agent: named('claude') }));
  const launchId = started.answer.launch_id;
  world.takeNotices(started.session.conversation);
  await parent.call('send_message', note(launchId));
  await fill(world, world.messages()[0], 19);
  const stored = world.messages().length;
  const declined = await parent.call('send_message', note(launchId));
  assert.equal(declined.status, 'needs_human', JSON.stringify(declined));
  assert.equal(world.messages().length, stored);
  assert.match(parent.questions.at(-1).message, /More than 20 messages/);
  reply = YES;
  assert.equal((await parent.call('send_message', note(launchId))).status, 'pending');
});

// another open session, in a named pane of its own.
function stranger(world, { host = 'claude', conversation = OTHER, title } = {}) {
  const session = world.addSession({ host, conversation });
  world.update(state => {
    const pane = state.blocks.find(block => block.block_id === session.blockId);
    pane.label = 'Review';
    if (title) pane.title.title = `work | ${title}`;
  });
  return session;
}

test('an unrelated session is messaged only after the human saw the recipient and the whole text', { skip }, async t => {
  const world = await createWorld(t);
  let reply = { action: 'decline' };
  const caller = world.addSession();
  const client = world.connect(caller, { answer: () => reply });
  const session = stranger(world);
  const { others } = await client.call('list_sessions', { include_others: true });
  const [{ to, name }] = others;
  assert.match(to, /^peer-[0-9a-f]{12}$/);
  assert.equal(name, 'Main / Work / Review');
  assert.ok(!JSON.stringify(others).includes(OTHER));

  assert.equal((await client.call('send_message', note(to))).status, 'needs_human');
  assert.equal(world.messages().length, 0);
  assert.deepEqual(world.inbox(OTHER), []);
  const { message: question, requestedSchema } = client.questions[0];
  assert.match(question, /Claude Code session in Rex session "Main", tab "Work", pane "Review"\?/);
  assert.ok(question.endsWith(`\n\n${EXACT}`));
  assert.equal(requestedSchema.properties.choice.default, 'no');
  assert.equal((await world.connect(caller, { capabilities: {} }).call('send_message', note(to))).status, 'needs_human');

  const long = await client.call('send_message', note(to, 'x'.repeat(UNRELATED_TEXT_LIMIT + 1)));
  assert.match(long.reason, /over the limit of 1500 for a session that is not your parent or child/);
  assert.equal(client.questions.length, 1);

  reply = YES;
  world.takeNotices(OTHER);
  const sent = await client.call('send_message', note(to));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  const recipient = world.connect(session);
  assert.equal((await recipient.call('list_sessions', {})).unread_from_others, 1);
  // a resend asks again.
  reply = { action: 'cancel' };
  assert.equal((await client.call('send_message', resend(sent.message_id))).status, 'needs_human');
  assert.equal(client.questions.length, 3);
  const received = await recipient.call('read_message', read(sent.message_id));
  assert.deepEqual([received.from, received.text], ['other', EXACT]);
  assert.equal((await client.call('send_message', note('peer-000000000000'))).status, 'not_delivered');
});

test('a Codex session whose title cuts its id is reachable only when a launch record names it', { skip }, async t => {
  const world = await createWorld(t);
  const cut = conversation => `${conversation.slice(0, 29)}...`;
  const owner = world.addSession({ conversation: '99999999-9999-4999-8999-999999999999' });
  const started = await world.startAndAccept(world.connect(owner, { waitMs: 20_000 }), newRequest({ agent: named('codex') }));
  world.update(state => {
    const pane = state.blocks.find(block => block.block_id === started.pane.block_id);
    pane.title.title = `work | ${cut(started.session.conversation)}`;
  });
  stranger(world, { host: 'codex', title: cut(OTHER) });
  const client = world.connect(world.addSession(), { answer: () => YES });
  const { others } = await client.call('list_sessions', { include_others: true });
  const codex = others.filter(other => other.host === 'codex');
  assert.deepEqual(codex.map(other => Boolean(other.to)).sort(), [false, true]);
  const sent = await client.call('send_message', note(codex.find(other => other.to).to));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  assert.equal(world.read().queued[0].thread, started.session.conversation);
});

test('a text past its age cannot be read, and the next server run removes it', { skip }, async t => {
  const { world, parent, child, childSession, launchId } = await family(t);
  const sent = await parent.call('send_message', note(launchId));
  await child.call('send_message', report('done', 'an old summary'));
  const age = async (file, change) => {
    const value = JSON.parse(await readFile(file, 'utf8'));
    change(value, Date.now() - 8 * DAY_MS);
    await writeFile(file, JSON.stringify(value));
  };
  for (const message of world.messages()) {
    await age(join(world.stateRoot, 'messages', `${message.message_id}.json`), (value, at) => { value.created_at = at; });
  }
  await age(join(world.stateRoot, 'records', `${launchId}.json`), (value, at) => { value.reported_at = at; });
  const leftover = join(world.stateRoot, 'inbox', childSession.conversation, `${sent.message_id}.json`);
  await utimes(leftover, new Date(Date.now() - 8 * DAY_MS), new Date(Date.now() - 8 * DAY_MS));

  // a server that only starts removes the texts.
  await world.connect(childSession).ready;
  await world.until(() => world.messages().every(message => message.text === undefined), 'the sweep');
  assert.equal((await child.call('read_message', read(sent.message_id))).status, 'expired');
  assert.match((await parent.call('send_message', resend(sent.message_id))).reason, /expired 7 days/);
  const listed = (await parent.call('list_sessions', {})).children[0];
  assert.deepEqual([listed.outcome, listed.summary, listed.summary_expired], ['done', undefined, true]);
  assert.equal((await child.call('list_sessions', {})).parent.expired, 1);
  assert.deepEqual(world.inbox(childSession.conversation).filter(name => name.startsWith(sent.message_id)), []);
});

test('a read and a withdrawal of one message leave exactly one winner', { skip }, async t => {
  const world = await createWorld(t);
  const store = createStore({ root: world.stateRoot });
  await store.init();
  const messages = createMessages({ store });
  const party = { host: 'claude', conversation: CALLER_CONVERSATION };
  await Promise.all(Array.from({ length: 30 }, async (_, index) => {
    const id = `msg-${index.toString(16).padStart(16, '0')}`;
    await messages.write({ version: 1, message_id: id, created_at: Date.now(), from: party, to: party, sends: [], text: 'x' });
    const reading = () => messages.locked(id, async message => {
      if (message.gone) return false;
      await messages.write({ ...message, read_at: Date.now() });
      return true;
    });
    const [wasRead, wasWithdrawn] = index % 2
      ? await Promise.all([reading(), messages.withdraw(id)])
      : (await Promise.all([messages.withdraw(id), reading()])).reverse();
    assert.notEqual(wasRead, wasWithdrawn, id);
    assert.equal((await messages.read(id)).text, wasRead ? 'x' : undefined);
  }));
});

test('a sender whose server was killed while it sent can send the same message again', { skip }, async t => {
  const { world, parentSession, child, launchId } = await family(t, { host: 'codex' });
  world.update(state => { state.behaviour.queue = 'hang'; });
  const first = world.spawnServer(parentSession);
  first.call('send_message', note(launchId));
  await world.until(() => world.read().queued?.length, 'the queueing');
  await first.kill();
  world.update(state => { state.behaviour.queue = undefined; });
  const [message] = world.messages();
  const answer = await world.spawnServer(parentSession).call('send_message', resend(message.message_id));
  assert.equal(answer.status, 'pending', JSON.stringify(answer));
  assert.equal(world.messages().length, 1);
  assert.equal((await child.call('read_message', read(message.message_id))).text, EXACT);
});

test('a Claude Code call without a current mark of the mod is refused, after a moment to refresh it', { skip }, async t => {
  const world = await createWorld(t);
  const session = world.addSession({ mod: false });
  const client = world.connect(session, { presenceGraceMs: 2_000 });
  const refused = await world.connect(session).call('list_sessions', {});
  assert.match(refused.reason, /mod is not running/);
  world.mark(session.conversation, 60_000);
  assert.equal((await world.connect(session).call('start_session', newRequest())).status, 'refused');
  assert.equal(world.launched().length, 0);
  setTimeout(() => world.mark(session.conversation), 300);
  assert.equal((await client.call('list_sessions', {})).status, undefined);
  // Codex has no mod.
  assert.equal((await world.connect(world.addSession({ host: 'codex', conversation: OTHER })).call('list_sessions', {})).status, undefined);
});
