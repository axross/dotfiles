import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { beginClaude, applicableBuckets, evaluateCodex, FRESH_MS, main, managedExecutable, stateDirectory, tierRow, observeClaude, probeClaude, probeCodex, runJson } from '../../config/dot_agents/bin/agent-quota.mjs';

const now = Date.parse('2026-12-25T12:00:00Z');
const secret = 'SENSITIVE-ACCOUNT-EMAIL-RAW-MARKER';
const accountUuid = 'd819202f-30a1-421c-a80e-48cfc0628459';
const model = 'gpt-6.2-sol';
const window = (duration = 10080, usedPercent = 40, resetsAt = now / 1000 + 86400) => ({ windowDurationMins: duration, usedPercent, resetsAt });
const account = { account: { type: 'chatgpt', email: secret, planType: 'pro' } };
const bucket = (extra = {}) => ({ limitId: 'codex', primary: window(), secondary: null, planType: 'pro', ...extra });
const limits = (extra = {}) => ({ accountId: secret, ordinaryUsageAllowed: true, rateLimits: bucket(), rateLimitsByLimitId: { codex: bucket() }, ...extra });
const usageBased = extra => {
  const value = bucket({ ...extra, planType: 'self_serve_business_usage_based' });
  return { account: { account: { ...account.account, planType: 'self_serve_business_usage_based' } }, limits: limits({ rateLimits: value, rateLimitsByLimitId: { codex: value } }) };
};
const observation = (options, extra = {}) => ({ binding: options.binding, observedAt: now, limits: [
  { kind: 'five_hour', percentUsed: 30, resetsAt: new Date(now + 3600000).toISOString() },
  { kind: 'seven_day', percentUsed: 40, resetsAt: new Date(now + 86400000).toISOString() },
], ...extra });

async function fixture(t) {
  const home = await mkdtemp(join(tmpdir(), 'agent-quota-test-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  const state = join(home, 'state');
  const env = { XDG_STATE_HOME: join(home, 'xdg-state') };
  const options = { home, state, env, now, model };
  await writeFile(join(home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid, organizationUuid: 'ORG-MARKER', emailAddress: secret } }));
  const binding = await beginClaude(options);
  assert.match(binding, /^[a-f0-9]{32}\.[a-f0-9]{64}$/);
  return { ...options, binding, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'max_20x' }) };
}

async function persisted(state) {
  const files = await readdir(state).catch(() => []);
  return (await Promise.all(files.filter(file => file.endsWith('.json')).map(async file => `${file}:${await readFile(join(state, file), 'utf8')}`))).join('\n');
}

test('fresh Claude real-response evidence works, replay and initial timestamps cannot refresh it', async t => {
  const options = await fixture(t);
  assert.equal(await observeClaude(observation(options), options), true);
  assert.equal((await probeClaude(options)).status, 'usable');
  assert.equal((await probeClaude(options)).weight, 10);
  assert.equal(await observeClaude(observation(options), { ...options, now: now + FRESH_MS + 1 }), false);
  assert.equal((await probeClaude({ ...options, now: now + FRESH_MS + 1 })).status, 'unknown');
  assert.equal(await observeClaude(observation(options, { observedAt: now + FRESH_MS + 2, limits: observation(options).limits.map(limit => ({ ...limit, resetsAt: new Date(now + 86400000).toISOString() })) }), { ...options, now: now + FRESH_MS + 2 }), true);
  assert.equal((await probeClaude({ ...options, now: now + FRESH_MS + 2 })).status, 'usable');
  assert.ok(!(await persisted(options.state)).includes(secret));
  assert.ok(!(await persisted(options.state)).includes(accountUuid));
});

test('Claude missing, corrupt, future, expired, malformed and sparse evidence remains unknown', async t => {
  const options = await fixture(t);
  assert.equal((await probeClaude(options)).status, 'unknown');
  for (const input of [null, {}, observation(options, { observedAt: now + 1 }), observation(options, { observedAt: now - FRESH_MS - 1 }), observation(options, { observedAt: null }), observation(options, { limits: [] }), observation(options, { limits: [{ kind: 'weekly', percentUsed: -1, resetsAt: now + 1000 }] }), observation(options, { limits: [{ kind: 'weekly', percentUsed: 1, resetsAt: now }] })]) {
    assert.equal(await observeClaude(input, options), false);
  }
  assert.equal(await observeClaude(observation(options, { observedAt: now + 2, limits: [observation(options).limits[1]] }), { ...options, now: now + 2 }), true);
  const stored = (await readdir(options.state)).find(file => file.startsWith('claude-') && !file.startsWith('claude-notice-'));
  assert.equal(JSON.parse(await readFile(join(options.state, stored), 'utf8')).observedAt, now + 2);
  assert.equal((await probeClaude({ ...options, now: now + 2, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'pro' }) })).status, 'unknown');
  for (const file of await readdir(options.state)) await writeFile(join(options.state, file), '{partial');
  assert.equal((await probeClaude(options)).status, 'unknown');
});

test('Claude identity, profile and applicable model limits cannot cross-contaminate', async t => {
  const options = await fixture(t);
  const withModel = observation(options, { limits: [...observation(options).limits, { kind: 'seven_day_opus', percentUsed: 100, resetsAt: now + 3600000 }] });
  await observeClaude(withModel, options);
  assert.equal((await probeClaude({ ...options, model: 'claude-opus-5-6' })).status, 'unavailable');
  assert.equal((await probeClaude({ ...options, model: 'claude-sonnet-5-6' })).status, 'usable');
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: true, email: 'other', orgId: 'ORG-MARKER' }) })).status, 'unknown');
  const profile = join(options.home, 'other-profile');
  await mkdir(profile);
  await writeFile(join(profile, '.claude.json'), await readFile(join(options.home, '.claude.json')));
  assert.equal((await probeClaude({ ...options, env: { CLAUDE_CONFIG_DIR: profile } })).status, 'unknown');
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: false }) })).status, 'unavailable');
});

async function highFixture(t) {
  const options = await fixture(t);
  await mkdir(join(options.home, '.agents', 'docs'), { recursive: true });
  await writeFile(join(options.home, '.agents', 'docs', 'task-models.md'), '| High | judgment | Claude Code, `claude-opus-5-6`, `medium` | Codex, `gpt-6.3-astra`, `medium` |\n');
  return options;
}

