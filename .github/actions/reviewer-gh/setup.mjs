// writes, in a new folder, the settings file for Claude Code and the gh of the reviewer's shell.
import { appendFileSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { quote } from './helper.mjs'

const { RUNNER_TEMP, GITHUB_STATE, GITHUB_OUTPUT, INPUT_REPOSITORY: repository } = process.env
const pullRequest = process.env['INPUT_PULL-REQUEST']
const folder = mkdtempSync(join(RUNNER_TEMP, 'reviewer-gh-'))
appendFileSync(GITHUB_STATE, `folder=${folder}\n`)
const node = (file, ...args) => [process.execPath, join(import.meta.dirname, file), ...args].map(quote).join(' ')

mkdirSync(join(folder, 'bin'))
writeFileSync(join(folder, 'bin', 'gh'), `#!/bin/bash\nexec ${node('client.mjs')} "$@"\n`, { mode: 0o755 })
const start = node('helper.mjs', 'start', folder, repository, pullRequest)
const deny = name => ({ name, mode: 'deny' })
writeFileSync(join(folder, 'settings.json'), JSON.stringify({
  disableAllHooks: false, // the checkout cannot turn the hook off
  hooks: { SessionStart: [{ matcher: 'startup', hooks: [{ type: 'command', command: start }] }] },
  sandbox: {
    // needed besides the hook's unset, which does not cover the processes that isolate a command
    credentials: { envVars: [deny('GH_TOKEN'), deny('GITHUB_TOKEN')] },
    // finish.mjs runs from here after the session
    filesystem: { denyWrite: [import.meta.dirname] },
  },
}))
appendFileSync(GITHUB_OUTPUT, `settings=${join(folder, 'settings.json')}\n`)
