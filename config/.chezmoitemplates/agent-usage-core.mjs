// the rules of the agent usage records, shared by the Claude Code mod and the
// Codex hook: no imports and no I/O, so whatever looks at a disk is passed in.
// chezmoi reads this file as a template, so it never holds two opening braces
// in a row.

export const PHASES = ['planning_research', 'implementation', 'review', 'delivery']

const PLANNING = 'planning_research'
const LATER_EVENTS_LIMIT = 50

export function initialState() {
  return { phase: PLANNING, delivery: null, question: null, questionCount: 0, threads: {} }
}

/** the phase a thread's requests belong to; no thread is the main conversation. */
export function phaseOf(state, thread) {
  if (thread && Object.hasOwn(state.threads, thread)) return state.threads[thread]
  return state.phase
}

/** what to ask GitHub before the state is final: was `pr` merged before `sentAt`? */
export function pendingQuestion(state) {
  const question = state.question
  return question ? { id: question.id, sentAt: question.sentAt, pr: question.pr } : null
}

/**
 * the next state. events: change, subagent_task {thread, agentType},
 * pr_create {isDraft, pr}, pr_ready {pr}, pr_merge {pr}, pr_read, message {occurredAt},
 * merge_answer {id, isMerged: true | false | null}, clear. `thread` names a
 * subagent. any other event leaves the state as it is.
 */
export function step(state, event) {
  if (event.type === 'clear') return initialState()
  if (event.type === 'message') return afterMessage(state, event)
  if (event.type === 'merge_answer') return afterAnswer(state, event)
  const next = advance(state, event)
  if (!state.question) return next
  // kept even where it moves nothing now: the answer may change that.
  const laterEvents = [...state.question.laterEvents, event].slice(-LATER_EVENTS_LIMIT)
  return { ...next, question: { ...state.question, laterEvents } }
}

function afterMessage(state, event) {
  // the message after the one that is still being asked about.
  if (state.question) return { ...state, phase: PLANNING, delivery: null, question: null }
  if (!state.delivery) return state
  if (!state.delivery.shouldAsk) return { ...state, phase: PLANNING, delivery: null }
  const id = state.questionCount + 1
  const question = { id, sentAt: event.occurredAt, pr: state.delivery.pr, threads: state.threads, laterEvents: [] }
  // delivery goes on until GitHub has answered.
  return { ...state, phase: 'delivery', delivery: null, questionCount: id, question }
}

function afterAnswer(state, event) {
  const question = state.question
  if (!question || question.id !== event.id) return state
  const isMerged = event.isMerged === true
  const base = {
    ...state,
    phase: isMerged ? 'delivery' : PLANNING,
    delivery: isMerged ? { shouldAsk: false } : null,
    question: null,
    threads: question.threads,
  }
  // what happened while GitHub was asked counts from the answer's phase.
  return question.laterEvents.reduce(advance, base)
}

function advance(state, event) {
  const to = phase => (state.phase === phase ? state : { ...state, phase })
  // from any phase: a person may say "merge it" after ready, which plans anew.
  const deliver = shouldAsk => ({ ...state, phase: 'delivery', delivery: shouldAsk ? { shouldAsk, pr: event.pr ?? {} } : { shouldAsk } })
  switch (event.type) {
    case 'change':
      return to('implementation')
    case 'subagent_task': {
      const type = String(event.agentType ?? '').split(':').pop()
      let phase = state.phase
      if (type === 'implementer') phase = 'implementation'
      else if (type === 'reviewer' && phase === 'implementation') phase = 'review'
      const threads = { ...state.threads, [event.thread]: phase }
      return { ...state, phase, threads }
    }
    case 'pr_create':
      if (!event.isDraft) return deliver(true)
      return state.phase === 'implementation' ? to('review') : state
    case 'pr_ready':
      return deliver(true)
    case 'pr_merge':
      return deliver(false)
    case 'pr_read': {
      const next = state.phase === PLANNING ? to('review') : state
      if (!event.thread) return next
      return { ...next, threads: { ...next.threads, [event.thread]: 'review' } }
    }
    default:
      return state
  }
}

const MACHINE_MARKERS = [
  '<task-notification',
  '<agent-message',
  '<cross-session-message',
  '<teammate-message',
  '<system-reminder',
  'Another Claude session',
  '[child-session report',
  '[child-session note',
  '[orchestrator notice',
]

const PERSON_ORIGINS = ['composer', 'bridge', 'sdk', 'auto-continuation', 'slack-ping', 'unclassified']

/** whether a submitted message is a person's. the text is only compared. */
export function isPersonMessage({ text = '', origin, isMeta } = {}) {
  if (isMeta) return false
  if (origin) {
    if (origin.kind === 'plugin') return origin.asUser === true
    if (!PERSON_ORIGINS.includes(origin.kind)) return false
  }
  const head = String(text).trimStart()
  return !MACHINE_MARKERS.some(marker => head.startsWith(marker))
}

export function normalizePath(path, isWindows = false) {
  let text = String(path)
  if (isWindows) {
    text = text.replaceAll('\\', '/')
    // the spelling of a drive in Git Bash.
    text = text.replace(/^\/([A-Za-z])(?=\/|$)/, (_, drive) => `${drive.toUpperCase()}:`)
  }
  const root = /^(?:[A-Za-z]:)?\//.exec(text)?.[0] ?? (/^[A-Za-z]:$/.test(text) ? `${text}/` : '')
  const kept = []
  for (const part of text.slice(root.length).split('/')) {
    if (part === '' || part === '.') continue
    if (part === '..' && kept.length > 0 && kept.at(-1) !== '..') kept.pop()
    else if (part !== '..' || !root) kept.push(part)
  }
  return root + kept.join('/') || '.'
}

function isAbsolute(path) {
  return /^(?:[A-Za-z]:)?\//.test(path)
}

/** `path` seen from `dir`, or null where the text cannot settle it. */
function resolvePath(dir, path, isWindows = false) {
  const text = normalizePath(path, isWindows)
  if (isAbsolute(text)) return text
  if (!dir) return null
  return normalizePath(`${dir}/${path}`, isWindows)
}

function isWithin(path, dir, isWindows) {
  const fold = text => (isWindows ? text.toLowerCase() : text)
  return fold(path) === fold(dir) || fold(path).startsWith(`${fold(dir).replace(/\/$/, '')}/`)
}

/**
 * what the rules need to know of the machine. `temporary` takes the values of
 * TMPDIR or TEMP; `claudeHome` and `codexHome` override the usual folders.
 */
export function environment({ home = '', isWindows = false, temporary = [], claudeHome, codexHome } = {}) {
  const clean = path => normalizePath(path, isWindows)
  const base = home ? clean(home) : ''
  const usual = isWindows
    ? [`${base}/AppData/Local/Temp`, 'C:/Windows/Temp', 'C:/tmp']
    : ['/tmp', '/private/tmp', '/var/tmp', '/var/folders', '/private/var/folders', '/dev']
  const given = temporary.filter(Boolean).map(clean).filter(path => path.length > 1)
  return {
    home: base,
    isWindows,
    claudeHome: claudeHome ? clean(claudeHome) : `${base}/.claude`,
    codexHome: codexHome ? clean(codexHome) : `${base}/.codex`,
    temporary: [...usual, ...given, ...given.map(path => `/private${path}`)],
  }
}

