export const SECOND_MS = 1000
export const MINUTE_SECONDS = 60
export const MINUTE_MS = MINUTE_SECONDS * SECOND_MS
const HOUR_MINUTES = 60
const THOUSAND = 1000
const MILLION = 1_000_000
// from here on a count in thousands would round to `1000k`.
const FIRST_IN_MILLIONS = 999_500

export function counted(count: number, one: string, many = `${one}s`): string {
  return `${count} ${count === 1 ? one : many}`
}

export function compactNumber(value: number): string {
  if (value < THOUSAND) return String(value)
  if (value < FIRST_IN_MILLIONS) return `${Math.round(value / THOUSAND)}k`
  return `${(value / MILLION).toFixed(1)}M`
}

function twoDigits(value: number): string {
  return String(value).padStart(2, '0')
}

export function elapsed(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / SECOND_MS))
  const minutes = Math.floor(seconds / MINUTE_SECONDS)
  if (minutes < HOUR_MINUTES) return `${minutes}m ${twoDigits(seconds % MINUTE_SECONDS)}s`
  return `${Math.floor(minutes / HOUR_MINUTES)}h ${twoDigits(minutes % HOUR_MINUTES)}m`
}

export function minutesLong(ms: number): string {
  const minutes = Math.max(0, Math.floor(ms / SECOND_MS / MINUTE_SECONDS))
  if (minutes < HOUR_MINUTES) return `${minutes}m`
  return `${Math.floor(minutes / HOUR_MINUTES)}h ${twoDigits(minutes % HOUR_MINUTES)}m`
}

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

export function modelFamily(id: string): string {
  return /(opus|sonnet|haiku|fable|mythos)/.exec(id)?.[1] ?? id
}
