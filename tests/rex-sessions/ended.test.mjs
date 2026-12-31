// sessions that end before they accept, and panes and programs that are not as the launch expects them.
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { createStore } from '../../config/dot_agents/bin/rex-sessions/store.mjs';
import { createWorld, named, newRequest, skip, LIMIT, onClaude, continuing, runs } from './fixtures/harness.mjs';
import { processTableOf } from './fixtures/world-table.mjs';

const BROKEN = 'Loading\n\n  cannot open the state file: disk full\n';

test('a session that ends before accepting is reported at once, with what its pane last showed', { skip }, async t => {
  for (const [name, behaviour] of [
    ['an error exit keeps the pane', { exits: { claude: 1 } }],
    ['a zero exit that keeps the pane', { exits: { claude: 0 } }],
    ['the pane goes with the program', { run: 'exit' }],
  ]) {
    await t.test(name, async tt => {
      const world = await createWorld(tt);
      world.update(state => { state.behaviour = { screen: BROKEN, ...behaviour }; });
      const answer = await world.connect(world.addSession(), { waitMs: 20_000 }).call('start_session', onClaude());
      assert.equal(answer.status, 'failed', JSON.stringify(answer));
      assert.match(answer.reason, /ended before/);
      assert.deepEqual(answer.pane_text_as_data, behaviour.run ? undefined : ['Loading', 'cannot open the state file: disk full']);
      assert.equal(answer.attempts.length, 1);
      assert.ok(existsSync(answer.worktree));
      assert.equal(answer.kept.length, 1, 'the pane is closed and the worktree is kept');
      assert.equal(world.launched().length, 0);
      assert.equal(world.read().log.filter(args => args[0] === 'run').length, 1);
    });
  }
});

test('an error printed before the program exited keeps its category and its fallback', { skip }, async t => {
  await t.test('a usage limit leads to the other provider', async tt => {
    const world = await createWorld(tt);
    world.update(state => { state.behaviour = { screens: { claude: LIMIT }, exits: { claude: 1 } }; });
    const answer = await world.connect(world.addSession()).call('start_session', onClaude());
    assert.equal(answer.status, 'unconfirmed', JSON.stringify(answer));
    assert.equal(answer.agent.host, 'codex');
    assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
    assert.equal(world.launched().length, 1);
  });
  await t.test('a sign-in error says how to recover, and leaves nothing', async tt => {
    const world = await createWorld(tt);
    world.update(state => { state.behaviour = { screen: 'Please run /login to sign in', exits: { claude: 1 } }; });
    const answer = await world.connect(world.addSession()).call('start_session', newRequest({ agent: named('claude') }));
    assert.equal(answer.status, 'failed');
    assert.match(answer.recovery, /\/login/);
    assert.equal(answer.kept, undefined);
    assert.equal(world.launched().length, 0);
    assert.deepEqual(world.branches(), ['main']);
  });
});

test('a later check of an unconfirmed launch finds that its program ended', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude());
  assert.equal(waiting.status, 'unconfirmed');
  const [pane] = world.launched();
  world.update(state => { state.blocks.find(block => block.block_id === pane.block_id).screen = BROKEN; });
  world.exit(pane.block_id);
  const answer = await parent.call('start_session', continuing(waiting.launch_id));
  assert.equal(answer.status, 'failed', JSON.stringify(answer));
  assert.match(answer.reason, /ended before/);
  assert.equal(answer.pane_text_as_data.at(-1), 'cannot open the state file: disk full');
  assert.equal(world.launched().length, 0);
});

// a zero wait gives each call just one observation of the pane, independent of the clock.
async function waitingLaunch(t) {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 0 });
  const waiting = await parent.call('start_session', onClaude());
  assert.equal(waiting.status, 'unconfirmed');
  const [pane] = world.launched();
  const check = () => parent.call('start_session', continuing(waiting.launch_id));
  return { world, pane, waiting, check };
}

test('an exit during capture discards the old screen and checks the final one on continue', { skip }, async t => {
  const { world, pane, waiting, check } = await waitingLaunch(t);
  world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === pane.block_id);
    block.screen = 'Please run /login to sign in';
    block.exitDuringCapture = LIMIT;
  });
  const interrupted = await check();
  assert.equal(interrupted.status, 'unconfirmed');
  assert.equal(interrupted.pane_text_as_data, undefined);
  assert.equal(runs(world), 1);
  assert.equal(world.launched()[0].last_exit.exit_code, 1);
  const answer = await check();
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(answer.agent.host, 'codex');
  assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
  assert.equal(runs(world), 2);
  assert.deepEqual(world.launched().map(block => block.host), ['codex']);
  assert.ok(!existsSync(waiting.worktree));
});