function isAgentMemory(path, env) {
  return (
    /\/\.claude\/agent-memory(?:-local)?\//.test(path) ||
    (isWithin(path, `${env.claudeHome}/projects`, env.isWindows) && /\/memory(?:\/|$)/.test(path)) ||
    isWithin(path, `${env.claudeHome}/memory`, env.isWindows) ||
    isWithin(path, `${env.codexHome}/memories`, env.isWindows)
  )
}

function parentsOf(path) {
  const found = []
  for (let at = path.lastIndexOf('/'); at >= 0; at = path.lastIndexOf('/', at - 1)) {
    found.push(path.slice(0, at) || '/')
    if (at === 0) break
  }
  return found
}

/**
 * whether an edit of `path` is a change: inside a Git work tree, outside
 * temporary and agent-memory folders. `exists` may answer with a promise.
 */
async function isWorkFile(path, { exists, env, isDir = false }) {
  if (!path || !isAbsolute(path)) return false
  if (env.temporary.some(dir => isWithin(path, dir, env.isWindows))) return false
  if (/\/\.git(?:\/|$)/.test(path) || isAgentMemory(path, env)) return false
  for (const dir of isDir ? [path, ...parentsOf(path)] : parentsOf(path)) {
    if (await exists(`${dir.replace(/\/$/, '')}/.git`)) return true
  }
  return false
}

const OPERATORS = ['&>>', '<<<', '<<-', '&&', '||', ';;', '|&', '&>', '>>', '>|', '>&', '<<', '<&', '<>', ';', '&', '|', '(', ')', '<', '>']

/**
 * words and operators of `source` from `from`. `isNested` stops at the `)` that
 * closes a substitution.
 */
function tokenize(source, from, isPowershell, home, isNested = false) {
  const tokens = []
  const heredocs = []
  let at = from
  let depth = 0
  let word = null

  const add = (text, isLiteral = false) => {
    word ??= { type: 'word', value: '', isDynamic: false, isQuoted: false }
    word.value += text
    if (isLiteral) word.isQuoted = true
  }
  const addUnsettled = () => {
    add('')
    word.isDynamic = true
  }
  const endWord = () => {
    if (!word) return
    tokens.push(word)
    if (tokens.at(-2)?.value === '<<' || tokens.at(-2)?.value === '<<-') {
      if (tokens.at(-2).type === 'op') heredocs.push({ end: word.value, shouldStripTabs: tokens.at(-2).value === '<<-' })
    }
    word = null
  }
  const operator = value => {
    endWord()
    tokens.push({ type: 'op', value })
  }
  const substitution = start => {
    addUnsettled()
    const inner = tokenize(source, start, isPowershell, home, true)
    at = inner.end
    // `$(` runs commands, unlike `<(` as read here and the arithmetic `$((`.
    if (source[start - 2] === '$' && source[start] !== '(') (word.commands ??= []).push(inner.tokens)
  }
  // a variable after `$`: only the home directory is known.
  const variable = () => {
    const rest = source.slice(at + 1)
    const homeVariable = isPowershell
      ? /^(?:HOME|env:USERPROFILE|env:HOME)(?![\w:])/i.exec(rest)
      : /^(?:HOME(?![\w])|\{HOME\})/.exec(rest)
    if (homeVariable && home) {
      add(home)
      at += 1 + homeVariable[0].length
      return
    }
    const name = (isPowershell ? /^(?:\{[^}]*\}|[A-Za-z_][\w:]*|[$?^_])/ : /^(?:\{[^}]*\}|[A-Za-z_]\w*|[0-9@*#?$!-])/).exec(rest)
    if (!name) {
      add('$')
      at += 1
      return
    }
    addUnsettled()
    word.value += `$${name[0]}`
    at += 1 + name[0].length
  }
  const escape = isPowershell ? '`' : '\\'

  const readDoubleQuoted = () => {
    add('', true)
    at += 1
    while (at < source.length) {
      const char = source[at]
      if (char === '"') {
        if (isPowershell && source[at + 1] === '"') {
          add('"')
          at += 2
          continue
        }
        at += 1
        return
      }
      if (char === escape) {
        const next = source[at + 1] ?? ''
        if (next === '\n') at += 2
        else if (isPowershell || '$`"\\'.includes(next)) {
          add(next)
          at += 2
        } else {
          add(char)
          at += 1
        }
      } else if (char === '$' && source[at + 1] === '(') substitution(at + 2)
      else if (char === '$') variable()
      else if (char === '`') readBackquoted()
      else {
        add(char)
        at += 1
      }
    }
  }
  const readBackquoted = () => {
    addUnsettled()
    at += 1
    while (at < source.length && source[at] !== '`') at += source[at] === '\\' ? 2 : 1
    at += 1
  }
  const readSingleQuoted = () => {
    add('', true)
    at += 1
    while (at < source.length) {
      if (source[at] === "'") {
        if (isPowershell && source[at + 1] === "'") {
          add("'")
          at += 2
          continue
        }
        at += 1
        return
      }
      add(source[at])
      at += 1
    }
  }
  const skipHeredocBodies = () => {
    for (const { end: delimiter, shouldStripTabs } of heredocs.splice(0)) {
      while (at < source.length) {
        const stop = source.indexOf('\n', at)
        const line = source.slice(at, stop < 0 ? source.length : stop)
        const text = shouldStripTabs ? line.replace(/^\t+/, '') : line
        // a substitution may close on the delimiter's own line.
        if (text === delimiter || (text.startsWith(delimiter) && text.slice(delimiter.length).startsWith(')'))) {
          at += line.length - text.length + delimiter.length
          if (source[at] === '\n') at += 1
          break
        }
        at += line.length + 1
      }
    }
  }

  while (at < source.length) {
    const char = source[at]
    const next = source[at + 1] ?? ''
    if (char === ' ' || char === '\t' || char === '\r') {
      endWord()
      at += 1
    } else if (char === '\n') {
      operator('\n')
      at += 1
      skipHeredocBodies()
    } else if (char === escape) {
      if (next === '\n') {
        endWord()
        at += 2
      } else if (next === '\r' && source[at + 2] === '\n') {
        endWord()
        at += 3
      } else {
        add(next, true)
        at += 2
      }
    } else if (isPowershell && char === '<' && next === '#') {
      const stop = source.indexOf('#>', at + 2)
      at = stop < 0 ? source.length : stop + 2
    } else if (isPowershell && char === '@' && (next === "'" || next === '"')) {
      const stop = source.indexOf(`\n${next}@`, at + 2)
      add('', true)
      addUnsettled()
      at = stop < 0 ? source.length : stop + 3
    } else if (char === '#' && !word) {
      const stop = source.indexOf('\n', at)
      at = stop < 0 ? source.length : stop
    } else if (char === "'") readSingleQuoted()
    else if (char === '"') readDoubleQuoted()
    else if (char === '`') readBackquoted()
    else if (char === '$' && next === '(') substitution(at + 2)
    else if (char === '$' && next === "'" && !isPowershell) {
      at += 1
      readSingleQuoted()
      addUnsettled()
    } else if (char === '$') variable()
    else if ((char === '<' || char === '>') && next === '(' && !isPowershell) substitution(at + 2)
    else if (char === '~' && !word && (/^[/\s;&|)]?$/.test(next) || (isPowershell && next === '\\')) && home) {
      add(home)
      at += 1
    } else if (isPowershell && char === '*' && next === '>') {
      at += 1
    } else if (!isPowershell && char === '(' && next === '(' && !word) {
      // arithmetic, whose `>` compares.
      const stop = source.indexOf('))', at + 2)
      at = stop < 0 ? source.length : stop + 2
    } else if (isPowershell && (char === '{' || char === '}')) {
      operator(char)
      at += 1
    } else if (isPowershell && char === ',') {
      endWord()
      at += 1
    } else {
      const found = OPERATORS.find(op => source.startsWith(op, at))
      if (!found) {
        add(char)
        if ('*?['.includes(char)) word.isDynamic = true
        if (char === '{' && /^[^\s}]*(?:,|\.\.)[^\s}]*\}/.test(source.slice(at + 1))) word.isDynamic = true
        at += 1
        continue
      }
      if (found === '(') depth += 1
      if (found === ')') {
        if (depth === 0 && isNested) {
          endWord()
          return { tokens, end: at + 1 }
        }
        depth -= 1
      }
      // `2>` names a descriptor, not a word.
      if (/^[<>]/.test(found) && word && !word.isQuoted && /^\d+$/.test(word.value)) word = null
      operator(found)
      at += found.length
    }
  }
  endWord()
  return { tokens, end: source.length }
}

