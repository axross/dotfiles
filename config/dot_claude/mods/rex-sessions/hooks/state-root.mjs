// the state directory as the mod sees it. the server's definition is defaultStateRoot, and a test compares them.
// a live test sets this to the absolute path that it has .mcp.json pass as --state-dir.
const STATE_DIR = '';

export const stateRoot = (home, isWindows) => STATE_DIR || (isWindows
  ? `${home}\\AppData\\Local\\rex-sessions`
  : `${home}/.local/state/rex-sessions`);
