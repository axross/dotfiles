// sessions that are neither parent nor child: how one is found, and what the human sees before a message goes to it.
import assert from 'node:assert/strict';
import { chmodSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import test from 'node:test';
import { UNRELATED_TEXT_CHARACTERS } from '../../config/dot_agents/bin/rex-sessions/messaging.mjs';
import { ROWS } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { YES, choose, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';
import { EXACT, HIDDEN, JOINED, NEXT, OTHER, form, note, read, resend } from './fixtures/messages.mjs';

const cut = conversation => `${conversation.slice(0, 29)}...`;
// an id as Codex makes them: a UUIDv7, whose first 48 bits are the start time.
const codexId = (at, end = '0123456789ab') => {
  const time = at.toString(16).padStart(12, '0');
  return `${time.slice(0, 8)}-${time.slice(8)}-7abc-8def-${end}`;
};

// another open session, in a named pane of its own.
function stranger(world, { host = 'claude', conversation = OTHER, title, label = 'Review' } = {}) {
  const session = world.addSession({ host, conversation });
  world.update(state => {
    const pane = state.blocks.find(block => block.block_id === session.blockId);
    pane.label = label;
    if (title) pane.title.title = `work | ${title}`;
  });
  return session;
}

// a history file as Codex names it, in the folder of a day of June 2026. nobody may open it.
function history(world, day, conversation) {
  const folder = join(world.home, '.codex', 'sessions', '2026', '06', String(day).padStart(2, '0'));
  mkdirSync(folder, { recursive: true });
  const file = join(folder, `rollout-2026-06-${String(day).padStart(2, '0')}T01-02-03-${conversation}.jsonl`);
  writeFileSync(file, 'not to be read', { mode: 0o000 });
  return { folder, file };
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
  assert.deepEqual(form(question), {
    title: 'Send this message to another Claude Code session?',
    details: `Rex session: Main\nTab: Work\nPane: Review\n\n${EXACT}`,
  });
  assert.equal(requestedSchema.properties.choice.default, 'no');
  assert.equal((await world.connect(caller, { capabilities: {} }).call('send_message', note(to))).status, 'needs_human');

  const long = await client.call('send_message', note(to, 'x'.repeat(UNRELATED_TEXT_CHARACTERS + 1)));
  assert.match(long.reason, /1001 characters in 14 rows, over the limit of 1000 characters and 30 rows of 76 columns/);
  const tall = await client.call('send_message', note(to, `${'a\n'.repeat(ROWS)}a`));
  assert.match(tall.reason, /61 characters in 31 rows, over the limit of 1000 characters and 30 rows/);
  // wide characters take two columns each.
  const wide = await client.call('send_message', note(to, `${'\u3042'.repeat(39)}\n`.repeat(15)));
  assert.match(wide.reason, /600 characters in 31 rows/);
  assert.equal(client.questions.length, 1);
  // a Codex caller reads the same question in its own form.
  const codex = world.connect(world.addSession({ host: 'codex', conversation: '55555555-5555-4555-8555-555555555555' }));
  const listed = (await codex.call('list_sessions', { include_others: true })).others.find(other => other.host === 'claude' && other.name.endsWith('Review'));
  assert.equal((await codex.call('send_message', note(listed.to, `${'a\n'.repeat(ROWS - 1)}a`))).status, 'needs_human');
  assert.equal(form(codex.questions[0].message, 'codex').title, 'Send this message to another Claude Code session?');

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
  assert.match((await client.call('send_message', note('peer-000000000000'))).reason, /no open session has that reference/);
});

test('the listing says which other sessions are in the caller\'s own Rex session', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession());
  const session = stranger(world);
  async function checkLocation(expected) {
    const { others } = await client.call('list_sessions', { include_others: true });
    assert.equal(others.length, 1);
    assert.equal(others[0].in_your_rex_session, expected);
    const listing = JSON.stringify(others);
    const pane = world.read().blocks.find(block => block.block_id === session.blockId);
    for (const id of [session.blockId, session.conversation, pane.session_id, pane.window_id]) {
      assert.ok(!listing.includes(id));
    }
  }
  await checkLocation(true);
  world.move(session.blockId);
  await checkLocation(false);
});

// two panes of one history: a /clear in `First`, and its earlier conversation open again in `Second`.
async function clearedAndResumed(t, { isSecondFirst, answer }) {
  const world = await createWorld(t);
  const client = world.connect(world.addSession(), { answer: (params, count) => answer(world, second, count) });
  world.become(stranger(world, { label: 'First' }), NEXT, { isCleared: true });
  const second = stranger(world, { label: 'Second' });
  if (isSecondFirst) world.update(state => { state.blocks.reverse(); });
  const { others } = await client.call('list_sessions', { include_others: true });
  const { to } = others.find(other => other.name.endsWith('/ Second'));
  return { world, client, to, taken: world.takeNotices(OTHER, NEXT) };
}