test('a reset before the High probe preserves live denials but never confirms allowance', async t => {
  for (const weeklyUsage of [100, 40]) {
    const options = await highFixture(t);
    assert.ok(await observeClaude(observation(options, { limits: [
      { kind: 'five_hour', percentUsed: 100, resetsAt: now + 1000 },
      { kind: 'seven_day', percentUsed: weeklyUsage, resetsAt: now + 2000 },
    ] }), options));
    let output = '';
    const result = await main(['select', '--tier', 'High'], {
      ...options, now: now + 1000, exchange: async () => ({ account, limits: limits() }),
      output: text => { output += text; },
    });
    assert.equal(result, weeklyUsage === 100 ? 0 : 2);
    assert.match(output, weeklyUsage === 100 ? /Selected: codex/ : /Human input required/);
    assert.equal((await probeClaude({ ...options, now: now + 2000 })).status, 'unknown');
  }
});

test('High asks on Claude authentication uncertainty and uses Codex only on confirmed unavailability', async t => {
  const options = await highFixture(t);
  await observeClaude(observation(options), options);
  for (const [run, expected] of [
    [async () => { throw new Error('provider probe timed out'); }, 'unknown'],
    [async () => { throw new Error('provider returned invalid data'); }, 'unknown'],
    [async () => ({ orgId: 'ORG-MARKER', email: secret, planTier: 'max_20x' }), 'unknown'],
    [async () => ({ authMethod: 'api_key' }), 'unknown'],
    [async () => ({ loggedIn: true, authMethod: 'api_key' }), 'unavailable'],
    [async () => ({ loggedIn: false }), 'unavailable'],
  ]) {
    assert.equal((await probeClaude({ ...options, run })).status, expected);
    let output = '';
    assert.equal(await main(['select', '--tier', 'High'], {
      ...options, run, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; },
    }), expected === 'unknown' ? 2 : 0);
    assert.match(output, expected === 'unknown' ? /Human input required: Claude availability must be confirmed/ : /Selected: codex/);
    assert.ok(!output.includes(secret));
  }
  await observeClaude(observation(options, { observedAt: now + 1, limits: [{ kind: 'seven_day', percentUsed: 100, resetsAt: now + 3600000 }] }), { ...options, now: now + 1 });
  let output = '';
  assert.equal(await main(['select', '--tier', 'High'], {
    ...options, now: now + 1, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; },
  }), 0);
  assert.match(output, /Selected: codex/);
});

test('invalid command lines show only the supported tiers and no supplied values', () => {
  for (const args of [[], ['--help'], ['select', '--tier', 'Ultra'], ['select', '--host', secret]]) {
    const result = spawnSync(process.execPath, ['config/dot_agents/bin/agent-quota.mjs', ...args], { encoding: 'utf8' });
    assert.equal(result.status, 2);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /^Usage: agent-quota select --tier Low\|Moderate\|High /);
    assert.ok(!result.stderr.includes(secret) && !result.stderr.includes('Ultra'));
  }
});

test('High asks if the last exhausted Claude window resets or its evidence expires during selection', async t => {
  for (const [elapsed, observedAt, expectsAsk] of [
    [1000, now, false],
    [2000, now, true],
    [500, now - FRESH_MS + 499, true],
  ]) {
    const options = await highFixture(t);
    assert.ok(await observeClaude(observation(options, { observedAt, limits: [
      { kind: 'five_hour', percentUsed: 100, resetsAt: now + 1000 },
      { kind: 'seven_day', percentUsed: 100, resetsAt: now + 2000 },
    ] }), options));
    let clock = now;
    let output = '';
    const result = await main(['select', '--tier', 'High'], {
      ...options, get now() { return clock; },
      exchange: async () => { clock += elapsed; return { account, limits: limits() }; },
      output: text => { output += text; },
    });
    assert.equal(result, expectsAsk ? 2 : 0);
    assert.match(output, /codex: Pro/);
    assert.match(output, expectsAsk ? /claude: unknown; limits expired before selection/ : /Selected: codex/);
  }
});

test('Claude auth CLI exit 1 confirms sign-out only with valid signed-out JSON', async t => {
  const options = await highFixture(t);
  const shim = managedExecutable('claude', options);
  await mkdir(dirname(shim), { recursive: true });
  await writeFile(shim, '', { mode: 0o755 });
  for (const [payload, exitCode, expectsSignOut] of [
    ['{"loggedIn":false}', 1, true],
    ['{malformed', 1, false],
    ['{"loggedIn":true,"authMethod":"api_key"}', 1, false],
    ['{"loggedIn":false}', 2, false],
  ]) {
    const launch = (executable, args, settings) => {
      assert.equal(executable, shim);
      assert.deepEqual(args, ['auth', 'status', '--json']);
      const script = `process.stdout.write(${JSON.stringify(payload)}); process.exitCode = ${exitCode}`;
      return spawn(process.execPath, ['-e', script], settings);
    };
    const run = (command, args, settings) => runJson(command, args, { ...settings, launch });
    await assert.rejects(run('claude', ['auth', 'status', '--json'], options), /provider sign-in or CLI probe failed|provider returned invalid data/);
    let output = '';
    assert.equal(await main(['select', '--tier', 'High'], {
      ...options, run, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; },
    }), expectsSignOut ? 0 : 2);
    assert.match(output, expectsSignOut ? /Selected: codex/ : /Human input required: Claude availability must be confirmed/);
  }
});

test('Codex weekly primary without secondary is usable with recognized pro alias', async t => {
  const options = await fixture(t);
  const result = await evaluateCodex({ account, limits: limits() }, options);
  assert.equal(result.status, 'usable');
  assert.equal(result.weekly, true);
  assert.equal(result.weight, 10);
  assert.equal(result.remaining, 60);
});

test('Codex shared and applicable model buckets match identity before duration, independent of order', async t => {
  const options = await fixture(t);
  const shared = bucket();
  const blocked = { limitId: 'model-alias', normalModelSlug: model, primary: window(10080, 100) };
  const unrelated = { limitId: 'unrelated', normalModelSlug: 'other-model', primary: window(10080, 100) };
  for (const map of [{ unrelated, codex: shared, 'model-alias': blocked }, { 'model-alias': blocked, codex: shared, unrelated }]) {
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: map }) }, options)).status, 'unavailable');
  }
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { unrelated, codex: shared } }) }, options)).status, 'usable');
  assert.equal(applicableBuckets(limits({ rateLimitsByLimitId: { other: shared } }), model), null);
  assert.equal(applicableBuckets(limits({ rateLimitsByLimitId: { codex: shared, a: { limitId: 'a', normalModelSlug: model }, b: { limitId: 'b', normalModelSlug: model } } }), model), null);
});

