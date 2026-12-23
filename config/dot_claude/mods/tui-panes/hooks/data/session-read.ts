import type { EngineInterface } from 'claude-code'

import { sessionName } from './session-name'
import { boundaries, READ_BYTES } from './transcript'

const COMPACTIONS = { plugin: 'tui-panes', key: 'compactions' } as const
const SESSION_ID = { plugin: 'tui-panes', key: 'sessionId' } as const
const SESSION_NAME = { plugin: 'tui-panes', key: 'sessionName' } as const

// where the last read got to; a reload starts over.
let transcript = { path: '', offset: 0, count: 0 }
let isCounting = false
let sessionFile: string | undefined

/** another conversation: its transcript and session file are others. */
export function forgetSession(): void {
  transcript = { path: '', offset: 0, count: 0 }
  sessionFile = undefined
}

export async function readName($: EngineInterface): Promise<void> {
  const id = await $.session.id()
  await $.state.set(SESSION_ID, id)
  const home = (await $.env.get('HOME')) ?? (await $.env.get('USERPROFILE'))
  const folder = `${(await $.env.get('CLAUDE_CONFIG_DIR')) ?? `${home}/.claude`}/sessions`
  const nameIn = async (file: string) => {
    try {
      return sessionName(await $.fs.read(file), id)
    } catch {
      return undefined
    }
  }
  let name = sessionFile === undefined ? undefined : await nameIn(sessionFile)
  if (name === undefined) {
    const entries = await $.fs.list(folder).catch(() => [])
    for (const entry of entries) {
      if (!entry.name.endsWith('.json')) continue
      name = await nameIn(`${folder}/${entry.name}`)
      if (name === undefined) continue
      sessionFile = `${folder}/${entry.name}`
      break
    }
  }
  await $.state.set(SESSION_NAME, name ?? null)
}

/** reads only what the transcript gained since the last count. */
export async function readCompactions($: EngineInterface): Promise<void> {
  if (isCounting) return
  isCounting = true
  try {
    const { transcriptPath: path } = await $.session.info()
    if (!path) return
    const { size } = await $.fs.stat(path)
    let { offset, count } = transcript.path === path && transcript.offset <= size
      ? transcript
      : { offset: 0, count: 0 }
    const decoder = new TextDecoder()
    while (offset < size) {
      const { base64 } = await $.fs.read(path, { as: 'bytes', offset, length: READ_BYTES })
      const bytes = (Uint8Array as unknown as { fromBase64: (text: string) => Uint8Array })
        .fromBase64(base64)
      const end = bytes.lastIndexOf(10)
      if (end < 0) {
        // a line longer than one read is no boundary; an unfinished one is read again.
        if (bytes.length < READ_BYTES) break
        offset += bytes.length
        continue
      }
      count += boundaries(decoder.decode(bytes.subarray(0, end)).split('\n'))
      offset += end + 1
    }
    transcript = { path, offset, count }
    await $.state.set(COMPACTIONS, count)
  } catch {
    // no transcript yet: the last count stays.
  } finally {
    isCounting = false
  }
}
