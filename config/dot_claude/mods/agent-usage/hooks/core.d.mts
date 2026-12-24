// the types of what the mod takes from `core.mjs`, which chezmoi writes from
// .chezmoitemplates/agent-usage-core.mjs.

export type Phase = 'planning_research' | 'implementation' | 'review' | 'delivery'

export type PullRef = { target?: string; repo?: string; dir?: string }

export type Event = { type: string; thread?: string; path?: string; agentType?: string; at?: number; id?: number; merged?: boolean | null }

export type State = {
  phase: Phase
  delivered: { ask: boolean; pr?: PullRef } | null
  asking: { id: number; at: number; pr: PullRef } | null
  asked: number
  threads: Record<string, Phase>
}

export type Question = { id: number; at: number; pr: PullRef }

export type Environment = {
  home: string
  windows: boolean
  claudeHome: string
  codexHome: string
  temporary: string[]
}

export type SkillFile = { skillName: string; fileKind: 'body' | 'reference'; fileName: string; skillDir: string }

export type FolderEntry = { name: string; kind: 'file' | 'dir'; size: number }

export const PHASES: readonly Phase[]
export function initialState(): State
export function step<S extends State>(state: S, event: Event): S
export function phaseOf(state: State, thread?: string): Phase
export function pendingQuestion(state: State): Question | null
export function isPersonMessage(message: { text?: string; origin?: { kind: string; asUser?: boolean }; isMeta?: boolean }): boolean
export function environment(of: {
  home?: string
  windows?: boolean
  temporary?: Array<string | undefined>
  claudeHome?: string
  codexHome?: string
}): Environment
export function normalizePath(path: string, windows?: boolean): string
export function claudeToolEvents(
  call: { tool: string; input?: unknown; ok?: boolean; ran?: boolean; output?: string; agentId?: string },
  context: { cwd: string; env: Environment; exists: (path: string) => Promise<boolean> },
): Promise<Event[]>
export function classifySkillFile(
  path: string,
  context: { env: Environment; exists: (path: string) => Promise<boolean> },
): Promise<SkillFile | null>
export function referenceTotals(
  skillDir: string,
  context: { list: (dir: string) => Promise<FolderEntry[]> },
): Promise<{ count: number; bytes: number }>
export function skillKey(of: { session: string; thread: string; file: string; compactions?: number }): string
export function pullArgv(pr?: PullRef): string[]
export function ghInstall(machine: { home: string; windows: boolean }, localAppData?: string): string
export function ghCandidates(install: string, names: string[], windows: boolean): string[]
export function mergedBefore(stdout: string, at: number): boolean | null
export function repositoryName(remote: string): string
export function logRequest(event: string, fields: Record<string, string | number | undefined>, loggedAt: number): unknown
export function logsUrl(port?: string): string
