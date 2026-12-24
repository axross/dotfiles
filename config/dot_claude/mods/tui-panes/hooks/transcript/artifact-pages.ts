import { update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { TuiPanesArtifactPage } from '../../types'
import { cleanLine } from '../shared/clean'
import { fields, list, optional, string } from '../shared/values'
import { bounded } from './notice-ledger'
import type { RanCall } from './task-state'
import type { ToolCall } from './tool-card'

// which calls write an artifact page, what a result says of it, and the pages
// the mod knows.

// the engine reads a state reference only from a const of the file that uses it.
const ARTIFACT_PAGES = { plugin: 'tui-panes', key: 'artifactPages' } as const

const SERVER = 'mcp__claude-artifacts__'
const READING_TOOL = `${SERVER}get_artifact`
const WRITING_TOOLS = [
  'create_from_type',
  'publish_files',
  'publish_version',
  'edit_version',
  'copy_file',
]
const TITLE_CHARACTERS = 200
const HTTPS_ADDRESS = /^https:\/\/[^\s\p{Cc}]+$/u

/** the name, without its server, of a tool that writes a page. */
export function writingTool(tool: string): string | undefined {
  if (!tool.startsWith(SERVER)) return undefined
  const name = tool.slice(SERVER.length)
  return WRITING_TOOLS.includes(name) ? name : undefined
}

export function pageTitle(value: unknown): string | undefined {
  // by code point, so that a cut splits no emoji's surrogate pair.
  return Array.from(cleanLine(string(value))).slice(0, TITLE_CHARACTERS).join('') || undefined
}

export type ResultPage = { slug: string; url: string; title?: string }

function parsed(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return undefined
  }
}

/** the page a result names: a JSON text block, in a list or an MCP result's `content`. */
export function resultPage(result: unknown): ResultPage | undefined {
  const blocks = list(Array.isArray(result) ? result : fields(result).content)
  for (const block of blocks) {
    if (block.type !== 'text') continue
    const page = fields(parsed(string(block.text)))
    const slug = optional(page.slug)
    const url = string(page.url)
    if (slug === undefined || !HTTPS_ADDRESS.test(url)) continue
    return { slug, url, title: pageTitle(page.title) }
  }
  return undefined
}

/** true for a `Page` card: a call that writes a page, unless its result names none. */
export function isPageCall(call: ToolCall): boolean {
  if (writingTool(call.tool) === undefined) return false
  const hasNoResult = call.isRunning || call.isErrored || call.isInterrupted
  return hasNoResult || resultPage(call.output) !== undefined
}

/** a later note of a page keeps what it does not name, and counts as the latest. */
export function noted(
  pages: readonly TuiPanesArtifactPage[],
  page: TuiPanesArtifactPage,
): TuiPanesArtifactPage[] {
  const known = pages.find(other => other.slug === page.slug)
  return bounded([...pages.filter(other => other.slug !== page.slug), { ...known, ...page }])
}

/** notes the page that a successful call wrote or read. */
export async function notePage($: EngineInterface, call: RanCall): Promise<void> {
  const isWrite = writingTool(call.tool) !== undefined
  if (call.isFailed || (!isWrite && call.tool !== READING_TOOL)) return
  const page = resultPage(call.result)
  if (page === undefined) return
  const title = page.title ?? pageTitle(fields(call.input).title)
  // only the main conversation's own write moves the address to another card.
  const isNewest = isWrite && call.agentId === undefined
  const note = {
    slug: page.slug,
    ...(title !== undefined && { title }),
    ...(isNewest && { newest: call.id }),
  }
  await update($, ARTIFACT_PAGES, pages => noted(pages ?? [], note), { lasts: 'transcript' })
}

export async function knownPages(
  $: EngineInterface,
): Promise<(slug: string) => TuiPanesArtifactPage | undefined> {
  const { value: pages = [] } = await $.state.get(ARTIFACT_PAGES)
  return slug => pages.find(page => page.slug === slug)
}