const SEPARATORS = [';', '\n', '&', ';;']
const JOINS = ['&&', '||', '|', '|&']
const REDIRECTS = ['>', '>>', '>|', '&>', '&>>', '<>', '>&', '<', '<<', '<<-', '<<<', '<&']

/** the simple commands of a script, with the groups around them. */
function commandsOf(tokens) {
  const items = []
  let command = null
  let join = null
  const flush = () => {
    if (command) items.push(command)
    command = null
  }
  const current = () => (command ??= { words: [], redirects: [], join, next: null })
  for (let at = 0; at < tokens.length; at += 1) {
    const token = tokens[at]
    if (token.type === 'word') {
      // the braces of a POSIX group are words to the tokenizer.
      if (!command && !token.isQuoted && (token.value === '{' || token.value === '}')) {
        items.push({ group: token.value, join })
        join = null
      } else current().words.push(token)
    } else if (REDIRECTS.includes(token.value)) {
      // inside `[[ ]]` the angle brackets compare.
      if (command?.words[0]?.value === '[[' && !command.words.some(word => word.value === ']]')) continue
      const target = tokens[at + 1]?.type === 'word' ? tokens[at + 1] : null
      if (target) at += 1
      current().redirects.push({ op: token.value, target })
    } else if (JOINS.includes(token.value) || SEPARATORS.includes(token.value)) {
      // a newline after `&&` or `|` carries on.
      if (token.value === '\n' && !command && JOINS.includes(join)) continue
      if (command) command.next = token.value
      else if (items.at(-1)?.group) items.at(-1).next = token.value
      flush()
      join = token.value
    } else {
      flush()
      items.push({ group: token.value, join })
      join = null
    }
  }
  flush()
  return items
}

/**
 * marks what the text cannot settle: `isSkipped` commands may not have run, and
 * `isDoubtful` ones may have failed although the script succeeded.
 */
function judge(items, isPowershell) {
  let list = []
  const close = () => {
    const or = list.findIndex((command, at) => at > 0 && command.join === '||')
    if (or >= 0) {
      const first = list[or].words[0]?.value
      // `cd dir || exit`: going on proves that the left side succeeded.
      const isGuard = first === 'exit' || first === 'return' || list[or].isGuard
      list.forEach((command, at) => {
        if (at >= or) command.isSkipped = true
        else if (!isGuard) command.isDoubtful = true
      })
    }
    if (list.at(-1)?.next === '&') list.forEach(command => (command.isDoubtful = true))
    list = []
  }
  // the groups that are open, each with whether its commands may not run.
  const openGroups = []
  let control = 0
  for (const [at, item] of items.entries()) {
    if (item.group === '(' || item.group === '{') {
      const isGuard = item.group === '{' && item.join === '||' && isExitGroup(items, at)
      if (isGuard) {
        list.push({ words: [], join: '||', isGuard: true })
        close()
      }
      // a body after `name()` is a definition, and PowerShell's blocks belong to
      // `if`, a loop or a pipeline; `if ($?)` is its `&&`.
      const isFunction = item.group === '{' && items[at - 1]?.group === ')' && items[at - 2]?.group === '('
      const isBlock = isPowershell && item.group === '{' && !isSuccessBlock(items, at)
      openGroups.push(item.join === '||' || isFunction || isBlock)
    } else if (item.group) openGroups.pop()
    if (item.group) continue

    if (!['&&', '||', '|', '|&'].includes(item.join)) close()
    let head = item.words[0]?.value
    while (['then', 'do', 'else', 'elif', 'time'].includes(head)) {
      item.words = item.words.slice(1)
      head = item.words[0]?.value
    }
    if (!isPowershell) {
      if (['if', 'while', 'until', 'for', 'case', 'select'].includes(head)) control += 1
      if (control > 0) item.isSkipped = true
      if (['fi', 'done', 'esac'].includes(head)) control -= 1
    }
    if (head === '!' || head === 'function' || openGroups.includes(true)) item.isSkipped = true
    list.push(item)
  }
  close()
}

/** whether the group that opens at `from` ends the script. */
function isExitGroup(items, from) {
  let depth = 0
  for (const item of items.slice(from)) {
    if (item.group === '{') depth += 1
    if (item.group === '}') depth -= 1
    if (depth === 0) return false
    const head = item.words?.[0]?.value
    if (head === 'exit' || head === 'return') return true
  }
  return false
}

/** whether `if ($?) {` comes right before `at`. */
function isSuccessBlock(items, at) {
  const [test, open, value, close] = items.slice(at - 4, at)
  return at >= 4 && test.words?.[0]?.value.toLowerCase() === 'if' && open.group === '(' && value.words?.[0]?.value === '$?' && close.group === ')'
}

function commandName(value, isPowershell) {
  const name = String(value).replaceAll('\\', '/').split('/').pop()
  if (!isPowershell) return name.replace(/\.exe$/i, '')
  return name.toLowerCase().replace(/\.(?:exe|cmd|ps1)$/, '')
}

/** the words without what only wraps the command: assignments, `env`, `timeout`. */
function unwrap(words, isPowershell) {
  let rest = words
  let dir
  for (;;) {
    const head = rest[0]?.value
    if (head === undefined) return { words: rest, dir }
    if (isPowershell) {
      if (head === '&' || head === '.') rest = rest.slice(1)
      else if (head.startsWith('$') && rest[1]?.value === '=') rest = rest.slice(2)
      else return { words: rest, dir }
      continue
    }
    if (/^[A-Za-z_]\w*\+?=/.test(head)) {
      rest = rest.slice(1)
      continue
    }
    const name = commandName(head, false)
    if (name === 'command' || name === 'builtin' || name === 'exec' || name === 'nohup') {
      // `command -v` only looks a name up.
      if (/^-[vV]$/.test(rest[1]?.value ?? '')) return { words: [], dir }
      rest = rest.slice(1)
    } else if (name === 'env') {
      rest = rest.slice(1)
      while (rest[0]) {
        const value = rest[0].value
        if (value === '-C' || value === '--chdir') {
          dir = rest[1]
          rest = rest.slice(2)
        } else if (value === '-u' || value === '--unset') rest = rest.slice(2)
        else if (value.startsWith('-') || /^[A-Za-z_]\w*=/.test(value)) rest = rest.slice(1)
        else break
      }
    } else if (name === 'timeout' || name === 'nice' || name === 'stdbuf') {
      rest = rest.slice(1)
      while (rest[0]?.value.startsWith('-')) rest = rest.slice(/^-[nks]$/.test(rest[0].value) ? 2 : 1)
      if (name === 'timeout') rest = rest.slice(1)
    } else if (name === 'mise' && (rest[1]?.value === 'x' || rest[1]?.value === 'exec')) {
      const dashes = rest.findIndex(word => word.value === '--')
      if (dashes < 0) return { words: [], dir }
      rest = rest.slice(dashes + 1)
    } else return { words: rest, dir }
  }
}