test('Codex denial persists through sparse reset data and other-account clearance; explicit same-bucket clearance alone recovers', async t => {
  const options = await fixture(t);
  const evaluate = value => evaluateCodex({ account, limits: value }, options);
  assert.equal((await evaluate(limits({ ordinaryUsageAllowed: false, rateLimitsByLimitId: { codex: bucket({ spendControlReached: true }) } }))).status, 'unavailable');
  assert.equal((await evaluate(limits({ ordinaryUsageAllowed: null }))).status, 'unavailable');
  assert.equal((await evaluate(limits({ rateLimitsByLimitId: { codex: bucket({ primary: window(10080, 0, now / 1000 + 604800), credits: { hasCredits: true, unlimited: true } }) } }))).status, 'unavailable');
  assert.equal((await evaluate(limits({ accountId: 'OTHER-ACCOUNT', rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }))).status, 'usable');
  assert.equal((await evaluate(limits())).status, 'unavailable');
  assert.equal((await evaluate(limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }))).status, 'usable');
  assert.ok(!(await persisted(options.state)).includes(secret));
  assert.ok(!(await persisted(options.state)).includes('OTHER-ACCOUNT'));
});

test('model-bucket spend block requires matching bucket clearance and profile isolation', async t => {
  const options = await fixture(t);
  const modelBucket = extra => ({ limitId: 'model', normalModelSlug: model, primary: window(), ...extra });
  const withModel = extra => limits({ rateLimitsByLimitId: { codex: bucket(), model: modelBucket(extra) } });
  assert.equal((await evaluateCodex({ account, limits: withModel({ spendControlReached: true }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: withModel({}) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: withModel({}) }, { ...options, env: { CODEX_HOME: join(options.home, 'other') } })).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: withModel({ spendControlReached: false }) }, options)).status, 'usable');
});

test('Codex missing permission, account identity, expired/malformed windows and sign-in never invent allowance', async t => {
  const options = await fixture(t);
  for (const value of [limits({ ordinaryUsageAllowed: undefined }), limits({ accountId: undefined }), limits({ rateLimitsByLimitId: {} }), limits({ rateLimitsByLimitId: { codex: bucket({ primary: null }) } }), limits({ rateLimitsByLimitId: { codex: bucket({ primary: window(10080, 20, now / 1000) }) } }), limits({ rateLimitsByLimitId: { codex: bucket({ primary: window(null) }) } }), limits({ rateLimitsByLimitId: { codex: bucket({ primary: window(10080, NaN) }) } })]) {
    assert.equal((await evaluateCodex({ account, limits: value }, options)).status, 'unknown');
  }
  assert.equal((await evaluateCodex({ account: { account: null }, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await probeCodex({ ...options, exchange: async () => { throw new Error(secret); } })).status, 'unavailable');
});

test('corrupt Codex spend state blocks sparse reads and explicit clearance repairs it', async t => {
  const options = await fixture(t);
  await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: true }) } }) }, options);
  for (const file of await readdir(options.state)) await writeFile(join(options.state, file), '{partial');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) }, options)).status, 'usable');
});

test('bounded CLI adapter rejects invalid, oversized and timed-out responses without leaking raw data', async () => {
  await assert.rejects(runJson(process.execPath, ['-e', `process.stdout.write('${secret}')`]), /invalid data/);
  await assert.rejects(runJson(process.execPath, ['-e', 'process.stdout.write("x".repeat(2100000))']), /output bound/);
  await assert.rejects(runJson(process.execPath, ['-e', 'setTimeout(()=>{}, 10000)'], { timeout: 25 }), /timed out/);
  assert.deepEqual(await runJson(process.execPath, ['-e', 'process.stdout.write("{\\"loggedIn\\":true}")']), { loggedIn: true });
});

test('unpinned selection reports missing model cells even without a matching tier row', async t => {
  const options = await fixture(t);
  let output = '';
  const select = () => main(['select', '--tier', 'Moderate'], {
    ...options, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; },
  });
  assert.equal(await select(), 2);
  assert.equal(output.match(/matching task-models row unavailable/g)?.length, 2);
  await mkdir(join(options.home, '.agents', 'docs'), { recursive: true });
  await writeFile(join(options.home, '.agents', 'docs', 'task-models.md'), '| Moderate | several steps | Codex, `gpt-6.2-sol`, `high` | malformed |\n');
  output = '';
  assert.equal(await select(), 0);
  assert.match(output, /claude.*matching task-models row unavailable/i);
  assert.match(output, /Selected: codex/);
});

test('main prints provider details/reason without identifiers and reads model only from matching row', async t => {
  const options = await fixture(t);
  await mkdir(join(options.home, '.agents', 'docs'), { recursive: true });
  await writeFile(join(options.home, '.agents', 'docs', 'task-models.md'), '| Moderate | several steps | Codex, `gpt-6.2-sol`, `high` | Claude Code, `claude-sonnet-5-6`, `high` |\n');
  assert.deepEqual(await tierRow('moderate', options), {
    models: { codex: model, claude: 'claude-sonnet-5-6' }, efforts: { codex: 'high', claude: 'high' }, order: ['codex', 'claude'],
  });
  let output = '';
  const code = await main(['select', '--tier', 'MODERATE', '--host', 'codex'], { ...options, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; } });
  assert.equal(code, 0);
  assert.match(output, /Selected: codex/);
  assert.match(output, /Pro 200, 10 capacity units; 60% remaining; reset/);
  assert.ok(!output.includes(secret));
  assert.ok(!output.includes(model));
});

test('Claude plan aliases use the same case normalization for capacity and weekly-only eligibility', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options, { limits: [observation(options).limits[1]] }), options);
  const auth = await options.run();
  for (const planTier of ['Max_20x', 'ULTRA']) {
    const result = await probeClaude({ ...options, run: async () => ({ ...auth, planTier }) });
    assert.deepEqual([result.status, result.plan, result.weight], ['usable', 'Ultra', 10]);
  }
  assert.equal((await probeClaude({ ...options, run: async () => ({ ...auth, planTier: 'Max_5x' }) })).status, 'unknown');
});

test('Claude Ultra weekly-only allowance excludes gateway spend observations', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options, { limits: [observation(options).limits[1]] }), options);
  assert.equal((await probeClaude(options)).status, 'usable');
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'max' }) })).status, 'unknown');
  await observeClaude(observation(options, { observedAt: now + 1, limits: [{ kind: 'spend_limit', percentUsed: 25, resetsAt: now + 3600000 }] }), { ...options, now: now + 1 });
  const enterprise = await probeClaude({ ...options, now: now + 1, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'enterprise' }) });
  assert.equal(enterprise.status, 'unknown');
  assert.equal((await probeClaude({ ...options, now: now + 1 })).status, 'unknown');
});

