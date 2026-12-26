import assert from 'node:assert/strict';
import test from 'node:test';
import { choose, epoch, parseArgs, planWeight } from '../../config/dot_agents/bin/agent-quota.mjs';

const now = Date.parse('2026-12-25T12:00:00Z');
const day = 86400000;
const usable = (provider, remaining, days, weight = 1) => ({ provider, status: 'usable', remaining, resetsAt: now + day * days, weight, weekly: true });
const select = (candidates, options = {}) => choose(candidates, { tier: 'moderate', now, ...options });

test('30% with one day left beats 60% with five days left in either provider direction', () => {
  for (const [better, worse] of [['claude', 'codex'], ['codex', 'claude']]) {
    assert.equal(select([usable(better, 30, 1), usable(worse, 60, 5)]).selected.provider, better);
  }
});

test('ten capacity units beat one at 50% remaining and 40% of cycle left', () => {
  for (const weighted of ['claude', 'codex']) {
    const other = weighted === 'claude' ? 'codex' : 'claude';
    assert.equal(select([usable(weighted, 50, 2.8, 10), usable(other, 50, 2.8, 1)]).selected.provider, weighted);
  }
});

test('inclusive five-point tolerance keeps tier first choice, greater gap switches', () => {
  const first = usable('codex', 50, 2.8);
  assert.equal(select([first, usable('claude', 55, 2.8)]).selected.provider, 'codex');
  assert.equal(select([first, usable('claude', 55.001, 2.8)]).selected.provider, 'claude');
});

test('unknown weights compare equally and recognized plan changes alter weighting', () => {
  assert.equal(select([usable('codex', 50, 2.8, null), usable('claude', 50, 2.8, 10)]).selected.provider, 'codex');
  assert.equal(planWeight('claude', 'pro'), 1);
  assert.equal(planWeight('claude', 'max_5x'), 5);
  assert.equal(planWeight('claude', 'max_20x'), 10);
  assert.equal(planWeight('claude', 'ultra'), 10);
  assert.equal(planWeight('codex', 'plus'), 1);
  assert.equal(planWeight('codex', 'prolite'), 5);
  assert.equal(planWeight('codex', 'pro'), 10);
  assert.equal(planWeight('codex', 'promax'), 25);
  assert.equal(planWeight('codex', 'unverified-pro-200'), null);
});

test('confirmed nonweekly candidates use ordinary order after availability checks', () => {
  const nonweekly = { ...usable('claude', 99, 1), weekly: false };
  assert.equal(select([usable('codex', 1, 6), nonweekly]).selected.provider, 'codex');
  assert.equal(select([{ provider: 'codex', status: 'unknown' }, nonweekly]).selected.provider, 'claude');
});

test('availability, explicit pins, exclusions and tier restrictions remain binding', () => {
  const candidates = [usable('codex', 80, 1), usable('claude', 20, 5)];
  assert.equal(select(candidates, { tier: 'high' }).selected.provider, 'claude');
  assert.equal(select(candidates, { tier: 'ultra' }).selected.provider, 'codex');
  assert.equal(select(candidates, { tier: 'ultra', host: 'claude' }).status, 'ask');
  assert.equal(select(candidates, { tier: 'ultra', exclude: 'codex' }).status, 'ask');
  assert.equal(select(candidates, { host: 'claude' }).selected.provider, 'claude');
  assert.equal(select(candidates, { exclude: 'codex' }).selected.provider, 'claude');
  assert.equal(select(candidates, { tier: 'high', host: 'codex' }).status, 'ask');
  assert.equal(select(candidates, { host: 'codex', exclude: 'codex' }).status, 'ask');
  assert.equal(select([{ provider: 'codex', status: 'unknown' }, { provider: 'claude', status: 'unavailable' }]).status, 'ask');
  assert.equal(select([{ provider: 'codex', status: 'unknown' }, usable('claude', 1, 6)]).selected.provider, 'claude');
});

test('tier arguments are case insensitive and invalid or repeated options fail', () => {
  assert.deepEqual(parseArgs(['select', '--tier', 'MoDeRaTe', '--host', 'claude', '--exclude', 'codex']), { tier: 'moderate', host: 'claude', exclude: 'codex' });
  for (const args of [[], ['select'], ['select', '--tier', 'medium'], ['select', '--tier', 'low', '--tier', 'high'], ['select', '--tier', 'low', '--model', 'secret']]) {
    assert.throws(() => parseArgs(args));
  }
});

test('ISO and epoch seconds/milliseconds normalize without accepting malformed dates', () => {
  assert.equal(epoch(now), now);
  assert.equal(epoch(now / 1000), now);
  assert.equal(epoch('2026-12-25T12:00:00Z'), now);
  for (const value of [undefined, null, 'tomorrow', '', -10, Infinity]) assert.ok(Number.isNaN(epoch(value)));
});

test('decision-time expiry covers earliest applicable reset and observation freshness', () => {
  for (const validUntil of [now - 1, now]) {
    assert.equal(select([{ ...usable('codex', 80, 3), validUntil }, { provider: 'claude', status: 'unknown' }]).status, 'ask');
  }
  assert.equal(select([{ ...usable('codex', 80, 3), validUntil: now + 1 }]).status, 'selected');
  assert.equal(select([usable('codex', 40, 0)]).status, 'ask');
});

test('current tier-row provider order controls equal scores and nonweekly choice', () => {
  const candidates = [usable('codex', 50, 3), usable('claude', 50, 3)];
  assert.equal(select(candidates, { order: ['claude', 'codex'] }).selected.provider, 'claude');
  assert.equal(select(candidates, { order: ['codex', 'claude'] }).selected.provider, 'codex');
});
