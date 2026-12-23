import { cellWidth, cut } from './text'

export function relativePath(path: string, cwd: string): string {
  const next = path.charAt(cwd.length)
  const isInside = cwd !== '' && path.startsWith(cwd) && /[\\/]/.test(next)
  return isInside ? path.slice(cwd.length + 1) : path
}

export function shortenPath(path: string, cells: number, marker = ''): string {
  if (cellWidth(path) <= cells) return path
  const separator = path.includes('/') ? '/' : '\\'
  const parts = path.split(separator)
  let shortened = path
  while (parts.length > 1) {
    parts.shift()
    shortened = marker + parts.join(separator)
    if (cellWidth(shortened) <= cells) return shortened
  }
  return cut(shortened, cells)
}
