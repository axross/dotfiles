import type { On } from 'claude-code'

import { openByPerson } from '../pane/register'
import { END_CAPS, endCapStyle, PALETTE } from '../shared/theme'
import { backgroundCount, fitHint, hintRoom, OPEN_MARK, pillOf, pillWords } from './pill'

const AGENTS = { plugin: 'tui-panes', key: 'agents' } as const
const FAILURE_CLEARED_AT = { plugin: 'tui-panes', key: 'failureClearedAt' } as const
const PANE_DRAWN = { plugin: 'tui-panes', key: 'isPaneDrawn' } as const
const TASKS = { plugin: 'tui-panes', key: 'tasks' } as const
const PERMISSION_MODE = { plugin: 'engine', key: 'mode' } as const

const FALLBACK_COLUMNS = 80

export function registerPill(on: On): void {
  on('ui.render', { component: 'PromptHint' }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const { value: isDrawn = false } = await $.state.get(PANE_DRAWN)
    if (isDrawn) return next(e)
    const { Box, Text, Button } = $.ui.resolve(e)
    const { value: tasks = [] } = await $.state.get(TASKS)
    const { value: agents = [] } = await $.state.get(AGENTS)
    const { value: clearedAt = 0 } = await $.state.get(FAILURE_CLEARED_AT)
    const { value: mode } = await $.state.get(PERMISSION_MODE)
    const room = hintRoom(e.viewport?.columns ?? FALLBACK_COLUMNS, mode)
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
