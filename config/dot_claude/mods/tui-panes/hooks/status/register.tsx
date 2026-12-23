import type { On } from 'claude-code'

import { observe } from '../pane/register'
import { UNSEEN_WINDOW } from '../pane/situation'
import { drawRow } from '../shared/draw-rows'
import { FIVE_HOUR, limitOf, WEEKLY } from '../shared/limits'
import { statusBar } from './bar'
import { cacheView } from './cache'

const BRANCH = { plugin: 'tui-panes', key: 'branch' } as const
const BUDGET = { plugin: 'tui-panes', key: 'budget' } as const
const ISSUE = { plugin: 'tui-panes', key: 'issue' } as const
const MODEL = { plugin: 'tui-panes', key: 'model' } as const
const TICK = { plugin: 'tui-panes', key: 'tick' } as const
const USAGE = { plugin: 'tui-panes', key: 'usage' } as const

/** the cells of the window beside the status line. */
const LINE_MARGIN_CELLS = 4

export function registerStatus(on: On): void {
  on('ui.render', { component: 'StatusLine' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const width = e.props.columns
    await observe($, {
      columns: width + LINE_MARGIN_CELLS,
      rows: e.viewport?.rows ?? UNSEEN_WINDOW.rows,
      isFullscreen: e.viewport?.isFullscreen === true,
    })
    if (e.props.isManaged) return next(e)

    const [
      now,
      { value: usage = null },
      { value: model = {} },
      { value: branch = null },
      { value: issue = null },
      { value: budget = null },
    ] = await Promise.all([
      $.clock.now(),
      $.state.get(USAGE),
      $.state.get(MODEL),
      $.state.get(BRANCH),
      $.state.get(ISSUE),
      $.state.get(BUDGET),
      $.state.get(TICK),
    ])
    const limits = usage?.limits ?? []
    const bar = statusBar(
      {
        model: model.id,
        effort: model.effort,
        branch,
        issue,
        budget,
        cache: cacheView(usage?.cache, now),
        context: usage?.context?.percent,
        fiveHour: limitOf(limits, FIVE_HOUR)?.percentUsed,
        weekly: limitOf(limits, WEEKLY)?.percentUsed,
      },
      width,
    )
    const row = { left: bar.left, ...(bar.right.length > 0 && { right: bar.right }) }
    return drawRow($.ui.resolve(e), row, width, () => {})
  }).catch(($, e, next) => next(e))
}
