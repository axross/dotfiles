export type Fields = Record<string, unknown>

export function fields(value: unknown): Fields {
  return typeof value === 'object' && value !== null ? (value as Fields) : {}
}

export function list(value: unknown): Fields[] {
  return Array.isArray(value) ? value.map(fields) : []
}

export function number(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

export function string(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

export function optional(value: unknown): string | undefined {
  return typeof value === 'string' && value !== '' ? value : undefined
}
