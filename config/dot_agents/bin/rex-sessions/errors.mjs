// a refusal is an expected "no": its reason is safe to show the calling agent.
export class Refusal extends Error {}

const URL_CREDENTIALS = /\b([a-z][a-z0-9+.-]*:\/\/)[^/\s@]+@/gi;
const KNOWN_SECRETS = /\b(sk-[A-Za-z0-9_-]{6,}|gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_.-]+)/g;
const EMAILS = /\b[\w.+-]+@[\w-]+(\.[\w-]+)+\b/g;
// a conversation id, whole or cut by a terminal title.
const CONVERSATION_IDS = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{5,12}(\.\.\.)?/gi;

export function redact(text) {
  return String(text)
    .replace(URL_CREDENTIALS, '$1[redacted]@')
    .replace(KNOWN_SECRETS, '[redacted]')
    .replace(CONVERSATION_IDS, '[id]')
    .replace(EMAILS, '[redacted]');
}

// a failure that no answer carries, in fixed words: no content, id or path.
export const reportFailure = failure => process.stderr.write(`rex-sessions: ${failure}\n`);

const REASON_CHARACTERS = 300;

// the text of an unexpected error, as short as an answer carries it.
export const errorReason = (error, length = REASON_CHARACTERS) => redact(error.message).slice(0, length);
