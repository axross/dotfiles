// the mod's own part of the phase rule: what it watches and when. the rule
// itself is tested in the repository's tests/agent-usage/core.test.mjs.

import { describe, expect, test } from 'claude-code/testing'

import { answerRequest, call, edit, HOME, record, request, say, shell, REPO, STATE, world } from './world'

describe('the phase of a record', () => {
  test('a request whose record comes after its tool calls keeps the phase it was sent in', async ($, on) => {
    const self = world(on)
    await request($, self)
    await edit($)
    expect(await record($, self, 'tool_result')).toBe('implementation')
    expect(await answerRequest($, self)).toBe('planning_research')
    await request($, self)
    expect(await answerRequest($, self)).toBe('implementation')
  })

  for (const [order, isEarly] of [['before', true], ['after', false]] as const) {
    test(`a tool record logged ${order} its call ends carries the phase from before the call`, async ($, on) => {
      const self = world(on)
      const ids = { tool_use_id: 'toolu_1' }
      const phases: unknown[] = []
      if (isEarly) self.during = async () => phases.push(await record($, self, 'tool_result', ids))
      await call($, 'Edit', { file_path: `${REPO}/src/a.ts`, old_string: 'a', new_string: 'b', ...ids })
      if (!isEarly) {
        phases.push(await record($, self, 'tool_decision', ids))
        phases.push(await record($, self, 'tool_result', ids))
      }
      expect(phases).toEqual(isEarly ? ['planning_research'] : ['planning_research', 'planning_research'])
      // the call's ID is forgotten with its result.
      expect(await record($, self, 'tool_result', ids)).toBe('implementation')
    })
  }

  test('the next request has started before the record of the last one', async ($, on) => {
    const self = world(on)
    await request($, self)
    await edit($)
    await request($, self)
    expect(await answerRequest($, self, 2000)).toBe('planning_research')
    expect(await answerRequest($, self, 1000)).toBe('implementation')
  })

  test("a compaction's request takes the phase of the compaction", async ($, on) => {
    const self = world(on)
    await request($, self)
    await edit($)
    await $.session.compact({ trigger: 'manual', messages: [{ role: 'user', text: 'x', toolUses: [] }] } as never)
    await self.clock.advance(1000)
    expect(await answerRequest($, self, 1000)).toBe('implementation')
  })

  test('a request without a step takes the phase of now', async ($, on) => {
    const self = world(on)
    await edit($)
    expect(await answerRequest($, self)).toBe('implementation')
  })

  test('a failed, denied, interrupted or background call moves nothing', async ($, on) => {
    const self = world(on)
    for (const outcome of [
      { isError: true, text: 'Error: Exit code 1' },
      { deny: 'no' },
      { result: { interrupted: true } },
      { result: { backgroundTaskId: 'b1' } },
    ]) {
      self.outcome = outcome
      await edit($)
      await shell($, 'git commit -m x')
      expect(await record($, self, 'tool_result')).toBe('planning_research')
    }
    self.outcome = {}
    await shell($, 'git commit -m x')
    expect(await record($, self, 'tool_result')).toBe('implementation')
  })

  test('a subagent keeps the phase of its task', async ($, on) => {
    const self = world(on)
    await edit($)
    await $.agent.spawn({ subagentType: 'reviewer', prompt: 'p', description: 'd' } as never)
    await edit($)
    await request($, self, 'agent-1')
    expect(await answerRequest($, self, 1000, 'agent-1')).toBe('review')
    expect(await record($, self, 'tool_result', { agent_id: 'agent-1' })).toBe('review')
    expect(await record($, self, 'tool_result')).toBe('implementation')
  })

  // a SendMessage that resumes a subagent raises agent.spawn again.
  test('a reviewer resumed after a fix moves the work to review', async ($, on) => {
    const self = world(on)
    await edit($)
    await $.agent.spawn({ subagentType: 'reviewer', prompt: 'p', description: 'd' } as never)
    await edit($)
    expect(await record($, self, 'tool_result')).toBe('implementation')
    await $.agent.spawn({ subagentType: 'reviewer', prompt: 'p', resume: { agentId: 'agent-1' } } as never)
    await request($, self, 'agent-1')
    expect(await answerRequest($, self, 1000, 'agent-1')).toBe('review')
    await request($, self)
    expect(await answerRequest($, self)).toBe('review')
  })

  test('a record keeps what it had', async ($, on) => {
    const self = world(on)
    await record($, self, 'tool_result', { tool_name: 'Bash' })
    expect(self.loggedRecords).toEqual([{ event: 'tool_result', tool_name: 'Bash', 'plugin_attr.phase': 'planning_research' }])
  })
})

