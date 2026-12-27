// paths, processes and programs, as each operating system has them.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { basename, posix, win32 } from 'node:path';
import { isAbsolutePath as isAgentQuotaAbsolutePath } from '../agent-quota.mjs';

const PROBE_MS = 15_000;
const PROCESS_LIST_BYTES = 16 * 1024 * 1024;

export const pathFor = platform => platform === 'win32' ? win32 : posix;

// agent-quota's rule, and no NUL, which no path holds.
export function isAbsolutePath(value, platform = process.platform) {
  return isAgentQuotaAbsolutePath(value, platform) && !value.includes('\0');
}

// taken from the home directory alone, so that no environment variable can move the records.
export function defaultStateRoot(home, platform = process.platform) {
  const path = pathFor(platform);
  return platform === 'win32'
    ? path.join(home, 'AppData', 'Local', 'rex-sessions')
    : path.join(home, '.local', 'state', 'rex-sessions');
}

// resolves every link of the part that exists and keeps the rest as written.
export async function realPath(value, platform = process.platform) {
  const path = pathFor(platform);
  let existing = path.resolve(value);
  const rest = [];
  for (;;) {
    try { return path.join(await realpath(existing), ...rest); }
    catch (error) {
      const parent = path.dirname(existing);
      if ((error.code !== 'ENOENT' && error.code !== 'ENOTDIR') || parent === existing) throw error;
      rest.unshift(path.basename(existing));
      existing = parent;
    }
  }
}

const folded = (value, platform) => platform === 'win32' ? value.toLowerCase() : value;

export function samePath(a, b, platform = process.platform) {
  return folded(a, platform) === folded(b, platform);
}

// both arguments must already be resolved. a path is within itself.
export function isWithin(parent, child, platform = process.platform) {
  const path = pathFor(platform);
  const relative = path.relative(folded(parent, platform), folded(child, platform));
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}

export function processName(value) {
  // a login shell names itself with a leading hyphen.
  return basename(String(value || '').replace(/\\/g, '/')).replace(/^-/, '').replace(/\.exe$/i, '').toLowerCase();
}

function output(file, args, env) {
  return new Promise((resolve, reject) => {
    // a fixed zone and locale: `ps` prints a start time by them, and two servers compare what it prints.
    execFile(file, args, { env: { ...env, LC_ALL: 'C', TZ: 'UTC0' }, timeout: PROBE_MS, maxBuffer: PROCESS_LIST_BYTES, windowsHide: true },
      (error, stdout) => error ? reject(error) : resolve(stdout));
  });
}

