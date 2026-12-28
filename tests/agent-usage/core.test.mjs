// synthetic data only. run:
//   node --test tests/agent-usage/core.test.mjs

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { describe, test } from 'node:test'

import * as core from '../../config/.chezmoitemplates/agent-usage-core.mjs'
import { noticeText } from '../../config/dot_agents/bin/rex-sessions/contract.mjs'

const HOME = '/home/u'
const REPO = '/home/u/code/repo'
const SENT_AT = Date.parse('2026-01-02T03:04:05.000Z')

const FILES = new Set([
  `${REPO}/.git`,
  `${HOME}/.claude/projects/p/.git`,
  '/private/tmp/scratch/.git',
])
const env = core.environment({ home: HOME, temporary: ['/var/folders/x/T/'] })
const exists = async path => FILES.has(path)

function claude() {
  const ctx = { cwd: REPO, env, exists }
  const call = (tool, input, { thread, isOk = true, output = '' } = {}) =>
    core.claudeToolEvents({ tool, input, isOk, hasRun: isOk, output, agentId: thread }, ctx)
  return {
    name: 'Claude Code',
    edit: (path, options) => call('Edit', { file_path: path, old_string: 'a', new_string: 'b' }, options),
    shell: (command, options) => call('Bash', { command }, options),
    // the mod makes this one from `agent.spawn`.
    agent: async (agentType, thread) => [{ type: 'subagent_task', thread, agentType }],
    message: async (text, origin = { kind: 'composer' }) =>
      core.isPersonMessage({ text, origin }) ? [{ type: 'message', occurredAt: SENT_AT }] : [],
    notification: () => ({ text: 'the build finished', origin: { kind: 'task-notification' } }),
    agentMessage: () => ({ text: 'a finding', origin: { kind: 'peer' } }),
    createPull: (isDraft, options) =>
      call('mcp__github__create_pull_request', { owner: 'o', repo: 'r', title: 't', head: 'b', base: 'main', draft: isDraft }, options),
    readyPull: options => call('mcp__github__update_pull_request', { owner: 'o', repo: 'r', pullNumber: 7, draft: false }, options),
    mergePull: options => call('mcp__claude_ai_GitHub__merge_pull_request', { owner: 'o', repo: 'r', pullNumber: 7 }, options),
    diffPull: options => call('mcp__github__pull_request_read', { owner: 'o', repo: 'r', pullNumber: 7, method: 'get_diff' }, options),
    reviewPull: options => call('mcp__github__pull_request_review_write', { owner: 'o', repo: 'r', pullNumber: 7, method: 'create', event: 'COMMENT' }, options),
  }
}

/** an `item_completed` entry as codex-cli 0.179.0 writes it, with invented values. */
function item(value, { ordinal = 10, writtenAt = SENT_AT, thread = 'thread-main' } = {}) {
  return {
    timestamp: new Date(writtenAt).toISOString(),
    ordinal,
    type: 'event_msg',
    payload: {
      type: 'item_completed',
      thread_id: thread,
      turn_id: 'turn-1',
      item: value,
      started_at_ms: writtenAt - 5,
      completed_at_ms: writtenAt,
    },
  }
}

const commandItem = (script, { exit = 0, cwd = REPO, command } = {}) => ({
  type: 'CommandExecution',
  id: 'exec-1',
  process_id: '12345',
  command: command ?? ['/bin/zsh', '-lc', script],
  // the log gives a command's folder as a URL, and the other folders as paths.
  cwd: `file://${cwd}`,
  parsed_cmd: [{ type: 'unknown', cmd: script }],
  source: 'unified_exec_startup',
  status: exit === 0 ? 'completed' : 'failed',
  aggregated_output: '',
  exit_code: exit,
  duration: { secs: 0, nanos: 1000 },
})

const connectorItem = (tool, args, { isOk = true, structured, text = 'Action completed' } = {}) => ({
  type: 'McpToolCall',
  id: 'call-1',
  server: 'codex_apps',
  tool,
  arguments: args,
  readOnlyHint: false,
  status: isOk ? 'completed' : 'failed',
  result: { content: [{ type: 'text', text }], structuredContent: structured, isError: !isOk },
  duration: { secs: 0, nanos: 1000 },
})

const changeItem = (path, { status = 'completed', type = 'update' } = {}) => ({
  type: 'FileChange',
  id: 'call-2',
  changes: { [path]: { type, content: 'x' } },
  status,
  stdout: 'Success',
  stderr: '',
})

const userItem = text => ({ type: 'UserMessage', id: 'user-1', content: [{ type: 'text', text, text_elements: [] }] })

const activityItem = (kind, thread) => ({
  type: 'SubAgentActivity',
  model: 'gpt-synthetic',
  reasoning_effort: 'high',
  id: 'call-3',
  kind,
  agent_thread_id: thread,
  agent_path: '/root/task',
})

const mainMeta = core.codexThreadMeta({
  id: 'thread-main',
  session_id: 'thread-main',
  source: 'exec',
  thread_source: 'user',
  cwd: REPO,
})

function subagentMeta(id, role) {
  return core.codexThreadMeta({
    id,
    session_id: 'thread-main',
    parent_thread_id: 'thread-main',
    source: { subagent: { thread_spawn: { parent_thread_id: 'thread-main', depth: 1, agent_path: '/root/x', agent_nickname: 'N', agent_role: role } } },
    thread_source: 'subagent',
    agent_role: role ?? undefined,
    cwd: REPO,
    subagent_history_start_ordinal: 5,
  })
}

