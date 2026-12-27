// one writer of the world file at a time. a lock left by a killed process is taken over.
import { mkdirSync, rmdirSync, statSync } from 'node:fs';

const STALE_MS = 5000;

export function lockWorld(file) {
  const lock = `${file}.lock`;
  for (;;) {
    try {
      mkdirSync(lock);
      return () => rmdirSync(lock);
    } catch {
      try { if (Date.now() - statSync(lock).mtimeMs > STALE_MS) rmdirSync(lock); }
      catch { /* released meanwhile */ }
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5);
    }
  }
}
