// one writer of the world file at a time. a lock left by a killed process is taken over.
import { mkdirSync, rmdirSync, statSync } from 'node:fs';
import { sleepSync } from './sleep-sync.mjs';

const STALE_MS = 5000;

export function lockWorld(file) {
  const lock = `${file}.lock`;
  const deadline = performance.now() + 2 * STALE_MS;
  for (;;) {
    try {
      mkdirSync(lock);
      return () => rmdirSync(lock);
    } catch (error) {
      if (error.code !== 'EEXIST' || performance.now() >= deadline) throw error;
      try { if (Date.now() - statSync(lock).mtimeMs > STALE_MS) rmdirSync(lock); }
      catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      sleepSync(5);
    }
  }
}
