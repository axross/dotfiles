// a stand-in for the rex command line over a world kept in one JSON file.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { sleepSync } from './sleep-sync.mjs';
import { endProgram } from './world-exit.mjs';
import { runHook } from './world-hook.mjs';
import { blockIdFor, CREATED } from './world-table.mjs';
import { lockWorld } from './world-lock.mjs';

// ends a call with its answer, from any depth of it.
const end = (code, output, hang = 0) => { throw { code, output, hang }; };

// save the command and process changes together before anything outside the world runs.
function rex(file, args) {
  const unlock = lockWorld(file);
  try {
    const world = JSON.parse(readFileSync(file, 'utf8'));
    world.log.push(args);
    try { respond(world, args); }
    catch (answer) {
      if (answer instanceof Error) throw answer;
      const hook = world.behaviour.at?.[args.slice(0, 2).join(' ')];
      world.processes.push(...hook?.processes ?? []);
      writeFileSync(`${file}.tmp`, JSON.stringify(world));
      renameSync(`${file}.tmp`, file);
      return { ...answer, home: world.home, hook: hook?.run,
        output: typeof answer.output === 'object' ? JSON.stringify(answer.output) : answer.output ?? '' };
    }
  } finally { unlock(); }
}

function respond(world, args) {
  const option = name => args[args.indexOf(name) + 1];
  const session = option('-s');
  const block = id => world.blocks.find(entry => entry.block_id === id && (!session || entry.session_id === session));
  const found = id => block(id) ?? end(3);
  const command = args.slice(0, 2).join(' ');

  function createPane(sessionId, windowId, directory, label, argv, environment) {
    const pid = world.nextPid++;
    const id = blockIdFor(pid);
    const host = basename(argv[0]);
    const conversation = `00000000-0000-4000-8000-${String(pid).padStart(12, '0')}`;
    const program = { pid, name: host, cwd: directory };
    world.blocks.push({
      block_id: id, session_id: sessionId, window_id: windowId, label, host, conversation,
      child: { pid, name: host }, foreground: program,
      title: host === 'codex' ? { owner: { pid }, title: `work | ${conversation}` } : { owner: { pid }, title: 'claude' },
      screen: world.behaviour.screens?.[host] ?? world.behaviour.screen ?? 'Loading',
      command: argv, env: environment, cwd: directory,
    });
    // a test can replace the observed process before the server first probes the new pane.
    world.processes.push({
      pid, ppid: 1, name: host, args: [argv[0], ...world.behaviour.extraArgs ?? [], ...argv.slice(1)].join(' '), startedAt: CREATED,
      ...world.behaviour.launchProcess,
    });
    if (host === 'claude') {
      writeFileSync(join(world.home, '.claude', 'sessions', `${pid}.json`), JSON.stringify({ sessionId: conversation, cwd: directory }));
      // the opened session's mod marks itself at its start.
      const presence = join(world.home, '.local', 'state', 'rex-sessions', 'presence');
      mkdirSync(presence, { recursive: true });
      writeFileSync(join(presence, conversation), '');
    }
    if (world.behaviour.change) writeFileSync(join(directory, 'changed.txt'), 'work');
    const code = world.behaviour.exits?.[host];
    if (code !== undefined) endProgram(world, world.blocks.at(-1), code);
    return id;
  }

  function launch(isNewSession) {
    const separator = args.indexOf('--');
    const argv = args.slice(separator + 1);
    const environment = args.slice(0, separator).flatMap((value, index, all) => value === '--env' ? [all[index + 1]] : []);
    const directory = option('-c');
    const mode = world.behaviour.run;
    if (mode === 'fail') end(1, '');
    if (mode === 'hang-before') end(1, '', 30_000);
    const number = world.nextWindow++;
    const sessionId = isNewSession ? `session-${number}` : session;
    const windowId = `window-${number}`;
    const label = isNewSession ? option('--window') : '';
    if (isNewSession) world.sessions.push({ session_id: sessionId, label: args[1] });
    world.windows.push({ window_id: windowId, session_id: sessionId, label });
    const id = createPane(sessionId, windowId, directory, isNewSession ? '' : option('--label'), argv, environment);
    if (mode === 'exit') world.blocks = world.blocks.filter(entry => entry.block_id !== id);
    if (mode === 'fail-after') end(1, '');
    if (mode === 'garbled') end(0, 'created a pane');
    if (mode === 'unnamed') end(0, { window_id: windowId, block_ids: [], revision: 1 });
    end(0, isNewSession ? { session_id: sessionId, initial_windows: [{ window_id: windowId, block_ids: [id] }] } : { window_id: windowId, block_ids: [id], revision: 1 },
      mode === 'hang-after' ? 30_000 : 0);
  }

  if (command === 'session ls') end(0, { sessions: world.sessions });
  if (command === 'window ls') end(world.behaviour.windows === 'fail' ? 1 : 0, { windows: world.windows.filter(entry => entry.session_id === session) });
  if (command === 'window rename') {
    world.windows.find(entry => entry.window_id === args[4]).label = args[5];
    end(0);
  }
  if (args[0] === 'kill') {
    const id = args[1];
    if (!world.sessions.some(entry => entry.session_id === id)) end(1);
    world.sessions = world.sessions.filter(entry => entry.session_id !== id);
    world.windows = world.windows.filter(entry => entry.session_id !== id);
    world.blocks = world.blocks.filter(entry => entry.session_id !== id);
    end(0);
  }
  if (command === 'block ls') {
    if (args.includes('-q') && args.includes('-s')) {
      if (!world.sessions.some(entry => entry.session_id === session)) end(1);
      end(0, world.blocks.filter(entry => entry.session_id === session).map(entry => `${entry.block_id}\n`).join(''));
    }
    if (args.includes('-A')) end(0, `${world.blocks.map(entry => entry.block_id).join('\n')}\n`);
    end(0, { blocks: world.blocks.filter(entry => entry.session_id === session).map(entry => ({
      block_id: entry.block_id, window_id: entry.window_id, label: entry.label, creator_name: entry.creator ?? 'com.superlogical.terminal',
    })) });
  }
  if (command === 'block call') {
    const entry = found(option('-b'));
    // as rex does, a pane is found only in the session that holds it.
    if (entry.session_id !== session) end(3);
    if (entry.command && args.at(-1) === 'process' && world.behaviour.missedProbes > 0) {
      world.behaviour.missedProbes--;
      end(1);
    }
    // the whole pane, or the one read that is named.
    if (entry.unreadable === true || entry.unreadable === args.at(-1)) end(1);
    end(0, args.at(-1) === 'process'
      ? { child: entry.child, foreground: entry.foreground, ancestors: [], last_exit: entry.last_exit }
      : entry.title);
  }
  if (command === 'block rename') {
    found(args[6]).label = args[7];
    end(0);
  }
  if (command === 'block close') {
    const id = args.at(-1);
    if (found(id).window_id !== option('-w')) end(3);
    if (world.behaviour.close === 'hang') end(1, '', 30_000);
    if (world.behaviour.close === 'fail') end(1, '');
    if (world.behaviour.close !== 'ignore') {
      // the program of a closed pane ends with it.
      if (world.behaviour.close !== 'linger') endProgram(world, found(id), 1);
      world.blocks = world.blocks.filter(entry => entry.block_id !== id);
    }
    end(0);
  }
  if (args[0] === 'capture') {
    const entry = found(option('-b'));
    if (entry.window_id !== option('-w')) end(3);
    if (entry.captureFails) end(1);
    const screen = entry.screen;
    if (entry.exitDuringCapture) {
      entry.screen = entry.exitDuringCapture;
      delete entry.exitDuringCapture;
      endProgram(world, entry, 1);
    }
    end(0, screen);
  }
  if (args[0] === 'run') launch(false);
  if (args[0] === 'new') launch(true);
  end(2);
}

const [file, ...args] = process.argv.slice(2);
const { code, output, hang, home, hook } = rex(file, args);
// what a test lets happen before rex answers, such as what a program writes as its pane closes.
runHook(home, hook);
if (hang) sleepSync(hang);
process.stdout.write(output);
process.exitCode = code;
