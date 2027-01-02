// git without anything that a repository or its folder could make it run.
import { readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { run } from './exec.mjs';
import { Refusal, redact } from './errors.mjs';

const GIT_MS = 60_000;
// a checkout writes every file of a repository, which takes minutes for a large one, and one that is stopped
// halfway has to start over.
export const CHECKOUT_MS = 30 * 60_000;
// a fetch waits for the remote, so it gets longer than a command that stays on this machine.
export const FETCH_MS = 90_000;
// a large repository can have far more index entries and revisions than other commands print.
export const LISTING_BYTES = 256 * 1024 * 1024;
export const GITLINK = '160000';
const HOOK_EVENTS = [
  'applypatch-msg', 'pre-applypatch', 'post-applypatch', 'pre-commit', 'pre-merge-commit', 'prepare-commit-msg', 'commit-msg',
  'post-commit', 'pre-rebase', 'post-checkout', 'post-merge', 'pre-push', 'pre-receive', 'update', 'proc-receive', 'post-receive',
  'post-update', 'reference-transaction', 'push-to-checkout', 'pre-auto-gc', 'post-rewrite', 'sendemail-validate',
  'fsmonitor-watchman', 'post-index-change',
];
// settings that name a program, or choose which one runs, for the commands used here.
const PROGRAM_KEYS = [
  /^core\.(sshcommand|gitproxy|askpass|alternaterefscommand)$/,
  /^credential\.(.*\.)?helper$/,
  /^remote\..*\.(uploadpack|receivepack|vcs)$/,
  /^url\..*\.(insteadof|pushinsteadof)$/,
  /^uploadpack\.packobjectshook$/,
];
// git hands a `helper::` address, and a URL whose scheme it does not speak itself, to `git-remote-<name>` from
// PATH. an address without a scheme is an scp-style one or a path.
const HELPER_ADDRESS = /^[a-z0-9+.-]+::/i;
const URL_FORM = /^[a-z0-9][a-z0-9+.-]*:\/\//i;
const FETCH_URL = /^(https?|ssh|git|file):\/\//;
const runsHelper = (key, value) => HELPER_ADDRESS.test(value) || (key.endsWith('.url') && URL_FORM.test(value) && !FETCH_URL.test(value));

export function createGit({ executable, env, emptyHooks }) {
  const fixed = [
    ['core.hooksPath', emptyHooks], ['core.fsmonitor', 'false'], ['core.pager', 'cat'], ['gc.auto', '0'],
    ['maintenance.auto', 'false'], ['fetch.recurseSubmodules', 'false'], ['submodule.recurse', 'false'],
    ['protocol.ext.allow', 'never'], ['log.showSignature', 'false'], ...HOOK_EVENTS.map(event => [`hook.${event}.enabled`, 'false']),
  ];

  // configuration passed by environment overrides every file and survives into git's own child processes.
  function environment(overrides) {
    const result = { ...env, GIT_CONFIG_COUNT: String(overrides.length) };
    overrides.forEach(([key, value], index) => {
      result[`GIT_CONFIG_KEY_${index}`] = key;
      result[`GIT_CONFIG_VALUE_${index}`] = value;
    });
    return result;
  }

  const raw = (directory, args, overrides, { input, indexFile, timeout = GIT_MS, maxBytes } = {}) =>
    run(executable, ['-C', directory, ...args], {
      env: { ...environment(overrides), ...indexFile ? { GIT_INDEX_FILE: indexFile } : {} }, input, timeout, maxBytes,
    });

  async function configuration(directory) {
    const result = await raw(directory, ['config', '--list', '--show-scope', '-z'], fixed);
    if (result.code !== 0) throw new Refusal('git could not read the configuration of the repository');
    const fields = result.stdout.split('\0');
    const entries = [];
    for (let index = 0; index + 1 < fields.length; index += 2) {
      const newline = fields[index + 1].indexOf('\n');
      const key = newline < 0 ? fields[index + 1] : fields[index + 1].slice(0, newline);
      // null for a name without `=`, which git reads as true.
      entries.push({ scope: fields[index], key, value: newline < 0 ? null : fields[index + 1].slice(newline + 1) });
    }
    return entries.filter(entry => entry.scope !== 'command');
  }

  async function open(directory) {
    const entries = await configuration(directory);
    for (const { scope, key, value } of entries) {
      if (scope !== 'local' && scope !== 'worktree') continue;
      if (PROGRAM_KEYS.some(pattern => pattern.test(key)) || (/^remote\..*\.(push)?url$/.test(key) && runsHelper(key, value))) {
        throw new Refusal(`the repository's git configuration sets ${redact(key)}, which would run a program; these tools do not run it`);
      }
    }
    const overrides = [...fixed];
    const required = new Set();
    for (const { key, value } of entries) {
      const filter = key.match(/^filter\.(.*)\.(clean|smudge|process|required)$/s);
      if (filter) {
        const [, name, variable] = filter;
        overrides.push([`filter.${name}.${variable}`, variable === 'required' ? 'false' : '']);
        if (variable === 'required') {
          if (value !== null && ['', 'false', 'no', 'off', '0'].includes(value.toLowerCase())) required.delete(name);
          else required.add(name);
        }
      }
      const hook = key.match(/^hook\.(.*)\.command$/s);
      if (hook) overrides.push([`hook.${hook[1]}.enabled`, 'false']);
    }

    // `alsoOff` is the `overrides` of another checkout that the command acts in.
    const attempt = (args, { alsoOff = [], ...options } = {}) => raw(directory, args, [...overrides, ...alsoOff], options);
    async function git(args, options) {
      const result = await attempt(args, options);
      if (result.code !== 0) {
        const line = result.stderr.trim().split('\n').find(text => /^(fatal|error):/.test(text)) ?? result.stderr.trim().split('\n')[0];
        throw new Refusal(`git ${args[0]} failed: ${redact(line || `exit ${result.code}`)}`);
      }
      return result.stdout;
    }
    return { directory, git, attempt, required, overrides };
  }

  return { open };
}

// what git holds, with the tag that says whether it was told not to look at a file.
export async function indexEntries(checkout) {
  const output = await checkout.git(['ls-files', '-v', '-s', '-z'], { maxBytes: LISTING_BYTES });
  return output.split('\0').filter(Boolean).map(entry => {
    const tab = entry.indexOf('\t');
    const [tag, mode, sha, stage] = entry.slice(0, tab).split(' ');
    return { tag, mode, sha, stage, path: entry.slice(tab + 1) };
  });
}

// where git keeps what it knows of the repository, and of each linked worktree.
export async function gitFolders(repository) {
  const common = (await repository.git(['rev-parse', '--path-format=absolute', '--git-common-dir'])).trim();
  const names = await readdir(join(common, 'worktrees')).catch(error => {
    // no linked worktree was ever added. after another failure one could be missed, so it stops the caller.
    if (error.code !== 'ENOENT') throw error;
    return [];
  });
  return { common, linked: names.map(name => join(common, 'worktrees', name)) };
}

export async function worktrees(repository) {
  const result = [];
  for (const field of (await repository.git(['worktree', 'list', '--porcelain', '-z'])).split('\0')) {
    const [name, ...rest] = field.split(' ');
    if (name === 'worktree') result.push({ path: rest.join(' ') });
    else if (name && result.length) result.at(-1)[name] = rest.join(' ') || true;
  }
  return result;
}