test('missing Claude refresh hint appears once, then weekly while missing', async t => {
  const options = await fixture(t);
  assert.match((await probeClaude(options)).reason, /new interactive Claude Code session/);
  assert.doesNotMatch((await probeClaude(options)).reason, /new interactive Claude Code session/);
  assert.doesNotMatch((await probeClaude({ ...options, now: now + 6 * 86400000 })).reason, /new interactive Claude Code session/);
  assert.match((await probeClaude({ ...options, now: now + 7 * 86400000 })).reason, /new interactive Claude Code session/);
});

test('Codex explicit nonweekly period is required when no weekly window exists', async t => {
  const options = await fixture(t);
  const nonweekly = bucket({ primary: window(300) });
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: nonweekly } }) }, options)).status, 'unknown');
  nonweekly.individualLimit = { remainingPercent: 60, resetsAt: now / 1000 + 86400, limit: '100', used: '40' };
  const result = await evaluateCodex(usageBased(nonweekly), options);
  assert.equal(result.status, 'usable');
  assert.equal(result.weekly, false);
});

test('parallel observation writers keep the newest valid evidence', async t => {
  const options = await fixture(t);
  await Promise.all([10, 8, 12, 4].map(offset => observeClaude(observation(options, { observedAt: now + offset }), { ...options, now: now + 20 })));
  const files = (await readdir(options.state)).filter(file => file.startsWith('claude-'));
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(await readFile(join(options.state, files[0]), 'utf8')).observedAt, now + 12);
});

test('identifiable account and every model denial survive ambiguous snapshots without clearance', async t => {
  const options = await fixture(t);
  const ambiguous = { codex: bucket(), a: { limitId: 'a', normalModelSlug: model, primary: window() }, b: { limitId: 'b', normalModelSlug: model, primary: window() } };
  assert.equal((await evaluateCodex({ account, limits: limits({ ordinaryUsageAllowed: false, rateLimitsByLimitId: ambiguous }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ ordinaryUsageAllowed: null }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) }, options)).status, 'usable');
  const otherModel = 'gpt-other';
  const outside = { limitId: 'outside', normalModelSlug: otherModel, primary: window(), spendControlReached: true };
  await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { ...ambiguous, outside } }) }, options);
  assert.equal((await evaluateCodex({ account, limits: limits() }, { ...options, model: otherModel })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { ...ambiguous, outside: { ...outside, spendControlReached: false } } }) }, options)).status, 'unknown');
  assert.equal((await evaluateCodex({ account, limits: limits() }, { ...options, model: otherModel })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket(), outside: { ...outside, spendControlReached: false } } }) }, { ...options, model: otherModel })).status, 'usable');
});

test('Codex profile serialization orders refresh and persistence, and bounded contention remains unknown', async t => {
  const options = await fixture(t);
  let release;
  let entered;
  const started = new Promise(resolve => { entered = resolve; });
  const order = [];
  const slow = probeCodex({ ...options, exchange: async () => {
    order.push('old-clear-start');
    entered();
    await new Promise(resolve => { release = resolve; });
    order.push('old-clear-end');
    return { account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) };
  } });
  await started;
  const denial = probeCodex({ ...options, exchange: async () => {
    order.push('new-denial');
    return { account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: true }) } }) };
  } });
  release();
  assert.equal((await slow).status, 'usable');
  assert.equal((await denial).status, 'unavailable');
  assert.deepEqual(order, ['old-clear-start', 'old-clear-end', 'new-denial']);
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  let heldRelease;
  let heldEntered;
  const heldStarted = new Promise(resolve => { heldEntered = resolve; });
  const held = probeCodex({ ...options, exchange: async () => { heldEntered(); await new Promise(resolve => { heldRelease = resolve; }); return { account, limits: limits() }; } });
  await heldStarted;
  let competingCalls = 0;
  const contender = await probeCodex({ ...options, exchange: async () => { competingCalls++; return { account, limits: limits() }; } });
  assert.equal(contender.status, 'unknown');
  assert.equal(competingCalls, 0);
  heldRelease();
  await held;
});

test('new attributable invalid Claude evidence supersedes allowance and future corrupt timestamps recover', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options), options);
  for (const invalid of [[], null, [null], [...observation(options).limits, observation(options).limits[0]]]) {
    const later = now + 1;
    assert.equal(await observeClaude(observation(options, { observedAt: later, limits: invalid }), { ...options, now: later }), false);
    assert.equal((await probeClaude({ ...options, now: later })).status, 'unknown');
    const records = (await readdir(options.state)).filter(file => file.startsWith('claude-') && !file.startsWith('claude-notice-'));
    for (const file of records) await writeFile(join(options.state, file), JSON.stringify({ version: 1, observedAt: now + 999999, limits: [] }));
    assert.equal(await observeClaude(observation(options), options), true);
    assert.equal((await probeClaude(options)).status, 'usable');
  }
});

test('malformed cached Claude arrays and expired windows use the same bounded refresh reminder', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options), options);
  const file = (await readdir(options.state)).find(file => file.startsWith('claude-'));
  for (const invalid of [[null], [{ kind: 'weekly', percentUsed: 10, resetsAt: now + 1 }, { kind: 'weekly', percentUsed: 10, resetsAt: now + 1 }], [{ kind: 'weekly', percentUsed: 10, resetsAt: now }]]) {
    await writeFile(join(options.state, file), JSON.stringify({ version: 1, observedAt: now, limits: invalid }));
    const result = await probeClaude(options);
    assert.equal(result.status, 'unknown');
    assert.match(result.reason, /refresh the local observation|awaiting new response evidence/);
  }
});

test('Claude observation requires matching local account and organization and cannot cross organizations', async t => {
  const options = await fixture(t);
  assert.equal(await observeClaude(observation(options, { organizationId: 'wrong-org' }), options), false);
  assert.equal(await observeClaude(observation(options, { accountId: '11111111-1111-4111-8111-111111111111' }), options), false);
  assert.equal(await observeClaude(observation(options), options), true);
  await writeFile(join(options.home, '.claude.json'), JSON.stringify({ oauthAccount: { accountUuid, organizationUuid: 'OTHER-ORG', emailAddress: secret } }));
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: true, orgId: 'OTHER-ORG', email: secret, planTier: 'max_20x' }) })).status, 'unknown');
  assert.equal(await observeClaude(observation(options, { organizationId: 'ORG-MARKER', observedAt: now + 1 }), { ...options, now: now + 1 }), false);
  const content = await persisted(options.state);
  assert.ok(!content.includes('ORG-MARKER'));
  assert.ok(!content.includes('OTHER-ORG'));
});