const approvalMeta = core.codexThreadMeta({
  id: 'thread-guard',
  session_id: 'thread-main',
  source: { subagent: { other: 'guardian' } },
  thread_source: 'guardian_review',
  cwd: REPO,
})

function codex() {
  const types = new Map()
  const calls = new Map()
  const metaOf = thread => (thread ? subagentMeta(thread, types.get(thread)) : mainMeta)
  const read = (value, thread) => {
    const meta = metaOf(thread)
    if (!calls.has(meta.threadId)) calls.set(meta.threadId, {})
    return core.codexEvents(item(value, { thread: meta.threadId }), {
      meta,
      calls: calls.get(meta.threadId),
      env,
      exists,
      agentTypeOf: async id => types.get(id) ?? null,
    })
  }
  const pull = { pr_number: 7, repository_full_name: 'o/r' }
  return {
    name: 'Codex',
    edit: (path, { thread, isOk = true } = {}) => read(changeItem(path, { status: isOk ? 'completed' : 'failed' }), thread),
    shell: (command, { thread, isOk = true } = {}) => read(commandItem(command, { exit: isOk ? 0 : 1 }), thread),
    agent: async (agentType, thread) => {
      types.set(thread, agentType)
      return read(activityItem('started', thread))
    },
    message: text => read(userItem(text)),
    notification: () => ({ text: '<task-notification>\n<task-id>1</task-id>' }),
    agentMessage: () => ({ text: '[child-session report block 3] done, #1, nothing' }),
    createPull: (isDraft, { thread } = {}) =>
      read(connectorItem('github.create_pull_request', { repository_full_name: 'o/r', title: 't', head_branch: 'b', base_branch: 'main', draft: isDraft }, { structured: { url: 'https://github.com/o/r/pull/7', number: 7 } }), thread),
    readyPull: ({ thread } = {}) => read(connectorItem('github.mark_pull_request_ready_for_review', pull), thread),
    mergePull: ({ thread } = {}) => read(connectorItem('github.merge_pull_request', pull), thread),
    diffPull: ({ thread } = {}) => read(connectorItem('github.get_pr_diff', { pr_number: 7, repo_full_name: 'o/r' }), thread),
    reviewPull: ({ thread } = {}) => read(connectorItem('github.add_review_to_pr', { ...pull, action: 'COMMENT', review: 'r' }), thread),
  }
}

function session(tool) {
  let state = core.initialState()
  const apply = async events => {
    for (const event of await events) state = core.step(state, event)
  }
  return {
    edit: (path = `${REPO}/src/a.ts`, options) => apply(tool.edit(path, options)),
    shell: (command, options) => apply(tool.shell(command, options)),
    agent: (type, thread) => apply(tool.agent(type, thread)),
    message: (text = 'please go on', origin) => apply(tool.message(text, origin)),
    notification: () => apply(tool.message(tool.notification().text, tool.notification().origin)),
    agentMessage: () => apply(tool.message(tool.agentMessage().text, tool.agentMessage().origin)),
    createPull: (isDraft, options) => apply(tool.createPull(isDraft, options)),
    readyPull: options => apply(tool.readyPull(options)),
    mergePull: options => apply(tool.mergePull(options)),
    diffPull: options => apply(tool.diffPull(options)),
    reviewPull: options => apply(tool.reviewPull(options)),
    clear: () => apply([{ type: 'clear' }]),
    answer: isMerged => apply([{ type: 'merge_answer', id: core.pendingQuestion(state)?.id, isMerged }]),
    get state() {
      return state
    },
    set state(value) {
      state = value
    },
    get phase() {
      return core.phaseOf(state)
    },
    of: thread => core.phaseOf(state, thread),
    get question() {
      return core.pendingQuestion(state)
    },
  }
}

const PLAN = 'planning_research'
const IMPL = 'implementation'
const REVIEW = 'review'
const DELIVERY = 'delivery'

