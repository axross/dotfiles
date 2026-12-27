// one record, several servers: repeated keys, races and servers that were killed at each stage.
import assert from 'node:assert/strict';
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rm } from 'node:fs/promises';
import { join } from 'node:path';
import test from 'node:test';
import { YES, createWorld, named, newRequest, skip } from './fixtures/harness.mjs';

const onClaude = newRequest({ agent: { mode: 'auto', complexity: 'high' } });
const again = { request: { action: 'continue', request_key: 'key-1' } };
const runs = world => world.read().log.filter(args => args[0] === 'run').length;

test('a repeated key starts nothing new, other content is refused and keys belong to one conversation', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const first = await parent.call('start_session', onClaude);
  const repeated = await parent.call('start_session', onClaude);
  assert.equal(repeated.launch_id, first.launch_id);
  assert.equal(runs(world), 1);
  const other = await parent.call('start_session', newRequest({ task: 'Something else.', agent: { mode: 'auto', complexity: 'high' } }));
  assert.equal(other.status, 'refused');
  assert.match(other.reason, /already used/);

  const stranger = world.connect(world.addSession({ conversation: '22222222-2222-4222-8222-222222222222' }));
  for (const request of [{ action: 'continue', request_key: 'key-1' }, { action: 'continue', launch_id: first.launch_id }]) {
    assert.match((await stranger.call('start_session', { request })).reason, /started no launch/);
  }
  const own = await stranger.call('start_session', newRequest({ agent: { mode: 'auto', complexity: 'high' }, workspace: { type: 'new_branch', branch: 'other' } }));
  assert.notEqual(own.launch_id, first.launch_id);
});

test('two servers that race one request open one pane and write one record', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const servers = [world.spawnServer(caller), world.spawnServer(caller)];
  await Promise.all(servers.map(server => server.ready));
  const answers = await Promise.all(servers.map(server => server.call('start_session', onClaude)));
  assert.equal(new Set(answers.map(answer => answer.launch_id)).size, 1);
  assert.ok(answers.every(answer => answer.status === 'unconfirmed'));
  assert.equal(runs(world), 1);
  assert.equal((await world.records()).length, 1);
});

// kills a server once `reached` holds, then asks a new one to continue.
async function killAndContinue(t, { arrange, reached, repair, options }) {
  const world = await createWorld(t);
  await arrange(world);
  const caller = world.addSession();
  const first = world.spawnServer(caller, options);
  first.call('start_session', onClaude);
  await world.until(() => reached(world), 'the stage');
  await first.kill();
  await repair?.(world);
  return { world, caller, answer: () => world.connect(caller, { waitMs: 500 }).call('start_session', again) };
}

const logged = (word, verb) => world => world.read().log.some(args => args[0] === word && (!verb || args[1] === verb));

// a git that writes part of one file, leaves its index lock and stops, as a checkout cut off by a kill does.
const marker = world => join(world.root, 'checkout-reached');
const worktreeOf = world => join(world.repo, '.claude', 'worktrees', 'fix-retries');
const cutCheckout = {
  arrange: async world => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'),
      `case " $* " in *" read-tree "*) printf wo > "$2/README.md"; : > "$GIT_INDEX_FILE.lock"; : > '${marker(world)}'; sleep 30 ;; esac\nexec '${world.realGit}' "$@"`);
  },
  reached: world => existsSync(marker(world)),
  repair: async world => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'), `exec '${world.realGit}' "$@"`);
  },
};

test('a server killed during the checkout is followed by one that finishes the partial tree', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, cutCheckout);
  assert.equal(readFileSync(join(worktreeOf(world), 'README.md'), 'utf8'), 'wo');
  const result = await answer();
  assert.equal(result.status, 'unconfirmed', JSON.stringify(result));
  assert.equal(readFileSync(join(result.worktree, 'README.md'), 'utf8'), 'work\n');
  assert.equal(world.git(result.worktree, 'status', '--porcelain'), '');
  assert.equal(runs(world), 1);
  assert.equal((await world.records()).length, 1);
});

test('an index lock that is not of the launch\'s making keeps the partial tree as it is', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, cutCheckout);
  const lock = join(world.git(worktreeOf(world), 'rev-parse', '--absolute-git-dir'), 'index.lock');
  writeFileSync(lock, '');
  const result = await answer();
  assert.equal(result.status, 'failed', JSON.stringify(result));
  assert.match(result.reason, /index\.lock is not of this launch's making; everything is kept/);
  assert.ok(existsSync(lock));
  assert.equal(readFileSync(join(worktreeOf(world), 'README.md'), 'utf8'), 'wo');
  assert.equal(runs(world), 0);
  await rm(lock);
  assert.equal((await answer()).status, 'unconfirmed');
});

