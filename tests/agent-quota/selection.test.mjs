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

test('Low and Moderate retain weighted headroom and inclusive tolerance in both provider directions', () => {
  for (const tier of ['low', 'moderate']) {
    for (const [first, second] of [['claude', 'codex'], ['codex', 'claude']]) {
      const options = { tier, order: [first, second] };
      assert.equal(select([usable(first, 50, 2.8), usable(second, 55, 2.8)], options).selected.provider, first);
      assert.equal(select([usable(first, 50, 2.8), usable(second, 55.001, 2.8)], options).selected.provider, second);
      assert.equal(select([usable(first, 50, 2.8, 1), usable(second, 50, 2.8, 10)], options).selected.provider, second);
    }
  }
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

test('availability, explicit pins and exclusions remain binding', () => {
  const candidates = [usable('codex', 80, 1), usable('claude', 20, 5)];
  assert.equal(select(candidates, { tier: 'high' }).selected.provider, 'claude');
  assert.equal(select(candidates, { host: 'claude' }).selected.provider, 'claude');
  assert.equal(select(candidates, { exclude: 'codex' }).selected.provider, 'claude');
  assert.equal(select(candidates, { tier: 'high', host: 'codex' }).selected.provider, 'codex');
  assert.equal(select(candidates, { host: 'codex', exclude: 'codex' }).status, 'ask');
  assert.equal(select([{ provider: 'codex', status: 'unknown' }, { provider: 'claude', status: 'unavailable' }]).status, 'ask');
  assert.equal(select([{ provider: 'codex', status: 'unknown' }, usable('claude', 1, 6)]).selected.provider, 'claude');
});

test('High prefers usable Claude at or above 5% regardless of order, weight or reset time', () => {
  for (const order of [['codex', 'claude'], ['claude', 'codex']]) {
    for (const weekly of [true, false]) {
      const claude = { ...usable('claude', 5, 6, 1), weekly };
      const result = select([usable('codex', 99, 1, 25), claude], { tier: 'high', order });
      assert.equal(result.selected.provider, 'claude');
      assert.match(result.reason, /High.*Claude/);
    }
  }
});

test('High compares unrounded weekly balances below a strict 5% threshold without weights or tolerance', () => {
  for (const order of [['codex', 'claude'], ['claude', 'codex']]) {
    for (const weights of [[1, 25], [10, 1]]) {
      for (const [claude, codex, expected] of [[4, 6, 'codex'], [5, 6, 'claude'], [4, 4, 'claude'], [4, 3, 'claude'], [4.999999, 5, 'codex'], [4, 4.000001, 'codex']]) {
        const candidates = [usable('claude', claude, 0.1, weights[0]), usable('codex', codex, 6, weights[1])];
        const result = select(candidates, { tier: 'high', order });
        assert.equal(result.selected.provider, expected);
        if (expected === 'codex') assert.match(result.reason, /less than 5%.*Codex has more/);
        assert.equal(select(candidates, { tier: 'high', host: 'claude' }).selected.provider, 'claude');
      }
    }
  }
});

test('High keeps usable Claude without two confirmed usable weekly balances', () => {
  for (const codex of [undefined, { provider: 'codex', status: 'unknown' }, { provider: 'codex', status: 'unavailable' },
    { ...usable('codex', 99, 1), weekly: false }, { ...usable('codex', 99, 1), validUntil: now }, usable('codex', 99, 0)]) {
    assert.equal(select([usable('claude', 4, 6), ...(codex ? [codex] : [])], { tier: 'high' }).selected.provider, 'claude');
  }
  assert.equal(select([{ ...usable('claude', 4, 6), weekly: false }, usable('codex', 99, 1)], { tier: 'high' }).selected.provider, 'claude');
});

test('High asks on missing, unknown or expired Claude evidence despite usable Codex', () => {
  for (const claude of [undefined, { provider: 'claude', status: 'unknown' }, { ...usable('claude', 50, 1), validUntil: now }, usable('claude', 50, 0)]) {
    const result = select([usable('codex', 99, 1), ...(claude ? [claude] : [])], { tier: 'high' });
    assert.equal(result.status, 'ask');
    assert.match(result.reason, /Claude availability must be confirmed/);
  }
});

test('High uses confirmed usable Codex after Claude unavailability or exclusion', () => {
  const codex = usable('codex', 80, 1);
  assert.equal(select([codex, { provider: 'claude', status: 'unavailable' }], { tier: 'high' }).selected.provider, 'codex');
  assert.equal(select([codex], { tier: 'high', exclude: 'claude' }).selected.provider, 'codex');
  for (const status of ['unknown', 'unavailable']) {
    const candidates = [{ provider: 'codex', status }, { provider: 'claude', status: 'unavailable' }];
    assert.equal(select(candidates, { tier: 'high' }).status, 'ask');
    assert.equal(select(candidates, { tier: 'high', exclude: 'claude' }).status, 'ask');
  }
});

test('High preserves pins and retry exclusions in both provider directions', () => {
  for (const host of ['claude', 'codex']) {
    const other = host === 'claude' ? 'codex' : 'claude';
    const candidates = [usable(host, 20, 5), usable(other, 80, 1)];
    assert.equal(select(candidates, { tier: 'high', host }).selected.provider, host);
    assert.equal(select(candidates, { tier: 'high', exclude: other }).selected.provider, host);
    assert.equal(select(candidates, { tier: 'high', host, exclude: host }).status, 'ask');
    for (const status of ['unknown', 'unavailable']) {
      assert.equal(select([{ provider: host, status }, usable(other, 80, 1)], { tier: 'high', host }).status, 'ask');
    }
  }
});

test('tier arguments are case insensitive and invalid or repeated options fail', () => {
  assert.deepEqual(parseArgs(['select', '--tier', 'MoDeRaTe', '--host', 'claude', '--exclude', 'codex']), { tier: 'moderate', host: 'claude', exclude: 'codex' });
  for (const args of [[], ['select'], ['select', '--tier', 'medium'], ['select', '--tier', 'Ultra'], ['select', '--tier', 'low', '--tier', 'high'], ['select', '--tier', 'low', '--model', 'secret']]) {
    assert.throws(() => parseArgs(args));
  }
  assert.throws(() => parseArgs([]), error => /Low\|Moderate\|High/.test(error.message) && !error.message.includes('Ultra'));
  assert.equal(select([usable('codex', 80, 1)], { tier: 'ultra' }).status, 'ask');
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