test('Codex rejects malformed falsey windows and incomplete or coercible nonweekly budgets', async t => {
  const options = await fixture(t);
  for (const invalid of [false, 0, '', []]) {
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ primary: invalid, secondary: window() }) } }) }, options)).status, 'unknown');
  }
  const budget = { limit: '100.5', used: '30.25', remainingPercent: 70, resetsAt: now / 1000 + 86400, unit: 'usd' };
  for (const invalid of [{}, { ...budget, used: undefined }, { ...budget, limit: true }, { ...budget, limit: ' 100' }, { ...budget, used: 'NaN' }, { ...budget, used: -1 }, { ...budget, remainingPercent: 1.5 }, { ...budget, resetsAt: '2026-12-26T12:00:00Z' }, { ...budget, unit: 'token' }]) {
    assert.equal((await evaluateCodex(usageBased({ primary: window(300), individualLimit: invalid }), options)).status, 'unknown');
  }
  const result = await evaluateCodex(usageBased({ primary: window(300, 90, now / 1000 + 300), individualLimit: budget }), options);
  assert.equal(result.status, 'usable');
  assert.equal(result.remaining, 70);
  assert.equal(result.resetsAt, budget.resetsAt * 1000);
  assert.equal(result.validUntil, now + 300000);
});

test('a slow other-provider probe cannot leave an expired Claude candidate selected', async t => {
  const options = await fixture(t);
  await mkdir(join(options.home, '.agents', 'docs'), { recursive: true });
  await writeFile(join(options.home, '.agents', 'docs', 'task-models.md'), '| Moderate | steps | Claude Code, `claude-sonnet-5-6`, `high` | Codex, `gpt-6.2-sol`, `high` |');
  await observeClaude(observation(options, { limits: [
    { kind: 'five_hour', percentUsed: 20, resetsAt: now + 1000 },
    observation(options).limits[1],
  ] }), options);
  let clock = now;
  let output = '';
  const liveOptions = { ...options, get now() { return clock; }, exchange: async () => {
    clock = now + 1001;
    return { account, limits: limits({ ordinaryUsageAllowed: false }) };
  }, output: text => { output += text; } };
  assert.equal(await main(['select', '--tier', 'Moderate'], liveOptions), 2);
  assert.match(output, /limits expired before selection/);
});

test('a denial in either legacy or keyed view dominates explicit clearance in the other view', async t => {
  const options = await fixture(t);
  for (const [legacy, keyed] of [[true, false], [false, true]]) {
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: bucket({ spendControlReached: legacy }), rateLimitsByLimitId: { codex: bucket({ spendControlReached: keyed }) } }) }, options)).status, 'unavailable');
    assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) }, options)).status, 'usable');
  }
});

test('sparse repeated denial preserves model mapping and conflicts remain blocked', async t => {
  const options = await fixture(t);
  const alias = extra => ({ limitId: 'meter-alias', primary: window(), ...extra });
  const withAlias = extra => limits({ rateLimitsByLimitId: { codex: bucket(), 'meter-alias': alias(extra) } });
  assert.equal((await evaluateCodex({ account, limits: withAlias({ normalModelSlug: model, spendControlReached: true }) }, options)).status, 'unavailable');
  const file = (await readdir(options.state)).find(file => file.startsWith('codex-'));
  const first = JSON.parse(await readFile(join(options.state, file), 'utf8'));
  assert.equal((await evaluateCodex({ account, limits: withAlias({ spendControlReached: true }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: withAlias({ normalModelSlug: 'another-model', spendControlReached: true }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: withAlias({ normalModelSlug: model, spendControlReached: false }) }, options)).status, 'usable');
  const state = JSON.parse(await readFile(join(options.state, file), 'utf8'));
  state.blocks[Object.keys(first.blocks)[0]] = 'b'.repeat(64);
  await writeFile(join(options.state, file), JSON.stringify(state));
  assert.equal((await evaluateCodex({ account, limits: withAlias({ normalModelSlug: model }) }, options)).status, 'unavailable');
});

test('ordinary legacy exhaustion overrides positive keyed view without persisting a spend block', async t => {
  const options = await fixture(t);
  for (const legacy of [bucket({ primary: window(10080, 100) }), bucket({ rateLimitReachedType: 'rate_limit_reached' })]) {
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: legacy }) }, options)).status, 'unavailable');
    assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'usable');
  }
});

test('delayed Claude writer samples time after locking and preserves newer denial', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options), options);
  const file = (await readdir(options.state)).find(file => file.startsWith('claude-'));
  const path = join(options.state, file);
  await mkdir(`${path}.lock`);
  let sampled;
  const initialSample = new Promise(resolve => { sampled = resolve; });
  let clock = now + 1;
  const delayed = observeClaude(observation(options, { observedAt: now + 1 }), { ...options, now: undefined, clock: () => { sampled(); return clock; } });
  await initialSample;
  const denial = { version: 1, observedAt: now + 2, limits: [{ kind: 'weekly', percentUsed: 100, resetsAt: now + 86400000 }], unknown: false };
  await writeFile(path, JSON.stringify(denial));
  clock = now + 3;
  await rm(`${path}.lock`, { recursive: true });
  assert.equal(await delayed, false);
  assert.equal((await probeClaude({ ...options, now: clock })).status, 'unavailable');
});

test('exhausted or overdrawn nonweekly budget cannot claim usable allowance', async t => {
  const options = await fixture(t);
  const budget = { limit: '100', used: '40', remainingPercent: 60, resetsAt: now / 1000 + 86400 };
  for (const used of ['100', '100.01', '200']) {
    assert.equal((await evaluateCodex(usageBased({ primary: window(300), individualLimit: { ...budget, used } }), options)).status, 'unknown');
  }
  assert.equal((await evaluateCodex(usageBased({ primary: window(300), individualLimit: budget }), options)).status, 'usable');
});

test('persisted digest arrays and nonboolean unknown flags fail closed; Claude kind must be a string', async t => {
  const options = await fixture(t);
  await evaluateCodex({ account, limits: limits() }, options);
  const file = (await readdir(options.state)).find(file => file.startsWith('codex-'));
  for (const badState of [{ version: 1, blocks: { ['a'.repeat(64)]: ['b'.repeat(64)] }, unknown: false }, { version: 1, blocks: {}, unknown: 'false' }]) {
    await writeFile(join(options.state, file), JSON.stringify(badState));
    assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  }
  assert.equal(await observeClaude(observation(options, { limits: [{ kind: ['seven_day'], percentUsed: 10, resetsAt: now + 10000 }] }), options), false);
  assert.equal((await probeClaude(options)).status, 'unknown');
});

test('a closed successful JSON probe never signals its former process group', async t => {
  const signals = [];
  const original = process.kill;
  const mock = t.mock.method(process, 'kill', (pid, signal) => { signals.push(pid); return original(pid, signal); });
  assert.deepEqual(await runJson(process.execPath, ['-e', 'process.stdout.write("{}")']), {});
  mock.mock.restore();
  assert.deepEqual(signals, []);
});

