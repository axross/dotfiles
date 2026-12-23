import type { Register } from 'claude-code'

import { registerData } from './data/register'
import { registerPane } from './pane/register'
import { registerPill } from './pill/register'
import { registerStatus } from './status/register'
import { registerTranscript } from './transcript/register'

export const register: Register = on => {
  registerTranscript(on)
  registerData(on)
  registerPane(on)
  registerStatus(on)
  registerPill(on)
}
