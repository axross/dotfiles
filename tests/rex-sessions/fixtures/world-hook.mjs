// shell changes a test schedules while a stand-in is answering.
import { execFileSync } from 'node:child_process';

export function runHook(home, script) {
  if (script) execFileSync('/bin/sh', ['-c', script], {
    cwd: home, env: { HOME: home, PATH: '/usr/bin:/bin', GIT_CONFIG_NOSYSTEM: '1' },
  });
}
