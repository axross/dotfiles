// what a new pane shows about a failed start. the pattern and its exclusions are the start check of the Rex
// guide. only what the host says itself counts: what the session was told, reads and says can hold any words.
import { redact } from './errors.mjs';

const SIGN_IN = /not logged in|login expired|run \/login|sign in again|sign in with|select login method|authentication required|invalid api key/i;
const PROVIDER_ERROR = /api error|unexpected status/i;
// of a model, then of a usage limit.
const MODEL_OR_LIMIT = /selected model|restricted by your organization|is not available|model is not supported|model_not_found|model rerouted|switched (to|back to)|hit your [a-z0-9 -]*limit|reached your [a-z0-9 -]*limit|usage limit reached|credit balance|out of (usage )?credits|requires usage credits/;
export const ERROR_PATTERN = new RegExp([MODEL_OR_LIMIT, SIGN_IN, PROVIDER_ERROR].map(pattern => pattern.source).join('|'), 'i');
const NOT_THE_SESSIONS_OWN = /(^|[^a-z0-9_/\\-])(mcp|retrying|reconnecting)($|[^a-z0-9_/\\-])/i;
const CLASSIFIER = /safeguard|safety|flagged|classifier|usage policy/i;
const CATEGORIES = [
  ['sign_in', SIGN_IN],
  ['usage_limit', /limit|credit/i],
  ['provider_error', PROVIDER_ERROR],
];
// what an API error goes on to say of its cause. only a model, a sign-in or a usage limit lets the other provider
// be tried; any other error of a provider does not.
const API_CAUSES = [
  ['sign_in', /^(?:api error|unexpected status)\W{0,4}401\b|authentication_error|invalid (?:x-)?api[ -]key|token (?:has )?(?:been )?(?:expired|revoked)|not logged in|run \/login|authentication required|sign in again/i],
  ['usage_limit', /usage[ _]limit|rate[ _-]?limit|(?:hit|reached) your [a-z0-9 -]*limit|insufficient_quota|credit balance|out of (?:usage )?credits|requires usage credits/i],
  ['model', /model_not_found|selected model|restricted by your organization|not_found_error.{0,120}?\bmodel\b|\bmodel\b.{0,80}?(?:not found|does not exist|may not exist|is not available|is not supported|not have access)/i],
];
function categoryOf(match, text) {
  const category = CATEGORIES.find(([, pattern]) => pattern.test(match[0]))?.[0] ?? 'model';
  if (category !== 'provider_error') return category;
  const said = text.slice(match.index);
  return API_CAUSES.find(([, pattern]) => pattern.test(said))?.[0] ?? category;
}
// a host can draw its own error as if the session had said it. there, and in what continues something that
// scrolled off, only a message that begins as one of the host's errors or notices do is the host's.
const HOST_MESSAGE = new RegExp(`^(?:${[
  'api error(?::| \\(| \\d{3}| ·)', 'unexpected status \\d{3}', '(?:please )?run /login', 'not logged in(?:$| ?[·.])', 'login expired(?:$| ?[·.])',
  'failed to authenticate', 'oauth (?:access )?token (?:has )?(?:been )?(?:expired|revoked)', 'invalid api key(?:$| ?[·.:])',
  'authentication required(?:$| ?[·.:])', 'sign in again', 'sign in with chatgpt', 'select login method',
  '(?:claude )?(?:ai )?usage limit reached', 'you[’\']?ve (?:hit|reached) your [a-z0-9 -]*limit', 'you[’\']?re out of (?:usage )?credits',
  'your organization (?:is out of (?:usage )?credits|has disabled)', 'credit balance (?:is )?too low', 'out of (?:usage )?credits',
  'there[’\']?s an issue with the selected model', 'the selected model', 'model_not_found', 'model rerouted',
  'switched (?:to|back to) (?:claude\\b|gpt-)', 'claude[’\']?s safeguards',
  '(?:claude[ -](?:fable|opus|sonnet|haiku)|claude-|gpt-)[\\w.\\[\\] -]{0,30}? (?:is (?:not available|restricted)|requires usage credits)',
  'the [\\w.\'"-]{1,60} model is not supported',
].join('|')})`, 'i');

// how a line of a host's screen begins: a prompt, a box or rule, what the session says or does (Claude Code and
// Codex), what a tool answered, and the hosts' own notices and errors.
const PROMPT = /^[❯›]/;
const BOXED = /^[│╭╮╰╯┌┐└┘├┤─]/;
const SAID = /^[⏺●•∴]\s*/;
const RESULT = /^⎿\s*/;
const MARK = /^[∷■⚠⎿]\s*/;

