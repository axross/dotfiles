// stand-ins for the recorded pane and branch that a release inspects.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createGit } from '../../../config/dot_agents/bin/rex-sessions/git.mjs';
import { createRex } from '../../../config/dot_agents/bin/rex-sessions/rex.mjs';
import { createWorld } from './harness.mjs';
import { processTableOf } from './world-table.mjs';

export async function paneFixture(t, { isAccepted = true, host = 'codex' } = {}) {
  const world = await createWorld(t);
  const { env, home, stubs, read } = world;
  const parentSession = world.addSession();
  const childSession = world.addSession({ host, conversation: '33333333-3333-4333-8333-333333333333' });
  const block = childSession.blockId;
  const pane = world.update(state => {
    const entry = state.blocks.find(item => item.block_id === block);
    // a launch starts the host directly, without the shell of an ordinary caller.
    state.processes = state.processes.filter(item => item.pid !== entry.child.pid);
    state.processes.find(item => item.pid === childSession.hostPid).ppid = 1;
    entry.child = { pid: childSession.hostPid, name: childSession.host };
    return { session: entry.session_id, window: entry.window_id, block, child_pid: entry.child.pid, child_program: host, child_started: '100' };
  });
  const record = { pane, child: isAccepted ? { host: childSession.host, conversation: childSession.conversation } : null };
  const context = {
    store: { root: world.stateRoot },
    caller: { pane: parentSession },
    identity: { env, home, platform: process.platform, ...processTableOf(read), processStartedAt: async () => '100' },
    tools: { rex: createRex({ executable: join(stubs, 'rex'), env, cwd: home }) },
  };
  return { world, parentSession, childSession, record, context };
}

export async function pullFixture(t) {
  const world = await createWorld(t);
  const { env, home, stubs, realGit, repo } = world;
  const branch = 'fix/retries';
  const base = world.git(repo, 'rev-parse', 'HEAD');
  writeFileSync(join(home, '.gitconfig'), '[protocol "https"]\n\tallow = never\n');
  world.git(repo, 'remote', 'set-url', 'origin', 'https://github.com/acme/widgets.git');
  const git = createGit({ executable: realGit, env, emptyHooks: join(world.root, 'no-hooks') });
  const repository = await git.open(repo);
  const tools = { env, home, find: async name => join(stubs, name) };
  const pulls = (...list) => {
    world.update(state => { state.pulls = list.map(pull => ({ branch, ...pull })); });
  };
  return { world, branch, base, repository, tools, pulls };
}
