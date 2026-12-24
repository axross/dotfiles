import type { TuiPanesNotice, TuiPanesNoticeStatus } from '../../types'

export type TaskRecord = TuiPanesNotice | { status: 'running'; tokens?: undefined }

const TASK_ID = /<task-id>([^<]+)<\/task-id>/
const STATUS = /<status>([^<]+)<\/status>/
const SUMMARY = /<summary>([\s\S]*?)<\/summary>/
const AGENT_TOKENS = /<subagent_tokens>(\d+)<\/subagent_tokens>/

export function backgroundTaskId(tool: string, output: unknown): string | undefined {
  const result = output as Record<string, unknown> | null | undefined
  let id: unknown
  if (tool === 'Bash' || tool === 'PowerShell') id = result?.backgroundTaskId
  if (tool === 'Agent' && result?.status === 'async_launched') id = result.agentId
  if (tool === 'Agent' && result?.status === 'remote_launched') id = result.taskId
  return typeof id === 'string' ? id : undefined
}

function noticeStatus(status: string): TuiPanesNoticeStatus {
  if (status === 'failed') return 'failed'
  return status === 'killed' || status === 'stopped' ? 'stopped' : 'done'
}

// the engine escapes these three, and a later version may escape the quotes.
function unescaped(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&')
}

/** what a notification's text says of its task. */
export type TaskReport = {
  taskId: string
  /** absent on a notification that ends no task, such as a monitor's event. */
  status?: TuiPanesNoticeStatus
  tokens?: number
  summary: string
}

export function taskReport(text: string): TaskReport | undefined {
  const taskId = TASK_ID.exec(text)?.[1]
  if (taskId === undefined) return undefined
  const status = STATUS.exec(text)?.[1]
  const tokens = AGENT_TOKENS.exec(text)?.[1]
  return {
    taskId,
    ...(status !== undefined && { status: noticeStatus(status) }),
    ...(tokens !== undefined && { tokens: Number(tokens) }),
    summary: unescaped(SUMMARY.exec(text)?.[1] ?? ''),
  }
}