const SHOWN_LINES = 3;
const SHOWN_CHARACTERS = 300;
const LAST_LINES = 5;

// a line and the more deeply indented lines after it are one message.
function messages(screen) {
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

// the screen as the messages that can be the host's own, in groups within which one message can be wrapped
// across several. left out: prompts, boxed tool rows, and what the session says and its tools answer, except a
// message of the session that begins as one of the host's does.
function hostMessages(screen) {
  const groups = [];
  let plain = [];
  let isScrolled = false; // `plain` continues something whose start is off the screen.
  let isTop = true; // no line at the left edge yet.
  let block = null; // the open prompt, or the open message of the session with its `head`.
  const flushPlain = () => {
    let found = messages(plain.join('\n')).map(message => message.replace(MARK, ''));
    if (isScrolled) {
      const start = found.findIndex((message, index) => HOST_MESSAGE.test(found.slice(index).join(' ')));
      found = start < 0 ? [] : found.slice(start);
    }
    if (found.length) groups.push(found);
    plain = [];
    isScrolled = false;
  };
  const closeHead = () => {
    const said = block?.head?.join(' ').replace(/\s+/g, ' ').trim();
    if (said && HOST_MESSAGE.test(said)) groups.push([said]);
    if (block) block.head = null;
  };
  for (const line of screen.split('\n')) {
    const text = line.trimStart();
    const indent = line.length - text.length;
    if (!text) {
      closeHead();
      if (block?.isPrompt) block = null;
      plain.push('');
      continue;
    }
    if (block && indent > block.base && !(block.isPrompt && RESULT.test(text))) {
      if (RESULT.test(text) || BOXED.test(text)) closeHead();
      else block.head?.push(text);
      continue;
    }
    closeHead();
    block = null;
    if (!indent) {
      if (isScrolled) flushPlain();
      isTop = false;
    }
    if (PROMPT.test(text) || BOXED.test(text) || SAID.test(text)) {
      flushPlain();
      if (PROMPT.test(text)) block = { isPrompt: true, base: indent };
      else if (SAID.test(text)) block = { base: indent, head: [text.replace(SAID, '')] };
      continue;
    }
    if (isTop && !plain.some(entry => entry)) isScrolled = true;
    plain.push(line);
  }
  closeHead();
  flushPlain();
  return groups;
}

const clipped = line => redact(line).slice(0, SHOWN_CHARACTERS);
const shown = lines => lines.slice(0, SHOWN_LINES).map(clipped);

// what a program that ended left on its pane, for the starter to see why.
export const lastLines = screen => screen.split('\n').map(line => line.trim()).filter(Boolean).slice(-LAST_LINES).map(clipped);

// `ignore` holds the whole paths that the launch itself put on the screen, such as the worktree's.
export function checkScreen(screen, ignore = []) {
  let text = screen;
  for (const name of ignore) if (name) text = text.split(name).join(' ');
  const groups = hostMessages(text).map(group => group.filter(message => !NOT_THE_SESSIONS_OWN.test(message)));
  const own = groups.flat();
  const isSwitch = (message, index) => /switched/i.test(message) && (CLASSIFIER.test(message) || CLASSIFIER.test(own[index - 1] ?? ''));
  const notices = own.filter(isSwitch);
  // joined within a group, because a terminal program can wrap one error over several messages.
  const rest = groups.map(group => group.filter(message => !notices.includes(message)));
  const errors = rest.flatMap(group => {
    const joined = group.join(' ');
    const match = joined.match(ERROR_PATTERN);
    return match ? [{ match, category: categoryOf(match, joined) }] : [];
  });
  // an error that names its cause says more than one before it that does not.
  const error = errors.find(entry => entry.category !== 'provider_error') ?? errors[0];
  let failure = null;
  if (error) {
    const lines = rest.flat().filter(message => ERROR_PATTERN.test(message));
    failure = { category: error.category, lines: shown(lines.length ? lines : [error.match[0]]) };
  }
  return { failure, notices: shown(notices) };
}

export function recoveryFor(category, host) {
  if (category !== 'sign_in') return undefined;
  return host === 'codex'
    ? 'Sign in to Codex again with `codex login` in your own terminal.'
    : 'Sign in to Claude Code again: run `claude`, then `/login`, in your own terminal.';
}