test('one unreadable record leaves the others usable, stops a new start and is never removed', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession(), { waitMs: 20_000 });
  const running = await world.startAndAccept(parent, onClaude);
  const file = join(world.stateRoot, 'records', 'launch-0000000000000000.json');
  writeFileSync(file, '{ broken');

  assert.equal((await parent.call('list_sessions', {})).children.length, 1);
  assert.equal((await running.child.call('accept_assignment', { launch_id: running.answer.launch_id })).launch_id, running.answer.launch_id);
  assert.equal((await parent.call('start_session', again)).status, 'started');
  const refused = await parent.call('start_session', newRequest({ request_key: 'key-2', workspace: { type: 'new_branch', branch: 'b' } }));
  assert.equal(refused.status, 'refused', JSON.stringify(refused));
  assert.ok(refused.reason.includes(file), refused.reason);
  assert.match((await parent.call('start_session', { request: { action: 'continue', request_key: 'unknown' } })).reason, /unreadable/);
  assert.match((await parent.call('start_session', { request: { action: 'continue', launch_id: 'launch-0000000000000000' } })).reason, /unreadable/);
  assert.equal(readFileSync(file, 'utf8'), '{ broken');
  assert.equal(runs(world), 1);
});

test('a server killed before the pane leaves a launch that the next call opens once', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: world => world.update(state => { state.mise = 'hang'; }),
    reached: world => existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries.brief.md')),
    repair: world => world.update(state => { state.mise = 'trusted'; }),
  });
  assert.equal((await answer()).status, 'unconfirmed');
  assert.equal(runs(world), 1);
});

for (const mode of ['hang-before', 'hang-after']) {
  test(`a server killed while rex opened the pane (${mode}) keeps everything and opens no second one`, { skip }, async t => {
    const { world, answer } = await killAndContinue(t, {
      arrange: world => world.update(state => { state.behaviour.run = mode; }),
      reached: logged('run'),
      repair: world => world.update(state => { state.behaviour.run = undefined; }),
    });
    const panes = world.launched().length;
    for (let call = 0; call < 2; call++) {
      const result = await answer();
      assert.equal(result.status, 'unconfirmed');
      assert.match(result.reason, /pane may exist/);
      assert.ok(existsSync(result.worktree));
    }
    assert.equal(runs(world), 1);
    assert.equal(world.launched().length, panes);
    assert.equal(world.read().log.filter(args => args[1] === 'close').length, 0);
  });
}

test('a creation that fails or answers nothing usable keeps everything', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.run = 'fail-after'; });
  const result = await world.connect(world.addSession()).call('start_session', onClaude);
  assert.equal(result.status, 'unconfirmed');
  assert.match(result.reason, /pane may exist/);
  assert.ok(existsSync(result.worktree));
  assert.equal(world.launched().length, 1);
});

test('a server killed while it waited is followed by one that finds the acceptance', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: () => {},
    reached: logged('capture'),
    options: { waitMs: 20_000 },
  });
  const [pane] = world.launched();
  await world.connect(world.sessionIn(pane.block_id)).call('accept_assignment', { launch_id: world.launchIdOf(pane) });
  assert.equal((await answer()).status, 'started');
  assert.equal(runs(world), 1);
});

test('a server killed during the clean-up is finished by the next call', { skip }, async t => {
  const { world, answer } = await killAndContinue(t, {
    arrange: world => world.update(state => { state.behaviour = { screens: { claude: '  Usage limit reached' }, close: 'hang' }; }),
    reached: logged('block', 'close'),
    repair: world => world.update(state => { state.behaviour.close = undefined; }),
  });
  const result = await answer();
  assert.equal(result.status, 'unconfirmed');
  assert.equal(result.agent.host, 'codex');
  assert.equal(result.attempts.length, 1);
  assert.equal(world.launched().length, 1);
  assert.ok(!existsSync(join(world.repo, '.claude', 'worktrees', 'fix-retries')));
});

test('a named launch that failed answers the same after any number of calls', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.screen = '  Invalid API key'; });
  const parent = world.connect(world.addSession());
  const first = await parent.call('start_session', newRequest({ agent: named('claude') }));
  assert.equal(first.status, 'failed');
  assert.deepEqual(await parent.call('start_session', again), first);
  assert.equal(runs(world), 1);
});

