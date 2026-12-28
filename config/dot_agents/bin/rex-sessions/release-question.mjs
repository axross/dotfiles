// the questions of a release, in the one form of a direct question: what would be lost is counted first, and
// then named as far as the question can show it.
import { COLUMNS, ROWS, couldEndQuestion, oneLine, questionText, rowsOf } from './questions.mjs';

export const KEEP = 'keep';
export const REMOVE_ALL = 'remove everything, shown or not';
export const REMOVE_WORKTREE = 'remove the worktree, keep the branch';

const COUNTED = {
  file: ['uncommitted or untracked file', 'uncommitted or untracked files'],
  entry: ['file in the directory', 'files in the directory'],
  commit: ['unmerged commit', 'unmerged commits'],
  detached: ['commit of a detached HEAD', 'commits of a detached HEAD'],
  stash: ['stash entry (it stays in the repository)', 'stash entries (they stay in the repository)'],
  submodule: ['submodule', 'submodules'],
};
const LABELS = { file: 'file', entry: 'file', commit: 'commit', detached: 'commit', stash: 'stash', submodule: 'submodule' };

// a value from outside as one line. one that reads as the end of the question is not shown.
export const shown = (value, columns = COLUMNS) => {
  const line = oneLine(value, columns);
  return couldEndQuestion(line) ? '(a name that cannot be shown)' : line;
};

function counts(things) {
  return Object.entries(COUNTED).flatMap(([kind, [one, many]]) => {
    const number = things.filter(entry => entry.kind === kind).length;
    return number ? [`- ${number} ${number === 1 ? one : many}`] : [];
  });
}

// the lines of a question: `head` as it stands, then what would be lost, within the rows that a question has.
export function lossDetails(host, title, head, things) {
  if (!things.length) return [...head, 'Nothing uncommitted or unmerged would be lost.'];
  const states = things.filter(entry => !COUNTED[entry.kind]).map(entry => `- ${shown(entry.name, COLUMNS - 2)}`);
  const fixed = [...head, 'Would be lost:', ...counts(things), ...states];
  const names = things.filter(entry => COUNTED[entry.kind]).map(entry => `${LABELS[entry.kind]}: ${shown(entry.name, COLUMNS - 11)}`);
  const lines = count => [...fixed, ...names.slice(0, count), ...count < names.length ? [`(${names.length - count} more not shown)`] : []];
  let count = 0;
  while (count < names.length && rowsOf(questionText(host, title, lines(count + 1))) <= ROWS) count++;
  return lines(count);
}
