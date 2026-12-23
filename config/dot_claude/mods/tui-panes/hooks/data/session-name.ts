const NAME_LIMIT = 200

export function sessionName(content: string, id: string): string | null | undefined {
  try {
    const entry = JSON.parse(content) as Record<string, unknown>
    if (entry.sessionId !== id) return undefined
    return typeof entry.name === 'string' && entry.name !== '' ? entry.name.slice(0, NAME_LIMIT) : null
  } catch {
    return undefined
  }
}