test('a branch whose making the record does not hold is kept, and the launch says why', { skip }, async t => {
  const stub = async (world, body) => {
    await rm(join(world.stubs, 'git'));
    await world.script(join(world.stubs, 'git'), body);
  };
  const { world, answer } = await killAndContinue(t, {
    arrange: world => stub(world, `case " $* " in *" update-ref "*) '${world.realGit}' "$@"; : > '${marker(world)}'; sleep 30 ;; esac\nexec '${world.realGit}' "$@"`),
    reached: world => existsSync(marker(world)),
    repair: world => stub(world, `exec '${world.realGit}' "$@"`),
  });
  const result = await answer();
  assert.equal(result.status, 'failed', JSON.stringify(result));
  assert.match(result.reason, /no record of making it/);
  assert.deepEqual(world.branches(), ['fix/retries', 'main']);
  assert.ok(!existsSync(worktreeOf(world)));
});

test('a call that ran out of time begins nothing that takes long, and each continue gets further', { skip }, async t => {
  const world = await createWorld(t);
  const caller = world.addSession();
  const call = args => world.connect(caller, { callMs: 1 }).call('start_session', args);
  const first = await call(newRequest({ agent: named() }));
  assert.equal(first.status, 'unconfirmed', JSON.stringify(first));
  assert.match(first.reason, /ran out of time/);
  assert.ok(!existsSync(worktreeOf(world)));
  const second = await call(again);
  assert.deepEqual([second.status, second.pane, existsSync(worktreeOf(world))], ['unconfirmed', undefined, true]);
  assert.equal((await world.connect(caller).call('list_sessions', {})).children[0].state, 'starting');
  const third = await call(again);
  assert.equal(third.status, 'unconfirmed');
  assert.ok(third.pane);
  assert.equal(runs(world), 1);
});

test('the time that the human takes to answer is not taken from the call', { skip }, async t => {
  const world = await createWorld(t);
  const answer = async () => {
    await new Promise(resolve => setTimeout(resolve, 5000));
    return YES;
  };
  const result = await world.connect(world.addSession(), { callMs: 4000, questionTimeout: 20_000, answer })
    .call('start_session', newRequest({ agent: named(), workspace: { type: 'directory' } }));
  assert.equal(result.status, 'unconfirmed', JSON.stringify(result));
  assert.ok(result.pane, JSON.stringify(result));
});

test('the other provider\'s try has no more time than what is left of the call', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.screens = { claude: '  Usage limit reached' }; });
  const caller = world.addSession();
  const before = Date.now();
  const first = await world.connect(caller, { callMs: 3000, waitMs: 8000 }).call('start_session', onClaude);
  assert.ok(Date.now() - before < 7000, `the call took ${Date.now() - before} ms`);
  assert.equal(first.status, 'unconfirmed', JSON.stringify(first));
  const result = await world.connect(caller).call('start_session', again);
  assert.deepEqual([result.status, result.agent.host, result.attempts.length], ['unconfirmed', 'codex', 1]);
  assert.equal(world.launched().length, 1);
});

test('a default that is written out makes the same request as one that is left out', { skip }, async t => {
  const world = await createWorld(t);
  const parent = world.connect(world.addSession());
  const first = await parent.call('start_session', onClaude);
  const written = newRequest({ agent: { mode: 'auto', complexity: 'high' }, placement: 'same_session', forbid: [] });
  const repeated = await parent.call('start_session', written);
  assert.deepEqual([repeated.status, repeated.launch_id], [first.status, first.launch_id]);
  assert.equal(runs(world), 1);
});

test('a launch whose pane is being opened lists as starting only while its server runs', { skip }, async t => {
  const world = await createWorld(t);
  world.update(state => { state.behaviour.run = 'hang-before'; });
  const caller = world.addSession();
  const first = world.spawnServer(caller);
  first.call('start_session', onClaude);
  await world.until(() => logged('run')(world), 'the stage');
  const listed = async () => (await world.connect(caller).call('list_sessions', {})).children[0].state;
  assert.equal(await listed(), 'starting');
  await first.kill();
  assert.equal(await listed(), 'unconfirmed');
});

test('an error that is no refusal answers with the launch id, and the launch can be continued', { skip }, async t => {
  const world = await createWorld(t);
  const folder = join(world.repo, '.claude');
  mkdirSync(folder, { mode: 0o500 });
  const parent = world.connect(world.addSession());
  let result;
  try {
    result = await parent.call('start_session', onClaude);
    assert.equal(result.status, 'failed', JSON.stringify(result));
    assert.match(result.launch_id, /^launch-/);
    assert.match(result.reason, /EACCES/);
    assert.equal((await parent.call('list_sessions', {})).children[0].state, 'failed');
  } finally { chmodSync(folder, 0o700); }
  const continued = await parent.call('start_session', again);
  assert.deepEqual([continued.status, continued.launch_id], ['unconfirmed', result.launch_id]);
});