describe('the message after a delivery', () => {
  async function deliver($: Parameters<typeof edit>[0], self: ReturnType<typeof world>) {
    await edit($)
    await shell($, 'gh pr ready 7')
    expect(await record($, self, 'tool_result')).toBe('delivery')
  }

  test('asks gh about the pull request, three seconds at most', async ($, on) => {
    const self = world(on)
    await deliver($, self)
    self.pull = { exitCode: 0, stdout: '{"state":"MERGED","mergedAt":"2020-01-01T00:00:00Z"}' }
    await say($, self)
    expect(self.runs).toEqual([['/usr/bin/gh', 'pr', 'view', '7', '--json', 'state,mergedAt']])
    expect(await record($, self, 'user_prompt')).toBe('delivery')
    await say($, self)
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
  })

  test("asks mise's gh by its full path where it is installed", async ($, on) => {
    const gh = `${HOME}/.local/share/mise/installs/gh/latest/gh_1.0.0_macOS_arm64/bin/gh`
    const self = world(on, { files: { [gh]: '' } })
    await deliver($, self)
    await say($, self)
    expect(self.runs.map(argv => argv[0])).toEqual([gh])
  })

  test("starts no gh of the working folder, whatever PATH says", async ($, on) => {
    const self = world(on, { files: { [`${REPO}/gh`]: '', [`${REPO}/bin/gh`]: '' }, path: `:.:bin:${REPO}:${REPO}/bin:/usr/bin` })
    await deliver($, self)
    await say($, self)
    expect(self.runs.map(argv => argv[0])).toEqual(['/usr/bin/gh'])
  })

  test('starts nothing where no folder of PATH counts', async ($, on) => {
    const self = world(on, { files: { [`${REPO}/gh`]: '' }, path: '.' })
    await deliver($, self)
    await say($, self)
    expect(self.runs).toEqual([])
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
  })

  test('does not wait for gh, and a request sent meanwhile takes the answer', async ($, on) => {
    const self = world(on)
    await deliver($, self)
    self.pullMs = 2000
    self.pull = { exitCode: 0, stdout: '{"state":"OPEN","mergedAt":null}' }
    // the submit resolves although gh has not answered.
    await say($, self)
    await request($, self)
    expect(await record($, self, 'user_prompt')).toBe('delivery')
    await self.clock.advance(1000)
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
    expect(await answerRequest($, self, 2000)).toBe('planning_research')
  })

  test('takes planning when gh does not answer', async ($, on) => {
    const self = world(on)
    await deliver($, self)
    await say($, self)
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
  })

  test("does not take a notification or another agent for a person", async ($, on) => {
    const self = world(on)
    await deliver($, self)
    await say($, self, '<task-notification>', { kind: 'task-notification' })
    await say($, self, 'a finding', { kind: 'peer' })
    expect(self.runs).toEqual([])
    expect(await record($, self, 'user_prompt')).toBe('delivery')
  })

  test('takes a typed command for a message when it loads a prompt', async ($, on) => {
    const self = world(on)
    await deliver($, self)
    await $.prompt.submit({ text: '/help', command: { name: 'help', args: '' }, wait: 'queue', origin: { kind: 'composer' } } as never)
    expect(await record($, self, 'user_prompt')).toBe('delivery')
    await $.prompt.submit({ text: '/fix', command: { name: 'fix', args: '' }, wait: 'queue', origin: { kind: 'composer' } } as never)
    await $.skill.prompt({ skill: 'fix', text: 't', frontmatter: {}, source: 'userSettings' } as never)
    await self.clock.settle()
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
  })
})

