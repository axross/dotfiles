// a stand-in runs as one synchronous script, so it waits by blocking its thread.
export const sleepSync = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
