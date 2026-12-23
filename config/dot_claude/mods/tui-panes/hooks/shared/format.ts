export function counted(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export function compactNumber(value: number): string {
  if (value < 1000) return String(value)
  if (value < 999_500) return `${Math.round(value / 1000)}k`
  return `${(value / 1_000_000).toFixed(1)}M`
}

const SECOND_MS = 1000
const MINUTE_SECONDS = 60
const HOUR_MINUTES = 60

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

/** `1m 12s`, or `1h 05m` from an hour up. */
export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS))
  const minutes = Math.floor(seconds / MINUTE_SECONDS)
  if (minutes < HOUR_MINUTES) return `${minutes}m ${twoDigits(seconds % MINUTE_SECONDS)}s`
  return `${Math.floor(minutes / HOUR_MINUTES)}h ${twoDigits(minutes % HOUR_MINUTES)}m`
}

/** `24m`, or `1h 05m`. */
export function minutesLong(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / SECOND_MS / MINUTE_SECONDS))
  if (minutes < HOUR_MINUTES) return `${minutes}m`
  return `${Math.floor(minutes / HOUR_MINUTES)}h ${twoDigits(minutes % HOUR_MINUTES)}m`
}

/** `Opus 5.6` from a model id; the id itself where it names no family and version. */
export function modelName(id: string): string {
  const newer = /claude-([a-z]+)-(\d+)(?:-(\d{1,2}))?(?!\d)/.exec(id)
  const older = /claude-(\d+)(?:-(\d{1,2}))?-([a-z]+)/.exec(id)
  const [family, major, minor] = newer
    ? [newer[1], newer[2], newer[3]]
    : [older?.[3], older?.[1], older?.[2]]
  if (family === undefined || major === undefined) return id
  const version = minor === undefined ? major : `${major}.${minor}`
  return `${family.charAt(0).toUpperCase()}${family.slice(1)} ${version}`
}

/** `opus`, `sonnet` and the like; the id itself where it names no family. */
export function modelFamily(id: string): string {
  return /(opus|sonnet|haiku|fable|mythos)/.exec(id)?.[1] ?? id
}
