import type { TuiPanesIssue } from '../../types'

// a search for `gh issue edit` names the command without running it.
const SHELL_WORD = String.raw`(?:if|elif|while|until|then|do|else|!)\s+`
const ASSIGNMENT = String.raw`\w+=\S*\s+|\$[\w:]+\s*=\s*`
const COMMAND_START = String.raw`(?:^|[;&|({\n])\s*(?:${SHELL_WORD}|${ASSIGNMENT})*`
const PULL_COMMAND = new RegExp(
  `${COMMAND_START}gh\\s+pr\\s+(?:create|edit|merge|comment|close|reopen|ready|review)\\b`,
)

export function branchIssue(branch: string): number | undefined {
  const match = /(?:^|\/)issue-(\d+)(?:-|$)/.exec(branch)
  return match === null ? undefined : Number(match[1])
}

export function touchesGitHub(command: string): boolean {
  return /\bgh\s+(?:issue|pr)\s+\w+|\bgit\s+(?:-C\s+\S+\s+)?push\b/.test(command)
}

export function runsPullCommand(command: string): boolean {
  return PULL_COMMAND.test(command)
}

const ISSUE_URL = /https:\/\/[\w.-]+\/([\w.-]+\/[\w.-]+)\/issues\/(\d+)/
const ISSUE_COMMAND = new RegExp(`${COMMAND_START}gh\\s+issue\\s+(create|edit|comment)\\b([^\\n;|&]*)`)

export function commandIssue(command: string, printed: string): TuiPanesIssue | undefined {
  const match = ISSUE_COMMAND.exec(command)
  if (match === null) return undefined
  const [, verb, rest = ''] = match
  const url = ISSUE_URL.exec(printed) ?? (verb === 'create' ? null : ISSUE_URL.exec(rest))
  if (url !== null) return { number: Number(url[2]), repo: url[1], url: url[0] }
  if (verb === 'create') return undefined
  const number = /^\s+#?(\d+)\b/.exec(rest)
  if (number === null) return undefined
  const repo = /(?:--repo|-R)[\s=]+["']?([\w.-]+\/[\w.-]+)/.exec(rest)
  return { number: Number(number[1]), ...(repo !== null && { repo: repo[1] }) }
}