for (const make of [claude, codex]) {
  describe(`phases from ${make().name}'s own events`, () => {
    const start = () => session(make())

    test('the main conversation starts in planning', () => {
      assert.equal(start().phase, PLAN)
    })

    test('a change is an edit inside a work tree', async () => {
      const s = start()
      await s.edit()
      assert.equal(s.phase, IMPL)
    })

    test('an edit outside a repository, in a temporary folder or in memory moves nothing', async () => {
      const s = start()
      await s.edit('/home/u/notes.txt')
      await s.edit('/private/tmp/scratch/a.ts')
      await s.edit('/var/folders/x/T/a.ts')
      await s.edit('/home/u/.claude/projects/p/memory/note.md')
      await s.edit(`${REPO}/.git/info/exclude`)
      assert.equal(s.phase, PLAN)
    })

    test('a failed edit or command moves nothing', async () => {
      const s = start()
      await s.edit(undefined, { isOk: false })
      await s.shell('git commit -m x', { isOk: false })
      await s.shell('echo a > src/a.ts', { isOk: false })
      assert.equal(s.phase, PLAN)
    })

    for (const command of [
      "sed -i 's/a/b/' src/a.ts",
      'printf x | tee src/a.ts',
      'cat > src/a.ts <<EOF\nx\nEOF',
      'git apply ../fix.diff',
      'git add -A && git commit -m "$(cat <<\'EOF\'\nfix: it\n\nbody\nEOF\n)"',
      'out="$(git commit -m x 2>&1)"',
      'out=$(cd src && git commit -m x); echo "$out"',
      'sha=$(git rev-parse HEAD) out=$(printf x | tee src/a.ts)',
      'cp /tmp/x src/a.ts',
      'mv -f a.ts src/b.ts',
      'cp -r /tmp/d .',
      'cp -t src /tmp/x /tmp/y',
      'mv --target-directory=src /tmp/x',
    ]) {
      test(`a shell change: ${command.split('\n')[0]}`, async () => {
        const s = start()
        await s.shell(command)
        assert.equal(s.phase, IMPL)
      })
    }

    test('commands that only look, or write elsewhere, move nothing', async () => {
      const s = start()
      for (const command of [
        'git status && git diff',
        'echo "git commit -m x > src/a.ts"',
        "cat <<'EOF'\ngit commit -m x\nEOF",
        'npm test 2>&1 > /tmp/out.log',
        'echo x > /dev/null',
        'git commit --dry-run -m x',
        'sed -n 1,5p src/a.ts',
        'python3 build.py',
        'git commit -m x || echo failed',
        'if false; then git commit -m x; fi',
        // the status is not the substituted command's.
        'echo "$(git commit -m x)"',
        'export out=$(git commit -m x)',
        'out=$(git commit -m x) || echo failed',
        'out=$(git commit -m x || echo failed)',
        // quoted text and a heredoc inside one run nothing.
        'body="$(cat <<\'EOF\'\ngit commit -m x\n$(git commit -m x)\nEOF\n)"',
        "out=$(echo '$(git commit -m x)')",
        'n=$((n > 3))',
        // only the target counts.
        'cp src/a.ts /tmp/a.ts',
        'mv src/a.ts /tmp/',
        'cp -t /tmp src/a.ts',
        'cp --help',
        'cp src/a.ts',
        'cp /tmp/x "$dest"',
        'if true; then cp /tmp/x src/a.ts; fi',
      ]) {
        await s.shell(command)
        assert.equal(s.phase, PLAN, command)
      }
    })

    test('an implementer starting is implementation', async () => {
      const s = start()
      await s.agent('implementer', 'a1')
      assert.equal(s.phase, IMPL)
      assert.equal(s.of('a1'), IMPL)
    })

    test('a reviewer from implementation is review, and a fix goes back', async () => {
      const s = start()
      await s.edit()
      await s.agent('reviewer', 'r1')
      assert.equal(s.phase, REVIEW)
      await s.edit()
      assert.equal(s.phase, IMPL)
      assert.equal(s.of('r1'), REVIEW)
    })

    test('a reviewer during planning counts as planning', async () => {
      const s = start()
      await s.agent('reviewer', 'r1')
      assert.equal(s.phase, PLAN)
      assert.equal(s.of('r1'), PLAN)
      await s.edit()
      assert.equal(s.of('r1'), PLAN)
    })

    test('a plan review that reads no pull request stays planning', async () => {
      const s = start()
      await s.agent('reviewer', 'r1')
      await s.shell('cat plan.md && git log --oneline', { thread: 'r1' })
      assert.equal(s.phase, PLAN)
      assert.equal(s.of('r1'), PLAN)
    })

    test('a subagent that gets a new task takes the phase of that moment', async () => {
      const s = start()
      await s.agent('investigator', 'i1')
      await s.edit()
      assert.equal(s.of('i1'), PLAN)
      await s.agent('investigator', 'i1')
      assert.equal(s.of('i1'), IMPL)
    })

    test('a change by a subagent moves the main conversation too', async () => {
      const s = start()
      await s.agent('general-purpose', 'g1')
      await s.edit(undefined, { thread: 'g1' })
      assert.equal(s.phase, IMPL)
      assert.equal(s.of('g1'), PLAN)
    })

    test('a draft pull request is review, from implementation only', async () => {
      for (const create of [s => s.shell('gh pr create --draft --title t --body b'), s => s.createPull(true)]) {
        const early = start()
        await create(early)
        assert.equal(early.phase, PLAN)
        const s = start()
        await s.edit()
        await create(s)
        assert.equal(s.phase, REVIEW)
      }
    })

    test('a pull request created ready, marked ready or merged is delivery', async () => {
      for (const deliver of [
        s => s.shell('gh pr create --title t --body b'),
        s => s.createPull(false),
        s => s.shell('gh pr ready 7'),
        s => s.readyPull(),
        s => s.shell('gh pr merge 7 --squash --delete-branch'),
        s => s.mergePull(),
      ]) {
        const s = start()
        await s.edit()
        await deliver(s)
        assert.equal(s.phase, DELIVERY)
        const reviewed = start()
        await reviewed.edit()
        await reviewed.shell('gh pr create -d -t t -b b')
        await deliver(reviewed)
        assert.equal(reviewed.phase, DELIVERY)
        // from any phase, so also with nothing changed since the last task.
        const planning = start()
        await deliver(planning)
        assert.equal(planning.phase, DELIVERY)
      }
    })

    test('an agent that merges when told to after ready delivers, and the next message plans', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.message('merge it')
      // GitHub says it was not merged then, so the message started planning.
      await s.answer(false)
      assert.equal(s.phase, PLAN)
      await s.mergePull()
      assert.equal(s.phase, DELIVERY)
      await s.message('now the next thing')
      assert.equal(s.phase, PLAN)
    })

    test('turning a pull request back to draft, or asking for auto-merge, moves nothing', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7 --undo')
      await s.shell('gh pr merge 7 --auto --squash')
      assert.equal(s.phase, IMPL)
    })

    for (const [name, read] of [
      ['reads the diff', s => s.shell('gh pr diff 7')],
      ['checks it out', s => s.shell('gh pr checkout 7')],
      ['posts a review', s => s.shell('gh pr review 7 --comment --body ok')],
      ['reads the diff by connector', s => s.diffPull()],
      ['posts a review by connector', s => s.reviewPull()],
    ]) {
      test(`a session that only reviews: it ${name}`, async () => {
        const s = start()
        await read(s)
        assert.equal(s.phase, REVIEW)
      })
    }

    test('a subagent that reads a diff moves the main conversation and counts as review', async () => {
      const s = start()
      await s.agent('general-purpose', 'g1')
      await s.diffPull({ thread: 'g1' })
      assert.equal(s.phase, REVIEW)
      assert.equal(s.of('g1'), REVIEW)
    })

    test('reading a diff during implementation leaves the main conversation', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr diff 7')
      assert.equal(s.phase, IMPL)
    })

    test('after a merge by the agent the next message starts planning, unasked', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.shell('gh pr merge 7 --squash')
      await s.message()
      assert.equal(s.question, null)
      assert.equal(s.phase, PLAN)
    })

    test('after a person merged, the first message stays delivery and the next plans', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.message()
      assert.equal(s.question.sentAt, SENT_AT)
      assert.equal(s.question.pr.target, '7')
      assert.equal(s.phase, DELIVERY)
      await s.answer(true)
      assert.equal(s.phase, DELIVERY)
      await s.message()
      assert.equal(s.question, null)
      assert.equal(s.phase, PLAN)
    })

    for (const [name, isMerged] of [['not merged', false], ['GitHub did not answer', null]]) {
      test(`the message after a delivery plans when ${name}`, async () => {
        const s = start()
        await s.edit()
        await s.createPull(false)
        await s.message()
        await s.answer(isMerged)
        assert.equal(s.phase, PLAN)
        await s.message()
        assert.equal(s.question, null)
      })
    }

    test('a second message before the answer plans, and the late answer is dropped', async () => {
      const s = start()
      await s.edit()
      await s.readyPull()
      await s.message()
      const earlier = s.question
      await s.message()
      assert.equal(s.phase, PLAN)
      s.state = core.step(s.state, { type: 'merge_answer', id: earlier.id, isMerged: true })
      assert.equal(s.phase, PLAN)
    })

    test('what happens while GitHub is asked counts from the answer', async () => {
      const s = start()
      await s.edit()
      await s.readyPull()
      await s.message()
      await s.shell('gh pr diff 7')
      await s.answer(false)
      assert.equal(s.phase, REVIEW)
      const edited = start()
      await edited.edit()
      await edited.readyPull()
      await edited.message()
      await edited.edit()
      await edited.answer(true)
      assert.equal(edited.phase, IMPL)
    })

    test("a notification and an agent's message after delivery start nothing", async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.notification()
      await s.agentMessage()
      assert.equal(s.question, null)
      assert.equal(s.phase, DELIVERY)
    })

    test("a fix after delivery, then a person's message, starts planning", async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.edit()
      assert.equal(s.phase, IMPL)
      await s.message()
      await s.answer(false)
      assert.equal(s.phase, PLAN)
    })

    test('a message without a delivery changes nothing', async () => {
      const s = start()
      await s.edit()
      await s.message()
      assert.equal(s.phase, IMPL)
    })

    test('/clear starts over', async () => {
      const s = start()
      await s.edit()
      await s.shell('gh pr ready 7')
      await s.clear()
      assert.equal(s.phase, PLAN)
      await s.message()
      assert.equal(s.question, null)
    })

    test('a resumed session goes on where it was', async () => {
      const s = start()
      await s.edit()
      await s.agent('reviewer', 'r1')
      await s.shell('gh pr ready 7')
      const resumed = session(make())
      resumed.state = JSON.parse(JSON.stringify(s.state))
      assert.equal(resumed.phase, DELIVERY)
      assert.equal(resumed.of('r1'), REVIEW)
      await resumed.message()
      assert.equal(resumed.question.pr.target, '7')
    })
  })
}

