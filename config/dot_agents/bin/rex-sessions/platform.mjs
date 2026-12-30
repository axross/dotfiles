// paths, processes and programs, as each operating system has them.
import { execFile } from 'node:child_process';
import { constants } from 'node:fs';
import { access, realpath, stat } from 'node:fs/promises';
import { basename, posix, win32 } from 'node:path';
import { isAbsolutePath as isAgentQuotaAbsolutePath } from '../agent-quota.mjs';

const PROBE_MS = 15_000;
const PROCESS_LIST_BYTES = 16 * 1024 * 1024;
const MAX_DARWIN_PID = 0x7fffffff; // libproc takes a signed 32-bit int.
const DESKTOP_MAC = '/Applications/Claude.app/Contents/MacOS/Claude';
// the MSIX package includes its publisher ID. Squirrel instead uses a versioned directory.
const DESKTOP_MSIX = /^claude_\d+\.\d+\.\d+\.\d+_(x64|arm64)__pzs8sxrjxfjjc\\app\\claude\.exe$/;
const DESKTOP_SQUIRREL = /^app-\d+\.\d+\.\d+\\claude\.exe$/;

// ps can report a caller-chosen argv[0]. ask the kernel for the executable instead.
// the buffer is PROC_PIDPATHINFO_MAXSIZE from the macOS SDK.
const EXECUTABLES_BY_PID = `
ObjC.import('Foundation');
ObjC.bindFunction('proc_pidpath', ['int', ['int', 'void *', 'unsigned int']]);
function run(pids) {
  return JSON.stringify(pids.map(pid => {
    const data = $.NSMutableData.dataWithLength(4096);
    const size = $.proc_pidpath(Number(pid), data.mutableBytes, data.length);
    if (size <= 0 || size >= data.length) return [pid, null];
    data.length = size;
    return [pid, ObjC.unwrap($.NSString.alloc.initWithDataEncoding(data, $.NSUTF8StringEncoding))];
  }));
}
`;

// the macOS SDK's PROC_PIDTBSDINFO (3) returns a 136-byte proc_bsdinfo.
// copy only pbi_start_tvsec and pbi_start_tvusec at offsets 120 and 128.
const LAUNCH_TIME_BY_PID = `
ObjC.import('Foundation');
ObjC.bindFunction('proc_pidinfo', ['int', ['int', 'int', 'unsigned long long', 'void *', 'int']]);
function run(pids) {
  const data = $.NSMutableData.dataWithLength(136);
  const size = $.proc_pidinfo(Number(pids[0]), 3, 0, data.mutableBytes, data.length);
  if (size !== 136) return '';
  const time = data.subdataWithRange($.NSMakeRange(120, 16));
  return ObjC.unwrap(time.base64EncodedStringWithOptions(0));
}
`;

export const pathFor = platform => platform === 'win32' ? win32 : posix;

// agent-quota's rule, and no NUL, which no path holds.
export function isAbsolutePath(value, platform = process.platform) {
  return isAgentQuotaAbsolutePath(value, platform) && !value.includes('\0');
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

export function isSamePath(a, b, platform = process.platform) {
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
    if (!match) continue;
    const pid = Number(match[1]);
    const entry = { pid, ppid: Number(match[2]), name: processName(match[3]) };
    if (match[3] === 'Claude') entry.ucomm = match[3];
    table.set(pid, entry);
  }
  return table;
}

export function parseCimTable(text) {
  const rows = [JSON.parse(text)].flat();
  return new Map(rows.map(row => [row.ProcessId, {
    pid: row.ProcessId, ppid: row.ParentProcessId, name: processName(row.Name),
    // neither is given for every process.
    ...row.ExecutablePath ? { path: row.ExecutablePath } : {}, ...row.StartedAt ? { startedAt: row.StartedAt } : {},
  }]));
}

