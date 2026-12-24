import type { TuiPanesLaunch, TuiPanesNoticeRow } from '../../types'

/** of each list as stored: a mod keeps 400,000 characters in all. */
export const LIST_CHARACTERS = 50_000

/** drops the oldest entries until the list is small enough to keep. */
export function bounded<T>(list: T[]): T[] {
  while (JSON.stringify(list).length >= LIST_CHARACTERS) list.shift()
  return list
}

export function launched(
  launches: readonly TuiPanesLaunch[],
  launch: TuiPanesLaunch,
): TuiPanesLaunch[] {
  return bounded([...launches.filter(other => other.id !== launch.id), launch])
}

export function noticed(launches: readonly TuiPanesLaunch[], id: string): TuiPanesLaunch[] {
  return bounded(
    launches.map(launch => (launch.id === id ? { ...launch, isNoticed: true } : launch)),
  )
}

export function cardsLost(launches: readonly TuiPanesLaunch[]): TuiPanesLaunch[] {
  return bounded(launches.map(launch => ({ ...launch, isCardGone: true })))
}

// claude code draws agents asked for in one request as one block, with no cards
// and no sign of their end.
function hasOwnCard(launches: readonly TuiPanesLaunch[], launch: TuiPanesLaunch): boolean {
  if (launch.kind !== 'Agent') return true
  if (launch.step === undefined) return false
  return !launches.some(other => other.id !== launch.id && other.step === launch.step)
}

/** true where the launch card is sure to show a first success of the task. */
export function isShownByCard(
  launches: readonly TuiPanesLaunch[],
  launch: TuiPanesLaunch | undefined,
  isDone: boolean,
): boolean {
  if (launch === undefined || launch.isCardGone || launch.isNoticed) return false
  return isDone && hasOwnCard(launches, launch)
}

export function decided(
  rows: readonly TuiPanesNoticeRow[],
  row: TuiPanesNoticeRow,
): TuiPanesNoticeRow[] {
  return bounded([...rows, row])
}

/**
 * a folded row stands for `folded` completed commands from its own row on, and
 * is left out only when each of them was.
 */
export function isRowLeftOut(
  rows: readonly TuiPanesNoticeRow[],
  id: string,
  folded?: number,
): boolean {
  const start = rows.findIndex(row => row.row === id)
  if (start === -1) return false
  if (folded === undefined) return rows[start]?.isLeftOut === true
  if (!rows[start]?.isCommand) return false
  const commands = rows.slice(start).filter(row => row.isCommand)
  return commands.length >= folded && commands.slice(0, folded).every(row => row.isLeftOut)
}
