import type { TuiPanesLimit } from '../../types'

export const FIVE_HOUR = 'five_hour'
export const WEEKLY = 'seven_day'

export function limitOf(limits: readonly TuiPanesLimit[], kind: string): TuiPanesLimit | undefined {
  return limits.find(limit => limit.kind === kind)
}

export function dollars(value: number): string {
  return `$${Math.round(value)}`
}
