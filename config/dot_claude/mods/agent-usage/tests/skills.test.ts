import { describe, expect, test } from 'claude-code/testing'
import type { Engine } from 'claude-code/testing'

import { call, edit, request, shell, world } from './world'
import type { World } from './world'

const DIR = '/home/u/.agents/skills/a'
const FILES = {
  [`${DIR}/SKILL.md`]: 'the body',
  [`${DIR}/references/one.md`]: 'one',
  [`${DIR}/references/two.md`]: 'second',
  [`${DIR}/run.sh`]: 'echo',
  '/home/u/.claude/skills/b/SKILL.md': 'b',
}

const read = ($: Engine, path = `${DIR}/SKILL.md`) => call($, 'Read', { file_path: path })

const compact = ($: Engine, trigger: string) =>
  $.session.compact({ trigger, messages: [{ role: 'user', text: 'x', toolUses: [] }] } as never)

async function sentFiles($: Engine, self: World) {
  await self.clock.settle()
  return self.sentRecords.map(one => `${one.skill_name}/${one.file_name} ${one.thread_id} ${one.phase} ${one.compaction_count}`)
}

const prompt = ($: Engine, skill: string, path: string) =>
  $.skill.prompt({ skill, text: 't', frontmatter: {}, source: 'userSettings', path } as never)

describe('skill files', () => {
  test('a record with what Alloy takes, and no path', async ($, on) => {
    const self = world(on, { files: FILES })
    await read($)
    await self.clock.settle()
    expect(self.urls).toEqual(['http://127.0.0.1:43180/v1/logs'])
    const { event_id, request_at, ...record } = self.sentRecords[0]!
    expect(String(event_id)).toMatch(/^skill:[0-9a-f]{16}$/)
    expect(String(request_at)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/)
    expect(record).toEqual({
      'event.name': 'agent_usage.skill_file',
      agent: 'claude-code',
      session_id: 'session-1',
      thread_id: 'session-1',
      phase: 'planning_research',
      skill_name: 'a',
      file_kind: 'body',
      file_name: 'SKILL.md',
      file_bytes: 8,
      compaction_count: 0,
      repository: 'repo',
      reference_count: 2,
      reference_bytes: 9,
    })
  })

  test('starts no git of the working folder, and then has no repository', async ($, on) => {
    const self = world(on, { files: { ...FILES, '/home/u/code/repo/git': '' }, path: '.:/home/u/code/repo' })
    await read($)
    await self.clock.settle()
    expect(self.runs).toEqual([])
    expect(self.sentRecords[0]!.repository).toBe(undefined)
  })

  test('a reference carries no totals', async ($, on) => {
    const self = world(on, { files: FILES })
    await read($, `${DIR}/references/one.md`)
    await self.clock.settle()
    expect(self.sentRecords[0]!.file_kind).toBe('reference')
    expect(self.sentRecords[0]!.reference_count).toBe(undefined)
  })

  test('counted once however it is read, per thread and between compactions', async ($, on) => {
    const self = world(on, { files: FILES })
    await read($)
    await shell($, `sed -n 1,20p ${DIR}/SKILL.md`)
    await shell($, `cd ${DIR} && head -n 5 SKILL.md`)
    await call($, 'Skill', { skill: 'a' })
    await prompt($, 'a', `${DIR}/SKILL.md`)
    await request($, self)
    await call($, 'Read', { file_path: `${DIR}/SKILL.md`, agentId: 'agent-9' })
    await compact($, 'precompute')
    await read($)
    expect(await sentFiles($, self)).toEqual([
      'a/SKILL.md session-1 planning_research 0',
      'a/SKILL.md agent-9 planning_research 0',
    ])
    await compact($, 'auto')
    await read($)
    expect((await sentFiles($, self)).at(-1)).toBe('a/SKILL.md session-1 planning_research 1')
  })

  test('the Skill tool counts for the thread that called it', async ($, on) => {
    const self = world(on, { files: FILES })
    await edit($)
    // core loads the skill's text before the call returns.
    self.during = () => prompt($, 'a', `${DIR}/SKILL.md`)
    await call($, 'Skill', { skill: 'a', agentId: 'agent-2' })
    expect(await sentFiles($, self)).toEqual(['a/SKILL.md agent-2 implementation 0'])
  })

  test('a typed command counts for the main conversation', async ($, on) => {
    const self = world(on, { files: FILES })
    await $.prompt.submit({ text: '/a', command: { name: 'a', args: '' }, wait: 'queue', origin: { kind: 'composer' } } as never)
    await prompt($, 'a', `${DIR}/SKILL.md`)
    expect(await sentFiles($, self)).toEqual(['a/SKILL.md session-1 planning_research 0'])
  })

  test("a preload counts for the subagent's first request", async ($, on) => {
    const self = world(on, { files: FILES })
    // the main conversation has made a request before.
    await request($, self)
    await $.agent.spawn({ subagentType: 'implementer', prompt: 'p', description: 'd' } as never)
    await prompt($, 'a', `${DIR}/SKILL.md`)
    await prompt($, 'b', '/home/u/.claude/skills/b/SKILL.md')
    // and goes on before the subagent asks for anything.
    await request($, self)
    expect(await sentFiles($, self)).toEqual([])
    await request($, self, 'agent-1')
    expect(await sentFiles($, self)).toEqual([
      'a/SKILL.md agent-1 implementation 0',
      'b/SKILL.md agent-1 implementation 0',
    ])
  })

  test("a subagent's relative path is read from its own folder", async ($, on) => {
    const self = world(on, { files: FILES })
    self.listedAgents = [{ id: 'agent-1', cwd: DIR }]
    await call($, 'Bash', { command: 'cat SKILL.md', agentId: 'agent-1' })
    expect(await sentFiles($, self)).toEqual(['a/SKILL.md agent-1 planning_research 0'])
  })

  test('other files, failed reads and a command that writes send nothing', async ($, on) => {
    const self = world(on, { files: FILES })
    await read($, `${DIR}/run.sh`)
    await read($, '/home/u/code/repo/README.md')
    await shell($, `ls ${DIR}/SKILL.md`)
    self.outcome = { isError: true, text: 'ENOENT' }
    await read($)
    expect(await sentFiles($, self)).toEqual([])
  })

  test('a record that Alloy does not take is lost in silence', async ($, on) => {
    const self = world(on, { files: FILES })
    self.isAlloyDown = true
    self.outcome = { text: 'kept' }
    expect((await read($)).text).toBe('kept')
    await self.clock.settle()
    await $.session.end({ reason: 'other', sessionId: 'session-1' } as never)
  })
})
