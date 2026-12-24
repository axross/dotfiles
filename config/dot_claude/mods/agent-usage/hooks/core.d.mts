// chezmoi writes `core.mjs` from .chezmoitemplates/agent-usage-core.mjs.

export type Phase = 'planning_research' | 'implementation' | 'review' | 'delivery'

export type PullRef = { target?: string; repo?: string; dir?: string }

export type Event = { type: string; thread?: string; path?: string; agentType?: string; occurredAt?: number; id?: number; isMerged?: boolean | null }

export type State = {
  phase: Phase
  delivery: { shouldAsk: boolean; pr?: PullRef } | null
  question: Question | null
  questionCount: number
  threads: Record<string, Phase>
}

export type Question = { id: number; sentAt: number; pr: PullRef }

export type Environment = {
  home: string
  isWindows: boolean
  claudeHome: string
  codexHome: string
  temporary: string[]
}

export type SkillFile = { skillName: string; fileKind: 'body' | 'reference'; fileName: string; skillDir: string }

export type Search = { searchPath?: string; workFolders: Array<string | undefined>; isWindows: boolean }

export type FolderEntry = { name: string; kind: 'file' | 'dir'; size: number }

export type FileContext = { env: Environment; exists: (path: string) => Promise<boolean> }

export const PHASES: readonly Phase[]
export function initialState(): State
export function step<S extends State>(state: S, event: Event): S
export function phaseOf(state: State, thread?: string): Phase
export function pendingQuestion(state: State): Question | null
export function isPersonMessage(message: { text?: string; origin?: { kind: string; asUser?: boolean }; isMeta?: boolean }): boolean
export function environment(of: {
  home?: string
  isWindows?: boolean
  temporary?: Array<string | undefined>
  claudeHome?: string
  codexHome?: string
}): Environment
export function normalizePath(path: string, isWindows?: boolean): string
export function claudeToolEvents(
  call: { tool: string; input?: unknown; isOk?: boolean; hasRun?: boolean; output?: string; agentId?: string },
  context: FileContext & { cwd: string },
): Promise<Event[]>
export function classifySkillFile(
  path: string,
  context: FileContext,
): Promise<SkillFile | null>
export function referenceTotals(
  skillDir: string,
  context: { list: (dir: string) => Promise<FolderEntry[]> },
): Promise<{ reference_count: number; reference_bytes: number }>
export function skillKey(of: { session: string; thread: string; file: string; compactions?: number }): string
export const SKILL_FILE_EVENT: string
export function skillFields(of: {
  agent: 'claude-code' | 'codex'
  key: string
  openedAt: number
  sessionId: string
  threadId: string
  phase: Phase
  skill: SkillFile
  bytes: number
  compactions: number
}): Record<string, string | number>
export const KEPT_MS: number
export const OPENED_KEPT: number
export const ASK_TIMEOUT_MS: number
export const GIT_TIMEOUT_MS: number
export const SEND_TIMEOUT_MS: number
export function pullViewArgs(pr?: PullRef): string[]
export function ghInstall(machine: { home: string; isWindows: boolean }, localAppData?: string): string
export function pathCandidates(program: string, search: Search): string[]
export function ghCandidates(install: string, names: string[], search: Search): string[]
export function isMergedBefore(stdout: string, sentAt: number): boolean | null
export function repositoryName(remote: string): string
export function logRequest(event: string, fields: Record<string, string | number | undefined>, loggedAt: number): unknown
export function logsUrl(port?: string): string
