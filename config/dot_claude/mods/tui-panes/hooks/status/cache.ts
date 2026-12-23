import { MINUTE_MS, SECOND_MS } from '../shared/format'
import { PALETTE } from '../shared/theme'
import type { TuiPanesCache } from '../../types'

export type CacheView = {
  isCold: boolean
  text: string
  left: number
  color: string
}

const LIFETIME_MS = { '5m': 300_000, '1h': 3_600_000 } as const
const SECONDS_BELOW_MS = 300_000
const HALF = 0.5
const FIFTH = 0.2

/** null before the first response, and where nothing was cached. */
export function cacheView(cache: TuiPanesCache | undefined, now: number): CacheView | null {
  if (cache?.expiresAt === undefined) return null
  const remaining = cache.expiresAt - now
  if (remaining <= 0) return { isCold: true, text: 'cold', left: 0, color: PALETTE.muted }
  const left = Math.min(1, remaining / LIFETIME_MS[cache.ttl])
  const text =
    remaining >= SECONDS_BELOW_MS
      ? `${Math.floor(remaining / MINUTE_MS)}m`
      : `${Math.ceil(remaining / SECOND_MS)}s`
  const color = left > HALF ? PALETTE.ok : left > FIFTH ? PALETTE.warning : PALETTE.error
  return { isCold: false, text, left, color }
}
