import { update } from 'claude-code'
import type { EngineInterface, On } from 'claude-code'

import { shown } from '../data/register'
import { drawRow } from '../shared/draw-rows'
import type { Row } from '../shared/segments'
import { PALETTE } from '../shared/theme'
import type { TuiPanesTab } from '../../types'
import { agentsRows } from './agents-view'
import { changesRows } from './changes-view'
import { sessionRows } from './session-view'
import { drawerRows, isDocked, paneMove, panelColumns, type PaneWindow } from './situation'
import { TABS, tabCounts, tabsRow } from './tabs'
import { tasksRows } from './tasks-view'
import { listWindow } from './window'

const AGENTS = { plugin: 'tui-panes', key: 'agents' } as const
const BRANCH = { plugin: 'tui-panes', key: 'branch' } as const
const BUDGET = { plugin: 'tui-panes', key: 'budget' } as const
const CHANGES = { plugin: 'tui-panes', key: 'changes' } as const
const CLOSED = { plugin: 'tui-panes', key: 'isClosedByPerson' } as const
const COMPACTIONS = { plugin: 'tui-panes', key: 'compactions' } as const
const DRAWER_OPEN = { plugin: 'tui-panes', key: 'isDrawerOpen' } as const
const EARLIER_OPEN = { plugin: 'tui-panes', key: 'isEarlierOpen' } as const
const ISSUE = { plugin: 'tui-panes', key: 'issue' } as const
const LIST_OFFSETS = { plugin: 'tui-panes', key: 'listOffsets' } as const
const MODEL = { plugin: 'tui-panes', key: 'model' } as const
const PANE_DRAWN = { plugin: 'tui-panes', key: 'isPaneDrawn' } as const
const PULLS = { plugin: 'tui-panes', key: 'pulls' } as const
const SESSION_ID = { plugin: 'tui-panes', key: 'sessionId' } as const
const SESSION_NAME = { plugin: 'tui-panes', key: 'sessionName' } as const
const TAB = { plugin: 'tui-panes', key: 'tab' } as const
const TASKS = { plugin: 'tui-panes', key: 'tasks' } as const
const TICK = { plugin: 'tui-panes', key: 'tick' } as const
const USAGE = { plugin: 'tui-panes', key: 'usage' } as const

export const PANE_ID = 'tui-panes'
const PANE_TITLE = 'Panel'
/** the person's last open or close of the pane on this machine. */
const STORE_KEY = 'personLastAction'
/** the tabs and the blank row under them. */
const HEADER_ROWS = 2
const PADDING_CELLS = 2
const UNSEEN_WINDOW: PaneWindow = { columns: 80, rows: 24, isFullscreen: false }

const USAGE_TEXT = 'Use /panel, or /panel tasks, changes, agents, session or earlier.'
const CHORDS = {
  'ctrl+x v': 'toggle',
  'ctrl+x t': 'tasks',
  'ctrl+x c': 'changes',
  'ctrl+x g': 'agents',
  'ctrl+x i': 'session',
  'ctrl+x e': 'earlier',
} as const

function isTab(value: string): value is TuiPanesTab {
  return (TABS as readonly string[]).includes(value)
}

let seen: PaneWindow | undefined
let applied: PaneWindow | undefined
/** the list as last drawn, which the wheel and the arrows move. */
let drawn: { tab: TuiPanesTab; offset: number; maxOffset: number } | undefined

async function minePlaced($: EngineInterface) {
  const panes = await $.ui.panes()
  return panes.find(pane => pane.id === PANE_ID)
}

/** `placement` is the engine's word from the pane's own drawing. */
async function sync($: EngineInterface, placement?: string): Promise<void> {
  const isDrawn = (await minePlaced($))?.isPlaced === true
  const isDrawer =
    isDrawn &&
    (placement === undefined ? !isDocked(seen ?? UNSEEN_WINDOW) : placement === 'inline')
  const [{ value: wasDrawn = false }, { value: wasDrawer = false }] = await Promise.all([
    $.state.get(PANE_DRAWN),
    $.state.get(DRAWER_OPEN),
  ])
  await Promise.all([
    isDrawn !== wasDrawn && $.state.set(PANE_DRAWN, isDrawn),
    isDrawer !== wasDrawer && $.state.set(DRAWER_OPEN, isDrawer),
  ])
}

async function open($: EngineInterface): Promise<void> {
  const window = seen ?? UNSEEN_WINDOW
  await $.ui.open({
    id: PANE_ID,
    title: PANE_TITLE,
    columns: panelColumns(window.columns),
    rows: drawerRows(window.rows),
    backgroundColor: 'transparent',
  })
}

