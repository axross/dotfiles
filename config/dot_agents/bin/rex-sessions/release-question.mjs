// a deletion choice can cover only losses the human sees in full.
import { Refusal } from './errors.mjs';
import { ROWS, couldEndQuestion, oneLine, questionText, rowsOf } from './questions.mjs';

export const KEEP = 'keep';
export const REMOVE_ALL = 'remove all listed resources';

const COUNTED = {
  file: ['uncommitted or untracked file', 'uncommitted or untracked files'],
  entry: ['file in the directory', 'files in the directory'],
  commit: ['unmerged commit', 'unmerged commits'],
  detached: ['commit of a detached HEAD', 'commits of a detached HEAD'],
  stash: ['stash entry (it stays in the repository)', 'stash entries (they stay in the repository)'],
  submodule: ['submodule', 'submodules'],
};
const LABELS = { file: 'file', entry: 'file', commit: 'commit', detached: 'commit', stash: 'stash', submodule: 'submodule' };

function counts(things) {
  return Object.entries(COUNTED).flatMap(([kind, [one, many]]) => {
    const number = things.filter(entry => entry.kind === kind).length;
    return number ? [`- ${number} ${number === 1 ? one : many}`] : [];
  });
}

export function lossDetails(host, title, head, things) {
  const details = [...head];
  if (!things.length) details.push('Nothing uncommitted or unmerged would be lost.');
  else details.push('Would be lost:', ...counts(things));
  for (const { kind, name } of things) {
    if (!name || oneLine(name, Infinity) !== name || couldEndQuestion(name)) {
      throw new Refusal('a name cannot be shown safely in the question, so everything is kept');
    }
    details.push(Object.hasOwn(LABELS, kind) ? `${LABELS[kind]}: ${name}` : `- ${name}`);
  }
  if (rowsOf(questionText(host, title, details)) > ROWS) {
    throw new Refusal('the losses cannot be shown in full in the question, so everything is kept');
  }
  return details;
}
