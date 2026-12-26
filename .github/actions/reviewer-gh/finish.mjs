// logs the calls, stops the helper, deletes its folder, and fails the job when the setup did not work
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'

const folder = process.env.STATE_folder
const lines = name => existsSync(join(folder, name)) ? readFileSync(join(folder, name), 'utf8').split('\n').filter(Boolean) : []
const counts = {}
for (const line of lines('calls')) counts[line] = (counts[line] ?? 0) + 1
console.log('gh calls of the review:', counts)
for (const pid of lines('pids')) try { process.kill(Number(pid)) } catch { console.log('The helper was not running.') }
rmSync(folder, { recursive: true })

const problem = counts['hook failed'] ? 'the start hook failed'
  : counts['token in shell'] ? 'the shell had a token'
  : !Object.keys(counts).some(line => line.endsWith(' done')) ? 'no gh call went through the helper' : ''
if (problem) {
  console.log(`::error::The reviewer's gh setup did not work: ${problem}.`)
  process.exitCode = 1
}
