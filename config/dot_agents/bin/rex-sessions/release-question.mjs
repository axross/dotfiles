// a deletion choice can cover only losses the human sees in full.
import { Refusal } from './errors.mjs';
import { directoryLoss } from './loss.mjs';
import { ROWS, couldEndQuestion, oneLine, questionText, rowsOf } from './questions.mjs';

export const REMOVE_WORKTREE = 'remove the worktree, keep the branch';
export const KEEP = 'keep';
export const REMOVE_ALL = 'remove all listed resources';

const COUNTED = {
  file: { label: 'file', one: 'uncommitted or untracked file', many: 'uncommitted or untracked files' },
  entry: { label: 'file', one: 'file in the directory', many: 'files in the directory' },
  commit: { label: 'commit', one: 'unmerged commit', many: 'unmerged commits' },
  detached: { label: 'commit', one: 'commit of a detached HEAD', many: 'commits of a detached HEAD' },
  stash: { label: 'stash', one: 'stash entry (it stays in the repository)', many: 'stash entries (they stay in the repository)' },
  submodule: { label: 'submodule', one: 'submodule', many: 'submodules' },
};

// a directory has no index or branch, so its files have no Git status.
export async function directoryEntries(place) {
  const { hasFolder, things } = await directoryLoss(place);
  return { hasFolder, things: things.map(file => ({ ...file, kind: 'entry' })) };
}

function counts(things) {
  return Object.entries(COUNTED).flatMap(([kind, { one, many }]) => {
    const number = things.filter(entry => entry.kind === kind).length;
    return number ? [`- ${number} ${number === 1 ? one : many}`] : [];
  });
}

export function shown(value) {
  if (!value || oneLine(value, Infinity) !== value || couldEndQuestion(value)) {
    throw new Refusal('a name cannot be shown safely in the question, so everything is kept');
  }
  return value;
}

export function lossDetails(host, title, head, things) {
  const details = [...head];
  if (!things.length) details.push('Nothing uncommitted or unmerged would be lost.');
  else details.push('Would be lost:', ...counts(things));
  for (const { kind, name } of things) {
    shown(name);
    details.push(Object.hasOwn(COUNTED, kind) ? `${COUNTED[kind].label}: ${name}` : `- ${name}`);
  }
  if (rowsOf(questionText(host, title, details)) > ROWS) {
    throw new Refusal('the losses cannot be shown in full in the question, so everything is kept');
  }
  return details;
}
