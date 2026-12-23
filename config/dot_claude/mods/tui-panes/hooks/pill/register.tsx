import type { On } from 'claude-code'

import { openByPerson } from '../pane/register'
import { UNSEEN_WINDOW } from '../pane/situation'
import { END_CAPS, endCapStyle, PALETTE } from '../shared/theme'
import { backgroundCount, fitHint, hintRoom, OPEN_MARK, pillOf, pillWords } from './pill'

const AGENTS = { plugin: 'tui-panes', key: 'agents' } as const
const FAILURE_CLEARED_AT = { plugin: 'tui-panes', key: 'failureClearedAt' } as const
const PANE_DRAWN = { plugin: 'tui-panes', key: 'isPaneDrawn' } as const
const TASKS = { plugin: 'tui-panes', key: 'tasks' } as const
const PERMISSION_MODE = { plugin: 'engine', key: 'mode' } as const

export function registerPill(on: On): void {
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const [
      { value: isDrawn = false },
      { value: tasks = [] },
      { value: agents = [] },
      { value: clearedAt = 0 },
      { value: mode },
    ] = await Promise.all([
      $.state.get(PANE_DRAWN),
      $.state.get(TASKS),
      $.state.get(AGENTS),
      $.state.get(FAILURE_CLEARED_AT),
      $.state.get(PERMISSION_MODE),
    ])
    if (isDrawn) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const room = hintRoom(e.viewport?.columns ?? UNSEEN_WINDOW.columns, mode)
    const line = fitHint(pillOf(tasks, agents, clearedAt), backgroundCount(e.props.hint), room)
    const { mark } = line.pill
    const cap = endCapStyle(PALETTE.pillFill)

    return (
      <Box>
        {line.background !== undefined && (
          <Text color={PALETTE.muted}>{`${line.background} · `}</Text>
        )}
        <Button key="pill" plain onPress={() => openByPerson($)}>
          <Text {...cap}>{END_CAPS.left}</Text>
          {mark !== undefined && (
            <Text color={mark.color} backgroundColor={PALETTE.pillFill}>{`${mark.text} `}</Text>
          )}
          <Text color={PALETTE.text} backgroundColor={PALETTE.pillFill} bold>
            {pillWords(line.pill)}
          </Text>
          <Text color={PALETTE.accent} backgroundColor={PALETTE.pillFill}>{` ${OPEN_MARK}`}</Text>
          <Text {...cap}>{END_CAPS.right}</Text>
        </Button>
      </Box>
    )
  }).catch(($, e, next) => next(e))
}
