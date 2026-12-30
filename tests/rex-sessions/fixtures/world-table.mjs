// the process table of the world, in place of the machine's.
export const CREATED = 'Wed Dec 30 12:00:00 2026';

export function processTableOf(read) {
  const find = pid => read().processes.find(entry => entry.pid === pid);
  return {
    now: () => Date.UTC(2026, 11, 30, 12),
    processTable: async () => new Map(read().processes.map(entry => [entry.pid, entry])),
    processArgs: async pid => find(pid)?.args ?? '',
    processStartedAt: async pid => find(pid)?.startedAt ?? null,
  };
}
