// the issue job's six-hour pass, for the dashboard's Complexity Analysis tab. it
// reads the repositories that have a rated issue, and makes one record per
// issue and per excluded pull request. descriptions, comments and reviews are
// read in memory only: a record holds counts, times, fixed words, repository
// names and numbers. any failure throws, so that a partial pass is never sent.

// each version of the rating rules, with the pull request that introduced it. a
// version starts when that pull request merged. the change of the rules adds its
// own line, as { version: 2, repository: 'dotfiles', pull: <its number> }.
export const RULE_VERSIONS = [{ version: 1 }]

// accounts that review. only their comments are read as review results, and only
// their reviews without a summary count as inline findings.
const CLAUDE = 'claude'
const CODEX = 'chatgpt-codex-connector'
// a Claude run under a workflow's own token posts as this account, which also
// posts other things.
const ACTIONS = 'github-actions'
const INLINE_AUTHORS = new Set([CLAUDE, CODEX, ACTIONS, 'amp-for-github'])
const LINKS_KEPT = 20

// the phrases that the rated repositories' reviews use, with "*" and "`" removed.
const REQUEST = /^@claude\s+review\b/i
const NOT_RUN = [
  /^(?:#{1,6}\s*)?(?:code review[\s:—–-]*)?(?:review )?skipped\b/i,
  /\bno review (?:was )?performed\b/i,
  /\breview incomplete, no findings (?:were )?posted\b/i,
  /\bno file was (?:inspected|reviewed)\b/i,
  /\bincomplete\b.{0,40}\bcould not read the changed files\b/i,
  /\bincomplete\b.{0,40}\bno findings were produced\b/i,
]
const CODEX_NOT_RUN = [/\bcodex usage limits?\b/i, /^to use codex here\b/i, /^codex review: something went wrong\b/i]
const PARTIAL = [
  /\breview (?:is )?incomplete\b/i,
  /\bincomplete (?:review|assessment|round)\b|\(incomplete\)|\b(?:round|review) is (?:partly )?incomplete\b/i,
  /\bpartial (?:coverage|review|assessment)\b|\bcoverage (?:is|was) partial\b/i,
  /\bnot a (?:complete|clean|full[\w-]*) (?:assessment|review|result)\b/i,
  /\bno findings were confirmed\b|\bin (?:the (?:parts?|files|code)|what) I (?:reviewed|read|checked)\b/i,
  /\bnon-qualifying\b|\bdoes not count as (?:a|the) round\b/i,
]
const CLEAN = /\bno (?:(?:actionable|substantive) )?(?:issues|findings)\b(?! (?:were )?anchored)|\bdidn['’]t find any major issues\b/i
// a result that opens with its outcome and has no heading.
const OUTCOME_FIRST = /^no (?:(?:actionable|substantive) )?(?:issues|findings)\b/i
const COUNT = String.raw`(\d{1,4}|\bno)`
const NEW = String.raw`(?:\s+new)?`
const BETWEEN = String.raw`(?:\s*\([^)]{0,120}\))?[\s,;·/|—–-]{1,5}(?:and\s+)?`
// a tally of important findings and nits, each with the place of the Important
// count, which is the findings that require changes, in its match.
const TALLIES = [
  [new RegExp(String.raw`${COUNT}${NEW}\s+important\b${BETWEEN}${COUNT}${NEW}\s+nits?\b`, 'i'), 1],
  [new RegExp(String.raw`${COUNT}${NEW}\s+nits?\b${BETWEEN}${COUNT}${NEW}\s+important\b`, 'i'), 2],
  [/\b(?:important\s*:|tally:?\s*important)\s*(\d{1,4})[\s,;·/|—–-]{1,6}nits?\s*:?\s*\d{1,4}/i, 1],
]
// a result states its outcome at its start; what follows may quote another one.
const LEAD_LENGTH = 400

function plain(body) {
  return String(body ?? '').replace(/<!--[\s\S]*?-->/g, '').replace(/[*`]/g, '').replace(/\s+/g, ' ').trim()
}

function tally(text) {
  for (const [pattern, important] of TALLIES) {
    const match = pattern.exec(text)
    // "no" is a count of zero.
    if (match) return { required: Number(match[important]) || 0, index: match.index }
  }
}

// a tally that a review states at the start of a line of its own, wherever the
// line is. lines that disagree give none.
function lineTally(body) {
  const found = String(body ?? '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/[*`]/g, '')
    .split('\n')
    .map((line) => tally(line.replace(/^[\s#>|-]*(?:tally[\s:—–-]*(?=\d|no\b))?/i, '')))
    .filter((match) => match?.index === 0)
  return new Set(found.map((match) => match.required)).size === 1 ? found[0] : undefined
}

function isNotRun(text) {
  const lead = text.slice(0, LEAD_LENGTH)
  return NOT_RUN.some((pattern) => pattern.test(lead))
}

// what one round found. "required" counts the findings that require changes, and
// is absent where the round does not say.
export function assessment(body, inline = 0) {
  const lead = plain(body).slice(0, LEAD_LENGTH)
  if (PARTIAL.some((pattern) => pattern.test(lead))) return { unqualified: true }
  const counted = tally(lead) ?? lineTally(body)
  if (counted) return { required: counted.required }
  return CLEAN.test(lead) && inline === 0 ? { required: 0 } : {}
}

function codexKind(text) {
  // the summary comment that Codex edits in place is no round.
  if (/codex review summary/i.test(text.slice(0, 200))) return 'ignored'
  if (CODEX_NOT_RUN.some((pattern) => pattern.test(text))) return 'failed'
  // besides "Codex Review", the headings of a review that a mention asked for.
  const isResult =
    /^(?:#{1,6}\s*)?(?:(?:💡\s*)?codex review\b|review (?:result|outcome|findings?)\b)/iu.test(text) ||
    OUTCOME_FIRST.test(text) ||
    tally(text.slice(0, 40))
  return isResult ? 'round' : 'unrecognized'
}

function claudeKind(text) {
  if (isNotRun(text)) return 'failed'
  const isResult =
    /^(?:#{1,6}\s*)?(?:code review\b|review summary\b|review of [0-9a-f]{7,40}\b)/i.test(text) ||
    OUTCOME_FIRST.test(text) ||
    tally(text.slice(0, LEAD_LENGTH))
  return isResult ? 'round' : 'unrecognized'
}

// what an ordinary comment of a pull request is; "other" is not a review's.
export function commentKind(login, body) {
  // the marker of the summary comment is a hidden one.
  if (login === CODEX && String(body).includes('codex-pull-request-review-summary')) return 'ignored'
  const text = plain(body)
  if (REQUEST.test(text)) return 'request'
  if (login === CODEX) return codexKind(text)
  if (login === CLAUDE) return claudeKind(text)
  if (login === ACTIONS && claudeKind(text) !== 'unrecognized') return claudeKind(text)
  return 'other'
}

// the rounds of the inline findings that have no summary: one per account,
// commit and run, where a run ends at the next review request. they are no round
// of their own when the same account posted a summary, or a notice that the
// review did not run, in the same run. one posted after them ends their run, so it
// covers them. one posted before them covers them too, unless it is a formal
// review of another commit, or their commit was made after it.
function inlineRounds(findings, summaries, requests, commits) {
  const authoredAt = new Map(commits.map(({ commit }) => [commit.oid, Date.parse(commit.authoredDate)]))
  const runOf = (time) => requests.filter((request) => request <= time).length
  const account = (login) => (login === ACTIONS ? CLAUDE : login)
  const rounds = new Map()
  for (const found of findings.toSorted((a, b) => a.at - b.at)) {
    const run = runOf(found.at)
    const isCovered = summaries.some(
      (summary) =>
        account(summary.by) === account(found.by) &&
        runOf(summary.at) === run &&
        (summary.at >= found.at || (summary.head ? summary.head === found.head : !(authoredAt.get(found.head) > summary.at))),
    )
    const key = `${account(found.by)} ${found.head} ${run}`
    if (!isCovered && !rounds.has(key)) rounds.set(key, { at: found.at })
  }
  return [...rounds.values()]
}

// the review record of one pull request: its rounds in time order and the counts
// that do not add to them.
export function reviewRecord(pull) {
  const record = { rounds: [], requests: 0, failed: 0, inline: 0, unrecognized: 0 }
  const requests = []
  // the results and failed attempts, and the findings left without a summary.
  const summaries = []
  const findings = []
  for (const comment of pull.comments.nodes) {
    const by = comment.author?.login
    const at = Date.parse(comment.createdAt)
    const kind = commentKind(by, comment.body)
    if (kind === 'request') requests.push(at)
    if (kind === 'failed') record.failed++
    if (kind === 'unrecognized') record.unrecognized++
    if (kind === 'round') record.rounds.push({ at, ...assessment(comment.body) })
    if (kind === 'round' || kind === 'failed') summaries.push({ by, at })
  }
  record.requests = requests.length
  for (const review of pull.reviews.nodes) {
    if (review.state === 'PENDING') continue
    const by = review.author?.login
    const at = Date.parse(review.submittedAt)
    const head = review.commit?.oid
    const inline = review.comments?.totalCount ?? 0
    // without a summary it is a reply, or a reviewer's inline findings.
    if (!plain(review.body)) {
      if (!INLINE_AUTHORS.has(by)) continue
      record.inline += inline
      if (review.hasNewComment) findings.push({ by, at, head })
      continue
    }
    record.inline += inline
    summaries.push({ by, at, head })
    if (isNotRun(plain(review.body))) record.failed++
    else record.rounds.push({ at, ...assessment(review.body, inline) })
  }
  record.rounds.push(...inlineRounds(findings, summaries, requests, pull.commits.nodes))
  record.rounds.sort((a, b) => a.at - b.at)
  return record
}

// the lines of a description that are neither code nor quoted.
function ownLines(body) {
  const lines = []
  let fence = null
  let isQuoted = false
  for (const line of String(body ?? '').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (fence) {
      if (marker?.startsWith(fence) && line.trim() === marker) fence = null
    } else if (marker) {
      fence = marker
    } else if (/^ {0,3}>/.test(line)) {
      isQuoted = true
    } else if (line.trim() === '') {
      isQuoted = false
    } else if (!isQuoted) {
      // a quote goes on over the lines of its paragraph.
      lines.push(line)
    }
  }
  return lines
}

// the issues that a description names on a line that begins with "Part of". only
// the first one of such a line counts.
export function partOfLinks(body, owner, repository) {
  const found = []
  for (const line of ownLines(body)) {
    const match = /^ {0,3}part of (?:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+))?#(\d{1,7})\b/i.exec(line)
    if (match) found.push({ owner: match[1] ?? owner, repository: match[2] ?? repository, number: Number(match[3]) })
  }
  return found
}

// a repository of another account keeps its owner, so it never meets a read one.
function issueKey(owner, link) {
  const name = link.repository.toLowerCase()
  const isOwn = link.owner.toLowerCase() === owner.toLowerCase()
  return `${isOwn ? name : `${link.owner.toLowerCase()}/${name}`}#${link.number}`
}

const isEpic = (issue) => issue.issueType?.name === 'Epic'

function fieldValue(issue, name) {
  const value = issue.issueFieldValues.nodes.find((node) => node?.field?.name === name)
  return value?.text ?? value?.option
}

function fieldEvents(issue, name) {
  return issue.timelineItems.nodes
    .filter((event) => event?.issueField?.name === name)
    .sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))
}

// the first Complexity that an issue had, and when. a value that no event added
// has been there since the issue was made.
export function firstRating(issue) {
  for (const event of fieldEvents(issue, 'Complexity')) {
    if (event.value) return { value: event.value, at: Date.parse(event.createdAt) }
    if (event.previousValue) return { value: event.previousValue, at: Date.parse(issue.createdAt) }
  }
  const current = fieldValue(issue, 'Complexity')
  return current ? { value: current, at: Date.parse(issue.createdAt) } : null
}

function ruleVersion(starts, time) {
  return starts.reduce((version, start) => (start.at <= time && start.version > version ? start.version : version), 1)
}

const sum = (values) => values.reduce((total, value) => total + value, 0)
// one unknown value makes the whole sum unknown.
const sumKnown = (values) => (values.length && values.every((value) => value !== undefined) ? sum(values) : undefined)

// month and year in this machine's time zone.
function monthOf(time) {
  const date = new Date(time)
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`
}

function commitMeasures(pulls) {
  const commits = pulls.flatMap((pull) => pull.commits.nodes.map((node) => node.commit))
  const own = commits.filter((commit) => commit.parents.totalCount < 2)
  const started = (own.length ? own : commits).map((commit) => Date.parse(commit.authoredDate))
  const merged = Math.max(...pulls.map((pull) => Date.parse(pull.mergedAt)))
  return {
    commits: new Set(own.map((commit) => commit.oid)).size,
    elapsed_ms: started.length ? Math.max(0, merged - Math.min(...started)) : undefined,
  }
}

function reviewMeasures(pulls) {
  const records = pulls.map(reviewRecord)
  const reviewed = records.filter((record) => record.rounds.length)
  const rounds = records.flatMap((record) => record.rounds)
  return {
    pr_rounds: rounds.length,
    unqualified_rounds: rounds.filter((round) => round.unqualified).length,
    // a route without request comments has no record of its requests.
    review_requests: reviewed.some((record) => !record.requests) ? undefined : sum(records.map((record) => record.requests)),
    failed_reviews: sum(records.map((record) => record.failed)),
    inline_comments: sum(records.map((record) => record.inline)),
    unrecognized_comments: sum(records.map((record) => record.unrecognized)),
    first_round_required: sumKnown(reviewed.map((record) => record.rounds[0].required)),
    last_round_required: sumKnown(reviewed.map((record) => record.rounds.at(-1).required)),
  }
}

function linkList(repository, pulls) {
  const names = pulls
    .toSorted((a, b) => a.repository.localeCompare(b.repository) || a.number - b.number)
    .map((pull) => (pull.repository === repository ? `${pull.number}` : `${pull.repository}#${pull.number}`))
  return names.slice(0, LINKS_KEPT).join(',') || undefined
}

// an issue without a merged pull request of its own has no measure, not a zero.
function issueRecord(issue, repository, links, starts) {
  const rating = firstRating(issue)
  const createdAt = Date.parse(issue.createdAt)
  const sessionEvent = fieldEvents(issue, 'Agent Session ID')[0]
  const merged = links.merged
  const isCompleted = issue.state === 'CLOSED'
  const completedAt = isCompleted ? Date.parse(issue.closedAt) : undefined
  const hasSession = Boolean(sessionEvent || fieldValue(issue, 'Agent Session ID'))
  return {
    task_repository: repository,
    task_number: issue.number,
    issue_state: isCompleted ? 'completed' : 'open',
    started: Number(hasSession || merged.length > 0 || links.shared > 0),
    issue_type: issue.issueType?.name,
    complexity_first: rating?.value,
    complexity: fieldValue(issue, 'Complexity'),
    rated_at: rating?.at,
    rule_version: ruleVersion(starts, rating?.at ?? createdAt),
    created_at: createdAt,
    session_at: sessionEvent ? Date.parse(sessionEvent.createdAt) : undefined,
    completed_at: completedAt,
    completion_month: isCompleted ? monthOf(completedAt) : undefined,
    merged_pulls: merged.length || undefined,
    unmerged_pulls: links.unmerged,
    shared_pulls: links.shared,
    pull_numbers: linkList(repository, merged),
    ...(merged.length ? { ...commitMeasures(merged), ...reviewMeasures(merged) } : {}),
  }
}

// every linked pull request, under the issue that it belongs to, and those that
// belong to none or to several.
function linkPulls(repositories, owner) {
  const issues = new Map()
  const read = new Set()
  for (const { name, issues: list } of repositories) {
    read.add(name)
    for (const issue of list) issues.set(`${name}#${issue.number}`, issue)
  }
  // a number that is no issue of a read repository links nothing, nor does an Epic.
  const isIssue = (key) => {
    const issue = issues.get(key)
    return issue ? !isEpic(issue) : !read.has(key.slice(0, key.indexOf('#')))
  }

  const links = new Map()
  const linksOf = (key) => {
    if (!links.has(key)) links.set(key, { merged: [], unmerged: 0, shared: 0 })
    return links.get(key)
  }
  const excluded = []
  for (const { name, pulls } of repositories) {
    for (const pull of pulls) {
      if (pull.state === 'OPEN') continue
      const closing = pull.closingIssuesReferences.nodes.map((node) => ({
        owner: node.repository.owner.login,
        repository: node.repository.name,
        number: node.number,
      }))
      const named = [...closing, ...partOfLinks(pull.body, owner, name)]
      const keys = [...new Set(named.map((link) => issueKey(owner, link)))].filter(isIssue)
      const isMerged = pull.state === 'MERGED'
      if (keys.length === 1) {
        if (isMerged) linksOf(keys[0]).merged.push({ ...pull, repository: name })
        else linksOf(keys[0]).unmerged++
      } else if (isMerged) {
        for (const key of keys) linksOf(key).shared++
        excluded.push({ repository: name, pull, reason: keys.length ? 'shared' : 'unlinked' })
      }
    }
  }
  return { linksOf, excluded }
}

// the time of the first rating in a repository; Infinity where nothing was rated.
function ratedSince(issues) {
  return Math.min(...issues.filter((issue) => !isEpic(issue)).map((issue) => firstRating(issue)?.at ?? Infinity), Infinity)
}

// the records of a pass, from repositories that each have a rated issue.
export function workRecords(repositories, { owner, starts = [] }) {
  const { linksOf, excluded } = linkPulls(repositories, owner)
  const since = new Map(repositories.map(({ name, issues }) => [name, ratedSince(issues)]))
  const records = []
  for (const { name, issues } of repositories) {
    for (const issue of issues) {
      if (isEpic(issue)) continue
      const isCompletedSince = issue.stateReason === 'COMPLETED' && Date.parse(issue.closedAt) >= since.get(name)
      if (issue.state !== 'OPEN' && !isCompletedSince) continue
      records.push(issueRecord(issue, name, linksOf(`${name}#${issue.number}`), starts))
    }
  }
  return {
    issues: records,
    excluded: excluded
      .filter(({ repository, pull }) => Date.parse(pull.mergedAt) >= since.get(repository))
      .map(({ repository, pull, reason }) => ({
        task_repository: repository,
        pull_number: pull.number,
        exclusion_reason: reason,
        merged_at: Date.parse(pull.mergedAt),
      })),
  }
}

const FIELD_NAME = 'field { ... on IssueFieldCommon { name } }'
const EVENT_FIELD = 'issueField { ... on IssueFieldCommon { name } }'
const PAGE = 'pageInfo { hasNextPage endCursor }'

// each nested list of an issue and of a pull request, with what is read of it.
const ISSUE_LISTS = {
  issueFieldValues: {
    first: 20,
    nodes: `... on IssueFieldSingleSelectValue { option: name ${FIELD_NAME} } ... on IssueFieldTextValue { text: value ${FIELD_NAME} }`,
  },
  timelineItems: {
    first: 50,
    args: ', itemTypes: [ISSUE_FIELD_ADDED_EVENT, ISSUE_FIELD_CHANGED_EVENT, ISSUE_FIELD_REMOVED_EVENT]',
    nodes: `... on IssueFieldAddedEvent { createdAt value ${EVENT_FIELD} } ... on IssueFieldChangedEvent { createdAt previousValue ${EVENT_FIELD} } ... on IssueFieldRemovedEvent { createdAt ${EVENT_FIELD} }`,
  },
}
const PULL_LISTS = {
  closingIssuesReferences: { first: 10, nodes: 'number repository { name owner { login } }' },
  commits: { first: 100, nodes: 'commit { oid authoredDate parents { totalCount } }' },
  comments: { first: 100, nodes: 'author { login } body createdAt' },
  reviews: { first: 100, nodes: 'id author { login } body state submittedAt commit { oid } comments { totalCount }' },
}

const INLINE_COMMENT = 'replyTo { id }'
// reviews that one request for their comments asks about.
const REVIEWS_ASKED = 50

const nested = (lists) =>
  Object.entries(lists)
    .map(([name, list]) => `${name}(first: ${list.first}${list.args ?? ''}) { ${PAGE} nodes { ${list.nodes} } }`)
    .join(' ')

export const QUERIES = {
  repositories: `query Repositories($owner: String!, $after: String) { rateLimit { cost } repositoryOwner(login: $owner) { repositories(first: 100, after: $after, ownerAffiliations: OWNER) { ${PAGE} nodes { name issues { totalCount } } } } }`,
  issues: `query Issues($owner: String!, $name: String!, $after: String) { rateLimit { cost } repository(owner: $owner, name: $name) { issues(first: 50, after: $after) { ${PAGE} nodes { id number state stateReason createdAt closedAt issueType { name } ${nested(ISSUE_LISTS)} } } } }`,
  pulls: `query Pulls($owner: String!, $name: String!, $after: String) { rateLimit { cost } repository(owner: $owner, name: $name) { pullRequests(first: 25, after: $after, states: [MERGED, CLOSED]) { ${PAGE} nodes { id number state mergedAt body ${nested(PULL_LISTS)} } } } }`,
  inline: `query Inline($ids: [ID!]!) { rateLimit { cost } nodes(ids: $ids) { ... on PullRequestReview { id comments(first: 100) { ${PAGE} nodes { ${INLINE_COMMENT} } } } } }`,
  merged: 'query Merged($owner: String!, $name: String!, $number: Int!) { rateLimit { cost } repository(owner: $owner, name: $name) { pullRequest(number: $number) { mergedAt } } }',
}

// the further pages of one nested list, asked for by the node that holds it.
function listQuery(type, name, list) {
  return `query More($id: ID!, $after: String) { rateLimit { cost } node(id: $id) { ... on ${type} { ${name}(first: 100, after: $after${list.args ?? ''}) { ${PAGE} nodes { ${list.nodes} } } } } }`
}

// every node of a paged list, from the pages that "ask" gives for a cursor.
async function everyNode(ask, page = null) {
  const nodes = []
  let next = page ?? (await ask(null))
  for (;;) {
    nodes.push(...next.nodes)
    if (!next.pageInfo.hasNextPage) return nodes
    const { endCursor } = next.pageInfo
    if (!endCursor) throw new Error('a list has a next page and no cursor')
    next = await ask(endCursor)
  }
}

async function completeLists(gql, type, lists, item) {
  for (const [name, list] of Object.entries(lists)) {
    const query = listQuery(type, name, list)
    const ask = async (after) => (await gql(query, { id: item.id, after })).node[name]
    item[name] = { nodes: await everyNode(ask, item[name]) }
  }
}

async function readList(gql, query, variables, listName, type, lists) {
  const ask = async (after) => (await gql(query, { ...variables, after })).repository[listName]
  const items = await everyNode(ask)
  for (const item of items) await completeLists(gql, type, lists, item)
  return items
}

// a review that a review account left without a summary, holding comments.
function isBareReview(review) {
  return review.state !== 'PENDING' && !plain(review.body) && INLINE_AUTHORS.has(review.author?.login) && (review.comments?.totalCount ?? 0) > 0
}

// marks each such review of a merged pull request that holds a comment which is
// not a reply. asked apart from the pull requests, because the comments of every
// review in a page of them would cost many times more.
async function readNewComments(gql, pulls) {
  const bare = pulls.filter((pull) => pull.state === 'MERGED').flatMap((pull) => pull.reviews.nodes.filter(isBareReview))
  const query = listQuery('PullRequestReview', 'comments', { nodes: INLINE_COMMENT })
  for (let start = 0; start < bare.length; start += REVIEWS_ASKED) {
    const batch = bare.slice(start, start + REVIEWS_ASKED)
    const { nodes } = await gql(QUERIES.inline, { ids: batch.map((review) => review.id) })
    for (const review of batch) {
      const found = nodes.find((node) => node?.id === review.id)
      if (!found) throw new Error('a review has no comments to read')
      const ask = async (after) => (await gql(query, { id: review.id, after })).node.comments
      review.hasNewComment = (await everyNode(ask, found.comments)).some((comment) => !comment.replyTo)
    }
  }
}

// each repository of the owner that has a rated issue, with all of its issues
// and its closed pull requests.
async function readRepositories(gql, owner) {
  const list = await everyNode(async (after) => (await gql(QUERIES.repositories, { owner, after })).repositoryOwner.repositories)
  const rated = []
  for (const repository of list.filter((item) => item.issues.totalCount > 0)) {
    const variables = { owner, name: repository.name }
    const issues = await readList(gql, QUERIES.issues, variables, 'issues', 'Issue', ISSUE_LISTS)
    if (ratedSince(issues) === Infinity) continue
    const pulls = await readList(gql, QUERIES.pulls, variables, 'pullRequests', 'PullRequest', PULL_LISTS)
    await readNewComments(gql, pulls)
    rated.push({ name: repository.name.toLowerCase(), issues, pulls })
  }
  return rated
}

async function readStarts(gql, owner, versions) {
  const starts = []
  for (const { version, repository, pull } of versions.filter((item) => item.pull)) {
    const found = (await gql(QUERIES.merged, { owner, name: repository, number: pull })).repository.pullRequest
    // a version whose pull request is not merged has not started.
    starts.push({ version, at: found.mergedAt ? Date.parse(found.mergedAt) : Infinity })
  }
  return starts
}

// the events of one pass, each record with the pass's time. "gql" answers one
// query with its data, or throws.
export async function workPass({ gql, owner, passAt, versions = RULE_VERSIONS }) {
  const starts = await readStarts(gql, owner, versions)
  const { issues, excluded } = workRecords(await readRepositories(gql, owner), { owner, starts })
  const event = (name, fields) => ({ event: name, fields: { pass_at: passAt, ...fields } })
  return {
    items: [
      ...issues.map((fields) => event('agent_usage.work_issue', fields)),
      ...excluded.map((fields) => event('agent_usage.work_excluded', fields)),
    ],
    // sent after the items, so that a query can tell a whole pass from a part.
    pass: event('agent_usage.work_pass', { issue_records: issues.length, excluded_records: excluded.length }),
  }
}
