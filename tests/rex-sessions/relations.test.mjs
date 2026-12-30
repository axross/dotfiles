// who is related to whom, what each sender may send, and how long a message and its relation last.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { readFile, rename, rm, utimes, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import test, { describe } from 'node:test';
import { CLAIMED_SUFFIX } from '../../config/dot_agents/bin/rex-sessions/contract.mjs';
import { DAY_MS, createMessages } from '../../config/dot_agents/bin/rex-sessions/messages.mjs';
import { createStore, digest } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { CALLER_CONVERSATION, YES, createWorld, named, newRequest, skip, again } from './fixtures/harness.mjs';
import { EXACT, HIDDEN, NEXT, OTHER, family, form, note, read, report, resend } from './fixtures/messages.mjs';


// the notices of the last hour between two sessions, as stored messages.
async function fill(world, one, count) {
  const sends = Array(count).fill(Date.now() - 60_000);
  const message = { ...one, message_id: 'msg-00000000000000ff', sends };
  await writeFile(join(world.stateRoot, 'messages', `${message.message_id}.json`), JSON.stringify(message));
}

// each test has a world of its own, so a few run at once.
describe('relations between sessions', { concurrency: 4 }, () => {
  test('a Claude Code session keeps its relations over a /clear and not over a resume', { skip }, async t => {
    const { world, parent, parentSession, childSession, launchId } = await family(t);
    const taken = world.takeNotices(parentSession.conversation, childSession.conversation, NEXT, '88888888-8888-4888-8888-888888888888', OTHER);
    const noticed = (conversation, id) => taken.some(notice => notice.conversation === conversation && notice.message_id === id);
    const before = await parent.call('send_message', note(launchId, 'sent before the clear'));
    const cleared = world.become(childSession, NEXT, { isCleared: true });
    const child = world.connect(cleared);
    const { parent: line } = await child.call('list_sessions', {});
    assert.deepEqual([line.unread, line.unread_ids], [1, [before.message_id]]);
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
    assert.match((await world.connect(resumed).call('send_message', report())).reason, /no parent to send to/);
    assert.match((await nextParent.call('send_message', note(launchId))).reason, /closed, cannot be proven/);
  });

  test('a report stays with the parent even when it cannot be delivered, and only a child sends one', { skip }, async t => {
    const { world, parent, parentSession, child, launchId } = await family(t);
    world.close(parentSession);
    const answer = await child.call('send_message', report('failed', 'The fix does not hold.'));
    assert.equal(answer.status, 'not_delivered', JSON.stringify(answer));
    assert.match(answer.reason, /in your parent's listing/);
    const reopened = world.connect(world.addSession());
    const listed = await reopened.call('list_sessions', {});
    assert.deepEqual([listed.children[0].outcome, listed.children[0].summary], ['failed', 'The fix does not hold.']);
    assert.equal(listed.children[0].launch_id, launchId);
    const stranger = world.connect(world.addSession({ conversation: OTHER }));
    for (const [args, reason] of [[report(), /no parent to send to/], [note('parent'), /no parent to send to/], [note(launchId), /started no child/]]) {
      assert.match((await stranger.call('send_message', args)).reason, reason);
    }
    assert.match((await reopened.call('send_message', report())).reason, /no parent to send to/);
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
    // what an unrelated session is refused stays as it is between a parent and its child.
    const marks = `a${HIDDEN.join('b')}c\r(end of the question)`;
    const sent = await child.call('send_message', note('parent', marks));
    assert.equal(sent.status, 'pending', JSON.stringify(sent));
    assert.equal(world.messages().find(message => message.message_id === sent.message_id).text, marks);
  });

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
    const question = form(parent.questions.at(-1).message);
    assert.equal(question.title, 'Send one more message, over the hourly limit?');
    assert.equal(question.details, `More than 20 messages passed within the last hour between\nthis session and its child of ${launchId}.`);
    reply = YES;
    assert.equal((await parent.call('send_message', note(launchId))).status, 'pending');
    // a report that the human does not allow is saved all the same, and its answer says so.
    reply = { action: 'decline' };
    const child = world.connect(started.session, { answer: () => reply });
    await fill(world, world.messages().find(message => message.message_id !== 'msg-00000000000000ff'), 20);
    const saved = await child.call('send_message', report());
    assert.equal(saved.status, 'needs_human', JSON.stringify(saved));
    assert.match(saved.reason, /in your parent's listing/);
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
    assert.match((await world.connect(session).call('start_session', newRequest())).reason, /mod is not running/);
    assert.equal(world.launched().length, 0);
    setTimeout(() => world.mark(session.conversation), 300);
    assert.equal((await client.call('list_sessions', {})).status, undefined);
    // Codex has no mod.
    assert.equal((await world.connect(world.addSession({ host: 'codex', conversation: OTHER })).call('list_sessions', {})).status, undefined);
  });

  test('an accepted independent session and its starter are unrelated sessions to each other', { skip }, async t => {
    const world = await createWorld(t);
    const caller = world.addSession();
    const starter = world.connect(caller, { waitMs: 20_000, answer: () => YES });
    const started = await world.startAndAccept(starter, newRequest({ agent: named(), kind: 'independent' }));
    assert.equal(started.answer.status, 'started', JSON.stringify(started.answer));
    const independent = world.connect(started.session, { answer: () => YES });
    world.takeNotices(caller.conversation, started.session.conversation);

    for (const [sender, folder] of [[starter, started.answer.worktree], [independent, world.repo]]) {
      const { others = [] } = await sender.call('list_sessions', { include_others: true });
      assert.deepEqual(others.map(other => other.folder), [folder]);
      const asked = sender.questions.length;
      const sent = await sender.call('send_message', note(others[0].to, 'Which branch?'));
      assert.equal(sent.status, 'pending', JSON.stringify(sent));
      assert.equal(form(sender.questions[asked].message).title, 'Send this message to another Claude Code session?');
    }
    assert.equal(world.messages().length, 2);
  });

  test('a lost notice from an unrelated session leaves a readable id among the five oldest unread messages', { skip }, async t => {
    const world = await createWorld(t);
    const caller = world.addSession();
    const sender = world.connect(world.addSession({ conversation: OTHER }), { answer: () => YES });
    const { others } = await sender.call('list_sessions', { include_others: true });
    const first = await sender.call('send_message', note(others[0].to));
    const notice = join(world.stateRoot, 'inbox', caller.conversation, `${first.message_id}.json`);
    await rename(notice, `${notice}${CLAIMED_SUFFIX}`);
    const ids = [first.message_id];
    world.takeNotices(caller.conversation);
    for (let number = 1; number <= 5; number++) {
      const sent = await sender.call('send_message', note(others[0].to, `note ${number}`));
      assert.equal(sent.status, 'pending', JSON.stringify(sent));
      ids.push(sent.message_id);
    }
    world.close(caller);
    const recipient = world.connect(world.addSession({ conversation: caller.conversation, cwd: caller.cwd }));
    const listed = await recipient.call('list_sessions', {});
    assert.deepEqual(listed.unread_ids_from_others, ids.slice(0, 5));
    assert.equal(listed.unread_more_from_others, 1);
    const received = await recipient.call('read_message', read(listed.unread_ids_from_others[0]));
    assert.equal(received.text, EXACT);
    const remaining = await recipient.call('list_sessions', {});
    assert.deepEqual(remaining.unread_ids_from_others, ids.slice(1));
    assert.equal(remaining.unread_more_from_others, undefined);
  });

  test('a message of an unrelated session that expired unread is counted until what is left of it goes', { skip }, async t => {
    const world = await createWorld(t);
    const caller = world.addSession();
    const recipient = world.connect(caller);
    const sender = world.connect(world.addSession({ conversation: OTHER }), { answer: () => YES });
    world.takeNotices(caller.conversation);
    const { others } = await sender.call('list_sessions', { include_others: true });
    assert.equal((await sender.call('send_message', note(others[0].to, 'Hello.'))).status, 'pending');
    const [{ message_id: id }] = world.messages();

    const listedAfter = async days => {
      const file = join(world.stateRoot, 'messages', `${id}.json`);
      await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), created_at: Date.now() - days * DAY_MS }));
      const listed = await recipient.call('list_sessions', {});
      return [listed.unread_from_others, listed.expired_from_others, listed.unread_ids_from_others];
    };
    assert.deepEqual(await listedAfter(1), [1, undefined, [id]]);
    assert.deepEqual(await listedAfter(8), [undefined, 1, undefined]);
    assert.deepEqual(await listedAfter(31), [undefined, undefined, undefined]);
  });

  test('a Codex caller has a new conversation after /new, which gets no relation as a child or as a parent', { skip }, async t => {
    const world = await createWorld(t);
    const caller = world.addSession({ host: 'codex' });
    const parent = world.connect(caller, { waitMs: 20_000 });
    const started = await world.startAndAccept(parent, newRequest({ agent: named('codex') }));
    assert.equal(started.answer.status, 'started', JSON.stringify(started.answer));
    // the same pane and process, with a title and calls that name another conversation.
    const afterNew = (session, conversation) => {
      world.update(state => { state.blocks.find(block => block.block_id === session.blockId).title.title = `work | ${conversation}`; });
      return world.connect({ ...session, conversation });
    };

    const child = afterNew(started.session, NEXT);
    const asChild = await child.call('list_sessions', {});
    assert.deepEqual([asChild.parent, asChild.children], [undefined, []]);
    assert.match((await child.call('send_message', report())).reason, /no parent to send to/);
    assert.match((await child.call('accept_assignment', { launch_id: started.answer.launch_id })).reason, /bound to another conversation/);

    const next = afterNew(caller, OTHER);
    assert.deepEqual((await next.call('list_sessions', {})).children, []);
    assert.match((await next.call('send_message', note(started.answer.launch_id))).reason, /started no child/);
    assert.match((await next.call('start_session', again)).reason, /started no launch/);
  });

  test('the lock of a message goes with what is left of it, and an unknown id gets none', { skip }, async t => {
    const { world, parent, child, launchId } = await family(t);
    const sent = await parent.call('send_message', note(launchId));
    await child.call('read_message', read(sent.message_id));
    await child.call('read_message', read('msg-0000000000000000'));
    const lock = id => join(world.stateRoot, 'locks', digest(`message:${id}`).slice(0, 32));
    assert.deepEqual([existsSync(lock(sent.message_id)), existsSync(lock('msg-0000000000000000'))], [true, false]);

    const file = join(world.stateRoot, 'messages', `${sent.message_id}.json`);
    await writeFile(file, JSON.stringify({ ...JSON.parse(await readFile(file, 'utf8')), created_at: Date.now() - 31 * DAY_MS }));
    await parent.call('list_sessions', {});
    assert.deepEqual([existsSync(file), existsSync(lock(sent.message_id))], [false, false]);
  });

  test('an old move goes only when no record and no message is reached through it', { skip }, async t => {
    const world = await createWorld(t);
    const store = createStore({ root: world.stateRoot });
    await store.init();
    const messages = createMessages({ store });
    const conversation = number => `${String(number).repeat(8)}-1111-4111-8111-111111111111`;
    const party = number => ({ host: 'claude', conversation: conversation(number) });
    await store.write({ version: 1, launch_id: 'launch-0000000000000001', created_at: Date.now(), parent: party(1) });
    await messages.write({ version: 1, message_id: 'msg-0000000000000001', created_at: Date.now(), from: party(4), to: party(1), sends: [] });
    const file = to => join(world.stateRoot, 'moves', `${conversation(to)}.json`);
    const move = async (from, to, days) => {
      await writeFile(file(to), JSON.stringify({ from: conversation(from), to: conversation(to) }));
      const movedAt = new Date(Date.now() - days * DAY_MS);
      await utimes(file(to), movedAt, movedAt);
    };
    // two moves after the record's conversation, one after a message's, then an old and a recent one of others.
    for (const [from, to, days] of [[1, 2, 8], [2, 3, 8], [4, 5, 8], [6, 7, 8], [8, 9, 1]]) await move(from, to, days);
    const left = () => [2, 3, 5, 7, 9].filter(to => existsSync(file(to)));

    const broken = join(world.stateRoot, 'records', 'launch-0000000000000002.json');
    await writeFile(broken, '{ broken');
    await messages.sweep();
    assert.deepEqual(left(), [2, 3, 5, 7, 9]);
    await rm(broken);
    await messages.sweep();
    assert.deepEqual(left(), [2, 3, 5, 9]);
  });

  test('a lock whose subject could not be removed is released and kept', { skip }, async t => {
    const world = await createWorld(t);
    const store = createStore({ root: world.stateRoot });
    await store.init();
    await assert.rejects(store.retire('message:msg-0000000000000001', async () => { throw new Error('busy'); }), /busy/);
    const release = await store.tryLock('message:msg-0000000000000001');
    assert.ok(release);
    await release();
  });
});
