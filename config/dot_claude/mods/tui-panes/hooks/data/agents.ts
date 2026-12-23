import type { AgentInfo } from 'claude-code'

import type { TuiPanesAgent, TuiPanesAgentStatus } from '../../types'
import { isActiveAgent } from '../pane/agents-view'

const TEXT_LIMIT = 200
const RECORD_LIMIT = 100

function kept(text: string): string {
  return text.slice(0, TEXT_LIMIT)
}

export type Spawn = { id: string; type: string; description: string; model?: string }

export function spawned(
  agents: readonly TuiPanesAgent[],
  spawn: Spawn,
  now: number,
): TuiPanesAgent[] {
  const record: TuiPanesAgent = {
    id: spawn.id,
    type: kept(spawn.type),
    description: kept(spawn.description),
    status: 'running',
    startedAt: now,
    ...(spawn.model !== undefined && { model: spawn.model }),
  }
  const others = agents.filter(agent => agent.id !== spawn.id)
  return [...others, record].slice(-RECORD_LIMIT)
}

function revived(agent: TuiPanesAgent, status: TuiPanesAgentStatus): TuiPanesAgent {
  const { endedAt: _ended, ...rest } = agent
  return { ...rest, status }
}

/** a tool call of an agent says what it does, and that it is running. */
export function acted(
  agents: readonly TuiPanesAgent[],
  id: string,
  activity: string,
): TuiPanesAgent[] {
  return agents.map(agent =>
    agent.id === id ? { ...revived(agent, 'running'), activity: kept(activity) } : agent,
  )
}

export type TurnEnd = { reason: string; isAborted?: boolean }

function endStatus(end: TurnEnd): TuiPanesAgentStatus {
  if (end.isAborted || end.reason === 'aborted') return 'stopped'
  return end.reason === 'answer' ? 'completed' : 'failed'
}

export function ended(
  agents: readonly TuiPanesAgent[],
  id: string,
  end: TurnEnd,
  now: number,
): TuiPanesAgent[] {
  return agents.map(agent =>
    agent.id === id ? { ...agent, status: endStatus(end), endedAt: now } : agent,
  )
}

function listedStatus(info: AgentInfo): TuiPanesAgentStatus {
  return info.status === 'killed' ? 'stopped' : info.status
}

function fromList(agent: TuiPanesAgent, info: AgentInfo, askedAt: number, now: number): TuiPanesAgent {
  // an end seen since the list was asked for is newer than the list.
  if (agent.endedAt !== undefined && agent.endedAt >= askedAt) return agent
  const status = listedStatus(info)
  const next: TuiPanesAgent = isActiveAgent({ ...agent, status })
    ? revived(agent, status)
    : { ...agent, status, endedAt: agent.endedAt ?? now }
  next.startedAt = info.startTime || agent.startedAt
  if (info.tokenCount > 0) next.tokens = info.tokenCount
  if (info.model !== undefined) next.model = info.model
  if (info.label !== info.description) next.summary = kept(info.label)
  return next
}

export type ListRead = {
  listed: readonly AgentInfo[]
  askedAt: number
  now: number
  /** true for a record that claude code must still list, were it alive. */
  isExpected: (agent: TuiPanesAgent) => boolean
}

export function synced(agents: readonly TuiPanesAgent[], read: ListRead): TuiPanesAgent[] {
  const byId = new Map(read.listed.map(info => [info.id, info]))
  const known = agents.map(agent => {
    const info = byId.get(agent.id)
    if (info !== undefined) return fromList(agent, info, read.askedAt, read.now)
    const isGone =
      isActiveAgent(agent) && agent.startedAt < read.askedAt && read.isExpected(agent)
    return isGone ? { ...agent, status: 'stopped' as const, endedAt: read.now } : agent
  })
  const unknown = read.listed
    .filter(info => !agents.some(agent => agent.id === info.id))
    .map(info => {
      const record: TuiPanesAgent = {
        id: info.id,
        type: kept(info.type),
        description: kept(info.description),
        status: listedStatus(info),
        startedAt: info.startTime,
      }
      return fromList(record, info, read.askedAt, read.now)
    })
    .filter(isActiveAgent)
  return [...known, ...unknown].slice(-RECORD_LIMIT)
}
