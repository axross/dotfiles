// the process table of the world, in place of the machine's.
export function processTableOf(read) {
  const find = pid => read().processes.find(entry => entry.pid === pid);
  return {
    processTable: async () => new Map(read().processes.map(entry => [entry.pid, entry])),
    processArgs: async pid => find(pid)?.args ?? '',
    processStartedAt: async pid => find(pid)?.startedAt ?? null,
  };
}