async function apply($: EngineInterface): Promise<void> {
  const window = seen
  if (window === undefined) return
  const before = applied
  applied = window
  const { value: isClosed = false } = await $.state.get(CLOSED)
  const move = paneMove({
    window,
    before,
    isDrawn: (await minePlaced($))?.isPlaced === true,
    isClosed,
    isStoredClosed: (await $.store.get(STORE_KEY)) === 'close',
  })
  if (move === 'close') await $.ui.close({ id: PANE_ID })
  else if (move !== null) await open($)
  await sync($)
}

async function selectTab($: EngineInterface, tab: TuiPanesTab): Promise<void> {
  await $.state.set(TAB, tab)
  await shown($, tab)
}

async function rememberPerson($: EngineInterface, action: 'open' | 'close'): Promise<void> {
  await Promise.all([$.state.set(CLOSED, action === 'close'), $.store.set(STORE_KEY, action)])
}

export async function openByPerson($: EngineInterface, tab?: TuiPanesTab): Promise<void> {
  const [mine, { value: current = 'tasks' }] = await Promise.all([
    minePlaced($),
    $.state.get(TAB),
  ])
  // a pane that waits for width is opened anew, as the person's own request.
  if (mine !== undefined && !mine.isPlaced) await $.ui.close({ id: PANE_ID })
  // set first, so that the pane is not drawn once on the old tab.
  if (tab !== undefined && tab !== current) await $.state.set(TAB, tab)
  await open($)
  await Promise.all([rememberPerson($, 'open'), shown($, tab ?? current), sync($)])
}

async function closeByPerson($: EngineInterface): Promise<void> {
  await Promise.all([rememberPerson($, 'close'), $.ui.close({ id: PANE_ID })])
  await sync($)
}

/** `toggle`, a tab's name or `earlier`; false for anything else. */
async function act($: EngineInterface, action: string): Promise<boolean> {
  const isDrawn = (await minePlaced($))?.isPlaced === true
  if (action === 'toggle') {
    await (isDrawn ? closeByPerson($) : openByPerson($))
    return true
  }
  if (action === 'earlier') {
    await update($, EARLIER_OPEN, isOpen => !isOpen)
    await (isDrawn ? selectTab($, 'tasks') : openByPerson($, 'tasks'))
    return true
  }
  if (!isTab(action)) return false
  await (isDrawn ? selectTab($, action) : openByPerson($, action))
  return true
}

async function moveList($: EngineInterface, by: number): Promise<boolean> {
  if (drawn === undefined) return false
  const { tab, offset, maxOffset } = drawn
  const moved = Math.min(maxOffset, Math.max(0, offset + by))
  drawn = { tab, offset: moved, maxOffset }
  // a list that fits keeps following its running entry.
  if (maxOffset > 0) await update($, LIST_OFFSETS, all => ({ ...all, [tab]: moved }))
  return true
}

/** what the status line's drawing says of the window, the only report of a resize. */
export async function observe($: EngineInterface, window: PaneWindow): Promise<void> {
  const isSame =
    seen?.columns === window.columns &&
    seen.rows === window.rows &&
    seen.isFullscreen === window.isFullscreen
  if (isSame) return
  seen = window
  await $.clock.after(0, () => void apply($))
}

