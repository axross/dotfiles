// an event takes one hook without a matcher, so the one on `turn.step` notes the
// step here for the others.

let latest: string | undefined

export function noteStep(step: { turnId: string; index: number }): void {
  latest = `${step.turnId}:${step.index}`
}

/** the main conversation's latest model request, where one was seen. */
export function latestStep(): string | undefined {
  return latest
}