test('a session notice and an old child report are not messages of a person', () => {
  for (const text of [noticeText('m1', 'child'), '[child-session report block 3] done', '[child-session note block 3] x']) {
    assert.equal(core.isPersonMessage({ text }), false, text)
  }
  assert.equal(core.isPersonMessage({ text: 'what does [rex-sessions message mean?' }), true)
})

describe("Codex's log", () => {
  const read = (entry, meta = mainMeta, calls = {}, agentTypeOf = async () => null) =>
    core.codexEvents(entry, { meta, calls, env, exists, agentTypeOf })

  test('events carry the time, and a thread outside the main one', async () => {
    assert.deepEqual(await read(item(commandItem('git commit -m x'))), [{ type: 'change', occurredAt: SENT_AT }])
    assert.deepEqual(await read(item(commandItem('git commit -m x')), subagentMeta('t2', 'implementer')), [
      { type: 'change', occurredAt: SENT_AT, thread: 't2' },
    ])
  })

  test('the thread of a log comes from its first entry', () => {
    assert.equal(mainMeta.origin, 'main')
    assert.equal(subagentMeta('t2', 'reviewer').origin, 'subagent')
    assert.equal(subagentMeta('t2', 'reviewer').agentType, 'reviewer')
    assert.equal(subagentMeta('t2', null).agentType, null)
    assert.equal(approvalMeta.origin, 'approval_review')
    assert.equal(approvalMeta.sessionId, 'thread-main')
  })

  test("a command's folder is a URL in the log", async () => {
    assert.equal(core.codexPath('file:///home/u/code/my%20repo'), '/home/u/code/my repo')
    assert.equal(core.codexPath('file:///C:/Users/u/code'), 'C:/Users/u/code')
    assert.equal(core.codexPath('file://server/share/x'), '//server/share/x')
    assert.equal(core.codexPath('/home/u'), '/home/u')
    assert.equal(core.codexPath(undefined), undefined)
    const [opened] = await read(item(commandItem('cat notes.md', { cwd: `${REPO}/a%20b` })))
    assert.equal(opened.path, `${REPO}/a b/notes.md`)
  })

  test("a subagent's copy of its parent's history is not read", async () => {
    const meta = subagentMeta('t2', 'reviewer')
    assert.deepEqual(await read(item(commandItem('git commit -m x'), { ordinal: 4 }), meta), [])
  })

  test("an approval review's own commands move nothing", async () => {
    assert.deepEqual(await read(item(commandItem('git commit -m x')), approvalMeta), [])
    assert.equal((await read(item(commandItem('cat a/SKILL.md')), approvalMeta))[0].type, 'skill_open')
  })

  test("only a follow-up task renews a subagent's phase", async () => {
    const calls = {}
    const call = (name, id) => ({
      timestamp: new Date(SENT_AT).toISOString(),
      ordinal: 9,
      type: 'response_item',
      payload: { type: 'function_call', status: 'completed', name, arguments: '{}', call_id: id },
    })
    await read(call('send_message', 'call-3'), mainMeta, calls)
    assert.deepEqual(await read(item(activityItem('interacted', 't2')), mainMeta, calls), [])
    await read(call('followup_task', 'call-3'), mainMeta, calls)
    assert.equal((await read(item(activityItem('interacted', 't2')), mainMeta, calls))[0].type, 'subagent_task')
    assert.deepEqual(await read(item(activityItem('completed', 't2')), mainMeta, calls), [])
  })

  test('PowerShell commands are read as PowerShell', async () => {
    const command = ['C:\\Program Files\\PowerShell\\7\\pwsh.exe', '-NoProfile', '-Command', 'git add .; if ($?) { git commit -m x }']
    assert.deepEqual(await read(item(commandItem('', { command }))), [{ type: 'change', occurredAt: SENT_AT }])
  })

  test("a subagent's own message is not a person's", async () => {
    assert.deepEqual(await read(item(userItem('do the task')), subagentMeta('t2', 'reviewer')), [])
  })

  test('a connector that answers with a diff counts as reading it', async () => {
    const args = { pr_number: 7, repo_full_name: 'o/r' }
    const plain = item(connectorItem('github.fetch_pr', args, { text: '{"pull_request":{"number":7}}' }))
    assert.deepEqual(await read(plain), [])
    const diffed = item(connectorItem('github.fetch_pr', args, { text: '{"patch":"@@ -1 +1 @@"}' }))
    assert.equal((await read(diffed))[0].type, 'pr_read')
  })

  test("a failed connector call and another server's tool give nothing", async () => {
    assert.deepEqual(await read(item(connectorItem('github.merge_pull_request', {}, { isOk: false }))), [])
    const other = { ...connectorItem('merge_pull_request', {}), server: 'probe' }
    assert.deepEqual(await read(item(other)), [])
  })

  test("a connector's tool named with an underscore counts like one with a dot", async () => {
    const [dotted, underscored] = await Promise.all(['github.', 'github_'].map(prefix => read(item(connectorItem(`${prefix}merge_pull_request`, {})))))
    assert.equal(dotted.length, 1)
    assert.deepEqual(underscored, dotted)
  })

  test('a skill that Codex inserts or that the person mentions', async () => {
    const path = `${HOME}/.agents/skills/a/SKILL.md`
    const inserted = {
      timestamp: new Date(SENT_AT).toISOString(),
      ordinal: 9,
      type: 'response_item',
      payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: `<skill>\n<name>a</name>\n<path>${path}</path>\nbody\n</skill>` }] },
    }
    assert.deepEqual(await read(inserted), [{ type: 'skill_open', path, occurredAt: SENT_AT }])
    const mentioned = { type: 'UserMessage', id: 'u', content: [{ type: 'skill', name: 'a', path }] }
    assert.equal((await read(item(mentioned)))[0].path, path)
  })
})