export function registerPane(on: On): void {
  on('session.start', { surface: 'terminal' }, async ($, e, next) => {
    await $.command.register({
      name: 'panel',
      description: 'Open or close the side panel',
      argumentHint: '[tasks|changes|agents|session|earlier]',
      immediate: true,
    })
    // a reload can leave these as they stood before it.
    await $.clock.after(0, () => void sync($))
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'panel' }, async ($, e) => {
    const isDone = await act($, e.args.trim() || 'toggle')
    return isDone ? {} : { text: USAGE_TEXT }
  }).catch(($, e, next) => next(e))

  // spelled out, so that validate can tell the prompt's Enter is left alone.
  on('ui.key', { key: ['ctrl+x v', 'ctrl+x t', 'ctrl+x c', 'ctrl+x g', 'ctrl+x i', 'ctrl+x e'] }, async ($, e, next) => {
    const action = CHORDS[e.key as keyof typeof CHORDS]
    if (action === undefined) return next(e)
    await act($, action)
    return {}
  }).catch(($, e, next) => next(e))

  on('ui.scroll', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    return (await moveList($, e.by)) ? {} : next(e)
  }).catch(($, e, next) => next(e))

  on('ui.key', { component: 'Pane', key: ['up', 'down'] }, async ($, e, next) => {
    if (e.requestId !== PANE_ID || !(await moveList($, e.key === 'up' ? -1 : 1))) return next(e)
    return {}
  }).catch(($, e, next) => next(e))

  on('ui.close', async ($, e, next) => {
    if (e.id !== PANE_ID) return next(e)
    if (e.origin.kind === 'person') await rememberPerson($, 'close')
    const closed = await next(e)
    await $.clock.after(0, () => void sync($))
    return closed
  }).catch(($, e, next) => next(e))

  on('ui.render', { component: 'Pane', requestId: PANE_ID }, async ($, e, next) => {
    if (e.surface !== 'terminal') return next(e)
    const elements = $.ui.resolve(e)
    const { Box, Text } = elements
    const width = e.props.bodyColumns
    const inner = width - PADDING_CELLS
    const isDrawer = e.props.placement === 'inline'
    // each call waits for the engine, so they go out together.
    const [
      now,
      { value: tab = 'tasks' },
      { value: tasks = [] },
      { value: agents = [] },
      { value: changes = null },
      { value: offsets = {} },
      { value: isShownDrawn = false },
      { value: isShownDrawer = false },
    ] = await Promise.all([
      $.clock.now(),
      $.state.get(TAB),
      $.state.get(TASKS),
      $.state.get(AGENTS),
      $.state.get(CHANGES),
      $.state.get(LIST_OFFSETS),
      $.state.get(PANE_DRAWN),
      $.state.get(DRAWER_OPEN),
      // drawn again whenever a time on it moves.
      $.state.get(TICK),
    ])

    const listRows = async (): Promise<Row[]> => {
      if (tab === 'tasks') {
        const [{ value: issue = null }, { value: isEarlierOpen = false }] = await Promise.all([
          $.state.get(ISSUE),
          $.state.get(EARLIER_OPEN),
        ])
        return tasksRows({ tasks, issue, isEarlierOpen, now, width: inner, isDrawer })
      }
      if (tab === 'changes') {
        const { value: pulls = [] } = await $.state.get(PULLS)
        return changesRows({ changes, pulls, width: inner, isDrawer })
      }
      if (tab === 'agents') return agentsRows({ agents, now, width: inner, isDrawer })
      const [
        { value: name = null },
        { value: id = null },
        { value: usage = null },
        { value: budget = null },
        { value: model = {} },
        { value: branch = null },
        { value: compactions = 0 },
      ] = await Promise.all([
        $.state.get(SESSION_NAME),
        $.state.get(SESSION_ID),
        $.state.get(USAGE),
        $.state.get(BUDGET),
        $.state.get(MODEL),
        $.state.get(BRANCH),
        $.state.get(COMPACTIONS),
      ])
      const view = { name, id, usage, budget, model, branch, compactions, now }
      return sessionRows({ ...view, width: inner, isDrawer })
    }

    const { bodyRows } = e.props.scroll
    const windowRows = e.viewport?.rows
    // the drawer takes at most half the window, whatever room claude code offers.
    const room =
      isDrawer && windowRows !== undefined ? Math.min(bodyRows, drawerRows(windowRows)) : bodyRows
    const height = Math.max(1, room - HEADER_ROWS)
    const list = listWindow(await listRows(), height, offsets[tab])
    drawn = { tab, offset: list.offset, maxOffset: list.maxOffset }

    if (!isShownDrawn || isShownDrawer !== isDrawer) {
      const { placement } = e.props
      await $.clock.after(0, () => void sync($, placement))
    }

    const onPress = (action: string) =>
      action === 'earlier'
        ? update($, EARLIER_OPEN, isOpen => !isOpen)
        : selectTab($, action.slice('tab:'.length) as TuiPanesTab)
    const header = tabsRow(width, tabCounts(tasks, agents, changes), tab)

    return (
      <Box flexDirection="column" width={width}>
        {drawRow(elements, header, width, onPress)}
        <Text color={PALETTE.line}> </Text>
        {list.rows.map(row => (
          <Box paddingX={1}>{drawRow(elements, row, inner, onPress)}</Box>
        ))}
      </Box>
    )
  }).catch(async ($, e, next) => {
    // claude code would keep the pane open and blank, with no pill to replace it.
    await $.clock.after(0, async () => {
      await $.ui.close({ id: PANE_ID })
      await sync($)
    })
    return next(e)
  })
}
