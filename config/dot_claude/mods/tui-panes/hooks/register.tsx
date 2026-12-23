import type { Register } from 'claude-code'

import { registerTranscript } from './transcript/register'

export const register: Register = on => {
  registerTranscript(on)
}
