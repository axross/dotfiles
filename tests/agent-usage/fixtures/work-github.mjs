// invented data only: a stand-in for GitHub's GraphQL answers to the work pass.
// "never" marks text that no record may carry.

export const OWNER = 'o'

export const at = (day, hour = 0) => new Date(Date.UTC(2026, 0, day, hour)).toISOString()

const field = (name) => ({ name })

export function rated(value, day) {
  return { createdAt: at(day), value, issueField: field('Complexity') }
}

export function rerated(previousValue, day) {
  return { createdAt: at(day), previousValue, issueField: field('Complexity') }
}

export function session(day, value = 'claude-code:never-session@axmb') {
  return { createdAt: at(day), value, issueField: field('Agent Session ID') }
}

export function resession(previousValue, newValue, day) {
  return { createdAt: at(day), previousValue, newValue, issueField: field('Agent Session ID') }
}

export function issue(number, { created = 1, closed, reason = 'COMPLETED', type, complexity, events = [], sessionNow } = {}) {
  const values = []
  if (complexity) values.push({ option: complexity, field: field('Complexity') })
  if (sessionNow) values.push({ text: 'codex:never-session@axmb', field: field('Agent Session ID') })
  return {
    number,
    title: 'never title',
    state: closed ? 'CLOSED' : 'OPEN',
    stateReason: closed ? reason : null,
    createdAt: at(created),
    closedAt: closed ? at(closed) : null,
    issueType: type ? { name: type } : null,
    issueFieldValues: values,
    timelineItems: events,
  }
}

export function commit(oid, day, { hour = 0, parents = 1 } = {}) {
  return { commit: { oid, authoredDate: at(day, hour), parents: { totalCount: parents } } }
}

export function comment(login, body, day, hour = 0) {
  return { author: { login }, body, createdAt: at(day, hour) }
}

// "inline" counts its new comments and "replies" its answers to earlier ones;
// "head" is the commit that it was left on.
export function review(login, body, day, { hour = 0, inline = 0, replies = 0, head = 'h1' } = {}) {
  const threads = [...Array(replies).fill({ replyTo: { id: 'earlier' } }), ...Array(inline).fill({ replyTo: null })]
  return { author: { login }, body, state: 'COMMENTED', submittedAt: at(day, hour), commit: { oid: head }, comments: { totalCount: inline + replies }, threads }
}

export function closes(repository, number) {
  return { number, repository: { name: repository, owner: { login: OWNER } } }
}

export function pull(number, { title = 'never title', state = 'MERGED', merged = 10, body = '', closing = [], commits, comments = [], reviews = [] } = {}) {
  return {
    number,
    title,
    state,
    mergedAt: state === 'MERGED' ? at(merged) : null,
    body: `never description\n${body}`,
    closingIssuesReferences: closing,
    commits: commits ?? [commit(`c${number}`, merged - 1)],
    comments,
    reviews,
  }
}

// the results in the forms that the rated repositories' reviewers write.
export const SAYS = {
  claudeClean: '## Code review\n\nNo issues found. Checked for bugs and CLAUDE.md compliance. never',
  claudeTally: (important, nits) => `<!-- ai-agent -->\n**${important} important, ${nits} nits**\n\nPost-push review. never finding`,
  codexClean: "<!-- codex-review-receipt:v1 -->\n\nCodex Review: Didn't find any major issues. Keep them coming! never",
  codexSummary: '<!-- codex-pull-request-review-summary -->\n<details><summary><strong>Codex Review Summary</strong></summary> never',
  codexReview: '\n### 💡 Codex Review\n\nHere are some automated review suggestions for this pull request. never',
  codexLimit: 'You have reached your Codex usage limits for code reviews. never',
  notRun: '**Review notice: coverage gap, no review performed on this route** This run could not review this pull request. never',
  skipped: '## Code review Skipped: this pull request is a draft. never',
  partial: '## Code review\n\nPartial coverage only. 0 important, 0 nits in the files read. never',
  request: '@claude review',
}

const LISTS = {
  Issues: ['issueFieldValues', 'timelineItems'],
  Pulls: ['closingIssuesReferences'],
  Details: ['commits', 'comments', 'reviews'],
}

// answers the pass's queries from {name: {issues, pulls}}. "pageSize" splits
// every list, and "change" may alter or refuse an answer.
export function github(repositories, { pageSize = 100, merged = {}, change = (answer) => answer } = {}) {
  const calls = []
  const byId = new Map()
  const named = Object.entries(repositories).map(([name, { issues = [], pulls = [] }]) => {
    const identify = (kind) => (item) => {
      const id = `${name}/${kind}/${item.number}`
      byId.set(id, { ...item, id })
      return byId.get(id)
    }
    const held = pulls.map(identify('pull')).map((pull) => {
      const reviews = pull.reviews.map(({ threads, ...review }, index) => {
        const id = `${pull.id}/review/${index}`
        byId.set(id, { comments: threads })
        return { ...review, id }
      })
      pull.reviews = reviews
      return pull
    })
    return { name, issues: issues.map(identify('issue')), pulls: held }
  })
  const page = (list, after) => {
    const start = Number(after ?? 0)
    const end = start + pageSize
    const hasNextPage = end < list.length
    return { pageInfo: { hasNextPage, endCursor: hasNextPage ? String(end) : null }, nodes: list.slice(start, end) }
  }
  // an item as a query that asks for these lists gives it. a list that the query
  // does not ask for is not there.
  const cut = (item, names) => {
    const asked = Object.fromEntries(names.map((list) => [list, page(item[list], null)]))
    const others = Object.values(LISTS).flat().filter((list) => !names.includes(list))
    return { ...Object.fromEntries(Object.entries(item).filter(([key]) => !others.includes(key))), ...asked }
  }
  const items = (list, after, names) => {
    const found = page(list, after)
    return { ...found, nodes: found.nodes.map((item) => cut(item, names)) }
  }

  const answer = (name, query, variables) => {
    const repository = named.find((item) => item.name === variables.name)
    if (name === 'Repositories') {
      const list = named.map((item) => ({ name: item.name, issues: { totalCount: item.issues.length } }))
      return { repositoryOwner: { repositories: page(list, variables.after) } }
    }
    if (name === 'Issues') return { repository: { issues: items(repository.issues, variables.after, LISTS.Issues) } }
    if (name === 'Pulls') return { repository: { pullRequests: items(repository.pulls, variables.after, LISTS.Pulls) } }
    if (name === 'Details') return { nodes: variables.ids.map((id) => cut(byId.get(id), LISTS.Details)) }
    if (name === 'Inline') return { nodes: variables.ids.map((id) => ({ id, comments: page(byId.get(id).comments, null) })) }
    if (name === 'Merged') return { repository: { pullRequest: { mergedAt: merged[`${variables.name}#${variables.number}`] ?? null } } }
    const list = /\{ (\w+)\(first: 100/.exec(query)[1]
    return { node: { [list]: page(byId.get(variables.id)[list], variables.after) } }
  }
  // the variables of each call, under the query's name.
  const asked = []
  const gql = async (query, variables) => {
    const name = /^query (\w+)/.exec(query)[1]
    calls.push(name)
    asked.push({ name, ...variables })
    return change(answer(name, query, variables), name, calls.length)
  }
  return { gql, calls, asked }
}
