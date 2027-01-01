// one server per calling session. copies share only the private state directory.
import { homedir } from 'node:os';
import { acceptAssignment } from './assignment.mjs';
import { WAIT_MS, defaultStateRoot } from './contract.mjs';
import { Refusal, errorReason, reportFailure } from './errors.mjs';
import { createGit } from './git.mjs';
import { identifyHost, isCaller, provePane } from './identity.mjs';
import { createLauncher } from './launch.mjs';
import { listSessions } from './listing.mjs';
import { createMessages } from './messages.mjs';
import { readMessage, sendMessage } from './messaging.mjs';
import { childEnvironment, findExecutable, isAbsolutePath, launchStartedAt, pathFor, processArgs, processTable } from './platform.mjs';
import { predecessors, requirePresence } from './presence.mjs';
import { createConnection } from './protocol.mjs';
import { createAsker } from './questions.mjs';
import { releaseSession } from './release.mjs';
import { createRex } from './rex.mjs';
import { assertSandboxCannotWrite } from './sandbox.mjs';
import { TOOLS, check } from './schemas.mjs';
import { createStore } from './store.mjs';
import { projectFolders, recordFolders } from './workspace.mjs';

const reportSweep = () => reportFailure('the clean-up of old files failed');

const WAIT_POLL_MS = 3_000;
// how long a send waits for the recipient to read, and a Claude Code call for the mod's mark.
const READ_WAIT_MS = 5_000;
const PRESENCE_GRACE_MS = 5_000;

export function createServer(options) {
  const {
    input, output, env = process.env, home = homedir(), platform = process.platform, testLaunchArgs = {},
    selfPid = process.pid, waitMs = WAIT_MS, callMs = WAIT_MS, pollMs = WAIT_POLL_MS, questionTimeoutMs,
    readWaitMs = READ_WAIT_MS, presenceGraceMs = PRESENCE_GRACE_MS,
  } = options;
  const stateRoot = options.stateRoot ?? defaultStateRoot(home, platform === 'win32');
  const store = createStore({ root: stateRoot, platform, env });
  const messages = createMessages({ store });
  const identity = {
    env, home, platform, selfPid,
    now: options.now ?? Date.now,
    processTable: options.processTable ?? (() => processTable(platform, env)),
    processArgs: options.processArgs ?? (pid => processArgs(pid, platform, env)),
    launchStartedAt: options.launchStartedAt ?? (pid => launchStartedAt(pid, platform, env)),
  };
  const codexHome = isAbsolutePath(env.CODEX_HOME, platform) ? env.CODEX_HOME : pathFor(platform).join(home, '.codex');

  // the programs one call may run: none from a repository it concerns, and none found through a relative PATH entry.
  async function toolbox(folders, records) {
    const forbidden = await recordFolders(records, home, platform);
    for (const folder of folders) forbidden.push(...await projectFolders(folder, home, platform));
    const childEnv = await childEnvironment({ env, platform, forbidden });
    const find = name => findExecutable(name, { env: childEnv, platform, forbidden });
    const need = async name => {
      const found = await find(name);
      if (!found) throw new Refusal(`${name} is not on PATH`);
      return found;
    };
    return {
      env: childEnv, home, find,
      rex: createRex({ executable: await need('rex'), env: childEnv, cwd: home }),
      git: createGit({ executable: await need('git'), env: childEnv, emptyHooks: store.emptyHooks }),
    };
  }

  async function dispatch(name, args, meta, signal) {
    const callExpiredAt = Date.now() + callMs;
    const tool = TOOLS.find(entry => entry.name === name);
    if (!tool) throw new Refusal('there is no such tool');
    const invalid = check(tool.inputSchema, args);
    if (invalid) throw new Refusal(invalid);
    const host = await identifyHost(meta, identity);
    if (host.host === 'codex') await assertSandboxCannotWrite(host.sandbox, stateRoot, platform);
    await store.init();
    // a failed clean-up never stops a call: an expired text is refused whether or not it was removed.
    await messages.sweep().catch(reportSweep);
    if (host.host === 'claude') await requirePresence(stateRoot, host.conversation, presenceGraceMs);
    host.conversations = [host.conversation, ...host.host === 'claude' ? await predecessors(stateRoot, host.conversation) : []];
    // only the caller's own records can lead this call to another folder.
    const own = (await store.list()).filter(record => isCaller(record.parent, host) || isCaller(record.child, host));
    const spec = args.request?.workspace;
    const tools = await toolbox([host.cwd, process.cwd(), spec?.repository].filter(Boolean), own);
    const caller = await provePane(host, { ...identity, rex: tools.rex });
    const context = {
      store, messages, caller, tools, identity, platform, stateRoot, codexHome, signal, callExpiredAt, waitMs, pollMs, readWaitMs, testLaunchArgs,
      ask: createAsker(connection, { host: caller.host, timeout: questionTimeoutMs }),
    };
    if (name === 'accept_assignment') return acceptAssignment(context, args);
    if (name === 'list_sessions') return listSessions(context, args);
    if (name === 'send_message') return sendMessage(context, args);
    if (name === 'read_message') return readMessage(context, args);
    if (name === 'release_session') return releaseSession(context, args);
    return createLauncher({ ...context, probeOptions: { env: tools.env, home } })(args.request);
  }

  const text = (value, isError) => ({ content: [{ type: 'text', text: JSON.stringify(value) }], ...isError ? { isError: true } : {} });

  async function callTool(name, args, meta, signal) {
    try { return text(await dispatch(name, args, meta, signal)); }
    catch (error) {
      if (error instanceof Refusal) return text({ status: 'refused', reason: error.message }, true);
      return text({ status: 'error', reason: errorReason(error) }, true);
    }
  }

  const connection = createConnection({ input, output, tools: TOOLS, callTool });
  // at its start every server removes what passed its age, and makes the folders before the mod writes in them.
  connection.startup = store.init().then(() => messages.sweep()).catch(reportSweep);
  return connection;
}
