// the issue job's six-hour pass, with invented data only. run:
//   node --test tests/agent-usage/*.test.mjs

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { after, describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { assessment, commentKind, firstRating, partOfLinks, workPass } from '../../config/dot_config/alloy/agent-usage-work.mjs'
import { at, closes, comment, commit, github, issue, OWNER, pull, rated, rerated, resession, review, SAYS, session } from './fixtures/work-github.mjs'

process.env.TZ = 'UTC'

const PASS_AT = Date.parse(at(30))
// the job's own pattern is checked where the job runs.
const MEASURED = /@(?:axmb|axpc)$/

async function run(repositories, { versions, ...options } = {}) {
  const fake = github(repositories, options)
  const { items, pass } = await workPass({ gql: fake.gql, owner: OWNER, passAt: PASS_AT, measured: MEASURED, versions })
  const fields = (name) => items.filter((item) => item.event === name).map((item) => item.fields)
  const issues = fields('agent_usage.work_issue')
  return {
    items,
    pass: pass.fields,
    issues,
    excluded: fields('agent_usage.work_excluded'),
    calls: fake.calls,
    asked: fake.asked,
    issue: (number, repository = 'app') => issues.find((record) => record.task_number === number && record.task_repository === repository),
  }
}

// one rated issue that nothing links, so that a repository is in scope from day 2.
const anchor = issue(1, { closed: 3, events: [rated('Low', 2)] })

const app = (issues, pulls = [], options) => run({ app: { issues: [anchor, ...issues], pulls } }, options)

// one completed issue with one merged pull request.
async function single(extra, options) {
  const found = await app([issue(2, { closed: 20, events: [rated('High', 2)] })], [pull(3, { body: 'Part of #2', ...extra })], options)
  return found.issue(2)
}

describe('scope and ratings', () => {
  test('an issue counts once, under its first Complexity, after edits and new sessions (#97)', async () => {
    const edited = issue(97, {
      closed: 20,
      complexity: 'High',
      events: [rerated('Moderate', 8), session(4), rated('Moderate', 2), session(9)],
    })
    const first = await app([edited])
    const found = first.issues.filter((record) => record.task_number === 97)
    assert.equal(found.length, 1)
    assert.equal(found[0].complexity_first, 'Moderate')
    assert.equal(found[0].complexity, 'High')
    assert.equal(found[0].rated_at, Date.parse(at(2)))
    assert.equal(found[0].session_at, Date.parse(at(4)))
    assert.deepEqual((await app([edited])).items, first.items)
  })

  test('each session that an issue has had counts once, and those without usage apart', async () => {
    const events = [
      session(2, 'claude-code:never-one@axmb'),
      resession('claude-code:never-one@axmb', 'codex:never-two@pbmb', 3),
      resession('codex:never-two@pbmb', 'codex:never-three@axpc', 4),
      // a value that was there before any event added it.
      resession('never a session', 'claude-code:never-one@axmb', 5),
    ]
    const found = await app([issue(2, { closed: 20, events, sessionNow: true }), issue(3, {}), issue(4, { sessionNow: true })])
    const counts = (number) => [found.issue(number).session_count, found.issue(number).unmeasured_sessions]
    assert.deepEqual(counts(2), [5, 2])
    assert.deepEqual(counts(3), [0, 0])
    assert.deepEqual(counts(4), [1, 0])
    assert.doesNotMatch(JSON.stringify(found.items), /never/)
  })

  test('a value that no event added has been there since the issue was made', () => {
    const made = { createdAt: at(4), issueFieldValues: { nodes: [{ option: 'Low', field: { name: 'Complexity' } }] }, timelineItems: { nodes: [] } }
    assert.deepEqual(firstRating(made), { value: 'Low', at: Date.parse(at(4)) })
    const changed = { ...made, timelineItems: { nodes: [rerated('High', 9)] } }
    assert.deepEqual(firstRating(changed), { value: 'High', at: Date.parse(at(4)) })
  })

  test('only issues completed since the first rating, without Epics, and open ones', async () => {
    const found = await app([
      issue(2, { created: 1, closed: 1 }),
      issue(3, { closed: 5 }),
      issue(4, { closed: 5, reason: 'NOT_PLANNED' }),
      issue(5, { closed: 5, type: 'Epic', events: [rated('High', 1)] }),
      issue(6, {}),
      issue(7, { sessionNow: true }),
      issue(8, { type: 'Epic' }),
    ])
    assert.deepEqual(found.issues.map((record) => record.task_number).sort(), [1, 3, 6, 7])
    assert.equal(found.issue(3).issue_state, 'completed')
    assert.equal(found.issue(3).complexity_first, undefined)
    assert.equal(found.issue(3).rated_at, undefined)
    assert.equal(found.issue(3).completion_month, '2026-01')
    assert.equal(found.issue(6).issue_state, 'open')
    assert.equal(found.issue(6).started, 0)
    assert.equal(found.issue(6).completed_at, undefined)
    assert.equal(found.issue(7).started, 1)
    assert.deepEqual(found.pass, { pass_at: PASS_AT, issue_records: 4, excluded_records: 0 })
  })

  test("an Epic's rating does not bring a repository into scope, and an unrated one is not read", async () => {
    const found = await run({
      epics: { issues: [issue(1, { closed: 5, type: 'Epic', events: [rated('High', 1)] })], pulls: [pull(2)] },
      plain: { issues: [issue(1, { closed: 5 })], pulls: [pull(2)] },
    })
    assert.deepEqual(found.items, [])
    assert.ok(!found.calls.includes('Pulls'))
  })

  test("the completion month is that of this machine's time zone", async (context) => {
    context.after(() => (process.env.TZ = 'UTC'))
    process.env.TZ = 'Asia/Tokyo'
    const found = await app([issue(2, { closed: 31 })])
    // the fixture's day 31 at midnight UTC is already 31 January in Tokyo.
    assert.equal(found.issue(2).completion_month, '2026-01')
    process.env.TZ = 'America/Los_Angeles'
    assert.equal((await app([issue(2, { closed: 32 })])).issue(2).completion_month, '2026-01')
    assert.equal((await app([issue(2, { closed: 33 })])).issue(2).completion_month, '2026-02')
  })

  test('an option that was renamed counts under its new name', () => {
    const read = (...events) => firstRating({ createdAt: at(1), issueFieldValues: { nodes: [] }, timelineItems: { nodes: events } })
    assert.deepEqual(read(rated('Medium', 3)), { value: 'Moderate', at: Date.parse(at(3)) })
    assert.deepEqual(read(rerated('Medium', 3)), { value: 'Moderate', at: Date.parse(at(1)) })
    assert.deepEqual(read(rated('Medium', 3), rerated('Medium', 4)), { value: 'Moderate', at: Date.parse(at(3)) })
    for (const value of ['Low', 'Moderate', 'High', 'Ultra', 'constructor']) assert.equal(read(rated(value, 3)).value, value)
  })

  test('a link to an Epic in an unrated repository is ignored, and one to an issue there is not', async () => {
    const other = { issues: [issue(3, { closed: 5, type: 'Epic' }), issue(4, {})] }
    const linked = (number) => pull(9, { body: `Part of #2\nPart of o/planning#${number}` })
    const found = async (number) => run({ app: { issues: [anchor, issue(2, { closed: 20 })], pulls: [linked(number)] }, planning: other })
    const epic = await found(3)
    assert.equal(epic.issue(2).pull_numbers, '9')
    assert.deepEqual(epic.excluded, [])
    assert.equal(epic.issue(4, 'planning'), undefined)
    assert.equal((await found(4)).excluded[0].issue_numbers, '2,planning#4')
  })

  test('the three-tier rules begin when dotfiles#199 merges', async () => {
    const issues = [
      issue(2, { closed: 20, events: [rated('Ultra', 9), rerated('Ultra', 11)] }),
      issue(3, { closed: 20, events: [rated('High', 10)] }),
      issue(4, { closed: 20, events: [rated('Moderate', 11)] }),
      issue(5, { created: 9, closed: 20 }),
      issue(6, { created: 10, closed: 20 }),
    ]
    const versionsAt = async (mergedAt) => {
      const found = await app(issues, [], { merged: { 'dotfiles#199': mergedAt } })
      return issues.map(({ number }) => found.issue(number).rule_version)
    }
    assert.deepEqual(await versionsAt(null), [1, 1, 1, 1, 1])
    assert.deepEqual(await versionsAt(at(10)), [1, 2, 2, 1, 2])
  })

  test('the rule version is that of the first rating, or of the creation when unrated', async () => {
    const versions = [{ version: 1 }, { version: 2, repository: 'app', pull: 40 }]
    const merged = { 'app#40': at(10) }
    const issues = [
      issue(2, { closed: 20, events: [rated('High', 9), rerated('High', 12)] }),
      issue(3, { closed: 20, events: [rated('High', 10)] }),
      issue(4, { created: 9, closed: 20 }),
      issue(5, { created: 11, closed: 20 }),
    ]
    const found = await app(issues, [], { versions, merged })
    assert.deepEqual([2, 3, 4, 5].map((number) => found.issue(number).rule_version), [1, 2, 1, 2])
    // before its pull request merges, a version has not started.
    const unmerged = await app(issues, [], { versions })
    assert.deepEqual([2, 3, 4, 5].map((number) => unmerged.issue(number).rule_version), [1, 1, 1, 1])
  })
})

describe('linking', () => {
  test('"Part of" and a closing keyword both link, and shared commits count once (#119)', async () => {
    const found = await app(
      [issue(119, { closed: 20, events: [rated('High', 2)] })],
      [
        pull(127, { merged: 8, body: 'Part of #119', commits: [commit('a', 4), commit('b', 5), commit('m', 6, { parents: 2 })] }),
        pull(137, { merged: 12, closing: [closes('app', 119)], commits: [commit('b', 5), commit('c', 11)] }),
      ],
    )
    const record = found.issue(119)
    assert.equal(record.merged_pulls, 2)
    assert.equal(record.pull_numbers, '127,137')
    assert.equal(record.commits, 3)
    assert.equal(record.elapsed_ms, Date.parse(at(12)) - Date.parse(at(4)))
    assert.equal(record.started, 1)
  })

  test('only the first issue on a "Part of" line counts (#153)', async () => {
    const part = 'Part of #153, which is part of #151.'
    const found = await app(
      [issue(151, {}), issue(153, { closed: 20, events: [rated('High', 2)] })],
      [
        pull(157, { closing: [closes('app', 153)], body: `Some text\n${part}` }),
        pull(164, { body: part }),
        pull(177, { body: part }),
        pull(180, { body: part }),
      ],
    )
    assert.equal(found.issue(153).pull_numbers, '157,164,177,180')
    assert.equal(found.issue(151).merged_pulls, undefined)
    assert.equal(found.issue(151).shared_pulls, 0)
    assert.deepEqual(found.excluded, [])
  })

  test('quoted text, code, comments and the middle of a line do not link', () => {
    const body = [
      'This is part of #1.',
      '- Part of #2',
      '> Part of #3',
      'Part of #4, a lazy line of the quote.',
      '',
      '```',
      'Part of #5',
      '```',
      '<!--',
      'Part of #6',
      '-->',
      '    Part of #7',
      'Part of #8',
      'part of o/tools#9',
    ].join('\n')
    assert.deepEqual(partOfLinks(body, OWNER, 'app'), [
      { owner: 'o', repository: 'app', number: 8 },
      { owner: 'o', repository: 'tools', number: 9 },
    ])
  })

  test('a link reaches another rated repository, and one to an unread one is still a link', async () => {
    const found = await run({
      app: { issues: [anchor, issue(5, { closed: 20 })] },
      tools: {
        issues: [anchor],
        pulls: [pull(8, { body: 'Part of O/App#5' }), pull(9, { body: 'Part of o/elsewhere#3' }), pull(10, { body: 'Part of other/app#5' })],
      },
    })
    assert.equal(found.issue(5).pull_numbers, 'tools#8')
    assert.equal(found.issue(5).merged_pulls, 1)
    assert.deepEqual(found.excluded, [])
  })

  test('a shared or unlinked pull request is listed and counts nowhere, until it is linked', async () => {
    const issues = [issue(2, { closed: 20 }), issue(3, { closed: 20 }), issue(4, { closed: 20, type: 'Epic' })]
    const pulls = (unlinked) => [
      pull(5, { body: 'Part of #2', closing: [closes('app', 3)] }),
      pull(6, { body: unlinked }),
      pull(7, { body: 'Part of #4' }),
      pull(8, { body: 'Part of #999' }),
      pull(9, { body: '', merged: 1 }),
      pull(10, { state: 'CLOSED', body: '' }),
      pull(11, { state: 'CLOSED', body: 'Part of #2' }),
    ]
    const found = await app(issues, pulls(''))
    assert.deepEqual(
      found.excluded.map((record) => [record.pull_number, record.exclusion_reason]),
      [[5, 'shared'], [6, 'unlinked'], [7, 'unlinked'], [8, 'unlinked']],
    )
    assert.equal(found.excluded[0].merged_at, Date.parse(at(10)))
    for (const number of [2, 3]) {
      assert.equal(found.issue(number).shared_pulls, 1)
      assert.equal(found.issue(number).merged_pulls, undefined)
      assert.equal(found.issue(number).commits, undefined)
      assert.equal(found.issue(number).pr_rounds, undefined)
      // it did start, with a pull request that counts for neither issue.
      assert.equal(found.issue(number).started, 1)
    }
    assert.equal(found.issue(2).unmerged_pulls, 1)
    assert.equal(found.issue(3).unmerged_pulls, 0)

    assert.deepEqual(found.excluded.map((record) => record.issue_numbers), ['2,3', undefined, undefined, undefined])

    const linked = await app(issues, pulls('Part of #3'))
    assert.ok(!linked.excluded.some((record) => record.pull_number === 6))
    assert.equal(linked.issue(3).merged_pulls, 1)
  })

  test("a shared pull request names the issues of this account that it links", async () => {
    const other = { number: 4, repository: { name: 'elsewhere', owner: { login: 'never' } } }
    const found = await run({
      app: { issues: [anchor, issue(2, {})], pulls: [pull(9, { closing: [closes('tools', 5), closes('app', 2), other] })] },
      tools: { issues: [issue(5, { events: [rated('Low', 2)] })] },
    })
    assert.equal(found.excluded[0].issue_numbers, '2,tools#5')
  })

  test('every shared pull request that a recorded issue lost can be traced to the excluded list', async () => {
    const shared = (number, issues, merged) => pull(number, { merged, closing: issues.map((issue) => closes('app', issue)) })
    const found = await app(
      [issue(2, { closed: 20 }), issue(3, {}), issue(4, { closed: 1 }), issue(5, { closed: 1 }), issue(6, {})],
      [
        // merged before the first rating, on day 2.
        shared(10, [2, 3], 1),
        shared(11, [4, 5], 1),
        shared(12, [6, 4], 1),
        shared(13, [4, 5], 8),
        shared(14, [2, 6], 8),
        pull(15, { merged: 1, body: '' }),
      ],
    )
    assert.deepEqual(found.excluded.map((record) => record.pull_number), [10, 12, 13, 14])
    for (const record of found.issues) {
      const named = found.excluded.filter((item) => item.issue_numbers?.split(',').includes(String(record.task_number)))
      assert.equal(record.shared_pulls, named.length, `issue ${record.task_number}`)
    }
    assert.equal(found.issue(2).shared_pulls, 2)
  })

  test('only the pull requests that a record counts are read in detail', async () => {
    const issues = [issue(2, { closed: 20 }), issue(3, {}), issue(4, { closed: 1 }), issue(5, { closed: 20, reason: 'NOT_PLANNED' })]
    const reviewed = (number, body, more) => pull(number, { body, reviews: [review('claude', SAYS.claudeTally(1, 0), 5)], ...more })
    const found = await app(issues, [
      reviewed(12, 'Part of #2'),
      reviewed(13, 'Part of #3'),
      reviewed(14, 'Part of #4'),
      reviewed(15, 'Part of #5'),
      reviewed(16, ''),
      reviewed(17, 'Part of #2', { state: 'CLOSED' }),
    ])
    const ids = found.asked.filter((call) => call.name === 'Details').flatMap((call) => call.ids)
    assert.deepEqual(ids, ['app/pull/12'])
    assert.equal(found.issue(2).pr_rounds, 1)
    // an open issue says that it has one, and nothing that needs its detail.
    const open = found.issue(3)
    assert.deepEqual([open.started, open.merged_pulls, open.pull_numbers], [1, 1, '13'])
    for (const name of ['commits', 'elapsed_ms', 'pr_rounds', 'max_pull_rounds', 'inline_comments']) assert.equal(open[name], undefined, name)
    assert.deepEqual(found.excluded.map((record) => record.pull_number), [16])
  })

  test('elapsed time does not start at a merge commit', async () => {
    const record = await single({ merged: 12, commits: [commit('m', 2, { parents: 2 }), commit('a', 4)] })
    assert.equal(record.elapsed_ms, Date.parse(at(12)) - Date.parse(at(4)))
    assert.equal(record.commits, 1)
  })
})

describe('review rounds', () => {
  test('seven rounds from fifteen review records (#136)', async () => {
    const reviews = []
    for (let round = 1; round <= 7; round++) reviews.push(review('axross', SAYS.claudeTally(round < 7 ? 1 : 0, 0), 5, { hour: round * 2 }))
    for (let reply = 1; reply <= 8; reply++) reviews.push(review('axross', '', 5, { hour: reply * 2 + 1, inline: 1 }))
    const record = await single({ reviews })
    assert.equal(record.pr_rounds, 7)
    // a reply is no inline finding, and no comment asked for a review.
    assert.equal(record.inline_comments, 0)
    assert.equal(record.review_requests, undefined)
    assert.equal(record.first_round_required, 1)
    assert.equal(record.last_round_required, 0)
  })

  test('one round and no formal review (#125)', async () => {
    const record = await single({
      comments: [comment('axross', SAYS.request, 5), comment('claude', SAYS.claudeClean, 5, 1)],
    })
    assert.equal(record.pr_rounds, 1)
    assert.equal(record.review_requests, 1)
    assert.equal(record.first_round_required, 0)
    assert.equal(record.last_round_required, 0)
  })

  test("a Codex result comment is a round, and its summary and a notice that none ran are not", async () => {
    const codex = 'chatgpt-codex-connector'
    const record = await single({
      comments: [
        comment(codex, SAYS.codexSummary, 5),
        comment(codex, SAYS.codexClean, 5, 1),
        comment(codex, SAYS.codexLimit, 5, 2),
        comment('claude', SAYS.notRun, 5, 3),
        comment('claude', SAYS.skipped, 5, 4),
        comment('claude', 'Thanks, all of it is fixed. never', 5, 5),
        comment('axross', 'Round 2 came back clean: 0 important, 0 nits. never', 5, 6),
      ],
    })
    assert.equal(record.pr_rounds, 1)
    assert.equal(record.failed_reviews, 3)
    assert.equal(record.unrecognized_comments, 1)
    assert.equal(record.first_round_required, 0)
    assert.equal(record.review_requests, undefined)
  })

  test('a non-qualifying round counts, is marked, and has no record of findings', async () => {
    const record = await single({
      comments: [comment('claude', SAYS.partial, 5)],
      reviews: [review('claude', SAYS.claudeTally(2, 1), 6, { inline: 3 }), review('claude', '', 6, { inline: 1 })],
    })
    assert.equal(record.pr_rounds, 2)
    assert.equal(record.unqualified_rounds, 1)
    assert.equal(record.inline_comments, 4)
    assert.equal(record.first_round_required, undefined)
    assert.equal(record.last_round_required, 2)
  })

  test('inline findings with no number have no record', async () => {
    const record = await single({ reviews: [review('chatgpt-codex-connector', SAYS.codexReview, 5, { inline: 2 })] })
    assert.equal(record.pr_rounds, 1)
    assert.equal(record.inline_comments, 2)
    assert.equal(record.first_round_required, undefined)
    assert.equal(record.last_round_required, undefined)
    assert.deepEqual(assessment(SAYS.claudeClean, 1), {})
  })

  test('first and last rounds add up over pull requests, and one unknown makes the sum unknown', async () => {
    const issues = [issue(2, { closed: 20 })]
    const link = (number, reviews) => pull(number, { body: 'Part of #2', comments: [comment('axross', SAYS.request, 4)], reviews })
    const first = link(3, [review('claude', SAYS.claudeTally(1, 2), 5), review('claude', SAYS.claudeTally(0, 1), 6)])
    const known = await app(issues, [first, link(4, [review('claude', SAYS.claudeTally(2, 0), 5)]), link(5, [])])
    assert.equal(known.issue(2).pr_rounds, 3)
    assert.equal(known.issue(2).max_pull_rounds, 2)
    assert.equal(known.issue(2).first_round_required, 3)
    assert.equal(known.issue(2).last_round_required, 2)
    assert.equal(known.issue(2).review_requests, 3)

    const unknown = await app(issues, [first, link(4, [review('claude', 'Prose with no number. never', 5)])])
    assert.equal(unknown.issue(2).pr_rounds, 3)
    assert.equal(unknown.issue(2).first_round_required, undefined)
    assert.equal(unknown.issue(2).last_round_required, undefined)
  })

  test('a pull request without a review has zero rounds and no record of findings', async () => {
    const record = await single({})
    assert.equal(record.pr_rounds, 0)
    assert.equal(record.review_requests, 0)
    assert.equal(record.first_round_required, undefined)
    assert.equal(record.last_round_required, undefined)
  })

  test('a review that opens with no finding at all is clean', () => {
    const read = (text, inline) => assessment(`## Code review\n\n${text}`, inline)
    for (const text of ['0 findings. Checked for bugs. never', '0 findings. Round 2, reviewed head abc1234.', 'Round 3: 0 issues.']) {
      assert.deepEqual(read(text), { required: 0, reported: 0 }, text)
      assert.deepEqual(read(text, 1), {}, text)
    }
    for (const text of [
      '0 new issues this round; 1 important item carried forward, already tracked.',
      '0 findings this round; the last one is carried over.',
      '0 issues. 2 important ones remain from before.',
      'The earlier ones are fixed, and the linter reports 0 issues.',
      '10 findings, listed inline.',
    ]) {
      assert.deepEqual(read(text), {}, text)
    }
  })

  test('each mark of a partial review', () => {
    for (const mark of [
      'Review incomplete for one file.',
      'Status (incomplete).',
      'Coverage is partial.',
      'This is not a complete assessment.',
      'No findings were confirmed.',
      'This does not count as a round.',
    ]) {
      assert.deepEqual(assessment(`## Code review\n\n${mark} 0 important, 0 nits.`), { unqualified: true }, mark)
    }
  })

  test('a review that says it is incomplete is partial wherever it says so', () => {
    const late = (text) => `## Code review\n\nNo findings were posted. 0 important, 0 nits.\n\n${'Checked the loader. '.repeat(25)}\n\n${text}`
    for (const statement of [
      'A later round should read the rest before this is treated as reviewed.',
      'Because of this, treat this round as incomplete for those files.',
      'Some commands were refused. The review is partial.',
      'This round is **incomplete**.',
      'This pass does not count.',
      'So this is not a complete assessment.',
    ]) {
      assert.deepEqual(assessment(late(statement)), { unqualified: true }, statement)
    }
    for (const other of [
      'Coverage gap: I did not read the specs in full.',
      'Not checked: the workflows.',
      'Unchecked, so this is a limit of the review and not a clean result for these files: the tests.',
      'This is not a complete assessment of the rebuild.',
      'Round 1 said that the review is partial.',
      'The rules say that incomplete coverage blocks convergence.',
      '> This round is incomplete.',
      '> Earlier:\nthis round is incomplete.',
      'The message says "this round is incomplete" and nothing else.',
      'It prints `treat this round as incomplete` on failure.',
      '```\nthis review is partial\n```',
      '<!-- this round is incomplete -->',
    ]) {
      assert.deepEqual(assessment(late(other)), { required: 0, reported: 0 }, other)
    }
  })

  test('a clean outcome that holds only for what was read is partial', () => {
    const read = (text) => assessment(`## Code review\n\n${text}`)
    for (const text of [
      'No findings on the parts I checked. This is not full coverage of the diff.',
      'No issues found in the checks I could complete. Scope of this pass: the plan.',
      'No issues found in the material I read. never',
      'No issues found in the changed loader and wiring I read (the login item).',
      'No findings in what I could check.',
      '0 important, 0 nits. This is not full coverage.',
      '2 important, 1 nit. Coverage limitation: this is a partial first round.',
    ]) {
      assert.deepEqual(read(text), { unqualified: true }, text)
    }
    const late = `0 important, 0 nits.\n\n${'Checked the loader. '.repeat(25)}\n\n`
    for (const text of ['This is a partial second pass.', 'This is not full coverage of the diff.']) {
      assert.deepEqual(read(late + text), { unqualified: true }, text)
    }
    // the whole diff is all that there is to read, and a list of what was not
    // checked takes nothing from the outcome.
    for (const text of [
      'No issues found. Not checked: the parts I could not run.',
      'No issues found in the diff I read. Coverage gap: the tests were not run.',
      'No issues found in the whole change that I reviewed.',
      'No issues found in the changed code that I could substantiate.',
      `${late}The loader has no partial coverage of errors, which is not full coverage in my view.`,
    ]) {
      assert.equal(read(text).required, 0, text)
    }
  })

  test('only the opening of a review is read for its outcome', () => {
    const after = (text) => `## Code review\n\n${'Checked the loader. '.repeat(25)}\n\n${text}`
    assert.deepEqual(assessment(after('No findings.')), {})
    assert.deepEqual(assessment(after('Coverage is partial.\n\n1 important, 0 nits')), { required: 1, reported: 1 })
    assert.equal(commentKind('claude', after('The last one had 1 important, 0 nits.').replace('## Code review', 'Note.')), 'unrecognized')
    assert.equal(commentKind('claude', after('A draft was skipped: no review performed.')), 'round')
    // further down, lines of their own that disagree give no number.
    assert.deepEqual(assessment(after('1 important, 0 nits\n\n0 important, 0 nits')), {})
    assert.deepEqual(assessment(after('1 important, 0 nits\n\n1 important, 2 nits')), { required: 1, reported: undefined })
    assert.deepEqual(assessment(after('1 important, 2 nits\n\n1 important, 2 nits')), { required: 1, reported: 3 })
  })

  test('the last round reports its important findings and nits together, or nothing', async () => {
    for (const [text, reported] of [
      ['**2 important, 3 nits**', 5],
      ['1 nit, 0 important', 1],
      ['**Important: 1 · Nit: 4**', 5],
      ['No new important findings.\n\nTally: no important, 2 nits.', 2],
      ['No issues found.', 0],
      ['1 important finding.', undefined],
      ['Coverage is partial. 0 important, 1 nit.', undefined],
    ]) {
      const record = await single({ comments: [comment('claude', `## Code review\n\n${text}`, 5)] })
      assert.equal(record.last_round_reported, reported, text)
    }
    const tally = (number, important, nits) => pull(number, { body: 'Part of #2', comments: [comment('claude', SAYS.claudeTally(important, nits), 5)] })
    const both = await app([issue(2, { closed: 20 })], [tally(3, 1, 2), tally(4, 0, 1)])
    assert.equal(both.issue(2).last_round_reported, 4)
    const later = { comments: [comment('claude', SAYS.claudeTally(2, 2), 5), comment('claude', SAYS.claudeTally(0, 1), 6)] }
    assert.equal((await single(later)).last_round_reported, 1)
    const inline = await single({ reviews: [review('claude', '', 5, { inline: 2 })] })
    assert.deepEqual([inline.pr_rounds, inline.last_round_reported], [1, undefined])
  })

  test('a review that was never submitted is nothing', async () => {
    const pending = (item) => ({ ...item, state: 'PENDING' })
    const found = await app(
      [issue(2, { closed: 20 })],
      [pull(3, { body: 'Part of #2', reviews: [pending(review('claude', SAYS.claudeTally(1, 0), 5)), pending(review('claude', '', 6, { inline: 2 }))] })],
    )
    assert.equal(found.issue(2).pr_rounds, 0)
    assert.equal(found.issue(2).inline_comments, 0)
    assert.ok(!found.calls.includes('Inline'))
  })

  test("the forms of a reviewer's comment", () => {
    const kinds = [
      ['claude', '**2 important, 0 nits** Not checked: the tests.', 'round'],
      ['claude', 'Code review: no findings, but this review is incomplete because I could not read the changed files.', 'failed'],
      ['claude', 'Code review: review incomplete, no findings posted.', 'failed'],
      ['claude', '@claude review', 'request'],
      ['github-actions', SAYS.claudeClean, 'round'],
      ['github-actions', 'A preview build is ready.', 'other'],
      ['chatgpt-codex-connector', '## Review result\n\nNo findings.', 'round'],
      ['chatgpt-codex-connector', 'Codex Review: Something went wrong. Try again later.', 'failed'],
      ['chatgpt-codex-connector', 'You have reached your Codex usage limits. never', 'failed'],
      ['chatgpt-codex-connector', "Codex Review: Didn't find any major issues. The Codex usage limit is shown correctly.", 'round'],
      ['chatgpt-codex-connector', '### Summary\n\n* Corrected a link.', 'unrecognized'],
      ['axross', SAYS.claudeClean, 'other'],
    ]
    for (const [login, body, kind] of kinds) assert.equal(commentKind(login, body), kind, `${login}: ${body}`)
    assert.deepEqual(assessment('## Code review\n\nI read the whole diff and the pages it links.\n\nTally: 1 important, 2 nits.'), { required: 1, reported: 3 })
    assert.deepEqual(assessment('**Important: 0 · Nit: 1**'), { required: 0, reported: 1 })
    assert.deepEqual(assessment('1 nit, 0 important'), { required: 0, reported: 1 })
  })
})

describe('text of any shape', () => {
  test('a line that starts with inline code opens no fence, and a fence ends a quote', () => {
    const numbers = (body) => partOfLinks(body, OWNER, 'app').map((link) => link.number)
    assert.deepEqual(numbers('```npm test``` passes.\nPart of #5'), [5])
    assert.deepEqual(numbers('> quoted\n```\nPart of #4\n```\nPart of #5'), [5])
    assert.deepEqual(numbers('```sh\nPart of #4\n```\nPart of #5'), [5])
    const body = '## Code review\n\n0 important, 0 nits.\n\n```npm test``` passes.\n\n'
    assert.deepEqual(assessment(`${body}${'Checked the loader. '.repeat(25)}\n\nThis round is incomplete.`), { unqualified: true })
  })

  test('a comment opener in code opens nothing, in links and in reviews', () => {
    const numbers = (body) => partOfLinks(body, OWNER, 'app').map((link) => link.number)
    for (const code of [
      'Hidden notes start with `<!--` here.',
      'Two ticks: `` a ` <!-- `` here.',
      '```\n<!--\n```',
      '~~~md\n<!-- ai-agent\n~~~',
      '````\n```\n<!--\n````',
    ]) {
      const body = `${code}\n\nPart of #5\n\n<!-- a real one -->\nPart of #6`
      assert.deepEqual(numbers(body), [5, 6], code)
      assert.deepEqual(assessment(`## Code review\n\n${code}\n\n2 important, 0 nits\n\n--> <!-- ai-agent -->`), { required: 2, reported: 2 }, code)
    }
    // outside code a comment still hides what it holds, code and all.
    for (const [body, linked] of [
      ['<!-- `\nPart of #5\n` -->\nPart of #6', [6]],
      ['<!--\n```\nPart of #5\n-->\nPart of #6', [6]],
      ['One ` alone <!-- Part of #5\n -->\nPart of #6', [6]],
      ['A `tick in one paragraph.\n\n<!--\nPart of #5\n-->\n\nAnd `another.\nPart of #6', [6]],
      ['Part of #5\n<!-- never closed\nPart of #6', [5, 6]],
    ]) {
      assert.deepEqual(numbers(body), linked, body)
    }
    assert.equal(commentKind('claude', '<!-- ai-agent -->\n## Code review'), 'round')
  })

  test('no body takes long to read, however it is made', () => {
    const length = 65536
    const fill = (piece, start = '') => (start + piece.repeat(Math.ceil(length / piece.length))).slice(0, length)
    const starts = ['', '## Code review\n\n', '1 important, 1 nit ', 'important: 1, nits', 'tally', '0', 'part of ', '@claude', 'no ', 'review of ']
    const pieces = [
      ' ', '\t', '\n', '\r\n', '0', '1 ', '-', '—', '.', ':', ',', '#', '|', '>', '> ', '(', '[', '/', '_', 'a', '*', '`', '``', '` ',
      '``` ', '```\n', '~~~\n', '"', '“', '<', '<!', '<!--', '<!-- ', '-->', '`<!--', '<!--`', 'no ', 'new ', ' important', '1 important ',
      '1 nit ', 'important: 1 nits ', 'tally important ', 'not ', 'review ', 'this review ', 'No issues in ', 'incomplete ', 'codex ',
    ]
    const bodies = [...starts.flatMap((start) => pieces.map((piece) => fill(piece, start))), ...Array.from({ length: 300 }, (_, i) => '`'.repeat(i + 1) + ' ').join('').repeat(2).slice(0, length)]
    const reads = [
      (body) => ['claude', 'chatgpt-codex-connector', 'github-actions'].map((login) => commentKind(login, body)),
      (body) => assessment(body),
      (body) => partOfLinks(body, OWNER, 'app'),
    ]
    // a pattern that reads a body in quadratic time takes seconds for one.
    let slowest = { milliseconds: 0 }
    const began = performance.now()
    for (const body of bodies) {
      for (const read of reads) {
        const start = performance.now()
        read(body)
        const milliseconds = performance.now() - start
        if (milliseconds > slowest.milliseconds) slowest = { milliseconds, body: JSON.stringify(body.slice(0, 40)), read: String(read) }
        assert.ok(milliseconds < 1000, `${Math.round(milliseconds)} ms for ${JSON.stringify(body.slice(0, 40))}`)
      }
    }
    assert.ok(performance.now() - began < 60000)
  })
})

describe('rounds without a summary', () => {
  const ask = (day, hour) => comment('axross', SAYS.request, day, hour)
  const clean = (day, hour, login = 'claude') => comment(login, SAYS.claudeClean, day, hour)
  const found = (day, hour, extra) => review('claude', '', day, { hour, inline: 1, ...extra })

  test('inline findings are a round, and the clean result after the fix is another (#168)', async () => {
    const record = await single({
      comments: [ask(5, 0), ask(5, 3), clean(5, 4)],
      reviews: [found(5, 1), review('axross', '', 5, { hour: 2, replies: 1 })],
    })
    assert.equal(record.pr_rounds, 2)
    assert.equal(record.review_requests, 2)
    assert.equal(record.inline_comments, 1)
    // the round that found something says no number.
    assert.equal(record.first_round_required, undefined)
    assert.equal(record.last_round_required, 0)
  })

  test('a summary of the same run takes them, posted before, between or after', async () => {
    const summary = comment('claude', SAYS.claudeTally(1, 0), 5, 4)
    for (const hours of [[2, 3], [5, 6], [3, 5]]) {
      const record = await single({ comments: [ask(5, 1), summary], reviews: hours.map((hour) => found(5, hour)) })
      assert.equal(record.pr_rounds, 1, `findings at ${hours}`)
      assert.equal(record.first_round_required, 1)
    }
  })

  test("a later summary ends the run; an earlier formal one takes its commit's alone", async () => {
    const formal = (hour, head) => single({ reviews: [found(5, hour, { head }), review('claude', SAYS.claudeTally(0, 0), 5, { hour: 2 })] })
    assert.equal((await formal(1, 'h2')).pr_rounds, 1)
    assert.equal((await formal(3, 'h1')).pr_rounds, 1)
    assert.equal((await formal(3, 'h2')).pr_rounds, 2)
  })

  test("a workflow's summary comment is Claude's", async () => {
    const workflow = await single({ comments: [clean(5, 2, 'github-actions')], reviews: [found(5, 1)] })
    assert.equal(workflow.pr_rounds, 1)
  })

  test("another reviewer's summary takes none of them", async () => {
    const record = await single({ comments: [comment('chatgpt-codex-connector', SAYS.codexClean, 5, 2)], reviews: [found(5, 1)] })
    assert.equal(record.pr_rounds, 2)
  })

  test('a later run without a request is not taken by the summary before it', async () => {
    const commits = [commit('h1', 4), commit('h2', 5, { hour: 3 })]
    const record = await single({
      commits,
      comments: [clean(5, 2)],
      reviews: [found(5, 1), found(5, 4, { head: 'h2' })],
    })
    assert.equal(record.pr_rounds, 2)
    // the clean result covers the findings before it, so its words give no zero.
    assert.equal(record.first_round_required, undefined)
    assert.equal(record.last_round_required, undefined)
  })

  test('a result that covers inline findings gives no zero by its words, only by a tally', async () => {
    const read = (body, hours) => single({ comments: [comment('claude', body, 5, 3)], reviews: hours.map((hour) => found(5, hour)) })
    for (const body of [SAYS.claudeClean, '## Code review\n\n0 findings. never']) {
      assert.equal((await read(body, [])).first_round_required, 0, body)
      for (const hours of [[1], [4]]) {
        const record = await read(body, hours)
        assert.deepEqual([record.pr_rounds, record.first_round_required], [1, undefined], `${body} ${hours}`)
      }
    }
    assert.equal((await read(SAYS.claudeTally(0, 2), [1])).first_round_required, 0)
    const formal = await single({ reviews: [found(5, 1), review('claude', SAYS.claudeClean, 5, { hour: 2 })] })
    assert.deepEqual([formal.pr_rounds, formal.first_round_required], [1, undefined])
  })

  test('findings belong to the result that ends their run, and another stays clean', async () => {
    const tally = comment('claude', SAYS.claudeTally(2, 0), 5, 2)
    const record = await single({ comments: [tally, clean(5, 3)], reviews: [found(5, 1)] })
    assert.deepEqual([record.pr_rounds, record.first_round_required, record.last_round_required], [2, 2, 0])
  })

  test('one round for each account, commit and run', async () => {
    const reviews = [found(5, 1), found(5, 2), found(5, 3, { head: 'h2' }), review('amp-for-github', '', 5, { hour: 4, inline: 2 })]
    assert.equal((await single({ reviews })).pr_rounds, 3)
    const split = await single({ comments: [ask(5, 2)], reviews: [found(5, 1), found(5, 3)] })
    assert.equal(split.pr_rounds, 2)
  })

  test('a run that failed or did not run adds no round', async () => {
    const record = await single({ comments: [ask(5, 0), comment('claude', SAYS.notRun, 5, 2)], reviews: [found(5, 1)] })
    assert.equal(record.pr_rounds, 0)
    assert.equal(record.failed_reviews, 1)
    assert.equal(record.inline_comments, 1)
  })

  test('a failed attempt covers no findings that were posted after it', async () => {
    const notice = await single({ comments: [comment('claude', SAYS.notRun, 5, 1)], reviews: [found(5, 2)] })
    assert.deepEqual([notice.pr_rounds, notice.failed_reviews], [1, 1])
    const formal = await single({ reviews: [review('claude', SAYS.notRun, 5, { hour: 1 }), found(5, 2)] })
    assert.deepEqual([formal.pr_rounds, formal.failed_reviews], [1, 1])
    const atOnce = await single({ comments: [comment('claude', SAYS.notRun, 5, 2)], reviews: [found(5, 2)] })
    assert.equal(atOnce.pr_rounds, 0)
  })

  test("replies, and a person's review without a summary, are no round", async () => {
    const record = await single({
      reviews: [review('claude', '', 5, { replies: 2 }), review('amp-for-github', '', 6, { replies: 1 }), review('axross', '', 7, { inline: 3 })],
    })
    assert.equal(record.pr_rounds, 0)
  })

  test('every such review is asked about, in batches', async () => {
    const reviews = Array.from({ length: 120 }, (_, index) => found(5, index))
    const merged = pull(3, { body: 'Part of #2', reviews, comments: [] })
    const unmerged = pull(4, { state: 'CLOSED', reviews: [found(5, 1)] })
    const whole = await app([issue(2, { closed: 20 })], [merged, unmerged])
    assert.equal(whole.calls.filter((name) => name === 'Inline').length, 3)
    assert.equal(whole.issue(2).pr_rounds, 1)
    assert.equal(whole.issue(2).inline_comments, 120)
  })
})

describe('the whole pass', () => {
  const repositories = {
    app: {
      issues: [anchor, issue(2, { closed: 20, events: [session(3), rated('High', 2)] }), issue(3, {})],
      pulls: [
        pull(4, {
          body: 'Part of #2',
          commits: [commit('a', 5), commit('b', 6)],
          closing: [closes('app', 2), closes('app', 3)],
        }),
        pull(5, {
          body: 'Part of #2',
          commits: [commit('a', 5), commit('b', 6), commit('c', 7)],
          comments: [comment('axross', SAYS.request, 5), comment('claude', SAYS.claudeClean, 5, 1), comment('claude', 'never', 6)],
          // the replies come first, so that a short page of comments holds no new one.
          reviews: [review('claude', SAYS.claudeTally(1, 0), 6, { inline: 1 }), review('claude', '', 8, { inline: 2, replies: 2 })],
        }),
      ],
    },
  }

  test('lists that are read a page at a time give the same records', async () => {
    const whole = await run(repositories)
    const paged = await run(repositories, { pageSize: 1 })
    assert.deepEqual(paged.items, whole.items)
    assert.ok(paged.calls.includes('More'))
    assert.equal(whole.issue(2).commits, 3)
    assert.equal(paged.issue(2).pr_rounds, whole.issue(2).pr_rounds)
  })

  test('no title, description or comment reaches a record', async () => {
    const found = await run(repositories)
    assert.ok(found.items.length > 0)
    assert.doesNotMatch(JSON.stringify([found.items, found.pass]), /never/i)
  })

  test('any failed request, and a list that cannot be finished, give no records', async () => {
    const total = (await run(repositories, { pageSize: 1 })).calls.length
    for (let failing = 1; failing <= total; failing++) {
      const change = (answer, _name, count) => {
        if (count === failing) throw new Error('synthetic failure')
        return answer
      }
      await assert.rejects(run(repositories, { pageSize: 1, change }), /synthetic failure/)
    }
    const stuck = (answer, name) => {
      if (name === 'Pulls') answer.repository.pullRequests.pageInfo = { hasNextPage: true, endCursor: null }
      return answer
    }
    await assert.rejects(run(repositories, { change: stuck }), /no cursor/)
  })
})

// the job runs on macOS only, and its stand-in for gh is a script with a "#!" line.
describe('the issue job', { skip: process.platform === 'win32' }, () => {
  const root = fileURLToPath(new URL('../../', import.meta.url))
  const folders = []
  after(() => folders.forEach((folder) => rmSync(folder, { recursive: true, force: true })))

  // the job beside the two modules that it loads, and a stand-in for gh.
  function world() {
    const home = mkdtempSync(join(tmpdir(), 'work-pass-'))
    folders.push(home)
    const job = join(home, 'job')
    mkdirSync(job)
    for (const [from, name] of [
      ['config/dot_config/alloy/agent-usage-tasks.mjs', 'agent-usage-tasks.mjs'],
      ['config/dot_config/alloy/agent-usage-work.mjs', 'agent-usage-work.mjs'],
      ['config/.chezmoitemplates/agent-usage-core.mjs', 'agent-usage-core.mjs'],
    ]) {
      copyFileSync(join(root, from), join(job, name))
    }
    const gh = join(home, '.local/share/mise/installs/gh/latest/gh_0.0.0_test/bin/gh')
    mkdirSync(dirname(gh), { recursive: true })
    const fake = new URL('./fixtures/work-github.mjs', import.meta.url).href
    writeFileSync(
      gh,
      `#!${process.execPath}
const fs = require('node:fs')
const given = {}
for (const arg of process.argv.slice(2).filter((arg) => arg.includes('='))) {
  const name = arg.slice(0, arg.indexOf('=')), value = arg.slice(arg.indexOf('=') + 1)
  if (name.endsWith('[]')) (given[name.slice(0, -2)] ??= []).push(value)
  else given[name] = value
}
const failing = fs.readFileSync(process.env.HOME + '/failing', 'utf8')
const isSearch = given.search !== undefined
if (failing === (isSearch ? 'tasks' : 'work')) process.exit(1)
// a connection that is lost once, at the first request of the work pass.
if (failing === 'once' && !isSearch) {
  fs.writeFileSync(process.env.HOME + '/failing', '')
  process.exit(1)
}
// the pass's time runs out once it has asked for something.
if (failing === 'slow' && !isSearch) fs.writeFileSync(process.env.HOME + '/late', '')
import(${JSON.stringify(fake)}).then(async ({ github, issue, pull, rated, resession, review, session }) => {
  if (isSearch) {
    const node = { number: 2, repository: { name: 'app' }, issueFieldValues: { nodes: [{ text: 'claude-code:synthetic@axmb', field: { name: 'Agent Session ID' } }] } }
    const nodes = given.search.includes('is:open') ? [node] : []
    return console.log(JSON.stringify({ data: { search: { pageInfo: { hasNextPage: false }, nodes } } }))
  }
  const events = [rated('High', 2), session(3), resession('claude-code:never-session@axmb', 'claude-code:never-work@pbmb', 4)]
  const repositories = { app: { issues: [issue(2, { closed: 20, events })], pulls: [pull(3, { body: 'Part of #2', reviews: [review('claude', '', 5, { inline: 1 }), review('claude', '', 6, { inline: 1, head: 'h2' })] }), pull(4)] } }
  const { query, ...variables } = given
  console.log(JSON.stringify({ data: await github(repositories).gql(query, variables) }))
})
`,
    )
    chmodSync(gh, 0o755)
    writeFileSync(
      join(home, 'clock.cjs'),
      `const fs = require('node:fs')
const now = Date.now
Date.now = () => now() + (fs.existsSync(process.env.HOME + '/late') ? 14 * 60 * 1000 : 0)
`,
    )
    return home
  }

  // "refused" is an event whose records Alloy does not take.
  async function runJob(home, failing = '', { refused } = {}) {
    writeFileSync(join(home, 'failing'), failing)
    const posts = []
    const receiver = http.createServer((request, response) => {
      let body = ''
      request.on('data', (chunk) => (body += chunk))
      request.on('end', () => {
        posts.push(JSON.parse(body).resourceLogs[0].scopeLogs[0].logRecords)
        if (refused && body.includes(refused)) response.statusCode = 500
        response.end('{}')
      })
    })
    await new Promise((resolve) => receiver.listen(0, '127.0.0.1', resolve))
    const env = { HOME: home, PATH: '/usr/bin:/bin', AGENT_USAGE_PORT: String(receiver.address().port) }
    const child = spawn(process.execPath, ['--require', join(home, 'clock.cjs'), join(home, 'job/agent-usage-tasks.mjs')], { env, stdio: ['ignore', 'ignore', 'pipe'] })
    let stderr = ''
    child.stderr.on('data', (chunk) => (stderr += chunk))
    const code = await new Promise((resolve) => child.on('close', resolve))
    receiver.close()
    const plain = (record) => Object.fromEntries(record.attributes.map(({ key, value }) => [key, value.stringValue ?? Number(value.intValue)]))
    return {
      code,
      stderr,
      posts: posts.map((post) => post.map(plain)),
      times: posts.map((post) => post.map((record) => BigInt(record.timeUnixNano))),
    }
  }

  const names = (run) => run.posts.map((post) => post.map((record) => record['event.name']))
  const TASK = ['agent_usage.task']
  const ITEMS = ['agent_usage.work_issue', 'agent_usage.work_excluded']
  const WHOLE = ['agent_usage.work_pass']

  test('sends the tasks, then the items, then the pass, and waits six hours', async () => {
    const home = world()
    const first = await runJob(home)
    assert.equal(first.code, 0, first.stderr)
    assert.deepEqual(names(first), [TASK, ITEMS, WHOLE])
    const [, items, [pass]] = first.posts
    assert.deepEqual([pass.issue_records, pass.excluded_records], [1, 1])
    // gh is given the reviews to ask about as a list, both of them.
    assert.equal(items[0].pr_rounds, 2)
    // the work Mac's session counts as one without usage.
    assert.deepEqual([items[0].session_count, items[0].unmeasured_sessions], [2, 1])
    assert.doesNotMatch(JSON.stringify(items), /never/)
    assert.ok(items.every((record) => record.pass_at === pass.pass_at))
    // a query at a time between the items and the pass sees an unfinished pass.
    assert.ok(first.times[1].every((time) => time < first.times[2][0]))

    assert.deepEqual(names(await runJob(home)), [TASK])

    const state = join(home, '.local/state/alloy/work-pass.json')
    writeFileSync(state, JSON.stringify({ attemptedAt: Date.now() - 6 * 60 * 60 * 1000 }))
    assert.deepEqual(names(await runJob(home)), [TASK, ITEMS, WHOLE])
    assert.ok(Date.now() - JSON.parse(readFileSync(state, 'utf8')).attemptedAt < 60_000)
  })

  test('a failure of either pass leaves the other', async () => {
    const work = await runJob(world(), 'work')
    // a later run tries again, as after any failure of gh.
    assert.equal(work.code, 0)
    assert.match(work.stderr, /the work pass failed/)
    assert.deepEqual(names(work), [TASK])

    const tasks = await runJob(world(), 'tasks')
    assert.equal(tasks.code, 0, tasks.stderr)
    assert.deepEqual(names(tasks), [ITEMS, WHOLE])
  })

  test('a request that fails once is asked again', async () => {
    const run = await runJob(world(), 'once')
    assert.equal(run.stderr, '')
    assert.deepEqual(names(run), [TASK, ITEMS, WHOLE])
  })

  test('a pass whose items are refused is not said to be whole', async () => {
    const run = await runJob(world(), '', { refused: 'agent_usage.work_issue' })
    assert.match(run.stderr, /the work pass failed: HTTP 500/)
    assert.deepEqual(names(run), [TASK, ITEMS])
  })

  test('a pass that runs out of time sends nothing', async () => {
    const run = await runJob(world(), 'slow')
    assert.match(run.stderr, /the work pass failed: out of time/)
    assert.deepEqual(names(run), [TASK])
  })

  test('a fault in the work module leaves the tasks', async () => {
    const home = world()
    writeFileSync(join(home, 'job/agent-usage-work.mjs'), 'export const workPass = (')
    const broken = await runJob(home)
    assert.equal(broken.code, 0)
    assert.match(broken.stderr, /the work pass failed/)
    assert.deepEqual(names(broken), [TASK])
  })
})
