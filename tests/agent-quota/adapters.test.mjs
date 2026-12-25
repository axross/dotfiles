import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { applicableBuckets, evaluateCodex, FRESH_MS, main, modelsForTier, observeClaude, probeClaude, probeCodex, runJson } from '../../config/dot_agents/bin/agent-quota.mjs';

const now = Date.parse('2026-12-25T12:00:00Z');
const secret = 'SENSITIVE-ACCOUNT-EMAIL-RAW-MARKER';
const accountUuid = 'd819202f-30a1-421c-a80e-48cfc0628459';
const model = 'gpt-6.2-sol';
const window = (duration = 10080, usedPercent = 40, resetsAt = now / 1000 + 86400) => ({ windowDurationMins: duration, usedPercent, resetsAt });
const account = { account: { type: 'chatgpt', email: secret, planType: 'pro' } };
const bucket = (extra = {}) => ({ limitId: 'codex', primary: window(), secondary: null, planType: 'pro', ...extra });
const limits = (extra = {}) => ({ accountId: secret, ordinaryUsageAllowed: true, rateLimits: bucket(), rateLimitsByLimitId: { codex: bucket() }, ...extra });
const observation = (extra = {}) => ({ accountId: accountUuid, observedAt: now, limits: [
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
  return { ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'max_20x' }) };
}

async function persisted(state) {
  const files = await readdir(state).catch(() => []);
  return (await Promise.all(files.filter(file => file.endsWith('.json')).map(async file => `${file}:${await readFile(join(state, file), 'utf8')}`))).join('\n');
}

test('fresh Claude real-response evidence works, replay and initial timestamps cannot refresh it', async t => {
  const options = await fixture(t);
  assert.equal(await observeClaude(observation(), options), true);
  assert.equal((await probeClaude(options)).status, 'usable');
  assert.equal((await probeClaude(options)).weight, 10);
  assert.equal(await observeClaude(observation(), { ...options, now: now + FRESH_MS + 1 }), false);
  assert.equal((await probeClaude({ ...options, now: now + FRESH_MS + 1 })).status, 'unknown');
  assert.equal(await observeClaude(observation({ observedAt: now + FRESH_MS + 2, limits: observation().limits.map(limit => ({ ...limit, resetsAt: new Date(now + 86400000).toISOString() })) }), { ...options, now: now + FRESH_MS + 2 }), true);
  assert.equal((await probeClaude({ ...options, now: now + FRESH_MS + 2 })).status, 'usable');
  assert.ok(!(await persisted(options.state)).includes(secret));
  assert.ok(!(await persisted(options.state)).includes(accountUuid));
});

test('Claude missing, corrupt, future, expired, malformed and sparse evidence remains unknown', async t => {
  const options = await fixture(t);
  assert.equal((await probeClaude(options)).status, 'unknown');
  for (const input of [null, {}, observation({ observedAt: now + 1 }), observation({ observedAt: now - FRESH_MS - 1 }), observation({ observedAt: null }), observation({ limits: [] }), observation({ limits: [{ kind: 'weekly', percentUsed: -1, resetsAt: now + 1000 }] }), observation({ limits: [{ kind: 'weekly', percentUsed: 1, resetsAt: now }] })]) {
    assert.equal(await observeClaude(input, options), false);
  }
  await observeClaude(observation({ limits: [observation().limits[1]] }), options);
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'pro' }) })).status, 'unknown');
  for (const file of await readdir(options.state)) await writeFile(join(options.state, file), '{partial');
  assert.equal((await probeClaude(options)).status, 'unknown');
});

test('Claude identity, profile and applicable model limits cannot cross-contaminate', async t => {
  const options = await fixture(t);
  const withModel = observation({ limits: [...observation().limits, { kind: 'seven_day_opus', percentUsed: 100, resetsAt: now + 3600000 }] });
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

test('main prints provider details/reason without identifiers and reads model only from matching row', async t => {
  const options = await fixture(t);
  await mkdir(join(options.home, '.agents', 'docs'), { recursive: true });
  await writeFile(join(options.home, '.agents', 'docs', 'task-models.md'), '| Moderate | several steps | Codex, `gpt-6.2-sol`, `high` | Claude Code, `claude-sonnet-5-6`, `high` |\n');
  assert.deepEqual(await modelsForTier('moderate', options), { codex: model, claude: 'claude-sonnet-5-6' });
  let output = '';
  const code = await main(['select', '--tier', 'MODERATE', '--host', 'codex'], { ...options, exchange: async () => ({ account, limits: limits() }), output: text => { output += text; } });
  assert.equal(code, 0);
  assert.match(output, /Selected: codex/);
  assert.match(output, /Pro 200, 10 capacity units; 60% remaining; reset/);
  assert.ok(!output.includes(secret));
  assert.ok(!output.includes(model));
});

test('Claude Ultra weekly-only allowance and explicit enterprise nonweekly budget are distinguished from sparse data', async t => {
  const options = await fixture(t);
  await observeClaude(observation({ limits: [observation().limits[1]] }), options);
  assert.equal((await probeClaude(options)).status, 'usable');
  assert.equal((await probeClaude({ ...options, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'max' }) })).status, 'unknown');
  await observeClaude(observation({ observedAt: now + 1, limits: [{ kind: 'spend_limit', percentUsed: 25, resetsAt: now + 3600000 }] }), { ...options, now: now + 1 });
  const enterprise = await probeClaude({ ...options, now: now + 1, run: async () => ({ loggedIn: true, orgId: 'ORG-MARKER', email: secret, planTier: 'enterprise' }) });
  assert.equal(enterprise.status, 'usable');
  assert.equal(enterprise.weekly, false);
  assert.equal(enterprise.weight, null);
  assert.equal((await probeClaude({ ...options, now: now + 1 })).status, 'unknown');
});

test('missing Claude refresh hint appears once, then weekly while missing', async t => {
  const options = await fixture(t);
  assert.match((await probeClaude(options)).reason, /make one Claude response/);
  assert.doesNotMatch((await probeClaude(options)).reason, /make one Claude response/);
  assert.doesNotMatch((await probeClaude({ ...options, now: now + 6 * 86400000 })).reason, /make one Claude response/);
  assert.match((await probeClaude({ ...options, now: now + 7 * 86400000 })).reason, /make one Claude response/);
});

test('Codex explicit nonweekly period is required when no weekly window exists', async t => {
  const options = await fixture(t);
  const nonweekly = bucket({ primary: window(300) });
  assert.equal((await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: nonweekly } }) }, options)).status, 'unknown');
  nonweekly.individualLimit = { remainingPercent: 60, resetsAt: now / 1000 + 86400, limit: '100', used: '40' };
  const result = await evaluateCodex({ account, limits: limits({ rateLimitsByLimitId: { codex: nonweekly } }) }, options);
  assert.equal(result.status, 'usable');
  assert.equal(result.weekly, false);
});

test('parallel observation writers keep the newest valid evidence', async t => {
  const options = await fixture(t);
  await Promise.all([10, 8, 12, 4].map(offset => observeClaude(observation({ observedAt: now + offset }), { ...options, now: now + 20 })));
  const files = (await readdir(options.state)).filter(file => file.startsWith('claude-'));
  assert.equal(files.length, 1);
  assert.equal(JSON.parse(await readFile(join(options.state, files[0]), 'utf8')).observedAt, now + 12);
});