/** splits arguments into operands and flags; `valued` flags take the next word. */
function parseArguments(args, valued = [], isPowershell = false) {
  const operands = []
  const flags = new Map()
  let isPastFlags = false
  for (let at = 0; at < args.length; at += 1) {
    const word = args[at]
    const value = word.value
    if (isPastFlags || !value.startsWith('-') || value === '-') operands.push(word)
    else if (value === '--') isPastFlags = true
    else {
      const equalsIndex = value.indexOf('=')
      const name = equalsIndex > 0 ? value.slice(0, equalsIndex) : value
      const key = isPowershell ? name.toLowerCase() : name
      if (equalsIndex > 0) flags.set(key, { ...word, value: value.slice(equalsIndex + 1) })
      else if (valued.includes(key)) {
        flags.set(key, args[at + 1] ?? null)
        at += 1
      } else if (!isPowershell && /^-[A-Za-z]{2,}$/.test(value)) {
        // a cluster of short flags; the last may take the next word.
        for (const letter of value.slice(1)) flags.set(`-${letter}`, null)
        const last = `-${value.at(-1)}`
        if (valued.includes(last)) {
          flags.set(last, args[at + 1] ?? null)
          at += 1
        }
      } else flags.set(key, null)
    }
  }
  return { operands, flags, has: (...names) => names.some(name => flags.has(name)) }
}

const SEARCH_VALUES = ['-e', '-f', '-m', '-A', '-B', '-C', '--regexp', '--file', '--max-count', '--after-context', '--before-context', '--context']
const READERS = {
  cat: {},
  head: { valued: ['-n', '-c', '--lines', '--bytes'] },
  tail: { valued: ['-n', '-c', '--lines', '--bytes'] },
  less: {},
  bat: { valued: ['-l', '-r', '-H', '--language', '--line-range', '--highlight-line', '--style', '--theme', '--color', '--paging', '--wrap'] },
  grep: { valued: SEARCH_VALUES, pattern: ['-e', '-f', '--regexp', '--file'] },
  rg: {
    valued: [...SEARCH_VALUES, '-g', '-t', '-T', '-M', '-E', '-r', '-j', '-d', '--glob', '--type', '--type-not', '--max-columns', '--max-depth', '--replace', '--color', '--sort'],
    pattern: ['-e', '-f', '--regexp', '--file', '--files'],
  },
  sed: { valued: ['-e', '-f', '--expression', '--file'], pattern: ['-e', '-f', '--expression', '--file'] },
  treemd: { valued: ['-s', '-q', '-o', '--section', '--query', '--select', '--output', '--theme'] },
  'get-content': {
    valued: ['-path', '-literalpath', '-totalcount', '-head', '-tail', '-first', '-last', '-encoding', '-filter', '-include', '-exclude', '-delimiter', '-readcount', '-stream', '-erroraction'],
    paths: ['-path', '-literalpath'],
  },
}
const POWERSHELL_ALIASES = { gc: 'get-content', cat: 'get-content', type: 'get-content', sc: 'set-content', ac: 'add-content', tee: 'tee-object', sl: 'set-location', cd: 'set-location', chdir: 'set-location', pushd: 'push-location', popd: 'pop-location' }
const WRITERS = ['set-content', 'add-content', 'out-file', 'tee-object']

/** the operands of a `sed`, with BSD's separate empty suffix left out. */
function sedOperands(args) {
  const isInPlace = args.some(word => /^(?:-[A-Za-z]*i|--in-place)/.test(word.value))
  const at = args.findIndex(word => /^-[A-Za-z]*i$/.test(word.value))
  const joined = at >= 0 && args[at + 1]?.value === '' ? args.toSpliced(at + 1, 1) : args
  // `-i.bak` and `-ni` hold no other value, so they go whole.
  const remaining = joined.filter(word => !/^(?:-[A-Za-z]*i|--in-place)/.test(word.value))
  const parsed = parseArguments(remaining, READERS.sed.valued)
  const operands = parsed.has(...READERS.sed.pattern) ? parsed.operands : parsed.operands.slice(1)
  return { isInPlace, operands }
}

const GH_VALUES = {
  create: ['-a', '-b', '-B', '-F', '-H', '-l', '-m', '-p', '-r', '-t', '-T', '-R', '--assignee', '--body', '--base', '--body-file', '--head', '--label', '--milestone', '--project', '--reviewer', '--title', '--template', '--repo', '--recover'],
  ready: ['-R', '--repo'],
  merge: ['-b', '-F', '-t', '-A', '-R', '--body', '--body-file', '--subject', '--author-email', '--match-head-commit', '--repo'],
  diff: ['-R', '--repo', '--color', '-e', '--exclude'],
  checkout: ['-R', '--repo', '-b', '--branch'],
  review: ['-b', '-F', '-R', '--body', '--body-file', '--repo'],
}

function ghAction(args, dir) {
  let rest = args
  let repo
  while (rest[0]?.value.startsWith('-')) {
    const flag = rest[0].value
    if (flag === '-R' || flag === '--repo') repo = rest[1]?.value
    rest = rest.slice(flag === '-R' || flag === '--repo' ? 2 : 1)
  }
  let sub = rest[1]?.value
  if (rest[0]?.value === 'co') {
    sub = 'checkout'
    rest = rest.slice(1)
  } else if (rest[0]?.value === 'pr') rest = rest.slice(2)
  else return null
  if (sub === 'new') sub = 'create'
  if (!Object.hasOwn(GH_VALUES, sub)) return null
  const parsed = parseArguments(rest, GH_VALUES[sub])
  if (parsed.has('--help')) return null
  const named = parsed.flags.get('-R') ?? parsed.flags.get('--repo')
  repo = named && !named.isDynamic ? named.value : repo
  const target = sub === 'create' ? undefined : parsed.operands[0]
  const pr = prune({ target: target && !target.isDynamic ? target.value : undefined, repo, dir: dir ?? undefined })
  if (sub === 'create') {
    if (parsed.has('-w', '--web', '--dry-run', '-h')) return null
    const draftFlag = parsed.flags.get('--draft')
    return { op: 'pr_create', isDraft: parsed.has('-d', '--draft') && draftFlag?.value !== 'false', pr }
  }
  if (sub === 'ready') return parsed.has('--undo') ? null : { op: 'pr_ready', pr }
  // `--auto` waits for the requirements, so nothing says it merged.
  if (sub === 'merge') return parsed.has('--auto', '--disable-auto', '-h') ? null : { op: 'pr_merge', pr }
  if (sub === 'diff') return parsed.has('--name-only', '--web', '-w') ? null : { op: 'pr_read', pr }
  if (sub === 'checkout') return { op: 'pr_read', pr }
  const hasPostFlag = parsed.has('-a', '-c', '-r', '--approve', '--comment', '--request-changes')
  return hasPostFlag ? { op: 'pr_read', pr } : null
}

