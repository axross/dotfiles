import type { TuiPanesChanges, TuiPanesFile } from '../../types'

export const GIT_TIMEOUT_MS = 10_000
export const FILE_LIMIT = 500
/** an untracked file over this is not read for its lines. */
export const UNTRACKED_LIMIT_BYTES = 1024 * 1024

export const GIT_ENV = { GIT_OPTIONAL_LOCKS: '0' } as const

/** the current status line's protections: a repository's config must not run a program. */
export function gitArgv(...args: string[]): string[] {
  return ['git', '-c', 'core.fsmonitor=', '-c', 'safe.bareRepository=explicit', ...args]
}

export function diffArgv(base: string, ...args: string[]): string[] {
  return gitArgv(
    'diff',
    '--no-ext-diff',
    '--no-textconv',
    '--ignore-submodules=dirty',
    '--find-renames',
    '-z',
    ...args,
    base,
    '--',
  )
}

function statusOf(letter: string): TuiPanesFile['status'] {
  if (letter === 'A' || letter === 'D' || letter === 'R' || letter === 'T' || letter === 'U') {
    return letter
  }
  return letter === 'C' ? 'A' : 'M'
}

/** `--name-status -z`: a letter, then one path, or two for a rename or copy. */
export function nameStatus(output: string): Map<string, TuiPanesFile['status']> {
  const fields = output.split('\0')
  const found = new Map<string, TuiPanesFile['status']>()
  for (let index = 0; index + 1 < fields.length; ) {
    const letter = fields[index]!.charAt(0)
    const isPair = letter === 'R' || letter === 'C'
    const path = fields[index + (isPair ? 2 : 1)]
    if (path === undefined) break
    // a conflicted path is listed more than once, and unmerged wins.
    if (found.get(path) !== 'U') found.set(path, statusOf(letter))
    index += isPair ? 3 : 2
  }
  return found
}

export type LineCounts = { added?: number; removed?: number }

/** `--numstat -z`: counts and a path, or counts, an empty path and then two paths. */
export function numstat(output: string): Map<string, LineCounts> {
  const fields = output.split('\0')
  const found = new Map<string, LineCounts>()
  for (let index = 0; index < fields.length; index += 1) {
    const match = /^(\d+|-)\t(\d+|-)\t([\s\S]*)$/.exec(fields[index]!)
    if (match === null) continue
    const [, added, removed, inline] = match
    let path = inline!
    if (path === '') {
      path = fields[index + 2] ?? ''
      index += 2
    }
    if (path === '') continue
    found.set(path, added === '-' ? {} : { added: Number(added), removed: Number(removed) })
  }
  return found
}

export function nulList(output: string): string[] {
  return output.split('\0').filter(entry => entry !== '')
}

export type Untracked = { path: string; lines?: number; note?: 'bin' | 'new' }

export function changesOf(
  statuses: Map<string, TuiPanesFile['status']>,
  counts: Map<string, LineCounts>,
  untracked: readonly Untracked[],
  untrackedTotal: number,
): TuiPanesChanges {
  const tracked: TuiPanesFile[] = [...statuses].map(([path, status]) => {
    const count = counts.get(path)
    if (count?.added === undefined) return { status, path, note: 'bin' }
    return { status, path, added: count.added, removed: count.removed }
  })
  const added: TuiPanesFile[] = untracked
    .filter(file => !statuses.has(file.path))
    .map(file =>
      file.note === undefined
        ? { status: 'A', path: file.path, added: file.lines ?? 0, removed: 0 }
        : { status: 'A', path: file.path, note: file.note },
    )
  const all = [...tracked, ...added].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0))
  const sum = (key: 'added' | 'removed') => all.reduce((total, file) => total + (file[key] ?? 0), 0)
  return {
    repo: 'ready',
    files: all.slice(0, FILE_LIMIT),
    total: all.length + (untrackedTotal - untracked.length),
    added: sum('added'),
    removed: sum('removed'),
  }
}

export const OUTSIDE_REPOSITORY: TuiPanesChanges = {
  repo: 'outside',
  files: [],
  total: 0,
  added: 0,
  removed: 0,
}

export function textLines(content: string): Untracked['note'] | number {
  if (content.includes('\0')) return 'bin'
  if (content === '') return 0
  return content.split('\n').length - (content.endsWith('\n') ? 1 : 0)
}
