// a sandboxed Codex that could write the state directory could forge a launch record, so nothing acts for it.
import { tmpdir } from 'node:os';
import { Refusal } from './errors.mjs';
import { isAbsolutePath, isWithin, pathFor, realPath } from './platform.mjs';

const refuse = reason => { throw new Refusal(`refusing to act: ${reason}`); };

function profileRoots(entries, cwd, platform) {
  const path = pathFor(platform);
  const roots = [];
  for (const entry of entries) {
    if (entry?.access !== 'write') continue;
    const { type, path: value, value: special } = entry.path ?? {};
    if (type === 'path') roots.push(value);
    else if (type !== 'special') refuse('the sandbox has a writable entry that cannot be checked');
    else if (special?.kind === 'tmpdir') roots.push(tmpdir());
    else if (special?.kind === 'slash_tmp') roots.push('/tmp');
    else if (special?.kind === 'root') roots.push(path.parse(cwd || path.resolve('/')).root);
    else if (['project_roots', 'current_working_directory'].includes(special?.kind) && cwd) roots.push(path.join(cwd, special.subpath || ''));
    else refuse('the sandbox has a writable entry that cannot be checked');
  }
  return roots;
}

// the folders a caller's sandbox lets it write, or null when it is not sandboxed.
export function writableRoots({ mode, state, cwd }, platform = process.platform) {
  const profile = state?.permissionProfile;
  if (profile) {
    if (profile.type === 'disabled') return null;
    const files = profile.file_system ?? profile.fileSystem;
    if (profile.type !== 'managed') refuse('the sandbox of the calling session is of an unknown kind');
    if (files?.type === 'unrestricted') return null;
    if (files?.type !== 'restricted' || !Array.isArray(files.entries)) refuse('the sandbox of the calling session is of an unknown kind');
    const roots = profileRoots(files.entries, cwd, platform);
    if (!roots.length) return [];
    if (!cwd) refuse('the working directory of the sandboxed calling session is unknown');
    return [cwd, ...roots];
  }
  const policy = state?.sandboxPolicy;
  const kind = policy?.type ?? mode;
  if (kind === 'danger-full-access') return null;
  if (kind === 'read-only') return [];
  if (kind !== 'workspace-write') refuse('the sandbox of the calling session is not reported');
  if (!cwd || !policy) refuse('the writable folders of the sandboxed calling session are not reported');
  return [cwd, ...policy.writable_roots ?? [], ...policy.exclude_slash_tmp ? [] : ['/tmp'], ...policy.exclude_tmpdir_env_var ? [] : [tmpdir()]];
}

export async function assertSandboxCannotWrite(sandbox, stateRoot, platform = process.platform) {
  const roots = writableRoots(sandbox, platform);
  if (!roots?.length) return;
  const state = await realPath(stateRoot, platform);
  for (const root of roots) {
    if (!isAbsolutePath(root, platform)) refuse('the sandbox has a writable entry that cannot be checked');
    const resolved = await realPath(root, platform);
    if (isWithin(resolved, state, platform) || isWithin(state, resolved, platform)) {
      refuse('the calling session\'s sandbox can write to the directory that holds the launch records');
    }
  }
}
