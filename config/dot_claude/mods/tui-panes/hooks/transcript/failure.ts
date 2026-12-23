import { clean } from '../shared/clean'

const DENIALS = [
  /^The user doesn't want to proceed with this tool use\b/,
  /^Permission [^\n]*\b(?:has been|was) denied\b/,
  /^[^\n]*\bwas blocked by a deny rule\b/,
]
const BARE_EXIT_CODE = /^(?:Error: )?(?:Command failed with )?[Ee]xit (?:code|status):? \d+\.?$/
const NAMES_A_FAILURE =
  /error|fail|fatal|panic|exception|not found|no such|cannot|can't|unable to|invalid|denied|refused|rejected/i
const REPORTS_NO_FAILURE = /\b(?:0|no) (?:errors?|failures?|failed)\b/i
const ERROR_TAG = /<\/?tool_use_error>/g

/** the text the model read for a call that errored. */
export function errorText(output: unknown): string {
  if (typeof output === 'string') return clean(output).replace(ERROR_TAG, '').trim()
  const streams = output as { stdout?: unknown; stderr?: unknown } | null | undefined
  const parts = [streams?.stderr, streams?.stdout].filter(part => typeof part === 'string')
  return clean(parts.join('\n')).trim()
}

export function isDenial(text: string): boolean {
  return DENIALS.some(denial => denial.test(text))
}

/** the first line that names an error or failure, else the last one; never a bare exit code. */
export function failureLine(text: string): string {
  const lines = text
    .split('\n')
    .map(line => line.trim())
    .filter(line => line !== '' && !BARE_EXIT_CODE.test(line))
  const named = lines.find(
    line => NAMES_A_FAILURE.test(line) && !REPORTS_NO_FAILURE.test(line),
  )
  return named ?? lines[lines.length - 1] ?? 'failed'
}