function prune(object) {
  return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined))
}

/** git's subcommand, with the directory that its global options move it to. */
function gitCommand(args, dir, isWindows) {
  let at = 0
  let here = dir
  while (at < args.length && args[at].value.startsWith('-')) {
    const flag = args[at].value
    if (flag === '-C') {
      const to = args[at + 1]
      here = to && !to.isDynamic ? resolvePath(here, to.value, isWindows) : null
      at += 2
    } else at += ['-c', '--git-dir', '--work-tree', '--namespace', '--config-env'].includes(flag) ? 2 : 1
  }
  return { sub: args[at]?.value, args: args.slice(at + 1), dir: here }
}

/**
 * what a script does that the rules need, in order:
 * `{ op: 'commit' }`, `{ op: 'write', path, isDir }`, `{ op: 'open', path }`,
 * `{ op: 'pr_create', isDraft, pr }` and `pr_ready`, `pr_merge`, `pr_read`.
 * changes and pull requests are those that the script's success proves, and
 * `isUnproven` marks one that needs the output to show it too; files opened are
 * those of commands that certainly ran. the rest is left out.
 */
export function shellActions(script, { shell = 'posix', cwd, env = environment() } = {}) {
  const isPowershell = shell === 'powershell'
  const { tokens } = tokenize(String(script), 0, isPowershell, env.home)
  return tokenActions(tokens, cwd ? normalizePath(cwd, env.isWindows) : null, { isPowershell, env })
}

/**
 * `shellActions` of a script's tokens, run in `from`. `isProven` is that the
 * success of these commands is the whole script's.
 */
function tokenActions(tokens, from, { isPowershell, env, isProven = true }) {
  const isWindows = env.isWindows
  const items = commandsOf(tokens)
  judge(items, isPowershell)
  // only `&&` carries a command's failure on to what follows it.
  let isCarried = isProven
  for (const item of items.filter(one => one.words).reverse()) {
    item.isProven = isCarried
    isCarried &&= item.join === '&&'
  }
  const actions = []
  const stack = []
  let dir = from
  const locate = word => (word && !word.isDynamic && word.value !== '' ? resolvePath(dir, word.value, isWindows) : null)

  for (const item of items) {
    if (item.group === '(') stack.push(dir)
    if (item.group === ')') dir = stack.pop() ?? dir
    if (!item.words) continue
    const { isSkipped, isDoubtful } = item
    if (isSkipped) {
      if (/^(?:cd|set-location|pushd|push-location)$/i.test(item.words[0]?.value ?? '')) dir = null
      continue
    }
    const isSure = !isDoubtful
    const isPiped = item.join === '|' || item.next === '|'
    const write = (word, isDir = false) => {
      const path = locate(word)
      if (isSure && path && !/^\/dev(?:\/|$)/.test(path) && !/(?:^|\/)(?:\$null|nul)$/i.test(word.value)) actions.push({ op: 'write', path, isDir })
    }
    for (const { op, target } of item.redirects) {
      if (!target || !op.includes('>')) continue
      // `2>&1` and `>&-` copy or close a descriptor.
      if (op === '>&' && /^(?:\d+|-)$/.test(target.value)) continue
      write(target)
    }
    // `name=$(commands)` succeeds or fails as the last substitution's commands do.
    if (!isPowershell && isSure && item.words.every(word => /^[A-Za-z_]\w*\+?=/.test(word.value))) {
      const inner = item.words.flatMap(word => word.commands ?? []).at(-1)
      if (inner) actions.push(...tokenActions(inner, dir, { isPowershell, env, isProven: item.isProven }))
    }

    const unwrapped = unwrap(item.words, isPowershell)
    const [head, ...args] = unwrapped.words
    if (!head || head.isDynamic) continue
    let name = commandName(head.value, isPowershell)
    if (isPowershell) name = POWERSHELL_ALIASES[name] ?? name
    const outer = dir
    if (unwrapped.dir) dir = locate(unwrapped.dir)

    if (name === 'cd' || name === 'pushd' || name === 'set-location' || name === 'push-location') {
      if (!isPiped) {
        const to = parseArguments(args, ['-path', '-literalpath'], isPowershell)
        const word = to.operands[0] ?? to.flags.get('-path') ?? to.flags.get('-literalpath')
        if (word) dir = isSure ? locate(word) : null
        else dir = isSure && args.length === 0 && env.home ? env.home : null
      }
      continue
    }
    if (name === 'popd' || name === 'pop-location') dir = null
    else if (name === 'git') {
      const git = gitCommand(args, dir, isWindows)
      const flags = parseArguments(git.args, ['-m', '-F', '-C', '-c', '--message', '--file', '--author', '--date', '--directory'])
      if (git.sub === 'commit' && isSure && !flags.has('--dry-run', '--help', '-h', '--short', '--porcelain')) {
        // a pipeline succeeds where its last command does.
        actions.push(['|', '|&'].includes(item.next) ? { op: 'commit', isUnproven: true } : { op: 'commit' })
      }
      if (git.sub === 'apply' && isSure && git.dir && !flags.has('--check', '--stat', '--numstat', '--summary', '--cached', '--help')) {
        actions.push({ op: 'write', path: git.dir, isDir: true })
      }
    } else if (name === 'gh') {
      const action = ghAction(args, dir)
      if (action && isSure) actions.push(item.isProven || action.op === 'pr_read' ? action : { ...action, isUnproven: true })
    } else if (name === 'tee') {
      for (const word of parseArguments(args).operands) write(word)
    } else if ((name === 'cp' || name === 'mv') && !isPowershell) {
      const flags = parseArguments(args, ['-t', '-S', '--target-directory', '--suffix'])
      const target = flags.flags.get('-t') ?? flags.flags.get('--target-directory') ?? (flags.operands.length > 1 ? flags.operands.at(-1) : undefined)
      // the target may be a folder, the work tree's own root included.
      if (!flags.has('--help', '--version')) write(target, true)
    } else if (name === 'patch' && !isPowershell) {
      const flags = parseArguments(args, ['-d', '-i', '-p', '--directory', '--input'])
      if (!flags.has('--dry-run', '--help')) {
        const to = flags.flags.get('-d') ?? flags.flags.get('--directory')
        write(to ?? { value: '.', isDynamic: false }, true)
      }
    } else if (name === 'perl' && args.some(word => /^-[a-z0]*i/.test(word.value))) {
      const flags = parseArguments(args, ['-e', '-E', '-I', '-M'])
      const hasScriptFlag = args.some(word => /^-[a-z0]*[eE]$/.test(word.value))
      for (const word of flags.operands.slice(hasScriptFlag ? 0 : 1)) write(word)
    } else if (WRITERS.includes(name) && isPowershell) {
      const flags = parseArguments(args, ['-path', '-filepath', '-literalpath', '-value', '-encoding', '-inputobject', '-variable', '-width'], true)
      write(flags.flags.get('-path') ?? flags.flags.get('-filepath') ?? flags.flags.get('-literalpath') ?? flags.operands[0])
    } else if (Object.hasOwn(READERS, name)) {
      const reader = READERS[name]
      let operands
      if (name === 'sed') {
        const sed = sedOperands(args)
        if (sed.isInPlace) for (const word of sed.operands) write(word)
        operands = sed.operands
      } else {
        const parsed = parseArguments(args, reader.valued, isPowershell)
        operands = reader.pattern && !parsed.has(...reader.pattern) ? parsed.operands.slice(1) : parsed.operands
        for (const flag of reader.paths ?? []) {
          if (parsed.flags.get(flag)) operands = [parsed.flags.get(flag), ...operands]
        }
      }
      for (const word of operands) {
        const path = locate(word)
        if (path) actions.push({ op: 'open', path })
      }
    }
    if (unwrapped.dir) dir = outer
  }
  return actions
}

