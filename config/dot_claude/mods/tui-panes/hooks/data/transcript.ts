/** one read of the transcript: Claude Code caps an answer at 4 MiB, and bytes come as base64. */
export const READ_BYTES = 2 * 1024 * 1024

function boundaryId(line: string): string | undefined {
  // most lines are not one, and parsing each would be slow.
  if (!line.includes('compact_boundary')) return undefined
  try {
    const entry = JSON.parse(line) as Record<string, unknown>
    const isBoundary =
      entry.type === 'system' && entry.subtype === 'compact_boundary' && entry.isSidechain !== true
    return isBoundary && typeof entry.uuid === 'string' ? entry.uuid : undefined
  } catch {
    return undefined
  }
}

/** the ids of the main conversation's compaction boundaries. */
export function boundaries(lines: readonly string[]): string[] {
  return lines.map(boundaryId).filter((id): id is string => id !== undefined)
}