test('a malformed Claude unknown flag cannot turn a fresh valid snapshot into allowance', async t => {
  const options = await fixture(t);
  assert.equal(await observeClaude(observation(options), options), true);
  const file = (await readdir(options.state)).find(file => file.startsWith('claude-'));
  const snapshot = JSON.parse(await readFile(join(options.state, file), 'utf8'));
  await writeFile(join(options.state, file), JSON.stringify({ ...snapshot, unknown: 'false' }));
  assert.equal((await probeClaude(options)).status, 'unknown');
});

test('managed executable resolution ignores cwd and PATH sentinels and keeps absolute fixtures', async t => {
  const options = await fixture(t);
  const { chmod, realpath } = await import('node:fs/promises');
  const sentinel = join(options.home, 'codex');
  const marker = join(options.home, 'sentinel-ran');
  await writeFile(sentinel, `#!${process.execPath}\nrequire('node:fs').writeFileSync(${JSON.stringify(marker)},'unsafe');process.stdout.write('{}');`);
  await chmod(sentinel, 0o755);
  await assert.rejects(runJson('codex', [], { home: options.home, env: { PATH: options.home } }), /trusted provider CLI unavailable/);
  await assert.rejects(readFile(marker), { code: 'ENOENT' });
  assert.equal(managedExecutable('claude', { home: 'C:\\Users\\fixture', env: { LOCALAPPDATA: 'C:\\Users\\fixture\\AppData\\Local' }, platform: 'win32' }), 'C:\\Users\\fixture\\AppData\\Local\\mise\\shims\\claude.exe');
  assert.equal(managedExecutable('codex', { home: 'C:\\Users\\fixture', env: { LOCALAPPDATA: '.\\untrusted' }, platform: 'win32' }), 'C:\\Users\\fixture\\AppData\\Local\\mise\\shims\\codex.exe');
  assert.throws(() => managedExecutable('codex', { home: '.\\relative', platform: 'win32' }));
  if (process.platform !== 'win32') {
    const managed = managedExecutable('codex', { home: options.home, env: {} });
    await mkdir(join(options.home, '.local', 'share', 'mise', 'shims'), { recursive: true });
    await writeFile(managed, `#!${process.execPath}\nprocess.stdout.write(JSON.stringify({cwd:process.cwd()}));`);
    await chmod(managed, 0o755);
    assert.deepEqual(await runJson('codex', [], { home: options.home, env: { PATH: options.home } }), { cwd: await realpath(options.home) });
  }
  assert.deepEqual(await runJson(process.execPath, ['-e', 'process.stdout.write("{}")'], { home: options.home }), {});
});

test('relative state roots cannot move denials into the current working directory', async t => {
  const options = await fixture(t);
  const originalCwd = process.cwd();
  const elsewhere = join(options.home, 'elsewhere');
  await mkdir(elsewhere);
  const env = { XDG_STATE_HOME: 'relative-state', LOCALAPPDATA: '.\\relative-appdata' };
  const nativeExpected = stateDirectory({}, options.home);
  try {
    process.chdir(options.home);
    assert.equal(stateDirectory(env, options.home), nativeExpected);
    process.chdir(elsewhere);
    assert.equal(stateDirectory(env, options.home), nativeExpected);
  } finally { process.chdir(originalCwd); }
  assert.equal(stateDirectory(env, 'C:\\Users\\fixture', 'win32'), 'C:\\Users\\fixture\\AppData\\Local\\agent-quota');
  assert.equal(stateDirectory({ XDG_STATE_HOME: '\\relative-drive-root' }, 'C:\\Users\\fixture', 'win32'), 'C:\\Users\\fixture\\AppData\\Local\\agent-quota');
});

test('personal short windows plus spend caps or legacy weekly data never prove a nonweekly plan', async t => {
  const options = await fixture(t);
  const short = bucket({ primary: window(300), individualLimit: { limit: '100', used: '20', remainingPercent: 80, resetsAt: now / 1000 + 86400 } });
  for (const legacy of [short, bucket()]) assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: legacy, rateLimitsByLimitId: { codex: short } }) }, options)).status, 'unknown');
  for (const plan of ['self_serve_business_usage_based', 'enterprise_cbp_usage_based']) {
    const response = usageBased(short);
    response.account.account.planType = plan;
    response.limits.rateLimits.planType = plan;
    assert.equal((await evaluateCodex(response, options)).status, 'usable');
    response.limits.rateLimits = bucket({ planType: plan });
    assert.equal((await evaluateCodex(response, options)).status, 'unknown');
  }
});

test('legacy model aliases omitted from the keyed map still constrain the selected model', async t => {
  const options = await fixture(t);
  const legacy = { limitId: 'legacy-model', normalModelSlug: model, primary: window(10080, 100) };
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: legacy }) }, options)).status, 'unavailable');
  legacy.primary = window();
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: legacy }) }, options)).status, 'usable');
});

test('unidentified legacy spend denial remains gated across subsequent identified clearances', async t => {
  const options = await fixture(t);
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimits: { ...bucket(), limitId: null, spendControlReached: true } }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) }, options)).status, 'unavailable');
  assert.ok(!(await persisted(options.state)).includes(secret));
});

test('malformed, incomplete and expired clearances preserve earlier denial until complete valid clearance', async t => {
  const options = await fixture(t);
  for (const invalid of [
    bucket({ spendControlReached: 'false' }),
    bucket({ spendControlReached: false, primary: window(10080, 40, now / 1000) }),
    bucket({ spendControlReached: false, primary: null }),
    bucket({ spendControlReached: false, individualLimit: { limit: '100' } }),
  ]) {
    await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: true }) } }) }, options);
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: invalid } }) }, options)).status, 'unavailable');
    assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
    assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }) } }) }, options)).status, 'usable');
  }
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: true, primary: false }) } }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
});

test('Claude evidence expiring during lock contention becomes unknown', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options), options);
  const file = (await readdir(options.state)).find(file => file.startsWith('claude-'));
  const lock = `${join(options.state, file)}.lock`;
  await mkdir(lock);
  let sampled;
  const started = new Promise(resolve => { sampled = resolve; });
  let clock = now + 1;
  const delayed = observeClaude(observation(options, { observedAt: now + 1, limits: [{ kind: 'seven_day', percentUsed: 1, resetsAt: now + 2 }] }), { ...options, now: undefined, clock: () => { sampled(); return clock; } });
  await started;
  clock = now + 3;
  await rm(lock, { recursive: true });
  assert.equal(await delayed, false);
  assert.equal((await probeClaude({ ...options, now: clock })).status, 'unknown');
});