const PULL_URL = /https:\/\/[\w.-]+\/[\w.-]+\/[\w.-]+\/pull\/\d+/

/** the pull request that a command or a call named, preferring its URL. */
function pullRef(pr, output) {
  const text = String(output ?? '')
  const named = /(?:^|[\s(])([\w.-]+\/[\w.-]+)#(\d+)(?![\w#])/.exec(text)
  const url = PULL_URL.exec(pr?.target ?? '')?.[0] ?? PULL_URL.exec(text)?.[0]
  if (url && !(pr?.target && !url.endsWith(`/${pr.target}`) && /^\d+$/.test(pr.target))) return { target: url }
  if (named && (!pr?.target || pr.target === named[2])) return { target: named[2], repo: named[1] }
  return pr ?? {}
}

/** gh's arguments that ask GitHub about `pr`; run it in `pr.dir` where that is set. */
export function pullViewArgs(pr = {}) {
  const target = pr.target && !String(pr.target).startsWith('-') ? [String(pr.target)] : []
  const repo = pr.repo && !String(pr.repo).startsWith('-') ? ['--repo', String(pr.repo)] : []
  return ['pr', 'view', ...target, ...repo, '--json', 'state,mergedAt']
}

/** where mise keeps the gh that it installed. */
export function ghInstall({ home, isWindows }, localAppData) {
  const data = isWindows ? localAppData || `${home}/AppData/Local` : `${home}/.local/share`
  return `${data}/mise/installs/gh/latest`
}

// a filesystem root holds every folder, so only itself counts there: launchd
// starts a job in `/`.
function isInWorkFolder(folder, work, isWindows) {
  return isWithin(folder, work, isWindows) && (folder.length === work.length || !/^(?:[A-Za-z]:)?\/$/.test(work))
}

/**
 * where `program` may be on `searchPath`, in its order. only an absolute entry
 * outside the working folders counts, so that a repository cannot supply the
 * program that reads it.
 */
export function pathCandidates(program, { searchPath = '', workFolders, isWindows }) {
  const absolute = isWindows ? /^(?:[A-Za-z]:[\\/]|\\\\)/ : /^\//
  const works = workFolders.filter(Boolean).map(folder => normalizePath(folder, isWindows))
  const isOutside = entry => !works.some(work => isInWorkFolder(normalizePath(entry, isWindows), work, isWindows))
  return String(searchPath)
    .split(isWindows ? ';' : ':')
    .map(entry => (isWindows ? entry.replaceAll('"', '') : entry))
    .filter(entry => absolute.test(entry) && isOutside(entry))
    .map(entry => `${entry.replace(isWindows ? /[\\/]+$/ : /\/+$/, '')}/${program}${isWindows ? '.exe' : ''}`)
}

/**
 * where gh's program may be: in mise's `install`, given the names in that
 * folder, then on PATH as `search` gives it. macOS's release archive keeps a
 * folder of its own inside the install.
 */
export function ghCandidates(install, names, search) {
  const program = search.isWindows ? 'gh.exe' : 'gh'
  const installed = ['', ...names.map(name => `${name}/`)].map(folder => `${install}/${folder}bin/${program}`)
  return [...installed, ...pathCandidates('gh', search)]
}

/** from gh's answer: whether merged before `sentAt` (milliseconds); null where it says nothing. */
export function isMergedBefore(stdout, sentAt) {
  try {
    const { state, mergedAt } = JSON.parse(stdout)
    if (typeof state !== 'string') return null
    return state === 'MERGED' && Date.parse(mergedAt) <= sentAt
  } catch {
    return null
  }
}

// the connector tools whose call the rules count, under the action that Alloy's
// rules and docs/agent-usage-telemetry.md give each; a test holds them together.
export const CONNECTOR_WRITES = {
  'github.pr.create': ['create_pull_request'],
  'github.pr.update': ['update_pull_request', 'mark_pull_request_ready_for_review'],
  'github.pr.merge': ['merge_pull_request'],
  'github.pr.review': ['add_review_to_pr', 'create_pull_request_review', 'create_and_submit_pull_request_review', 'submit_pending_pull_request_review', 'pull_request_review_write'],
}
const CONNECTOR_DIFFS = ['get_pr_diff', 'fetch_pr_patch', 'get_pull_request_diff', 'get_pull_request_files']
const CONNECTOR_MAY_DIFF = ['fetch_pr', 'get_pr_info']

/** the GitHub tool of a connector call, or null for any other server's. */
function githubTool(server, tool) {
  const [prefix, ...rest] = String(tool).split('.')
  if (prefix === 'github' && rest.length > 0) return rest.join('.')
  return /github/i.test(server) ? String(tool) : null
}

/** the events of a connector call that succeeded; `output` is what it answered. */
function connectorEvents({ server, tool, args = {}, output = '', isOk = true }) {
  const name = githubTool(server, tool)
  if (!isOk || !name) return []
  const number = args.pr_number ?? args.pullNumber ?? args.pull_number
  const repo = args.repo_full_name ?? args.repository_full_name ?? (args.owner && args.repo ? `${args.owner}/${args.repo}` : undefined)
  const given = prune({ target: number === undefined ? undefined : String(number), repo })
  const event = (type, more = {}) => [{ type, pr: pullRef(given, output), ...more }]
  const isWrite = action => CONNECTOR_WRITES[action].includes(name)
  if (isWrite('github.pr.create')) {
    // the answer names the new pull request; its body may name others.
    return event('pr_create', { isDraft: args.draft === true || args.draft === 'true' })
  }
  if (isWrite('github.pr.update')) {
    // the general update tool also changes a title or a body.
    return name !== 'update_pull_request' || args.draft === false ? event('pr_ready') : []
  }
  if (isWrite('github.pr.merge')) return event('pr_merge')
  if (CONNECTOR_DIFFS.includes(name)) return event('pr_read')
  if (name === 'pull_request_read') return /diff|files/.test(args.method ?? '') ? event('pr_read') : []
  // these carry the diff only sometimes.
  if (CONNECTOR_MAY_DIFF.includes(name)) return /@@ -\d/.test(output) ? event('pr_read') : []
  if (isWrite('github.pr.review')) {
    // without an action or event the review stays pending.
    const isPosted = name === 'create_and_submit_pull_request_review' || name === 'submit_pending_pull_request_review' || args.method === 'submit_pending' || Boolean(args.action ?? args.event)
    return isPosted ? event('pr_read') : []
  }
  return []
}

/** whether the output shows that a command, whose status the script hides, succeeded. */
function isShown(op, output) {
  // gh prints nothing for a merge outside a terminal.
  const signs = { commit: /^\[[^\]\n]* [0-9a-f]{7,40}\] /m, pr_create: PULL_URL, pr_ready: /is marked as "ready for review"/ }
  return signs[op]?.test(output) ?? false
}

/**
 * the events of a shell script. `isOk` is that it succeeded and `hasRun` that
 * it ran at all; `output` is what it printed. `skill_open {path}` names a file
 * that a reader opened, a skill's or not.
 */
