// the program of a stand-in pane exits. the block stays, names no program and keeps how it exited, as rex
// answers after a non-zero exit; a zero exit is given the same shape.
export function endProgram(world, block, code) {
  world.processes = world.processes.filter(entry => entry.pid !== block.child?.pid);
  block.child = null;
  block.foreground = null;
  block.last_exit = code ? { exit_code: code, error: `exit status ${code}` } : { exit_code: 0 };
}
