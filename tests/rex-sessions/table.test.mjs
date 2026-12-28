// the clean-up decision table: the first row that matches decides.
import assert from 'node:assert/strict';
import test from 'node:test';
import { decide } from '../../config/dot_agents/bin/rex-sessions/table.mjs';

const merged = { state: 'merged' };
const open = { state: 'open' };
const closed = { state: 'closed' };
const facts = { outcome: 'done', lookup: 'read', pull: merged, isClean: true, isTipQualified: true };
const row = overrides => decide({ ...facts, ...overrides });
const does = ({ row: number, isTreeRemoved, isBranchRemoved, ask }) => ask ? [number, 'ask'] : [number, isTreeRemoved, isBranchRemoved];

test('row 1: an open change that builds on the branch keeps the worktree and the branch, whatever the report', () => {
  for (const outcome of ['merged', 'closed', 'done', 'failed', 'abandoned']) assert.deepEqual(does(row({ outcome, isBuiltOn: true })), [1, false, false]);
});

test('row 2: a failed or abandoned report asks, whatever the state', () => {
  for (const outcome of ['failed', 'abandoned']) {
    for (const overrides of [{ pull: merged }, { pull: open }, { pull: null }, { lookup: 'unknown', pull: null }]) {
      assert.deepEqual(does(row({ outcome, ...overrides })), [2, 'ask']);
    }
  }
});

test('row 3: a state that cannot be read, or several pull requests, needs the human\'s state', () => {
  assert.deepEqual(row({ lookup: 'unknown', pull: null }), { row: 3 });
});

test('row 3: with no hosting remote there is no pull request, so the branch goes to row 6', () => {
  for (const outcome of ['merged', 'closed', 'done']) assert.deepEqual(does(row({ outcome, lookup: 'none', pull: null })), [6, true, false]);
});

test('row 4: each contradiction between the report and the state keeps the pane and asks', () => {
  const cases = [['merged', null], ['closed', null], ['merged', open], ['closed', open], ['done', open], ['merged', closed]];
  for (const [outcome, pull] of cases) {
    const decided = row({ outcome, pull });
    assert.deepEqual([decided.row, decided.isPaneKept, Boolean(decided.ask)], [4, true, true], `${outcome} ${pull?.state}`);
  }
});

test('row 5: a closed report on a merged pull request asks', () => {
  assert.deepEqual(does(row({ outcome: 'closed' })), [5, 'ask']);
});

test('row 6: without a pull request, a clean worktree goes and the branch stays, and a dirty one is asked about', () => {
  assert.deepEqual(does(row({ pull: null })), [6, true, false]);
  assert.deepEqual(does(row({ pull: null, isClean: false })), [6, 'ask']);
});

test('row 7: merged, with a tip that qualifies and a clean worktree, removes both', () => {
  for (const outcome of ['merged', 'done']) assert.deepEqual(does(row({ outcome })), [7, true, true]);
});

test('row 8: merged with a tip that does not qualify or a dirty worktree, or closed without merging, asks', () => {
  for (const overrides of [{ isTipQualified: false }, { isClean: false }, { outcome: 'closed', pull: closed }, { outcome: 'done', pull: closed }]) {
    assert.deepEqual(does(row(overrides)), [8, 'ask'], JSON.stringify(overrides));
  }
});