test('a retained pane with an unreadable screen still reports the exit', { skip }, async t => {
  const { world, pane, waiting, check } = await waitingLaunch(t);
  world.exit(pane.block_id);
  world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === pane.block_id);
    block.screen = LIMIT;
    block.captureFails = true;
  });
  const answer = await check();
  assert.equal(answer.status, 'failed');
  assert.match(answer.reason, /ended before/);
  assert.equal(answer.pane_text_as_data, undefined);
  assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['ended']);
  assert.equal(runs(world), 1);
  assert.equal(world.launched().length, 0);
  assert.ok(existsSync(waiting.worktree));
});

for (const field of ['startedAt', 'args']) {
  test(`temporarily missing ${field} after launch leaves the assignment available`, { skip }, async t => {
    const { world, pane, waiting, check } = await waitingLaunch(t);
    const processOf = state => state.processes.find(entry => entry.pid === pane.child.pid);
    const original = world.update(state => {
      const process = processOf(state);
      const value = process[field];
      delete process[field];
      return value;
    });
    assert.ok(original);
    const interrupted = await check();
    assert.equal(interrupted.status, 'unconfirmed');
    assert.equal(interrupted.launch_id, waiting.launch_id);
    assert.equal(runs(world), 1);
    assert.equal(world.launched()[0].block_id, pane.block_id);
    assert.ok(existsSync(waiting.worktree));
    const child = world.connect(world.sessionIn(pane.block_id));
    const refused = await child.call('accept_assignment', { launch_id: waiting.launch_id });
    assert.equal(refused.status, 'refused');
    assert.match(refused.reason, /accept_assignment again.*tell the human/);
    assert.equal(refused.task, undefined);
    assert.equal((await world.records())[0].child, null);
    world.update(state => { processOf(state)[field] = original; });
    const accepted = await child.call('accept_assignment', { launch_id: waiting.launch_id });
    assert.equal(accepted.task, onClaude().request.task);
    assert.equal((await check()).status, 'started');
  });
}

for (const [scenario, readings, attempts, expectedHost] of [
  ['one missing reading', [''], 2, 'codex'],
  ['a persistent outage', null, 3, 'claude'],
  ['a different command', ['claude --resume other'], 1, 'claude'],
]) {
  test(`cleanup after a verified limit handles ${scenario}`, { skip }, async t => {
    const world = await createWorld(t);
    world.update(state => { state.behaviour.screens = { claude: LIMIT }; });
    const { processArgs } = processTableOf(world.read);
    let checks = 0;
    let original;
    const parent = world.connect(world.addSession(), {
      waitMs: 0,
      async processArgs(pid) {
        // leave the initial proof and both sides of screen capture intact.
        const [record] = await world.records();
        if (record?.stage === 'failing' && record.pane.child_pid === pid) {
          original = record;
          checks++;
          const reading = readings ? readings[checks - 1] : '';
          if (reading !== undefined) return reading;
        }
        return processArgs(pid);
      },
    });
    const answer = await parent.call('start_session', onClaude());
    assert.equal(checks, attempts);
    assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
    const [pane] = world.launched();
    assert.equal(world.launched().length, 1);
    assert.equal(pane.host, expectedHost);
    if (expectedHost === 'codex') {
      assert.equal(answer.status, 'unconfirmed');
      assert.equal(runs(world), 2);
      assert.ok(!existsSync(original.place.path));
      assert.equal(pane.cwd, answer.worktree);
      assert.ok(existsSync(answer.worktree));
    } else {
      assert.equal(answer.status, 'failed');
      assert.equal(runs(world), 1);
      assert.equal(pane.child.pid, original.pane.child_pid);
      assert.equal(pane.block_id, original.pane.block);
      assert.equal(answer.kept.length, 2);
      assert.ok(existsSync(original.place.path));
      assert.ok(world.branches().includes(original.place.branch));
    }
  });
}

