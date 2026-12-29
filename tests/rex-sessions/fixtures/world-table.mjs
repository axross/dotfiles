// the process table of the world, in place of the machine's.
export const processTableOf = read => ({
  processTable: async () => new Map(read().processes.map(entry => [entry.pid, entry])),
  processArgs: async pid => read().processes.find(entry => entry.pid === pid)?.args ?? '',
  processStartedAt: async pid => read().processes.find(entry => entry.pid === pid)?.startedAt ?? null,
});