export async function shellEvents(script, { shell, cwd, env, exists, isOk = true, hasRun = isOk, output = '' }) {
  const events = []
  for (const action of shellActions(script, { shell, cwd, env })) {
    if (action.op === 'open') {
      if (hasRun) events.push({ type: 'skill_open', path: action.path })
    } else if (!isOk || (action.isUnproven && !isShown(action.op, output))) continue
    else if (action.op === 'commit') events.push({ type: 'change' })
    else if (action.op === 'write') {
      if (await isWorkFile(action.path, { exists, env, isDir: action.isDir })) events.push({ type: 'change' })
    } else {
      const pr = pullRef(action.pr, output)
      events.push(prune({ type: action.op, isDraft: action.isDraft, pr }))
    }
  }
  return events
}

const EDIT_TOOLS = ['Edit', 'Write', 'MultiEdit', 'NotebookEdit']

/**
 * Claude Code's adapter: a finished tool call to events. `call` is
 * `{ tool, input, isOk, hasRun, output, agentId }`. subagents and messages are not
 * tool calls; their events are made where the mod sees them.
 */
export async function claudeToolEvents(call, { cwd, env, exists }) {
  const { tool, input = {}, isOk = true, hasRun = isOk, output = '' } = call
  let events = []
  if (EDIT_TOOLS.includes(tool)) {
    const file = input.file_path ?? input.notebook_path
    const path = file ? resolvePath(cwd, file, env.isWindows) : null
    if (isOk && (await isWorkFile(path, { exists, env }))) events = [{ type: 'change' }]
  } else if (tool === 'Read') {
    const path = input.file_path ? resolvePath(cwd, input.file_path, env.isWindows) : null
    if (isOk && path) events = [{ type: 'skill_open', path }]
  } else if (tool === 'Bash' || tool === 'PowerShell') {
    const shell = tool === 'PowerShell' ? 'powershell' : 'posix'
    events = await shellEvents(input.command ?? '', { shell, cwd, env, exists, isOk, hasRun, output })
  } else if (String(tool).startsWith('mcp__')) {
    const [, server, ...name] = String(tool).split('__')
    events = connectorEvents({ server, tool: name.join('__'), args: input, output, isOk })
  }
  return call.agentId ? events.map(event => ({ ...event, thread: call.agentId })) : events
}

/** a Codex log's thread, from the payload of its first `session_meta` entry. */
export function codexThreadMeta(payload = {}) {
  const subagent = payload.source?.subagent
  let origin = 'main'
  if (subagent?.other === 'guardian' || payload.thread_source === 'guardian_review') origin = 'approval_review'
  else if (subagent) origin = 'subagent'
  return {
    threadId: payload.id,
    sessionId: payload.session_id ?? payload.id,
    origin,
    agentType: payload.agent_role ?? subagent?.thread_spawn?.agent_role ?? null,
    historyStartOrdinal: payload.subagent_history_start_ordinal ?? null,
    cwd: payload.cwd ?? null,
  }
}

/** a subagent's copy of its parent's history, which is not its own work. */
export function isCodexInherited(entry, meta) {
  return meta.historyStartOrdinal !== null && entry.ordinal < meta.historyStartOrdinal
}

const CODEX_CALLS_LIMIT = 200

function codexShell(command) {
  if (!Array.isArray(command) || command.length === 0) return null
  const name = commandName(command[0], true)
  if (['zsh', 'bash', 'sh'].includes(name)) {
    const at = command.findIndex((part, index) => index > 0 && /^-[a-z]*c$/.test(part))
    return at > 0 ? { shell: 'posix', script: command[at + 1] ?? '' } : null
  }
  if (name === 'pwsh' || name === 'powershell') {
    const at = command.findIndex((part, index) => index > 0 && /^-(?:c|command)$/i.test(part))
    return at > 0 ? { shell: 'powershell', script: command.slice(at + 1).join(' ') } : null
  }
  // no shell: the words are the command, so each is quoted.
  return { shell: 'posix', script: command.map(part => `'${String(part).replaceAll("'", "'\\''")}'`).join(' ') }
}

function textOf(content) {
  return (content ?? []).map(part => part?.text ?? '').join('')
}

/** a folder or file as a log names it: a path, or a `file://` URL, as a command's folder is. */
export function codexPath(value) {
  if (!String(value ?? '').startsWith('file://')) return value
  const url = new URL(value)
  const path = decodeURIComponent(url.pathname)
  return url.host ? `//${url.host}${path}` : path.replace(/^\/(?=[A-Za-z]:)/, '')
}

/**
 * Codex's adapter: one log entry to events, each with `occurredAt` in milliseconds and,
 * outside the main thread, `thread`. merge the entries of a session's logs by
 * time before applying them. `calls` is a plain object that the caller keeps
 * per log, and `agentTypeOf` gives a subagent's type from its own log.
 */
export async function codexEvents(entry, { meta, calls, env, exists, agentTypeOf }) {
  if (isCodexInherited(entry, meta)) return []
  const payload = entry.payload ?? {}
  const occurredAt = Date.parse(entry.timestamp)
  const stamp = events => events.map(event => prune({ ...event, occurredAt, thread: meta.origin === 'main' ? undefined : meta.threadId }))

  if (entry.type === 'response_item') {
    if (payload.type === 'function_call') {
      calls[payload.call_id] = payload.name
      const known = Object.keys(calls)
      if (known.length > CODEX_CALLS_LIMIT) delete calls[known[0]]
      return []
    }
    // a skill that Codex inserts itself.
    if (payload.type !== 'message' || payload.role !== 'user') return []
    const paths = (payload.content ?? []).map(part => /^<skill>\s*<name>[^<\n]*<\/name>\s*<path>([^<\n]+)<\/path>/.exec(part?.text ?? '')?.[1])
    return stamp(paths.filter(Boolean).map(path => ({ type: 'skill_open', path: normalizePath(codexPath(path), env.isWindows) })))
  }
  if (entry.type !== 'event_msg' || payload.type !== 'item_completed') return []
  const item = payload.item ?? {}
  const events = []

  if (item.type === 'CommandExecution') {
    const run = codexShell(item.command)
    if (run) {
      const hasRun = Number.isInteger(item.exit_code)
      const isOk = item.status === 'completed' && item.exit_code === 0
      events.push(...(await shellEvents(run.script, { shell: run.shell, cwd: codexPath(item.cwd), env, exists, isOk, hasRun, output: item.aggregated_output })))
    }
  } else if (item.type === 'FileChange' && item.status === 'completed') {
    for (const [file, change] of Object.entries(item.changes ?? {})) {
      const path = resolvePath(meta.cwd, change?.move_path ?? file, env.isWindows)
      if (await isWorkFile(path, { exists, env })) {
        events.push({ type: 'change' })
        break
      }
    }
  } else if (item.type === 'McpToolCall') {
    const isOk = item.status === 'completed' && !item.result?.isError
    // the address of what was made or changed comes first; a body may name others.
    const output = `${item.result?.structuredContent?.url ?? ''} ${textOf(item.result?.content)}`
    events.push(...connectorEvents({ server: item.server, tool: item.tool, args: item.arguments ?? {}, output, isOk }))
  } else if (item.type === 'SubAgentActivity') {
    // a message without a turn is no new task.
    if (item.kind === 'started' || (item.kind === 'interacted' && calls[item.id] === 'followup_task')) {
      const agentType = await agentTypeOf(item.agent_thread_id)
      return [{ type: 'subagent_task', thread: item.agent_thread_id, agentType, occurredAt }]
    }
  } else if (item.type === 'UserMessage') {
    for (const part of item.content ?? []) {
      if (part?.type === 'skill' && part.path) events.push({ type: 'skill_open', path: normalizePath(codexPath(part.path), env.isWindows) })
    }
    if (meta.origin === 'main' && isPersonMessage({ text: textOf(item.content) })) events.push({ type: 'message' })
  }
  // an approval review reads and runs things to judge them: none of it moves a phase.
  return stamp(meta.origin === 'approval_review' ? events.filter(event => event.type === 'skill_open') : events)
}