function powershell(command, env) {
  const root = isAbsolutePath(env.SystemRoot, 'win32') ? env.SystemRoot : 'C:\\Windows';
  return output(win32.join(root, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    ['-NoProfile', '-NonInteractive', '-Command', command], env);
}

export function parsePsTable(text) {
  const table = new Map();
  for (const line of text.split('\n')) {
    const match = line.match(/^\s*(\d+)\s+(\d+)\s+(.*\S)\s*$/);
    if (match) table.set(Number(match[1]), { pid: Number(match[1]), ppid: Number(match[2]), name: processName(match[3]) });
  }
  return table;
}

export function parseCimTable(text) {
  const rows = [JSON.parse(text)].flat();
  return new Map(rows.map(row => [row.ProcessId, {
    pid: row.ProcessId, ppid: row.ParentProcessId, name: processName(row.Name),
    // neither is given for every process.
    ...row.ExecutablePath ? { path: row.ExecutablePath } : {}, ...row.Started ? { started: row.Started } : {},
  }]));
}

export async function processTable(platform = process.platform, env = process.env) {
  return platform === 'win32'
    ? parseCimTable(await powershell("Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,@{n='Started';e={$_.CreationDate.Ticks}} | ConvertTo-Json -Compress", env))
    : parsePsTable(await output('/bin/ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'ucomm='], env));
}

export async function processArgs(pid, platform = process.platform, env = process.env) {
  if (!Number.isSafeInteger(pid)) return '';
  return (platform === 'win32'
    ? await powershell(`(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`, env)
    : await output('/bin/ps', ['-ww', '-o', 'args=', '-p', String(pid)], env)).trim();
}

// null when it cannot be read. it tells a reused process id from the recorded process.
export async function processStartTime(pid, platform = process.platform, env = process.env) {
  if (!Number.isSafeInteger(pid)) return null;
  try {
    const text = platform === 'win32'
      ? await powershell(`(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CreationDate.ToFileTimeUtc()`, env)
      : await output('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], env);
    return text.trim() || null;
  } catch { return null; }
}

export function isAlive(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) { return error.code === 'EPERM'; }
}

// mise's shim on Windows stays above the program it starts: shim, mise.exe, program.
// returns the ancestors of `chain[0]` that belong to that exact chain.
export function shimAncestors(chain, platform = process.platform) {
  const [program, mise, shim] = chain;
  return platform === 'win32' && mise?.name === 'mise' && shim?.name === program?.name ? [mise, shim] : [];
}

// the program that the shim `pid` started, at the end of that chain downwards, or null. unlike a look upwards, this
// picks a process that the caller did not name, so it takes only the chain that the Rex guide takes: a program
// in a `shims` folder, its only `mise` child and that one's only child of the shim's own name, none older than the
// process that started it, which would be a reused process id.
export function shimmedProgram(table, pid) {
  const shim = table.get(pid);
  if (!shim?.path?.toLowerCase().replaceAll('/', '\\').endsWith(`\\shims\\${shim.name}.exe`)) return null;
  const onlyChild = (parent, name) => {
    const found = [...table.values()].filter(entry => entry.ppid === parent.pid && entry.name === name && entry.started >= parent.started);
    return found.length === 1 ? found[0] : null;
  };
  const mise = onlyChild(shim, 'mise');
  return mise && onlyChild(mise, shim.name)?.pid || null;
}

// finds a program only in absolute PATH entries outside the forbidden folders, never in the current directory.
export async function findExecutable(name, { env = process.env, platform = process.platform, forbidden = [] } = {}) {
  const path = pathFor(platform);
  for (const entry of await safePathEntries({ env, platform, forbidden })) {
    const candidate = path.join(entry, platform === 'win32' ? `${name}.exe` : name);
    try {
      if (!(await stat(candidate)).isFile()) continue;
      if (platform !== 'win32') await access(candidate, constants.X_OK);
      const resolved = await realPath(candidate, platform);
      if (forbidden.some(folder => isWithin(folder, resolved, platform))) continue;
      return candidate;
    } catch { /* not in this entry */ }
  }
  return null;
}

export async function safePathEntries({ env = process.env, platform = process.platform, forbidden = [] } = {}) {
  const value = platform === 'win32' ? env.Path ?? env.PATH : env.PATH;
  const entries = [];
  for (const entry of String(value || '').split(platform === 'win32' ? ';' : ':')) {
    if (!isAbsolutePath(entry, platform)) continue;
    let resolved;
    try { resolved = await realPath(entry, platform); }
    catch { continue; }
    if (!forbidden.some(folder => isWithin(folder, resolved, platform))) entries.push(entry);
  }
  return entries;
}

// the environment of every program the server starts.
export async function childEnvironment({ env = process.env, platform = process.platform, forbidden = [] } = {}) {
  const result = { ...env };
  for (const key of Object.keys(result)) {
    if (/^(path|rex_block|git_(dir|work_tree|common_dir|index_file|object_directory|alternate_object_directories|namespace|exec_path|template_dir|config.*))$/i.test(key)) delete result[key];
  }
  result.PATH = (await safePathEntries({ env, platform, forbidden })).join(platform === 'win32' ? ';' : ':');
  result.GIT_TERMINAL_PROMPT = '0';
  if (platform === 'win32') result.NoDefaultCurrentDirectoryInExePath = '1';
  return result;
}