describe('the state file', () => {
  const END = { reason: 'other', sessionId: 'session-1' }

  test('a resumed session goes on, and another starts in planning', async ($, on) => {
    const self = world(on)
    await edit($)
    await $.session.end(END as never)
    self.sessionId = 'session-2'
    expect(await record($, self, 'user_prompt')).toBe('planning_research')
    self.sessionId = 'session-1'
    expect(await record($, self, 'user_prompt')).toBe('implementation')
  })

  test('holds no command or text of the person, and of paths only where to ask gh', async ($, on) => {
    const self = world(on, { files: { '/home/u/.agents/skills/a/SKILL.md': 'body' } })
    await edit($)
    await shell($, 'gh pr create -t "a secret title" -b b')
    const stateText = self.files.get(`${STATE}/session-1.json`)!.text
    expect(JSON.parse(stateText).delivery.pr).toEqual({ dir: REPO })
    await call($, 'Read', { file_path: '/home/u/.agents/skills/a/SKILL.md' })
    await say($, self, 'a secret prompt')
    for (const text of [stateText, self.files.get(`${STATE}/session-1.json`)!.text]) {
      for (const word of ['secret', 'skills', 'src/a.ts']) expect(text).not.toContain(word)
    }
  })

  test('is removed when it is older than 14 days', async ($, on) => {
    const self = world(on)
    const day = 24 * 60 * 60 * 1000
    self.files.set(`${STATE}/old.json`, { text: '{}', mtimeMs: self.clock.now() - 15 * day })
    self.files.set(`${STATE}/new.json`, { text: '{}', mtimeMs: self.clock.now() - 13 * day })
    await $.session.start({ cwd: '/home/u/code/repo' } as never)
    await self.clock.settle()
    expect(self.files.has(`${STATE}/old.json`)).toBe(false)
    expect(self.files.has(`${STATE}/new.json`)).toBe(true)
  })
})

describe('when something fails', () => {
  const unusable = {
    empty: '',
    'cut off': '{"phase":"review","thre',
    'not an object': '7',
    'of another shape': '{"version":2,"phase":"review","threads":null}',
    'of an older version': '{"phase":"delivery","delivered":{"ask":true},"threads":{}}',
    'with an open question of another shape': '{"version":2,"phase":"delivery","question":{"id":1,"laterEvents":7}}',
  }
  for (const [how, text] of Object.entries(unusable)) {
    test(`a state file that is ${how} starts the session over`, async ($, on) => {
      const self = world(on)
      self.files.set(`${STATE}/session-1.json`, { text, mtimeMs: self.clock.now() })
      expect(await record($, self, 'tool_result')).toBe('planning_research')
      await edit($)
      expect(await record($, self, 'tool_result')).toBe('implementation')
      expect(JSON.parse(self.files.get(`${STATE}/session-1.json`)!.text).phase).toBe('implementation')
    })
  }

  test('everything passes through unchanged', async ($, on) => {
    const self = world(on)
    self.isBroken = true
    self.outcome = { text: 'kept' }
    expect((await edit($)).text).toBe('kept')
    await request($, self)
    await record($, self, 'tool_result', { tool_name: 'Edit' })
    expect(self.loggedRecords).toEqual([{ event: 'tool_result', tool_name: 'Edit' }])
    await $.agent.spawn({ subagentType: 'reviewer', prompt: 'p', description: 'd' } as never)
    await say($, self)
  })
})