export async function processTable(platform = process.platform, env = process.env, run = output) {
  if (platform === 'win32') {
    return parseCimTable(await powershell("Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name,ExecutablePath,@{n='StartedAt';e={$_.CreationDate.Ticks}} | ConvertTo-Json -Compress", env));
  }
  const table = parsePsTable(await run('/bin/ps', ['-A', '-o', 'pid=', '-o', 'ppid=', '-o', 'ucomm='], env));
  if (platform !== 'darwin') return table;
  const candidates = [...table.values()].filter(entry => entry.ucomm === 'Claude' && entry.pid > 0 && entry.pid <= MAX_DARWIN_PID);
  if (!candidates.length) return table;
  const pids = candidates.map(entry => String(entry.pid));
  let paths;
  try {
    paths = JSON.parse(await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', EXECUTABLES_BY_PID, ...pids], env));
  } catch {
    return table;
  }
  // require a complete reply in the requested order. a missing path leaves that process unidentified.
  if (!Array.isArray(paths) || paths.length !== pids.length ||
      !paths.every((row, index) => Array.isArray(row) && row.length === 2 && row[0] === pids[index])) return table;
  for (const [pid, path] of paths) {
    if (path === DESKTOP_MAC) table.get(Number(pid)).path = path;
  }
  return table;
}

export function isClaudeDesktop(entry, { platform, env, home }) {
  if (platform === 'darwin') return entry.ucomm === 'Claude' && entry.path === DESKTOP_MAC;
  if (platform !== 'win32' || !isAbsolutePath(entry.path, platform)) return false;
  // a CLI bundled in Desktop lives below resources. match the app executable itself.
  const programFiles = env.ProgramFiles ?? 'C:\\Program Files';
  const local = env.LOCALAPPDATA ?? win32.join(home, 'AppData', 'Local');
  const path = entry.path.toLowerCase();
  const msix = win32.join(programFiles, 'WindowsApps', '\\').toLowerCase();
  const squirrel = win32.join(local, 'AnthropicClaude', '\\').toLowerCase();
  if (path.startsWith(msix)) return DESKTOP_MSIX.test(path.slice(msix.length));
  return path.startsWith(squirrel) && DESKTOP_SQUIRREL.test(path.slice(squirrel.length));
}

const cimProcess = pid => `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}')`;

export async function processArgs(pid, platform = process.platform, env = process.env) {
  if (!Number.isSafeInteger(pid)) return '';
  return (platform === 'win32'
    ? await powershell(`${cimProcess(pid)}.CommandLine`, env)
    : await output('/bin/ps', ['-ww', '-o', 'args=', '-p', String(pid)], env)).trim();
}

// null when it cannot be read. it tells a reused process id from the recorded process.
export async function processStartedAt(pid, platform = process.platform, env = process.env) {
  if (!Number.isSafeInteger(pid)) return null;
  try {
    const text = platform === 'win32'
      ? await powershell(`${cimProcess(pid)}.CreationDate.ToFileTimeUtc()`, env)
      : await output('/bin/ps', ['-o', 'lstart=', '-p', String(pid)], env);
    return text.trim() || null;
  } catch { return null; }
}

// launch identity needs finer resolution than the ps timestamp used by locks.
// Windows supplies FILETIME ticks. macOS supplies microseconds since the Unix epoch.
export async function launchStartedAt(pid, platform = process.platform, env = process.env) {
  if (!Number.isSafeInteger(pid) || pid <= 0) return null;
  if (platform === 'win32') return processStartedAt(pid, platform, env);
  if (platform !== 'darwin' || pid > MAX_DARWIN_PID) return null;
  try {
    const text = (await output('/usr/bin/osascript', ['-l', 'JavaScript', '-e', LAUNCH_TIME_BY_PID, String(pid)], env)).trim();
    const time = Buffer.from(text, 'base64');
    if (time.length !== 16 || time.toString('base64') !== text) return null;
    const seconds = time.readBigUInt64LE(0);
    const micros = time.readBigUInt64LE(8);
    if (!seconds || micros >= 1_000_000n) return null;
    return String(seconds * 1_000_000n + micros);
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

// the program at the end of the shim chain below `pid`, or null. unlike a look upwards, this picks a process that
// the caller did not name, so only the Rex guide's whole chain counts, and none older than its parent, which
// would be a reused process id.
export function shimmedProgram(table, pid) {
  const shim = table.get(pid);
  if (!shim?.path?.toLowerCase().replaceAll('/', '\\').endsWith(`\\shims\\${shim.name}.exe`)) return null;
  const onlyChild = (parent, name) => {
    const found = [...table.values()].filter(entry => entry.ppid === parent.pid && entry.name === name && entry.startedAt >= parent.startedAt);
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

async function safePathEntries({ env = process.env, platform = process.platform, forbidden = [] } = {}) {
  const value = platform === 'win32' ? env.Path ?? env.PATH : env.PATH;
  const entries = [];
  for (const entry of String(value || '').split(pathFor(platform).delimiter)) {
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
  result.PATH = (await safePathEntries({ env, platform, forbidden })).join(pathFor(platform).delimiter);
  result.GIT_TERMINAL_PROMPT = '0';
  if (platform === 'win32') result.NoDefaultCurrentDirectoryInExePath = '1';
  return result;
}
