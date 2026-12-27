// the program of a stand-in pane exits. the block stays, names no program and keeps how it exited, as rex
// answers after a non-zero exit; a zero exit is given the same shape.
export function endProgram(world, block, code) {
  // what ran below the program ends with it.
  const ended = new Set([block.child?.pid]);
  for (let size = 0; size !== ended.size;) {
    size = ended.size;
    for (const entry of world.processes) if (ended.has(entry.ppid)) ended.add(entry.pid);
  }
  world.processes = world.processes.filter(entry => !ended.has(entry.pid));
  block.child = null;
  block.foreground = null;
  block.last_exit = code ? { exit_code: code, error: `exit status ${code}` } : { exit_code: 0 };
}