describe("a GitHub connector's tools, by action", () => {
  const read = file => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')
  const sorted = lists => Object.fromEntries(lists.map(([action, names]) => [action, names.toSorted()]))
  const rules = read('config/dot_config/alloy/config.alloy.tmpl').matchAll(/\(list "(github\.[a-z.]+)" `([a-z_|]+)`\)/g)
  const alloy = sorted([...rules].map(([, action, names]) => [action, names.split('|')]))
  // the guide adds the one tool that Alloy reads by its method.
  const guide = read('docs/agent-usage-telemetry.md').replace(/,? and `issue_write` with the method `[a-z]+`/g, '')
  const rows = guide.matchAll(/^\| `(github\.(?:pr|issue)\.[a-z]+)` \| (`.+`) \|$/gm)

  test("the guide's table and Alloy's rules agree", () => {
    assert.equal(Object.keys(alloy).length, 8)
    assert.deepEqual(sorted([...rows].map(([, action, names]) => [action, names.match(/[a-z_]+/g)])), alloy)
  })

  test('Alloy names every tool that the rules count', () => {
    for (const [action, names] of Object.entries(core.CONNECTOR_WRITES)) {
      for (const name of names) assert.ok(alloy[action].includes(name), `${action}: ${name}`)
    }
  })

  test('the rules count every pull request tool of Alloy, but those that neither post, make ready nor merge', () => {
    const uncounted = Object.entries(alloy)
      .filter(([action]) => action.startsWith('github.pr.'))
      .flatMap(([action, names]) => names.filter(name => !core.CONNECTOR_WRITES[action]?.includes(name)))
    assert.deepEqual(uncounted.toSorted(), [
      'add_comment_to_pending_review',
      'add_reply_to_pull_request_comment',
      'convert_pull_request_to_draft',
      'enable_auto_merge',
      'label_pr',
      'remove_pull_request_reviewers',
      'reply_to_review_comment',
      'request_pull_request_reviewers',
      'update_pull_request_branch',
      'update_review_comment',
    ])
  })
})

