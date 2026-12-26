// stands in for gh in the reviewer's shell: passes the arguments to helper.mjs, and applies
// a --jq filter here, where there is no token.
import { spawnSync } from 'node:child_process'
import http from 'node:http'

const { REVIEWER_GH_PORT: port, GH_TOKEN, GITHUB_TOKEN } = process.env
const fail = () => { console.error('gh: the review\'s gh service does not answer.'); process.exit(1) }
if (!port) fail()
const body = JSON.stringify({ args: process.argv.slice(2), exposed: Boolean(GH_TOKEN || GITHUB_TOKEN) })
process.stdout.on('error', () => process.exit()) // the reader of a pipe can end first
const request = http.request({ host: '127.0.0.1', port, method: 'POST' }, async response => {
  const chunks = []
  for await (const chunk of response) chunks.push(chunk)
  const reply = JSON.parse(Buffer.concat(chunks))
  let { code } = reply
  let out = Buffer.from(reply.stdout, 'base64')
  process.stderr.write(Buffer.from(reply.stderr, 'base64'))
  if (code === 0 && reply.filter !== undefined) {
    // gh prints null as an empty line
    const filter = `(${reply.filter}\n) | if . == null then "" else . end`
    const jq = spawnSync('jq', ['-rc', filter], { input: out, maxBuffer: 2 ** 26, stdio: ['pipe', 'pipe', 'inherit'] })
    if (jq.error) console.error(`gh: jq did not run: ${jq.error.message}`)
    out = jq.stdout ?? ''; code = jq.status === 0 ? 0 : 1
  }
  process.exitCode = code
  process.stdout.write(out)
})
request.on('error', fail)
request.end(body)