test('enterprise without weekly evidence fails closed without spending a refresh reminder', async t => {
  const options = await fixture(t);
  for (const identity of [{ planTier: 'enterprise' }, { planTier: null, subscriptionType: 'enterprise' }]) {
    const result = await probeClaude({ ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, ...identity }) });
    assert.equal(result.status, 'unknown');
    assert.match(result.reason, /human input required/);
    assert.doesNotMatch(result.reason, /new interactive Claude Code session|awaiting new response evidence/);
  }
  assert.deepEqual(await readdir(options.state).catch(() => []), []);
  assert.match((await probeClaude(options)).reason, /new interactive Claude Code session/);
  await observeClaude(observation(options), options);
  const enterprise = { ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'enterprise' }) };
  assert.equal((await probeClaude(enterprise)).status, 'usable');
  const stale = await probeClaude({ ...enterprise, now: now + FRESH_MS + 1 });
  assert.equal(stale.status, 'unknown');
  assert.match(stale.reason, /awaiting new response evidence/);
});

test('attributable spend-only evidence suppresses refresh until a real weekly observation replaces it', async t => {
  const options = await fixture(t);
  assert.equal(await observeClaude(observation(options, { limits: [{ kind: 'spend_limit', percentUsed: 20, resetsAt: now + 86400000 }] }), options), false);
  for (const time of [now, now + 7 * 86400000]) {
    const result = await probeClaude({ ...options, now: time });
    assert.equal(result.status, 'unknown');
    assert.match(result.reason, /human input required/);
    assert.doesNotMatch(result.reason, /new interactive Claude Code session|awaiting new response evidence/);
  }
  assert.equal((await readdir(options.state)).some(file => file.startsWith('claude-notice-')), false);
  assert.equal(await observeClaude(observation(options, { observedAt: now + 1 }), { ...options, now: now + 1 }), true);
  assert.equal((await probeClaude({ ...options, now: now + 1 })).status, 'usable');
  assert.match((await probeClaude({ ...options, now: now + FRESH_MS + 2 })).reason, /new interactive Claude Code session/);
});

test('Claude response recorded during the auth probe is fresh when its cache is read', async t => {
  const options = await fixture(t);
  await observeClaude(observation(options), options);
  let clock = now;
  const result = await probeClaude({ ...options, now: undefined, clock: () => clock, run: async () => {
    clock = now + 2;
    assert.equal(await observeClaude(observation(options, { observedAt: now + 1, limits: observation(options).limits.map(limit => limit.kind === 'seven_day' ? { ...limit, percentUsed: 80 } : limit) }), { ...options, now: clock }), true);
    return options.run();
  } });
  assert.equal(result.status, 'usable');
  assert.equal(result.remaining, 20);
  assert.equal((await readdir(options.state)).some(file => file.startsWith('claude-notice-')), false);
});

test('corrupt Codex state recovers when every identified bucket is valid and explicitly clear', async t => {
  const options = await fixture(t);
  await evaluateCodex({ account, limits: limits() }, options);
  const file = (await readdir(options.state)).find(file => file.startsWith('codex-'));
  await writeFile(join(options.state, file), '{partial');
  const other = { limitId: 'other-model', normalModelSlug: 'other-model', primary: window(), spendControlReached: false };
  const complete = limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }), 'other-model': other } });
  assert.equal((await evaluateCodex({ account, limits: complete }, options)).status, 'usable');
  await writeFile(join(options.state, file), '{partial');
  other.primary = window(10080, 100);
  assert.equal((await evaluateCodex({ account, limits: complete }, options)).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: complete }, { ...options, model: 'other-model' })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'usable');
});

test('repairing uncertain state retains unrelated individual denial until applicable clearance', async t => {
  const options = await fixture(t);
  const other = extra => ({ limitId: 'other-model', normalModelSlug: 'other-model', primary: window(), ...extra });
  await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: bucket(), 'other-model': other({ spendControlReached: true }) } }) }, options);
  const file = (await readdir(options.state)).find(file => file.startsWith('codex-'));
  const state = JSON.parse(await readFile(join(options.state, file), 'utf8'));
  await writeFile(join(options.state, file), JSON.stringify({ ...state, unknown: true }));
  const clear = limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }), 'other-model': other({ spendControlReached: false }) } });
  assert.equal((await evaluateCodex({ account, limits: clear }, options)).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, { ...options, model: 'other-model' })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: clear }, { ...options, model: 'other-model' })).status, 'usable');
});

test('invalid unrelated clearance cannot repair uncertain state before valid multi-bucket evidence', async t => {
  const options = await fixture(t);
  await evaluateCodex({ account, limits: limits() }, options);
  const file = (await readdir(options.state)).find(file => file.startsWith('codex-'));
  await writeFile(join(options.state, file), '{partial');
  const other = extra => ({ limitId: 'other-model', normalModelSlug: 'other-model', primary: window(), ...extra });
  const response = extra => limits({ rateLimitsByLimitId: { codex: bucket({ spendControlReached: false }), 'other-model': other(extra) } });
  for (const invalid of [
    { spendControlReached: false, primary: window(10080, 40, now / 1000) },
    { spendControlReached: false, primary: null },
    { spendControlReached: false, individualLimit: { limit: '100' } },
    { spendControlReached: 'false' },
    {},
  ]) assert.equal((await evaluateCodex({ account, limits: response(invalid) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: response({ spendControlReached: false }) }, options)).status, 'usable');
});

test('an unnamed denied bucket can acquire a model mapping without blocking unrelated models', async t => {
  const options = await fixture(t);
  const aliasId = 'unknown-meter';
  const target = 'another-model';
  const response = extra => limits({ rateLimitsByLimitId: { codex: bucket(), [aliasId]: { limitId: aliasId, primary: window(), ...extra } } });
  assert.equal((await evaluateCodex({ account, limits: response({ spendControlReached: true }) }, options)).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, { ...options, model: aliasId })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: target, spendControlReached: true }) }, options)).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, { ...options, model: target })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: target }) }, { ...options, model: target })).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: target, spendControlReached: false }) }, { ...options, model: target })).status, 'usable');
});

test('a declared model equal to its bucket id is not mistaken for an unnamed placeholder', async t => {
  const options = await fixture(t);
  const aliasId = 'declared-model';
  const target = 'changed-model';
  const response = extra => limits({ rateLimitsByLimitId: { codex: bucket(), [aliasId]: { limitId: aliasId, primary: window(), ...extra } } });
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: aliasId, spendControlReached: true }) }, options)).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: target, spendControlReached: true }) }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'unavailable');
  assert.equal((await evaluateCodex({ account, limits: response({ normalModelSlug: target, spendControlReached: false }) }, { ...options, model: target })).status, 'usable');
  assert.equal((await evaluateCodex({ account, limits: limits() }, options)).status, 'usable');
});