const SKILL_FOLDERS = ['.agents', '.claude', '.codex']

async function isSkillRoot(parts, at, { exists, env }) {
  const root = parts.slice(0, at + 1).join('/')
  const holder = parts.slice(0, at).join('/')
  const base = parts.slice(0, at - 1).join('/')
  if (SKILL_FOLDERS.includes(parts[at - 1])) {
    if (isWithin(base || '/', env.home, env.isWindows) && base.length === env.home.length) return true
    if (await exists(`${base}/.git`)) return true
  }
  if (root === `${env.claudeHome}/skills` || root === `${env.codexHome}/skills`) return true
  if ([env.claudeHome, env.codexHome].some(dir => isWithin(root, `${dir}/plugins`, env.isWindows))) return true
  return (await exists(`${holder}/.claude-plugin/plugin.json`)) || (await exists(`${holder}/.codex-plugin/plugin.json`))
}

/**
 * `{ skillName, fileKind, fileName, skillDir }` for an absolute path of a
 * skill's Markdown file that exists, else null.
 */
export async function classifySkillFile(path, { exists, env }) {
  if (!path || !isAbsolute(path) || !/\.md$/i.test(path)) return null
  const parts = path.split('/')
  for (let at = 1; at < parts.length - 2; at += 1) {
    if (parts[at] !== 'skills' || !(await isSkillRoot(parts, at, { exists, env }))) continue
    for (let end = parts.length - 1; end > at + 1; end -= 1) {
      const skillDir = parts.slice(0, end).join('/')
      if (!(await exists(`${skillDir}/SKILL.md`))) continue
      if (!(await exists(path))) return null
      return {
        skillName: parts[end - 1],
        fileKind: path === `${skillDir}/SKILL.md` ? 'body' : 'reference',
        fileName: parts.at(-1),
        skillDir,
      }
    }
  }
  return null
}

const REFERENCE_DEPTH = 5

/**
 * the skill's reference files in total. `list` gives a folder's entries as
 * `{ name, kind: 'file' | 'dir', size }`, links followed.
 */
export async function referenceTotals(skillDir, { list }) {
  let count = 0
  let bytes = 0
  const walk = async (dir, depth) => {
    const entries = await list(dir)
    // a folder with its own SKILL.md is another skill.
    if (depth > 0 && entries.some(entry => entry.name === 'SKILL.md')) return
    for (const entry of entries) {
      if (entry.kind === 'dir' && depth < REFERENCE_DEPTH && entry.name !== 'node_modules') await walk(`${dir}/${entry.name}`, depth + 1)
      else if (entry.kind === 'file' && /\.md$/i.test(entry.name) && entry.name !== 'SKILL.md') {
        count += 1
        bytes += entry.size
      }
    }
  }
  await walk(skillDir, 0)
  return { count, bytes }
}

/** a short, stable ID for what the parts name; no path leaves through it. */
function hashId(...parts) {
  const text = JSON.stringify(parts)
  // the seeds and multipliers are the public cyrb53 string hash's; the hash only
  // has to keep IDs apart, not to resist anyone.
  let first = 0xdeadbeef
  let second = 0x41c6ce57
  for (let at = 0; at < text.length; at += 1) {
    const code = text.charCodeAt(at)
    first = Math.imul(first ^ code, 2654435761)
    second = Math.imul(second ^ code, 1597334677)
  }
  first = Math.imul(first ^ (first >>> 16), 2246822507) ^ Math.imul(second ^ (second >>> 13), 3266489909)
  second = Math.imul(second ^ (second >>> 16), 2246822507) ^ Math.imul(first ^ (first >>> 13), 3266489909)
  return [second, first].map(half => (half >>> 0).toString(16).padStart(8, '0')).join('')
}

/** one thread, one file, between two compactions: counted once. */
export function skillKey({ session, thread, file, compactions = 0 }) {
  return `skill:${hashId(session, thread, file, compactions)}`
}

/** the lowercased last segment of a remote URL without ".git"; "" for a local path. */
export function repositoryName(remote) {
  const url = String(remote ?? '').trim().replace(/\/+$/, '')
  if (url === '' || /^(?:[/.~]|file:)/.test(url)) return ''
  if (url.includes('://') ? !/^[^:]+:\/\/[^/]*\//.test(url) : !/^[^/:]{2,}:/.test(url)) return ''
  const name = url.split(/[/:]/).pop().toLowerCase().replace(/\.git$/, '')
  return /^[a-z0-9_.-]{1,100}$/.test(name) && /[a-z0-9]/.test(name) ? name : ''
}

const NANOS_PER_MS = 1_000_000n

/**
 * stamps each OTLP log record with `loggedAtOf(record, index)` in milliseconds,
 * those of one millisecond a nanosecond apart, as Loki may keep only one of two
 * alike.
 */
export function stampLogRecords(logRecords, loggedAtOf) {
  const counts = new Map()
  for (const [index, record] of logRecords.entries()) {
    const loggedAt = Math.trunc(loggedAtOf(record, index))
    const nth = counts.get(loggedAt) ?? 0
    counts.set(loggedAt, nth + 1)
    record.timeUnixNano = String(BigInt(loggedAt) * NANOS_PER_MS + BigInt(nth))
  }
}

/** the time that an OTLP log record is stamped with, in milliseconds. */
export function stampedAt(record) {
  return Number(record.timeUnixNano) / Number(NANOS_PER_MS)
}

/** an OTLP attribute of each field that has a value. */
function attributesOf(fields) {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && value !== '')
    .map(([key, value]) => ({
      key,
      value: Number.isInteger(value) ? { intValue: String(value) } : typeof value === 'number' ? { doubleValue: value } : { stringValue: String(value) },
    }))
}

/**
 * an OTLP/JSON log request of `records`, each `{ event, fields, loggedAt }`;
 * empty values are left out.
 */
export function batchLogRequest(records) {
  const logRecords = records.map(({ event, fields }) => ({ timeUnixNano: '', attributes: attributesOf({ 'event.name': event, ...fields }) }))
  stampLogRecords(logRecords, (_, index) => records[index].loggedAt)
  const resource = { attributes: [{ key: 'service.name', value: { stringValue: 'agent-usage-sender' } }] }
  return { resourceLogs: [{ resource, scopeLogs: [{ logRecords }] }] }
}

/** `batchLogRequest` of one record. */
export function logRequest(event, fields, loggedAt) {
  return batchLogRequest([{ event, fields, loggedAt }])
}

// where Alloy listens for records.
const ALLOY_PORT = '43180'

/** the loopback address that records go to; the override is digits only. */
export function logsUrl(port) {
  return `http://127.0.0.1:${/^\d{1,5}$/.test(port ?? '') ? port : ALLOY_PORT}/v1/logs`
}
