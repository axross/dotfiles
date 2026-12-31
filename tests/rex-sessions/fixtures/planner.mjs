import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGit } from '../../../config/dot_agents/bin/rex-sessions/git.mjs';
import { createAsker } from '../../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { deletionQuestion, planRelease } from '../../../config/dot_agents/bin/rex-sessions/release-plan.mjs';
import { createRex } from '../../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { launch, readRecord } from './release.mjs';
import { processTableOf } from './world-table.mjs';

export async function plannerFixture(t, options) {
  const made = await launch(t, options);
  const { world, branch, folder } = made;
  const { env, home, stubs, realGit, repo } = world;
  const record = readRecord(world);
  if (record.child && !options?.parent) record.kind = 'independent';
  writeFileSync(join(home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
  const git = createGit({ executable: realGit, env, emptyHooks: join(world.root, 'no-hooks') });
  const questions = [];
  const answers = [];
  const ask = createAsker({
    clientCapabilities: { elicitation: {} },
    request: async (method, question) => {
      questions.push(question);
      return answers.shift();
    },
  }, { host: 'claude' });
  const pane = options?.parent || !record.child ? made.parentSession : made.childSession;
  const context = {
    caller: { host: 'claude', pane }, platform: process.platform, ask,
    store: { root: world.stateRoot },
    identity: { env, home, platform: process.platform, ...processTableOf(world.read) },
    tools: { git, env, home, rex: createRex({ executable: join(stubs, 'rex'), env, cwd: home }), find: async name => join(stubs, name) },
  };
  const pulls = (...list) => world.update(state => { state.pulls = list.map(pull => ({ branch, ...pull })); });
  const merged = { state: 'MERGED', head: made.head() };
  pulls(merged);
  const write = (name, text = 'draft') => writeFileSync(join(folder, name), text);
  const plan = previous => planRelease(context, record, 'self', { outcome: 'merged' }, previous);
  const question = decision => deletionQuestion(context, record, decision);
  return { ...made, context, record, questions, answers, pulls, merged, write, plan, question };
}