describe('skill files', () => {
  const tree = new Set([
    `${REPO}/.git`,
    `${HOME}/.agents/skills/a/SKILL.md`,
    `${HOME}/.agents/skills/a/references/one.md`,
    `${HOME}/.agents/skills/a/note.txt`,
    `${HOME}/.agents/skills/not-a-skill/README.md`,
    `${HOME}/.codex/skills/.system/b/SKILL.md`,
    `${REPO}/.claude/skills/c/SKILL.md`,
    `${REPO}/.agents/skills/c/deep/er/two.md`,
    `${REPO}/.agents/skills/c/SKILL.md`,
    `${HOME}/.claude/plugins/cache/m/p/1.0.0/skills/d/SKILL.md`,
    '/opt/mine/.claude-plugin/plugin.json',
    '/opt/mine/skills/e/SKILL.md',
    '/opt/other/skills/f/SKILL.md',
    '/opt/other/.claude/skills/g/SKILL.md',
    `${REPO}/docs/SKILL.md`,
  ])
  const classify = path => core.classifySkillFile(path, { env, exists: async one => tree.has(one) })

  test('the body and the references of a skill', async () => {
    assert.deepEqual(await classify(`${HOME}/.agents/skills/a/SKILL.md`), {
      skillName: 'a',
      fileKind: 'body',
      fileName: 'SKILL.md',
      skillDir: `${HOME}/.agents/skills/a`,
    })
    const reference = await classify(`${HOME}/.agents/skills/a/references/one.md`)
    assert.equal(reference.skillName, 'a')
    assert.equal(reference.fileKind, 'reference')
    assert.equal(reference.fileName, 'one.md')
  })

  test('the known roots', async () => {
    for (const [path, name] of [
      [`${HOME}/.codex/skills/.system/b/SKILL.md`, 'b'],
      [`${REPO}/.claude/skills/c/SKILL.md`, 'c'],
      [`${REPO}/.agents/skills/c/deep/er/two.md`, 'c'],
      [`${HOME}/.claude/plugins/cache/m/p/1.0.0/skills/d/SKILL.md`, 'd'],
      ['/opt/mine/skills/e/SKILL.md', 'e'],
    ]) {
      assert.equal((await classify(path))?.skillName, name, path)
    }
  })

  test('what is no skill file', async () => {
    for (const path of [
      `${HOME}/.agents/skills/not-a-skill/README.md`,
      `${HOME}/.agents/skills/a/note.txt`,
      `${HOME}/.agents/skills/a/missing.md`,
      '/opt/other/skills/f/SKILL.md',
      '/opt/other/.claude/skills/g/SKILL.md',
      `${REPO}/docs/SKILL.md`,
      'SKILL.md',
    ]) {
      assert.equal(await classify(path), null, path)
    }
  })

  test('a shell reader opens the files that it names as operands', () => {
    const opened = script =>
      core.shellActions(script, { cwd: `${HOME}/.agents/skills/a`, env }).filter(a => a.op === 'open').map(a => a.path.replace(`${HOME}/.agents/skills/a/`, ''))
    assert.deepEqual(opened('cat SKILL.md references/one.md'), ['SKILL.md', 'references/one.md'])
    assert.deepEqual(opened("sed -n '1,120p' SKILL.md && head -n 5 references/one.md"), ['SKILL.md', 'references/one.md'])
    assert.deepEqual(opened('tail -c 100 SKILL.md | less'), ['SKILL.md'])
    assert.deepEqual(opened('bat -l md SKILL.md; treemd references/one.md -s "Read"'), ['SKILL.md', 'references/one.md'])
    assert.deepEqual(opened('grep -n SKILL.md README.md'), ['README.md'])
    assert.deepEqual(opened('rg -e Read SKILL.md'), ['SKILL.md'])
    assert.deepEqual(opened('cd references && cat one.md'), ['references/one.md'])
    assert.deepEqual(opened('cat $FILE *.md "$(ls)"'), [])
    assert.deepEqual(opened('ls SKILL.md; echo "cat SKILL.md"; wc -l SKILL.md'), [])
    assert.deepEqual(opened('[ -f x ] || cat SKILL.md'), [])
  })

  test('PowerShell readers, with Windows paths', () => {
    const windowsEnv = core.environment({ home: 'C:\\Users\\u', isWindows: true })
    const opened = script =>
      core.shellActions(script, { shell: 'powershell', cwd: 'C:\\Users\\u\\code', env: windowsEnv }).map(a => a.path)
    assert.deepEqual(opened('Get-Content -Raw -Path $HOME\\.agents\\skills\\a\\SKILL.md'), ['C:/Users/u/.agents/skills/a/SKILL.md'])
    assert.deepEqual(opened('gc ~\\s\\SKILL.md -TotalCount 5; type one.md, two.md'), ['C:/Users/u/s/SKILL.md', 'C:/Users/u/code/one.md', 'C:/Users/u/code/two.md'])
  })

  test('a file read in parts and two threads count as the rules say', () => {
    const file = `${HOME}/.agents/skills/a/SKILL.md`
    const key = (thread, compactions = 0) => core.skillKey({ session: 's', thread, file, compactions })
    assert.equal(key('t1'), key('t1'))
    assert.notEqual(key('t1'), key('t2'))
    assert.notEqual(key('t1'), key('t1', 1))
    assert.match(key('t1'), /^skill:[0-9a-f]{16}$/)
    assert.ok(!key('t1').includes('home'))
  })

  test('the reference totals of a skill', async () => {
    const folders = {
      '/s': [
        { name: 'SKILL.md', kind: 'file', size: 100 },
        { name: 'one.md', kind: 'file', size: 10 },
        { name: 'run.sh', kind: 'file', size: 7 },
        { name: 'references', kind: 'dir', size: 0 },
        { name: 'nested', kind: 'dir', size: 0 },
      ],
      '/s/references': [{ name: 'two.MD', kind: 'file', size: 20 }],
      '/s/nested': [
        { name: 'SKILL.md', kind: 'file', size: 1 },
        { name: 'three.md', kind: 'file', size: 1 },
      ],
    }
    assert.deepEqual(await core.referenceTotals('/s', { list: async dir => folders[dir] }), { reference_count: 2, reference_bytes: 30 })
  })
})

