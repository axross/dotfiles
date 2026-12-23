export type TuiPanesNoticeStatus = 'done' | 'failed' | 'stopped'

export type TuiPanesNotice = {
  status: TuiPanesNoticeStatus
  /** what an agent used; a command's notice names none. */
  tokens?: number
}

declare module 'claude-code' {
  interface PluginState {
    'tui-panes': {
      /** true while the pane stands in its framed form over a dimmed transcript. */
      isDrawerOpen: boolean
      /** by tool_use_id. */
      isDiffOpen: StateFamily<boolean>
      /** background task ids launched by this process; never carried by a resume. */
      runningTaskIds: readonly string[]
      /** by task id, from each task's notice; carried by a resume. */
      finishedTasks: Readonly<Record<string, TuiPanesNotice>>
    }
  }
}
