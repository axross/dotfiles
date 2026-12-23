import type { EngineInterface, RenderSurface } from 'claude-code'

export async function isModDrawn(
  $: EngineInterface,
  e: { surface: RenderSurface },
): Promise<boolean> {
  if (e.surface !== 'terminal') return false
  const { isScreenReader } = await $.session.info()
  return isScreenReader !== true
}
