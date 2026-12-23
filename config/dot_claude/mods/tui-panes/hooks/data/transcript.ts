/** one read of the transcript: claude code caps an answer at 4 MiB, and bytes come as base64. */
export const READ_BYTES = 2 * 1024 * 1024

function isBoundary(line: string): boolean {
  // most lines are not one, and parsing each would be slow.
  if (!line.includes('compact_boundary')) return false
  try {
    const entry = JSON.parse(line) as Record<string, unknown>
    return (
      entry.type === 'system' && entry.subtype === 'compact_boundary' && entry.isSidechain !== true
    )
  } catch {
    return false
  }
}

/** the boundaries among `lines`, each a whole line. */
export function boundaries(lines: readonly string[]): number {
  return lines.filter(isBoundary).length
}
