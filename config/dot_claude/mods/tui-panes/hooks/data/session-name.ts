/** the name a claude code session file gives the session `id`, if it is that one's. */
export function sessionName(content: string, id: string): string | null | undefined {
  try {
    const entry = JSON.parse(content) as Record<string, unknown>
    if (entry.sessionId !== id) return undefined
    return typeof entry.name === 'string' && entry.name !== '' ? entry.name.slice(0, 200) : null
  } catch {
    return undefined
  }
}
