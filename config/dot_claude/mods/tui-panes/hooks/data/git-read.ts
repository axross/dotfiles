import type { EngineInterface } from 'claude-code'

import {
  changesOf,
  diffArgv,
  FILE_LIMIT,
  GIT_ENV,
  GIT_TIMEOUT_MS,
  gitArgv,
  nameStatus,
  nulList,
  numstat,
  OUTSIDE_REPOSITORY,
  textLines,
  UNTRACKED_LIMIT_BYTES,
  type Untracked,
} from './git'
import { askGitHub, forgetBranch } from './github-read'

const BRANCH = { plugin: 'tui-panes', key: 'branch' } as const
const CHANGES = { plugin: 'tui-panes', key: 'changes' } as const

const EMPTY_TREE = '4b825dc642cb6eb9a060e54bf8d69288fbee4904'

// lost with a reload, and read again.
let branch: string | null | undefined
let isReadingChanges = false
let isReadWanted = false
const untrackedLines = new Map<string, { stamp: string; file: Untracked }>()

async function git($: EngineInterface, argv: string[], cwd: string) {
  return $.process.run(argv, { cwd, env: GIT_ENV, timeoutMs: GIT_TIMEOUT_MS })
}

/** another conversation starts with an empty state, so the next read must write the branch. */
export function forgetBranchName(): void {
  branch = undefined
}

export async function readBranch($: EngineInterface): Promise<void> {
  const cwd = await $.session.cwd()
  const current = await git($, gitArgv('branch', '--show-current'), cwd)
  let name: string | null = current.exitCode === 0 ? current.stdout.trim() : null
  if (name === '') {
    const head = await git($, gitArgv('rev-parse', '--short', 'HEAD'), cwd)
    name = head.stdout.trim() || null
  }
  if (name === branch) return
  const before = branch
  branch = name
  await $.state.set(BRANCH, name)
  if (before !== undefined) {
    await forgetBranch($)
    void readChanges($)
  }
  void askGitHub($)
}

async function mergeBase($: EngineInterface, root: string): Promise<string> {
  const origin = await git($, gitArgv('symbolic-ref', '--quiet', 'refs/remotes/origin/HEAD'), root)
  const candidates = [
    ...(origin.exitCode === 0 ? [origin.stdout.trim()] : []),
    'refs/heads/main',
    'refs/heads/master',
  ]
  for (const candidate of candidates) {
    const base = await git($, gitArgv('merge-base', 'HEAD', candidate), root)
    if (base.exitCode === 0) return base.stdout.trim()
  }
  const head = await git($, gitArgv('rev-parse', '--verify', '--quiet', 'HEAD'), root)
  return head.exitCode === 0 ? 'HEAD' : EMPTY_TREE
}

async function untrackedFile($: EngineInterface, root: string, path: string): Promise<Untracked> {
  const full = `${root}/${path}`
  try {
    const stat = await $.fs.stat(full)
    // git counts a link as its one line of target, and following it could leave the repository.
    if (stat.isLink) return { path, lines: 1 }
    if (stat.size > UNTRACKED_LIMIT_BYTES) return { path, note: 'new' }
    const stamp = `${stat.mtimeMs}:${stat.size}`
    const known = untrackedLines.get(full)
    if (known?.stamp === stamp) return known.file
    const found = textLines(await $.fs.read(full))
    const file: Untracked =
      typeof found === 'number' ? { path, lines: found } : { path, note: found }
    untrackedLines.set(full, { stamp, file })
    return file
  } catch {
    return { path, note: 'new' }
  }
}

async function gitChanges($: EngineInterface) {
  const cwd = await $.session.cwd()
  const top = await git($, gitArgv('rev-parse', '--show-toplevel'), cwd)
  if (top.exitCode !== 0) return OUTSIDE_REPOSITORY
  const root = top.stdout.replace(/\r?\n$/, '')
  const base = await mergeBase($, root)
  const names = await git($, diffArgv(base, '--name-status'), root)
  const counts = await git($, diffArgv(base, '--numstat'), root)
  const others = await git($, gitArgv('ls-files', '--others', '--exclude-standard', '-z'), root)
  const unmerged = await git($, gitArgv('ls-files', '--unmerged', '-z'), root)
  if ([names, counts, others, unmerged].some(ran => ran.exitCode !== 0)) return undefined

  const statuses = nameStatus(names.stdout)
  for (const entry of nulList(unmerged.stdout)) {
    statuses.set(entry.slice(entry.indexOf('\t') + 1), 'U')
  }
  const paths = nulList(others.stdout)
  const untracked: Untracked[] = []
  for (const path of paths.slice(0, FILE_LIMIT)) {
    untracked.push(await untrackedFile($, root, path))
  }
  return changesOf(statuses, numstat(counts.stdout), untracked, paths.length)
}

/** never more than one read at a time; one asked for meanwhile follows. */
export async function readChanges($: EngineInterface): Promise<void> {
  if (isReadingChanges) {
    isReadWanted = true
    return
  }
  isReadingChanges = true
  try {
    do {
      isReadWanted = false
      const changes = await gitChanges($)
      if (changes !== undefined) await $.state.set(CHANGES, changes)
    } while (isReadWanted)
  } catch {
    // git is missing or too slow: the last known values stay.
  } finally {
    isReadingChanges = false
  }
}
