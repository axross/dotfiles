import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises';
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

test('App Server rejects responses before initialize and duplicate responses', async t => {
  for (const body of [
    "process.stdout.write('{\"id\":2,\"result\":{}}\\n');setTimeout(()=>{},10000)",
    "process.stdout.write('{\"id\":1,\"result\":{}}\\n{\"id\":1,\"result\":{}}\\n');setTimeout(()=>{},10000)",
    "process.stdout.write('{\"id\":1,\"result\":{}}\\n{\"id\":2,\"result\":{}}\\n{\"id\":2,\"result\":{}}\\n');setTimeout(()=>{},10000)",
    "process.stdout.write('{\"id\":99,\"result\":{}}\\n');setTimeout(()=>{},10000)",
  ]) await assert.rejects(exchange(t, body), /unsolicited or duplicate response/);
});

test('actual selector stdout, stderr and persisted state omit sensitive fake CLI payloads', async t => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-quota-privacy-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const fake = join(directory, 'fake-cli.mjs');
  const runner = join(directory, 'runner.mjs');
  const marker = 'PRIVATE-EMAIL-ACCOUNT-RAW-RESPONSE-MARKER';
  const moduleUrl = new URL('../../config/dot_agents/bin/agent-quota.mjs', import.meta.url).href;
  await writeFile(fake, `
    import {createInterface} from 'node:readline';
    const send=message=>process.stdout.write(JSON.stringify(message)+'\\n');
    createInterface({input:process.stdin}).on('line',line=>{
      const request=JSON.parse(line);
      process.stderr.write(${JSON.stringify(marker)}+'\\n');
      if(request.id===1)send({id:1,result:{}});
      if(request.id===2)send({id:2,result:{account:{type:'chatgpt',planType:'pro',email:${JSON.stringify(marker)}}}});
      if(request.id===3)send({id:3,result:{accountId:${JSON.stringify(marker)},ordinaryUsageAllowed:true,rateLimits:{limitId:'codex',planType:'pro',spendControlReached:false,primary:{usedPercent:40,windowDurationMins:10080,resetsAt:1798286400}},private:${JSON.stringify(marker)}}});
    });
  `);
  await writeFile(runner, `
    import {mkdir,writeFile} from 'node:fs/promises';
    import {join} from 'node:path';
    import {main,codexExchange} from ${JSON.stringify(moduleUrl)};
    const home=${JSON.stringify(directory)};
    await mkdir(join(home,'.agents','docs'),{recursive:true});
    await writeFile(join(home,'.agents','docs','task-models.md'),'| Moderate | steps | Codex, \\x60gpt-6.2-sol\\x60, \\x60high\\x60 | Claude Code, \\x60claude-sonnet-5-6\\x60, \\x60high\\x60 |');
    process.exitCode=await main(['select','--tier','Moderate','--host','codex'],{home,state:join(home,'state'),now:1798200000000,exchange:()=>codexExchange({command:process.execPath,commandArgs:[${JSON.stringify(fake)}]})});
  `);
  const result = await promisify(execFile)(process.execPath, [runner]);
  assert.match(result.stdout, /Selected: codex/);
  assert.equal(result.stderr, '');
  assert.ok(!result.stdout.includes(marker));
  for (const file of await readdir(join(directory, 'state'))) {
    assert.ok(!file.includes(marker));
    assert.ok(!(await readFile(join(directory, 'state', file), 'utf8')).includes(marker));
  }
});

test('actual adapter process exits with inherited descendant pipes on success and timeout', { skip: process.platform === 'win32' ? 'POSIX process-group cleanup; native Windows remains separate' : false }, async t => {
  const directory = await mkdtemp(join(tmpdir(), 'agent-quota-descendants-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const moduleUrl = new URL('../../config/dot_agents/bin/agent-quota.mjs', import.meta.url).href;
  for (const mode of ['json-timeout', 'codex-timeout', 'codex-success']) {
    const provider = join(directory, `${mode}-provider.mjs`);
    const runner = join(directory, `${mode}-runner.mjs`);
    const pidFile = join(directory, `${mode}-pid`);
    t.after(async () => {
      try { process.kill(Number(await readFile(pidFile, 'utf8')), 'SIGKILL'); } catch {}
    });
    await writeFile(provider, `
      import {spawn} from 'node:child_process';
      import {writeFileSync} from 'node:fs';
      const descendant=spawn(process.execPath,['-e','setInterval(()=>{},10000)'],{stdio:['ignore',process.stdout,process.stderr]});
      writeFileSync(${JSON.stringify(pidFile)},String(descendant.pid));
      descendant.unref();
      if(${JSON.stringify(mode)}==='json-timeout')process.stdout.write('{}');
      if(${JSON.stringify(mode)}==='codex-success')process.stdout.write('{"id":1,"result":{}}\\n{"id":2,"result":{}}\\n{"id":3,"result":{}}\\n');
      process.exit(0);
    `);
    await writeFile(runner, `
      import {runJson,codexExchange} from ${JSON.stringify(moduleUrl)};
      try {
        if(${JSON.stringify(mode)}==='json-timeout')await runJson(process.execPath,[${JSON.stringify(provider)}],{timeout:150});
        else await codexExchange({command:process.execPath,commandArgs:[${JSON.stringify(provider)}],timeout:150});
        console.log('finished');
      } catch { console.log('bounded'); }
    `);
    const result = await promisify(execFile)(process.execPath, [runner], { timeout: 1500, killSignal: 'SIGKILL' });
    assert.match(result.stdout, mode === 'codex-success' ? /finished/ : /bounded/);
    assert.equal(result.stderr, '');
  }
});
