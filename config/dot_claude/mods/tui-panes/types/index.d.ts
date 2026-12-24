export type TuiPanesNoticeStatus = 'done' | 'failed' | 'stopped'

export type TuiPanesNotice = {
  status: TuiPanesNoticeStatus
  /** what an agent used; a command's notice names none. */
  tokens?: number
}

/** what a background launch of the main conversation leaves to name its notices with. */
export type TuiPanesLaunch = {
  /** the task's id: a notice's `toolUseId` can be missing or name a later call. */
  id: string
  kind: 'Run' | 'Agent'
  target: string
  /** an agent's: the model request that asked for it. */
  step?: string
  /** true once a notice of the task joined the conversation. */
  isNoticed?: true
  /** true once `/clear` or a compaction may have taken the launch card away. */
  isCardGone?: true
}

/** how one notice's row is drawn, decided as it joined the conversation. */
export type TuiPanesNoticeRow = {
  /** the row's uuid. */
  row: string
  /** a command that completed, which a folded row may stand for. */
  isCommand?: true
  isLeftOut?: true
}

/** what the main conversation and its subagents told of one artifact page. */
export type TuiPanesArtifactPage = {
  slug: string
  /** at most 200 characters; absent until a call gave one. */
  title?: string
  /** the newest call of the main conversation that wrote the page, by tool_use_id. */
  newest?: string
}

export type TuiPanesTab = 'tasks' | 'changes' | 'agents' | 'session'

export type TuiPanesTask = {
  id: string
  subject: string
  activeForm?: string
  status: 'pending' | 'in_progress' | 'completed'
  startedAt?: number
  finishedAt?: number
}

export type TuiPanesAgentStatus =
  | 'pending'
  | 'running'
  | 'waiting'
  | 'idle'
  | 'completed'
  | 'failed'
  | 'stopped'

export type TuiPanesAgent = {
  id: string
  type: string
  description: string
  status: TuiPanesAgentStatus
  startedAt: number
  endedAt?: number
  model?: string
  tokens?: number
  /** Claude Code's progress summary, where it differs from the description. */
  summary?: string
  /** the agent's latest tool call. */
  activity?: string
}

export type TuiPanesFile = {
  status: 'M' | 'A' | 'D' | 'R' | 'T' | 'U'
  path: string
  added?: number
  removed?: number
  /** stands in place of the counts. */
  note?: 'bin' | 'new'
}

export type TuiPanesChanges = {
  repo: 'outside' | 'ready'
  /** the first rows only; `total` is the full number. */
  files: readonly TuiPanesFile[]
  total: number
  added: number
  removed: number
}

export type TuiPanesChecks = {
  failed: number
  passed: number
  running: number
  /** the first failed check, else the first running one. */
  name?: string
}

export type TuiPanesPull = {
  number: number
  title: string
  url: string
  state: 'draft' | 'review' | 'changes' | 'approved' | 'merged' | 'closed'
  checks: TuiPanesChecks
}

export type TuiPanesPullRef = { number: number; url?: string }

export type TuiPanesIssue = {
  number: number
  /** `owner/name`; absent for the session's own repository. */
  repo?: string
  title?: string
  url?: string
}

export type TuiPanesLimit = { kind: string; percentUsed: number; resetsAt?: string }

export type TuiPanesCache = {
  isWarm: boolean
  expiresAt?: number
  ttl: '5m' | '1h'
  recacheTokens?: number
}

export type TuiPanesUsage = {
  startedAt?: number
  context?: { tokens?: number; window: number; percent?: number }
  limits: readonly TuiPanesLimit[]
  costUsd?: number
  cache?: TuiPanesCache
}

export type TuiPanesBudget = { used: number; limit: number }

export type TuiPanesModel = { id?: string; effort?: string }

declare module 'claude-code' {
  interface PluginState {
    'tui-panes': {
      /** true while the pane stands in its framed form over a dimmed transcript. */
      isDrawerOpen: boolean
      /** true while the pane is drawn, docked or framed. */
      isPaneDrawn: boolean
      /** true once the person closed the pane, until they open it. */
      isClosedByPerson: boolean
      tab: TuiPanesTab
      isEarlierOpen: boolean
      /** a tab without an offset follows its running entry. */
      listOffsets: Partial<Record<TuiPanesTab, number>>
      /** moves when something drawn from the clock changes. */
      tick: number
      /** by tool_use_id. */
      isDiffOpen: StateFamily<boolean>
      /** background task ids launched by this process; never carried by a resume. */
      runningTaskIds: readonly string[]
      /** by task id, from each task's notice or stop; carried by a resume. */
      finishedTasks: Readonly<Record<string, TuiPanesNotice>>
      /** oldest first; carried by a resume. */
      taskLaunches: readonly TuiPanesLaunch[]
      /** in the order the rows joined; carried by a resume. */
      noticeRows: readonly TuiPanesNoticeRow[]
      /** the page noted longest ago first; carried by a resume. */
      artifactPages: readonly TuiPanesArtifactPage[]
      tasks: readonly TuiPanesTask[]
      agents: readonly TuiPanesAgent[]
      /** agent failures before this time no longer mark the pill. */
      failureClearedAt: number
      changes: TuiPanesChanges | null
      branch: string | null
      issue: TuiPanesIssue | null
      /** the last issue a `gh issue` command of the session wrote to. */
      commandIssue: TuiPanesIssue | null
      pulls: readonly TuiPanesPull[]
      pullRefs: readonly TuiPanesPullRef[]
      usage: TuiPanesUsage | null
      model: TuiPanesModel
      budget: TuiPanesBudget | null
      compactions: number
      sessionName: string | null
      sessionId: string | null
    }
  }
}