for (const interruption of ['cancellation', 'too little time for another probe']) {
  test(`cleanup can resume after ${interruption}`, { skip }, async t => {
    const world = await createWorld(t);
    world.update(state => { state.behaviour.screens = { claude: LIMIT }; });
    const caller = world.addSession();
    const store = createStore({ root: world.stateRoot, env: world.env });
    const { processArgs } = processTableOf(world.read);
    const cancelled = Promise.withResolvers();
    const isCancellation = interruption === 'cancellation';
    let checks = 0;
    const parent = world.connect(caller, {
      // a second probe cannot fit in this call, even if the first took no time.
      ...(isCancellation ? {} : { callMs: 60_000, pollMs: 60_000 }),
      waitMs: 0,
      async processArgs(pid) {
        const [record] = await world.records();
        if (record?.stage === 'failing' && record.pane.child_pid === pid && ++checks === 1) {
          if (!isCancellation) return '';
          // initialize is request 1. a ping confirms receipt before the probe returns.
          parent.input.write(JSON.stringify({
            jsonrpc: '2.0', method: 'notifications/cancelled', params: { requestId: 2 },
          }) + '\n');
          await parent.request('ping', {});
          cancelled.resolve(record.launch_id);
        }
        return processArgs(pid);
      },
    });
    const pending = parent.call('start_session', onClaude());
    let id;
    if (isCancellation) {
      // MCP suppresses the cancelled reply. read the record after the driver releases it.
      id = await Promise.race([cancelled.promise, pending]);
      assert.equal(typeof id, 'string');
    } else {
      const answer = await pending;
      assert.equal(answer.status, 'unconfirmed');
      assert.match(answer.reason, /ran out of time during cleanup/);
      id = answer.launch_id;
    }
    const record = await store.withLock(`drive:${id}`, () => store.read(id));
    assert.equal(checks, 1);
    assert.equal(record.stage, 'failing');
    assert.equal(record.failure.category, 'usage_limit');
    assert.deepEqual(record.attempts, []);
    assert.equal(runs(world), 1);
    assert.equal(world.launched()[0].block_id, record.pane.block);
    assert.equal(world.launched()[0].child.pid, record.pane.child_pid);
    assert.ok(existsSync(record.place.path));
    assert.ok(world.branches().includes(record.place.branch));

    const next = world.connect(caller, { waitMs: 0 });
    const answer = await next.call('start_session', continuing(id));
    assert.equal(answer.status, 'unconfirmed');
    assert.equal(answer.agent.host, 'codex');
    assert.deepEqual(answer.attempts.map(attempt => attempt.error), ['usage_limit']);
    assert.equal(runs(world), 2);
    assert.deepEqual(world.launched().map(block => block.host), ['codex']);
    assert.ok(!existsSync(record.place.path));
    assert.ok(existsSync(answer.worktree));
  });
}

test('a pane in which another program runs by now is not closed', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const waiting = await parent.call('start_session', onClaude());
  const [pane] = world.launched();
  world.update(state => {
    const block = state.blocks.find(entry => entry.block_id === pane.block_id);
    block.child = { pid: 99_999, name: 'zsh' };
    block.screen = LIMIT;
  });
  const answer = await parent.call('start_session', continuing(waiting.launch_id));
  assert.equal(answer.status, 'failed');
  assert.match(answer.reason, /could not be verified/);
  assert.equal(answer.pane_text_as_data, undefined);
  assert.match(answer.kept[0], /pane/);
  assert.equal(world.launched().length, 1);
});

test('a missing command of one host leads to the other provider', { skip }, async t => {
  const world = await createWorld(t);
  await rm(join(world.stubs, 'claude'));
  const answer = await world.connect(world.addSession()).call('start_session', onClaude());
  assert.equal(answer.status, 'unconfirmed');
  assert.equal(answer.agent.host, 'codex');
  assert.equal(answer.attempts[0].error, 'missing_cli');
});

test('a pane that cannot be proven closed is kept with its worktree', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour = { screen: LIMIT, close: 'ignore' }; });
  const answer = await world.connect(world.addSession()).call('start_session', onClaude());
  assert.equal(answer.status, 'failed');
  assert.match(answer.reason, /reached a usage limit/);
  assert.equal(answer.kept.length, 2);
  assert.equal(world.launched().length, 1);
  assert.ok(existsSync(answer.worktree));
});