const panesAsked = client => client.questions.map(question => question.message.match(/^Pane: (.*)$/m)[1]);

test('the question names the pane that gets the notice, whichever pane of a cleared history is listed first', { skip }, async t => {
  for (const isSecondFirst of [false, true]) {
    await t.test(isSecondFirst ? 'listed second to first' : 'listed first to second', async tt => {
      const { client, to, taken } = await clearedAndResumed(tt, { isSecondFirst, answer: () => YES });
      const sent = await client.call('send_message', note(to));
      assert.equal(sent.status, 'pending', JSON.stringify(sent));
      assert.deepEqual(panesAsked(client), ['Second']);
      assert.deepEqual(taken.map(notice => notice.conversation), [OTHER]);
    });
  }
});

test('a recipient that closes while the question is open is asked about anew', { skip }, async t => {
  for (const [reply, status, conversations] of [['yes', 'pending', [NEXT]], ['no', 'needs_human', []]]) {
    await t.test(reply, async tt => {
      const answer = (world, second, count) => {
        if (count > 1) return choose(reply);
        world.close(second);
        return YES;
      };
      const { client, to, taken } = await clearedAndResumed(tt, { isSecondFirst: true, answer });
      const sent = await client.call('send_message', note(to));
      assert.equal(sent.status, status, JSON.stringify(sent));
      assert.deepEqual(panesAsked(client), ['Second', 'First']);
      assert.deepEqual(taken.map(notice => notice.conversation), conversations);
    });
  }
});

test('what the human moves or opens while the question is open is seen before the message goes', { skip }, async t => {
  for (const [change, status] of [['another pane is moved', 'pending'], ['a second pane runs the conversation', 'not_delivered']]) {
    await t.test(change, async tt => {
      const world = await createWorld(tt);
      let bystander;
      const client = world.connect(world.addSession(), {
        answer: () => {
          if (status === 'pending') world.move(bystander.blockId);
          else stranger(world, { label: 'Again' });
          return YES;
        },
      });
      stranger(world);
      world.takeNotices(OTHER);
      const [{ to }] = (await client.call('list_sessions', { include_others: true })).others;
      bystander = stranger(world, { conversation: NEXT, label: 'Bystander' });
      const sent = await client.call('send_message', note(to));
      assert.equal(sent.status, status, JSON.stringify(sent));
      assert.equal(client.questions.length, 1);
    });
  }
});

test('a conversation that two panes run is not messaged, since either could take the notice', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession(), { answer: () => YES });
  stranger(world, { label: 'One' });
  stranger(world, { label: 'Two' });
  const [{ to }] = (await client.call('list_sessions', { include_others: true })).others;
  const sent = await client.call('send_message', note(to));
  assert.match(sent.reason ?? '', /no pane can be proven to run its session/, JSON.stringify(sent));
  assert.equal(client.questions.length, 0);
  assert.equal(world.messages().length, 0);
});

test('a question says of a tab name that rex does not give that it could not be read', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession(), { answer: () => ({ action: 'decline' }) });
  stranger(world);
  const [{ to }] = (await client.call('list_sessions', { include_others: true })).others;
  world.update(state => { state.behaviour.windows = 'fail'; });
  await client.call('send_message', note(to));
  assert.match(client.questions[0].message, /^Tab: \(could not be read\)$/m);
  // a tab that simply has no name reads as before.
  world.update(state => {
    state.behaviour.windows = undefined;
    for (const window of state.windows) delete window.label;
  });
  await client.call('send_message', note(to));
  assert.match(client.questions[1].message, /^Tab: $/m);
});

test('nothing that reorders or hides text reaches the question to the human', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession(), { answer: () => YES });
  stranger(world, { label: 'Re\u202eview\u200b\u{e0041}\u2028\u2029\u3164\u200d' });
  world.takeNotices(OTHER);
  const [{ to, name }] = (await client.call('list_sessions', { include_others: true })).others;
  assert.equal(name, 'Main / Work / Re view      ');
  // every such character is checked beside the questions; these show that a send applies the check.
  for (const text of ['a\u3164b', 'a\u{e0100}b', 'a\u200db']) {
    const answer = await client.call('send_message', note(to, text));
    assert.match(answer.reason ?? '', /reorders or hides text/, JSON.stringify(text));
  }
  assert.equal(client.questions.length, 0);
  assert.equal(world.messages().length, 0);
  // the joiners that emoji and some scripts need stay.
  const joined = JOINED.join(' ');
  assert.equal((await client.call('send_message', note(to, joined))).status, 'pending');
  const [{ message: question }] = client.questions;
  assert.ok(form(question).details.endsWith(`\n\n${joined}`));
  assert.ok(![...question].some(character => HIDDEN.includes(character)));
  assert.match(question, /^Pane: Re view {6}$/m);
});

