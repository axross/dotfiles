import assert from 'node:assert/strict';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { codexExchange } from '../../config/dot_agents/bin/agent-quota.mjs';

async function exchange(t, body, timeout = 1000) {
  const directory = await mkdtemp(join(tmpdir(), 'agent-quota-protocol-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'fake-codex.mjs');
  await writeFile(file, body);
  return codexExchange({ command: process.execPath, commandArgs: [file], timeout });
}

test('App Server exchange initializes then reads active account and limits without a thread', async t => {
  const result = await exchange(t, `
    import {createInterface} from 'node:readline';
    const send = message => process.stdout.write(JSON.stringify(message)+'\\n');
    let initialized = false;
    createInterface({input:process.stdin}).on('line', line => {
      const message=JSON.parse(line);
      if(message.method==='initialize') {
        if(message.params.clientInfo.name!=='agent-quota') process.exit(3);
        send({id:1,result:{}});
      } else if(message.method==='initialized') initialized=true;
      else if(message.method==='account/read' && initialized) send({id:2,result:{account:{type:'chatgpt',planType:'pro',email:'PRIVATE-MARKER'}}});
      else if(message.method==='account/rateLimits/read' && initialized) {
        send({method:'unrelated-notification',params:{private:'PRIVATE-MARKER'}});
        send({id:3,result:{accountId:'ACCOUNT-MARKER',ordinaryUsageAllowed:true,rateLimits:{limitId:'codex'}}});
      } else process.exit(4);
    });
  `);
  assert.equal(result.account.account.type, 'chatgpt');
  assert.equal(result.limits.ordinaryUsageAllowed, true);
});

test('App Server malformed, denied, incomplete, excessive and timed-out exchanges fail safely', async t => {
  for (const [body, expected, timeout] of [
    ["process.stdout.write('null\\n');setTimeout(()=>{},10000)", /invalid data/],
    ["process.stdout.write('{bad\\n');setTimeout(()=>{},10000)", /invalid data/],
    ["process.stdout.write('{\"id\":1,\"error\":{\"message\":\"PRIVATE-MARKER\"}}\\n');setTimeout(()=>{},10000)", /account probe failed/],
    ["process.stdout.write('{\"id\":1,\"result\":{}}\\n')", /complete response/],
    ["process.stderr.write('PRIVATE-MARKER'.repeat(200000));setTimeout(()=>{},10000)", /output bound/],
    ["setTimeout(()=>{},10000)", /timed out/, 30],
  ]) {
    await assert.rejects(exchange(t, body, timeout), error => expected.test(error.message) && !error.message.includes('PRIVATE-MARKER'));
  }
});