test('Claude startup issues fresh opaque bindings without writing identity or binding state', async t => {
  const options = await fixture(t);
  const second = await beginClaude(options);
  assert.match(second, /^[a-f0-9]{32}\.[a-f0-9]{64}$/);
  assert.notEqual(second, options.binding);
  assert.deepEqual(await readdir(options.state).catch(() => []), []);
  assert.equal(await observeClaude(observation(options), options), true);
  const state = await persisted(options.state);
  for (const sensitive of [options.binding, second, options.binding.split('.')[0], accountUuid, 'ORG-MARKER', secret]) assert.ok(!state.includes(sensitive));
});

test('Claude observations reject invalid bindings and every former explicit identity input', async t => {
  const options = await fixture(t);
  for (const binding of [undefined, null, '', [], options.binding.toUpperCase(), options.binding.slice(1), `${'0'.repeat(32)}.${'0'.repeat(64)}`]) {
    assert.equal(await observeClaude(observation(options, { binding }), options), false);
  }
  assert.equal(await observeClaude({ accountId: accountUuid, organizationId: 'ORG-MARKER', observedAt: now, limits: observation(options).limits }, options), false);
  assert.equal(await observeClaude(observation(options, { accountId: accountUuid }), options), false);
  assert.equal(await observeClaude(observation(options, { organizationId: 'ORG-MARKER' }), options), false);
  assert.deepEqual(await readdir(options.state).catch(() => []), []);
});

test('missing or invalid local login prevents binding startup and observations', async t => {
  const options = await fixture(t);
  const file = join(options.home, '.claude.json');
  await rm(file);
  assert.equal(await beginClaude(options), null);
  assert.equal(await observeClaude(observation(options), options), false);
  for (const source of ['{partial', 'null', '{}', JSON.stringify({ oauthAccount: { accountUuid: 7, organizationUuid: 'ORG-MARKER' } }), JSON.stringify({ oauthAccount: { accountUuid, organizationUuid: '' } }), JSON.stringify({ oauthAccount: { accountUuid: 'invalid', organizationUuid: 'ORG-MARKER' } })]) {
    await writeFile(file, source);
    assert.equal(await beginClaude(options), null);
    assert.equal(await observeClaude(observation(options), options), false);
  }
  assert.deepEqual(await readdir(options.state).catch(() => []), []);
});

test('Claude bindings isolate login switches and profiles while matching-login quota can recover', async t => {
  const options = await fixture(t);
  const file = join(options.home, '.claude.json');
  const original = await readFile(file);
  assert.equal(await observeClaude(observation(options), options), true);
  await writeFile(file, JSON.stringify({ oauthAccount: { accountUuid: '11111111-1111-4111-8111-111111111111', organizationUuid: 'OTHER-ORG', emailAddress: secret } }));
  assert.equal(await observeClaude(observation(options, { observedAt: now + 1 }), { ...options, now: now + 1 }), false);
  const switched = { ...options, binding: await beginClaude(options), now: now + 1, run: async () => ({ loggedIn: true, orgId: 'OTHER-ORG', email: secret, planTier: 'max_20x' }) };
  assert.notEqual(switched.binding, options.binding);
  assert.equal(await observeClaude(observation(switched, { observedAt: now + 1, limits: observation(switched).limits.map(limit => limit.kind === 'seven_day' ? { ...limit, percentUsed: 80 } : limit) }), switched), true);
  assert.equal((await probeClaude(switched)).remaining, 20);
  await writeFile(file, original);
  assert.equal((await probeClaude(options)).remaining, 60);
  const profile = join(options.home, 'separate-profile');
  await mkdir(profile);
  await writeFile(join(profile, '.claude.json'), original);
  const isolated = { ...options, env: { CLAUDE_CONFIG_DIR: profile } };
  assert.equal(await observeClaude(observation(options), isolated), false);
  isolated.binding = await beginClaude(isolated);
  assert.equal(await observeClaude(observation(isolated), isolated), true);
});

test('login switch while observation waits for its lock prevents stale-session attribution', async t => {
  const options = await fixture(t);
  const login = join(options.home, '.claude.json');
  const original = await readFile(login);
  await observeClaude(observation(options), options);
  const file = (await readdir(options.state)).find(file => file.startsWith('claude-'));
  const lock = `${join(options.state, file)}.lock`;
  await mkdir(lock);
  let queued;
  const waiting = new Promise(resolve => { queued = resolve; });
  const originalTimer = globalThis.setTimeout;
  const timer = t.mock.method(globalThis, 'setTimeout', (...args) => { queued(); return originalTimer(...args); });
  const delayed = observeClaude(observation(options, { observedAt: now + 1, limits: observation(options).limits.map(limit => ({ ...limit, percentUsed: 90 })) }), { ...options, now: now + 1 });
  await waiting;
  await writeFile(login, JSON.stringify({ oauthAccount: { accountUuid: '11111111-1111-4111-8111-111111111111', organizationUuid: 'OTHER-ORG', emailAddress: secret } }));
  await rm(lock, { recursive: true });
  assert.equal(await delayed, false);
  timer.mock.restore();
  await writeFile(login, original);
  assert.equal((await probeClaude(options)).remaining, 60);
});

test('alternate explicit auth cannot use local-subscription bindings or probe its allowance', async t => {
  const options = await fixture(t);
  for (const key of ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_BASE_URL', 'CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY']) {
    const alternate = { ...options, env: { ...options.env, [key]: 'explicit-alternate' }, run: async () => { assert.fail('alternate auth must not probe local subscription'); } };
    assert.equal(await beginClaude(alternate), null);
    assert.equal(await observeClaude(observation(options), alternate), false);
    assert.equal((await probeClaude(alternate)).status, 'unavailable');
  }
  assert.match(await beginClaude({ ...options, env: { ...options.env, CLAUDE_CODE_USE_BEDROCK: '0', CLAUDE_CODE_USE_VERTEX: 'false' } }), /^[a-f0-9]{32}\.[a-f0-9]{64}$/);
});

test('JSON probe bounds combined output and preserves nonzero-exit diagnostics', async () => {
  await assert.rejects(runJson(process.execPath, ['-e', 'process.stdout.write(JSON.stringify({value:"x".repeat(1100000)}));process.stderr.write("e".repeat(1100000))']), /provider probe exceeded output bound/);
  await assert.rejects(runJson(process.execPath, ['-e', 'process.exit(7)']), /provider sign-in or CLI probe failed/);
});