test('a Codex session whose title cuts its id is completed from the names of its history files', { skip }, async t => {
  const world = await createWorld(t);
  // a minute before midnight, local time: the file may lie in the next day's folder.
  const startedAt = new Date(2026, 5, 10, 23, 59).getTime();
  const id = codexId(startedAt);
  const session = stranger(world, { host: 'codex', conversation: id, title: cut(id) });
  const client = world.connect(world.addSession(), { answer: () => YES });
  const reference = async () => (await client.call('list_sessions', { include_others: true })).others[0].to;

  assert.equal(await reference(), undefined, 'there is no history');
  history(world, 13, id);
  assert.equal(await reference(), undefined, 'the file is more than a day away');
  const next = history(world, 11, id);
  const to = await reference();
  assert.match(to, /^peer-[0-9a-f]{12}$/);
  history(world, 9, id);
  assert.equal(await reference(), to, 'the same id twice is still one');

  const twin = history(world, 10, codexId(startedAt, '012340000000'));
  assert.equal(await reference(), undefined, 'two ids match the title');
  assert.match((await client.call('send_message', note(to))).reason, /no open session has that reference/);
  rmSync(twin.file);

  if (process.getuid?.() !== 0) {
    chmodSync(next.folder, 0o000);
    try { assert.equal(await reference(), undefined, 'a day folder cannot be listed'); }
    finally { chmodSync(next.folder, 0o700); }
  }

  const sent = await client.call('send_message', note(to));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  assert.equal(world.read().queued[0].thread, id);
  assert.equal((await world.connect(session).call('read_message', read(sent.message_id))).text, EXACT);

  // the pane shows another conversation by the time of the next send.
  world.update(state => {
    state.blocks.find(block => block.block_id === session.blockId).title.title = `work | ${cut(codexId(startedAt + 1000))}`;
  });
  assert.match((await client.call('send_message', note(to))).reason, /no open session has that reference/);
  assert.equal(world.read().queued.length, 1);
});

test('a launch record completes a cut id without history, and an id that holds no time stays unnamed', { skip }, async t => {
  const world = await createWorld(t);
  const owner = world.addSession({ conversation: '99999999-9999-4999-8999-999999999999' });
  const started = await world.startAndAccept(world.connect(owner, { waitMs: 20_000 }), newRequest({ agent: named('codex') }));
  world.update(state => {
    state.blocks.find(block => block.block_id === started.pane.block_id).title.title = `work | ${cut(started.session.conversation)}`;
  });
  stranger(world, { host: 'codex', title: cut(OTHER) });
  history(world, 10, OTHER);
  const client = world.connect(world.addSession(), { answer: () => YES });
  const { others } = await client.call('list_sessions', { include_others: true });
  const codex = others.filter(other => other.host === 'codex');
  assert.deepEqual(codex.map(other => Boolean(other.to)).sort(), [false, true]);
  const sent = await client.call('send_message', note(codex.find(other => other.to).to));
  assert.equal(sent.status, 'pending', JSON.stringify(sent));
  assert.equal(world.read().queued[0].thread, started.session.conversation);
});

test('a text for an unrelated session can neither write over a line of the question nor seem to end it', { skip }, async t => {
  const world = await createWorld(t);
  const client = world.connect(world.addSession());
  stranger(world);
  const [{ to }] = (await client.call('list_sessions', { include_others: true })).others;
  const reason = async text => (await client.call('send_message', note(to, text))).reason ?? '';
  for (const text of ['safe\rhidden', 'safe\r\r\nmore', 'safe\r']) assert.match(await reason(text), /carriage return/, JSON.stringify(text));
  for (const text of [
    '(end of the question)', 'a\n  (End of  the Question)  \nb', 'a (end of the question) b', '\uff08end of the question\uff09',
    '(end of the question; if you do not see this line, make the pane taller)', 'a\n-- END OF THE QUESTION --',
  ]) assert.match(await reason(text), /end of the question/, JSON.stringify(text));
  assert.equal(client.questions.length, 0);
  assert.equal(world.messages().length, 0);
  // lines that end with both, and the words inside a sentence, are only text.
  const plain = 'one\r\nSay why at the end of the question.\r\n';
  assert.equal((await client.call('send_message', note(to, plain))).status, 'needs_human');
  assert.equal(client.questions.length, 1);
});
