// the process table of the world, in place of the machine's.
export const CREATED = '1000000';
// Keep pane UUIDs distinct from the conversation UUIDs derived from the same PID.
export const blockIdFor = pid => `block:ba000000-0000-4000-8000-${String(pid).padStart(12, '0')}`;

export function processTableOf(read) {
  const find = pid => read().processes.find(entry => entry.pid === pid);
  return {
    now: () => 1000,
    processTable: async () => new Map(read().processes.map(entry => [entry.pid, entry])),
    processArgs: async pid => find(pid)?.args ?? '',
    launchStartedAt: async pid => find(pid)?.startedAt ?? null,
  };
}
