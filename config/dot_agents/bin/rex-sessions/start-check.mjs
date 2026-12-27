// what a new pane shows about a failed start. the pattern and its exclusions are the start check of the Rex guide.
import { redact } from './errors.mjs';

export const ERROR_PATTERN = /selected model|restricted by your organization|is not available|model is not supported|model_not_found|model rerouted|switched (to|back to)|hit your [a-z0-9 -]*limit|reached your [a-z0-9 -]*limit|usage limit reached|credit balance|out of (usage )?credits|requires usage credits|not logged in|login expired|run \/login|sign in again|sign in with|select login method|authentication required|invalid api key|api error|unexpected status/i;
const NOT_THE_SESSIONS_OWN = /(^|[^a-z0-9_/\\-])(mcp|retrying|reconnecting)($|[^a-z0-9_/\\-])/i;
const CLASSIFIER = /safeguard|safety|flagged|classifier|usage policy/i;
const CATEGORIES = [
  ['sign_in', /not logged in|login expired|run \/login|sign in again|sign in with|select login method|authentication required|invalid api key/i],
  ['usage_limit', /limit|credit/i],
  ['provider_error', /api error|unexpected status/i],
];
const SHOWN_LINES = 3;
const SHOWN_CHARACTERS = 300;
const LAST_LINES = 5;

// a line and the more deeply indented lines after it are one message.
export function messages(screen) {
  const result = [];
  let message = [];
  let base = 0;
  for (const line of [...screen.split('\n'), '']) {
    const indent = line.length - line.trimStart().length;
    if (!line.trim() || !message.length || indent <= base) {
      if (message.length) result.push(message.join(' ').replace(/\s+/g, ' ').trim());
      message = [];
      base = indent;
    }
    if (line.trim()) message.push(line);
  }
  return result;
}

const clipped = line => redact(line).slice(0, SHOWN_CHARACTERS);
const shown = lines => lines.slice(0, SHOWN_LINES).map(clipped);

// what a program that ended left on its pane, for the starter to see why.
export const lastLines = screen => screen.split('\n').map(line => line.trim()).filter(Boolean).slice(-LAST_LINES).map(clipped);

// `ignore` holds names that the launch itself put on the screen, such as the worktree path.
export function checkScreen(screen, ignore = []) {
  let text = screen;
  for (const name of ignore) if (name) text = text.split(name).join(' ');
  const own = messages(text).filter(message => !NOT_THE_SESSIONS_OWN.test(message));
  const isSwitch = (message, index) => /switched/i.test(message) && (CLASSIFIER.test(message) || CLASSIFIER.test(own[index - 1] ?? ''));
  const notices = own.filter(isSwitch);
  const rest = own.filter((message, index) => !isSwitch(message, index));
  // joined, because a terminal program can wrap one error over several messages.
  const match = rest.join(' ').match(ERROR_PATTERN);
  let failure = null;
  if (match) {
    const category = CATEGORIES.find(([, pattern]) => pattern.test(match[0]))?.[0] ?? 'model';
    const lines = rest.filter(message => ERROR_PATTERN.test(message));
    failure = { category, lines: shown(lines.length ? lines : [match[0]]) };
  }
  return { failure, notices: shown(notices) };
}

export function recoveryFor(category, host) {
  if (category !== 'sign_in') return undefined;
  return host === 'codex'
    ? 'Sign in to Codex again with `codex login` in your own terminal.'
    : 'Sign in to Claude Code again: run `claude`, then `/login`, in your own terminal.';
}
