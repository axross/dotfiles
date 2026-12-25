import type { EngineInterface } from 'claude-code'

import { sessionName } from './session-name'
import { boundaries, READ_BYTES } from './transcript'

const COMPACTIONS = { plugin: 'tui-panes', key: 'compactions' } as const
const SESSION_ID = { plugin: 'tui-panes', key: 'sessionId' } as const
const SESSION_NAME = { plugin: 'tui-panes', key: 'sessionName' } as const

const NEWLINE_BYTE = 10

// where the last read got to and the compactions seen, by id; a reload starts over.
const unread = () => ({ path: '', offset: 0, ids: new Set<string>(), isReading: false })
let transcript = unread()
let sessionFile: string | undefined

export function forgetSession(): void {
  transcript = unread()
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

/** Claude Code announces a compaction's record before it writes it to the transcript. */
export async function compacted($: EngineInterface, id: string): Promise<void> {
  transcript.ids.add(id)
  await $.state.set(COMPACTIONS, transcript.ids.size)
}

export async function readCompactions($: EngineInterface): Promise<void> {
  // another conversation may start meanwhile: this read then ends on the old one's record.
  const reading = transcript
  if (reading.isReading) return
  reading.isReading = true
  try {
    const { transcriptPath: path } = await $.session.info()
    if (!path) return
    const { size } = await $.fs.stat(path)
    let offset = reading.path === path && reading.offset <= size ? reading.offset : 0
    const decoder = new TextDecoder()
    while (offset < size) {
      const { base64 } = await $.fs.read(path, { as: 'bytes', offset, length: READ_BYTES })
      const bytes = (Uint8Array as unknown as { fromBase64: (text: string) => Uint8Array })
        .fromBase64(base64)
      const end = bytes.lastIndexOf(NEWLINE_BYTE)
      if (end < 0) {
        // a line longer than one read is no boundary; an unfinished one is read again.
        if (bytes.length < READ_BYTES) break
        offset += bytes.length
        continue
      }
      for (const id of boundaries(decoder.decode(bytes.subarray(0, end)).split('\n'))) {
        reading.ids.add(id)
      }
      offset += end + 1
    }
    reading.path = path
    reading.offset = offset
    if (reading === transcript) await $.state.set(COMPACTIONS, reading.ids.size)
  } catch {
    // no transcript yet: the last count stays.
  } finally {
    reading.isReading = false
  }
}
