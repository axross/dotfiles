export const BUILT_ON_ROW = 1;
export const isGivenUp = outcome => outcome === 'failed' || outcome === 'abandoned';

// `lookup` is 'read' when `pull` says what the branch has, 'none' for a repository with no hosting remote and
// 'unknown' when the state cannot be read or several pull requests share the branch. `pull` is null or
// { state: 'open' | 'merged' | 'closed' }. a row with `ask` puts the deletion question. row 3 waits for
// the human to supply the state. other rows say what happens to the worktree and branch.
export function decide({ outcome, isBuiltOn, lookup, pull, isClean, isTipQualified }) {
  if (isBuiltOn) return { row: BUILT_ON_ROW, isTreeRemoved: false, isBranchRemoved: false, reason: 'an open change builds on the branch' };
  if (isGivenUp(outcome)) return { row: 2, ask: `the report is ${outcome}` };
  if (lookup === 'unknown') return { row: 3 };
  if (lookup === 'read') {
    const contradiction = contradictionOf(outcome, pull);
    if (contradiction) return { row: 4, ask: `the report is ${outcome}, and ${contradiction}`, isPaneKept: true };
    if (outcome === 'closed' && pull?.state === 'merged') return { row: 5, ask: 'the report is closed, and the pull request was merged' };
  }
  if (!pull) {
    return isClean
      ? { row: 6, isTreeRemoved: true, isBranchRemoved: false, reason: 'no pull request: the branch stays' }
      : { row: 6, ask: 'there is no pull request, and the worktree has changes' };
  }
  if (pull.state === 'merged' && isTipQualified && isClean) return { row: 7, isTreeRemoved: true, isBranchRemoved: true };
  if (pull.state !== 'merged') return { row: 8, ask: `the pull request ${pull.state === 'open' ? 'is open' : 'was closed without merging'}` };
  return { row: 8, ask: isClean ? 'the pull request was merged without the branch\'s newest commits' : 'the pull request was merged, and the worktree has changes' };
}

function contradictionOf(outcome, pull) {
  if (!pull) return ['merged', 'closed'].includes(outcome) && 'the branch has no pull request';
  if (pull.state === 'open') return ['merged', 'closed', 'done'].includes(outcome) && 'the pull request is open';
  return pull.state === 'closed' && outcome === 'merged' && 'the pull request was closed without merging';
}
