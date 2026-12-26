// runs the review's gh calls outside the reviewer's shell, which therefore holds no token.
// "start" is the SessionStart hook, and "serve" is the process that it leaves running.
import { execFile, execFileSync, spawn } from 'node:child_process'
import { appendFileSync, writeFileSync } from 'node:fs'
import http from 'node:http'
import { join } from 'node:path'

const [mode, folder, repository, pullRequest, gh] = process.argv.slice(2)
const record = line => appendFileSync(join(folder, 'calls'), `${line}\n`)
export const quote = text => `'${text.replaceAll("'", `'\\''`)}'`

// what each gh pr command accepts, with a value and without one
const VALUE_OPTIONS = {
  view: ['--repo', '--json', '--jq', '--template'],
  diff: ['--repo', '--color', '--exclude'],
  comment: ['--repo', '--body'],
}
const FLAGS = { view: ['-c', '--comments'], diff: ['--name-only', '--patch'], comment: [] }
const LONG_FORMS = { '-R': '--repo', '-q': '--jq', '-t': '--template', '-b': '--body', '-e': '--exclude' }
const REPOSITORY = /^[\w.-]+\/[\w.-]+$/
const PR_URL = /^https:\/\/github\.com\/([\w.-]+\/[\w.-]+)\/pull\/(\d+)$/

// returns the arguments for the real gh and the --jq filter for the client, or throws the reason
function check(args) {
  if (!Array.isArray(args) || args.some(argument => typeof argument !== 'string')) throw 'the call is not readable'
  const [group, command, ...rest] = args
  if (group !== 'pr' || !Object.hasOwn(VALUE_OPTIONS, command)) throw `"gh ${[group, command].join(' ').trim()}" is not available`
  if (rest.length === 1 && rest[0] === '--help') return { args: ['pr', command, '--help'] }
  const passed = [], values = {}
  let target
  while (rest.length) {
    let option = rest.shift(), value
    const typed = option
    const attached = /^(--[^=]+)=(.*)$/s.exec(option) ?? /^(-[Rqtbe])(?=.)=?(.*)$/s.exec(option)
    if (attached) [, option, value] = attached
    if (Object.hasOwn(LONG_FORMS, option)) option = LONG_FORMS[option]
    if (VALUE_OPTIONS[command].includes(option)) {
      value ??= rest.shift()
      if (value === undefined) throw `${option} has no value`
      values[option] = value
      // --repo and --body are added below, and the client applies --jq
      if (!['--repo', '--jq', '--body'].includes(option)) passed.push(`${option}=${value}`)
    } else if (FLAGS[command].includes(option) && value === undefined) passed.push(option)
    else if (option.startsWith('-')) throw `${typed} is not available`
    else if (target === undefined && (/^\d+$/.test(option) || PR_URL.test(option))) target = option
    else throw 'name one pull request by number or URL'
  }
  if (target === undefined) throw 'name the pull request'
  if (values['--jq'] !== undefined && values['--json'] === undefined) throw '--jq needs --json'
  const [, urlRepository, urlNumber] = PR_URL.exec(target) ?? []
  const repo = urlRepository ?? (values['--repo'] ?? repository).replace(/^(https:\/\/)?github\.com\//, '')
  if (!REPOSITORY.test(repo)) throw 'a repository is OWNER/REPO'
  const number = urlNumber ?? target
  if (command === 'comment') {
    if (repo.toLowerCase() !== repository.toLowerCase() || number !== pullRequest) throw 'a comment goes to the reviewed pull request'
    if (values['--body'] === undefined) throw 'a comment needs --body'
    passed.push(`--body=${values['--body']}`)
  }
  return { args: ['pr', command, number, `--repo=github.com/${repo}`, ...passed], filter: values['--jq'] }
}

function serve(token) {
  const server = http.createServer(async (request, response) => {
    const base64 = data => Buffer.from(data).toString('base64')
    const reply = (code, stdout, stderr, filter) => response.end(JSON.stringify({ code, filter, stdout: base64(stdout), stderr: base64(stderr) }))
    let command = 'other'
    try {
      const chunks = []
      for await (const chunk of request) chunks.push(chunk)
      const { args, exposed } = JSON.parse(Buffer.concat(chunks))
      if (exposed) record('token in shell')
      if (Object.hasOwn(VALUE_OPTIONS, args[1])) command = args[1]
      const checked = check(args)
      const options = { env: { ...process.env, GH_TOKEN: token, GH_CONFIG_DIR: join(folder, 'config') }, cwd: folder, encoding: 'buffer', maxBuffer: 2 ** 26 }
      execFile(gh, checked.args, options, (error, stdout, stderr) => {
        const exited = !error || Number.isInteger(error.code)
        const code = exited ? (error?.code ?? 0) : 1
        record(`${command} ${code === 0 ? 'done' : 'failed'}`)
        reply(code, stdout, exited ? stderr : `gh: ${error.message}\n`, checked.filter)
      })
    } catch (reason) {
      record(`${command} refused`)
      const why = typeof reason === 'string' ? reason : 'the call is not readable'
      reply(2, '', `gh: refused, ${why}. The review can use gh pr view, gh pr diff and gh pr comment on its own pull request.\n`)
    }
  })
  server.listen(0, '127.0.0.1', () => process.send(server.address().port, () => process.disconnect()))
}

async function start() {
  try {
    const { GH_TOKEN: token, CLAUDE_ENV_FILE: envFile, CLAUDE_PROJECT_DIR: project } = process.env
    // before anything else, so that a later failure still leaves the shell without the token
    appendFileSync(envFile, `unset GH_TOKEN GITHUB_TOKEN\nexport PATH=${quote(join(folder, 'bin'))}:"$PATH"\n`)
    execFileSync('git', ['-C', project, 'remote', 'set-url', 'origin', `https://github.com/${repository}.git`])
    if (!token) throw new Error('no token')
    // the new process gets the token through a pipe, not in the environment that it starts with
    const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(GH_|GITHUB_TOKEN$)/.test(name)))
    const options = { env, detached: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'] }
    const helper = spawn(process.execPath, [import.meta.filename, 'serve', folder, repository, pullRequest, gh], options)
    const port = await new Promise((resolve, reject) => {
      helper.once('message', resolve).once('error', reject).once('exit', reject)
      helper.send(token)
    })
    writeFileSync(join(folder, 'pid'), `${helper.pid}`)
    appendFileSync(envFile, `export REVIEWER_GH_PORT=${Number(port)}\n`)
    helper.unref()
  } catch (error) {
    record('hook failed')
    writeFileSync(join(folder, 'hook-error'), `${error?.message ?? error}`)
  }
}

if (mode === 'serve') process.once('message', serve)
if (mode === 'start') await start()
