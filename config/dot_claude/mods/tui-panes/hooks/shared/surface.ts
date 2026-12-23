import type { EngineInterface, RenderSurface } from 'claude-code'

/** false where claude code's own drawing stays: other surfaces, and a screen reader. */
export async function isModDrawn(
  $: EngineInterface,
  e: { surface: RenderSurface },
): Promise<boolean> {
  if (e.surface !== 'terminal') return false
  const { isScreenReader } = await $.session.info()
  return isScreenReader !== true
}