describe('asking GitHub and sending', () => {
  test('the pull request that is asked about', async () => {
    const of = async (command, output = '') =>
      (await core.shellEvents(command, { cwd: REPO, env, exists, output }))[0].pr
    assert.deepEqual(await of('gh pr ready 7'), { target: '7', dir: REPO })
    assert.deepEqual(await of('gh pr ready', '✓ Pull request o/r#7 is marked as "ready for review"'), { target: '7', repo: 'o/r' })
    assert.deepEqual(await of('gh pr create -t t -b b', 'https://github.com/o/r/pull/7\n'), { target: 'https://github.com/o/r/pull/7' })
    assert.deepEqual(core.pullViewArgs({ target: '7', repo: 'o/r' }), ['pr', 'view', '7', '--repo', 'o/r', '--json', 'state,mergedAt'])
    assert.deepEqual(core.pullViewArgs({ target: '--web' }), ['pr', 'view', '--json', 'state,mergedAt'])
  })

  describe('a command that the script goes on from', () => {
    const URL = 'https://github.com/o/r/pull/7\n'
    const READY = '✓ Pull request o/r#7 is marked as "ready for review"\n'
    const COMMIT = '[topic 1a2b3c4] m\n 1 file changed, 1 insertion(+)\n'
    const types = async (command, output = '', shell = 'posix') =>
      (await core.shellEvents(command, { shell, cwd: REPO, env, exists, output })).map(event => event.type)

    for (const [command, output, type] of [
      ['gh pr create --fill; echo done', URL, 'pr_create'],
      ['gh pr create --fill\necho done', URL, 'pr_create'],
      ['gh pr create --fill 2>&1 | tail -1', URL, 'pr_create'],
      ['url=$(gh pr create --fill); echo "$url"', URL, 'pr_create'],
      ['gh pr ready 7; echo done', READY, 'pr_ready'],
      ['git commit -m m 2>&1 | tail -3', COMMIT, 'change'],
    ]) {
      test(`counts with its output: ${command.split('\n').join(' / ')}`, async () => {
        assert.deepEqual(await types(command, output), [type])
        assert.deepEqual(await types(command, 'done\n'), [])
      })
    }

    test('a merge, which prints nothing, counts only where its success is the script\'s', async () => {
      for (const command of ['gh pr merge 7; echo done', 'gh pr merge 7 | cat', 'gh pr merge 7\ngit status', 'gh pr merge 7 && true; echo done']) {
        assert.deepEqual(await types(command, 'done\n'), [], command)
      }
      for (const command of ['gh pr merge 7', 'cd src && gh pr merge 7 --squash && git status', 'gh pr merge 7;\n', '{ gh pr merge 7; }']) {
        assert.deepEqual(await types(command), ['pr_merge'], command)
      }
    })

    test('a commit or a review that needs no output', async () => {
      assert.deepEqual(await types('git commit -m m; git push'), ['change'])
      assert.deepEqual(await types('git log --oneline | git commit -F -'), ['change'])
      assert.deepEqual(await types('gh pr diff 7 | head'), ['pr_read'])
    })

    test('in PowerShell too', async () => {
      assert.deepEqual(await types('gh pr merge 7; Write-Output done', '', 'powershell'), [])
    })
  })

  test('a pull request created into a variable', async () => {
    const events = await core.shellEvents('url=$(gh pr create --draft --fill)', { cwd: REPO, env, exists, output: '' })
    assert.deepEqual(events, [{ type: 'pr_create', isDraft: true, pr: { dir: REPO } }])
  })

  test("where mise's gh may be", () => {
    assert.equal(core.ghInstall({ home: '/h', isWindows: false }), '/h/.local/share/mise/installs/gh/latest')
    assert.equal(core.ghInstall({ home: 'C:/u', isWindows: true }, 'C:/data'), 'C:/data/mise/installs/gh/latest')
    assert.equal(core.ghInstall({ home: 'C:/u', isWindows: true }), 'C:/u/AppData/Local/mise/installs/gh/latest')
    assert.deepEqual(core.ghCandidates('/i', ['gh_1'], { searchPath: '/usr/bin', workFolders: ['/r'], isWindows: false }), ['/i/bin/gh', '/i/gh_1/bin/gh', '/usr/bin/gh'])
    assert.deepEqual(core.ghCandidates('/i', [], { searchPath: 'C:\\gh', workFolders: ['C:/r'], isWindows: true }), ['/i/bin/gh.exe', 'C:\\gh/gh.exe'])
  })

  const onPath = (searchPath, workFolders, isWindows = false) => core.pathCandidates('git', { searchPath, workFolders, isWindows })

  test('a program is looked for in absolute folders outside the working folder', () => {
    const searchPath = ['', '.', 'bin', './bin', '/r', '/r/', '/r/bin', '/r/x/../bin', '/x/../r/bin', '/rest', '/usr/bin/', ''].join(':')
    assert.deepEqual(onPath(searchPath, ['/r', undefined]), ['/rest/git', '/usr/bin/git'])
    assert.deepEqual(onPath(undefined, ['/r']), [])
  })

  test('on Windows too, by drive letter or share, whatever the case', () => {
    const searchPath = ['', '.', 'tools', '\\tools', 'C:tools', '%TOOLS%', 'c:\\repo', 'C:\\Repo\\bin', '"C:\\Program Files\\Git\\cmd\\"', '\\\\server\\share\\bin'].join(';')
    assert.deepEqual(onPath(searchPath, ['C:\\Repo'], true), ['C:\\Program Files\\Git\\cmd/git.exe', '\\\\server\\share\\bin/git.exe'])
  })

  test("git is still found on launchd's PATH and a login shell's", () => {
    const launchd = '/usr/bin:/bin:/usr/sbin:/sbin'
    assert.equal(onPath(launchd, ['/'])[0], '/usr/bin/git')
    assert.equal(onPath(`/h/.local/share/mise/shims:/opt/homebrew/bin:${launchd}`, ['/h/code/repo']).includes('/usr/bin/git'), true)
  })

  test('a root as the working folder holds only itself', () => {
    assert.deepEqual(onPath('/:/usr/bin', ['/']), ['/usr/bin/git'])
    assert.deepEqual(onPath('C:\\;C:\\Git', ['C:\\'], true), ['C:\\Git/git.exe'])
  })

  test('merged before the message', () => {
    const answer = (state, mergedAt) => JSON.stringify({ state, mergedAt })
    assert.equal(core.isMergedBefore(answer('MERGED', '2026-01-02T03:04:00Z'), SENT_AT), true)
    assert.equal(core.isMergedBefore(answer('MERGED', '2026-01-02T03:05:00Z'), SENT_AT), false)
    assert.equal(core.isMergedBefore(answer('OPEN', null), SENT_AT), false)
    assert.equal(core.isMergedBefore('not found', SENT_AT), null)
    assert.equal(core.isMergedBefore('', SENT_AT), null)
  })

  test('a repository name, and none for a local path', () => {
    for (const [url, name] of [
      ['https://example.invalid/o/DotFiles.git', 'dotfiles'],
      ['git@example.invalid:o/Tools.git/', 'tools'],
      ['ssh://git@example.invalid:22/o/app.js', 'app.js'],
      ['/Users/u/repo.git', ''],
      ['../repo', ''],
      ['file:///u/repo.git', ''],
      ['C:/u/repo', ''],
      ['https://host.example.invalid', ''],
      ['https://host.example.invalid:8443//', ''],
      ['', ''],
    ]) {
      assert.equal(core.repositoryName(url), name, url)
    }
  })

  test('a record as Alloy takes it', () => {
    const body = core.logRequest('agent_usage.skill_file', { agent: 'claude-code', file_bytes: 12, repository: '', reference_count: 0 }, 1000.5)
    const record = body.resourceLogs[0].scopeLogs[0].logRecords[0]
    assert.equal(record.timeUnixNano, '1000000000')
    assert.deepEqual(record.attributes, [
      { key: 'event.name', value: { stringValue: 'agent_usage.skill_file' } },
      { key: 'agent', value: { stringValue: 'claude-code' } },
      { key: 'file_bytes', value: { intValue: '12' } },
      { key: 'reference_count', value: { intValue: '0' } },
    ])
    assert.equal(body.resourceLogs[0].resource.attributes[0].value.stringValue, 'agent-usage-sender')
  })

  test('records of one millisecond are stamped a nanosecond apart', () => {
    const records = [1000, 1000.5, 2000, 1000].map(loggedAt => ({ event: 'agent_usage.task', fields: {}, loggedAt }))
    const { logRecords } = core.batchLogRequest(records).resourceLogs[0].scopeLogs[0]
    assert.deepEqual(logRecords.map(record => record.timeUnixNano), ['1000000000', '1000000001', '2000000000', '1000000002'])
    assert.equal(core.stampedAtMs(logRecords[2]), 2000)
  })

  test('records go to loopback only', () => {
    assert.equal(core.logsUrl(undefined), 'http://127.0.0.1:43180/v1/logs')
    assert.equal(core.logsUrl('4000'), 'http://127.0.0.1:4000/v1/logs')
    assert.equal(core.logsUrl('evil.invalid/x'), 'http://127.0.0.1:43180/v1/logs')
  })
})
