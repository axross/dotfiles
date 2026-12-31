// the state of a branch's pull request, asked from the hosting service. never taken from a report.
import { run } from './exec.mjs';

const GH_MS = 60_000;
// a listing this long can have left out the pull request that matters.
const MAX_LISTED_PULLS = 100;
const GITHUB = /^(?:https:\/\/(?:[^/@]*@)?github\.com\/|ssh:\/\/git@github\.com(?::22)?\/|git@github\.com:)([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/i;
const STATES = { OPEN: 'open', MERGED: 'merged', CLOSED: 'closed' };
export const COMMIT = /^[0-9a-f]{40}(?:[0-9a-f]{24})?$/i;

function githubRepository(url) {
  const [, owner, name] = GITHUB.exec(url) ?? [];
  return owner ? { owner, name } : null;
}

const unknown = why => ({ lookup: 'unknown', pull: null, why });

// the GitHub repositories of the remotes, and their owners, whose copies the branch can be pushed to.
async function hostingRemotes(repository) {
  const names = (await repository.git(['remote'])).split('\n').filter(Boolean);
  if (!names.length) return { hasNoRemote: true };
  if (!names.includes('origin')) return { why: 'there is no origin remote' };
  const repositories = new Set();
  const owners = new Set();
  for (const name of names) {
    const urls = await Promise.all([[], ['--push']].map(options =>
      repository.git(['remote', 'get-url', ...options, '--all', '--', name])));
    for (const url of new Set(urls.flatMap(output => output.trimEnd().split('\n')))) {
      const found = githubRepository(url);
      if (!found) return { why: `the remote ${name} is not on GitHub` };
      owners.add(found.owner.toLowerCase());
      repositories.add(`${found.owner}/${found.name}`.toLowerCase());
    }
  }
  return { owners, repositories: [...repositories] };
}

// { lookup: 'none' | 'read' | 'unknown', pull: null | { state, head }, why }. gh runs outside any checkout, so
// that no configuration of a repository takes part; the repository is named to it.
export async function readPull(repository, branch, tools) {
  const remotes = await hostingRemotes(repository);
  if (remotes.hasNoRemote) return { lookup: 'none', pull: null };
  if (remotes.why) return unknown(remotes.why);
  const gh = await tools.find('gh');
  if (!gh) return unknown('gh is not on PATH');
  const found = [];
  // bind a human answer about an ambiguous listing to the candidates actually seen.
  const candidates = [];
  const ambiguous = why => ({ ...unknown(why), candidates });
  for (const name of remotes.repositories) {
    const result = await run(gh, ['pr', 'list', '--repo', `github.com/${name}`, '--head', branch, '--state', 'all', '--limit', String(MAX_LISTED_PULLS), '--json', 'number,state,headRefOid,headRepositoryOwner'],
      { env: { ...tools.env, GH_PROMPT_DISABLED: '1', GH_NO_UPDATE_NOTIFIER: '1' }, cwd: tools.home, timeout: GH_MS });
    if (result.code !== 0) return unknown('gh could not list the pull requests');
    let list;
    try { list = JSON.parse(result.stdout); }
    catch { return unknown('gh returned invalid data'); }
    if (!Array.isArray(list)) return unknown('gh returned invalid data');
    candidates.push({ repository: name, list });
    if (list.length >= MAX_LISTED_PULLS) return ambiguous('too many pull requests use that branch name');
    // a fork can use the same branch name. an unknown owner is not proof that there is no pull request.
    for (const pull of list) {
      const owner = pull?.headRepositoryOwner?.login;
      if (typeof owner !== 'string' || !owner.trim()) return ambiguous('gh did not identify the pull request owner');
      if (!remotes.owners.has(owner.toLowerCase())) return ambiguous('the pull request is from an unrelated fork');
      found.push(pull);
    }
  }
  if (!found.length) return { lookup: 'read', pull: null };
  if (found.length > 1) return ambiguous('several pull requests share the branch');
  const [{ state, headRefOid: head }] = found;
  if (typeof state !== 'string' || !Object.hasOwn(STATES, state) || typeof head !== 'string' || !COMMIT.test(head)) return unknown('gh returned invalid data');
  return { lookup: 'read', pull: { state: STATES[state], head } };
}
