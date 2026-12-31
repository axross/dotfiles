import { spawn } from 'node:child_process';

const OUTPUT_BYTES = 8 * 1024 * 1024;
const DEFAULT_MS = 30_000;

const SCAN_WIDTH = 8;

// Read one batch at a time to limit open processes and keep results in input order.
export async function mapBounded(items, action) {
  const results = [];
  for (let index = 0; index < items.length; index += SCAN_WIDTH) {
    results.push(...await Promise.all(items.slice(index, index + SCAN_WIDTH).map(action)));
  }
  return results;
}

// runs one program with an argument array. a failed start and a timeout are results, not exceptions.
export function run(executable, args, { cwd, env, input, timeout = DEFAULT_MS, maxBytes = OUTPUT_BYTES } = {}) {
  return new Promise(resolve => {
    const chunks = { stdout: [], stderr: [] };
    let size = 0;
    let isDone = false;
    const finish = (code, isUncertain = false) => {
      if (isDone) return;
      isDone = true;
      clearTimeout(timer);
      if (isUncertain) child?.kill('SIGKILL');
      resolve({ code, isUncertain, stdout: Buffer.concat(chunks.stdout).toString(), stderr: Buffer.concat(chunks.stderr).toString() });
    };
    let child;
    const timer = setTimeout(() => finish(null, true), timeout);
    try { child = spawn(executable, args, { cwd, env, windowsHide: true, stdio: [input === undefined ? 'ignore' : 'pipe', 'pipe', 'pipe'] }); }
    catch { return finish(null); }
    for (const name of ['stdout', 'stderr']) child[name].on('data', chunk => {
      size += chunk.length;
      if (size > maxBytes) return finish(null, true);
      chunks[name].push(chunk);
    });
    child.on('error', () => finish(null));
    child.on('close', code => finish(code, code === null));
    if (input !== undefined) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}
