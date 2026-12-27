// answers every call of the stand-in rex of one test file, so that no call starts an interpreter of its own. a
// request is the world file, the number of arguments and the arguments, each ended by a NUL; the answer is a line
// with the exit status and the seconds to wait before it, then the output and an "x" that keeps its last newlines.
import { createServer } from 'node:net';
import { rex } from './rex.mjs';

createServer({ allowHalfOpen: true }, connection => {
  const chunks = [];
  connection.on('error', () => {});
  connection.on('data', chunk => {
    chunks.push(chunk);
    const fields = Buffer.concat(chunks).toString().split('\0');
    if (fields.length < 3 || fields.length < Number(fields[1]) + 3) return;
    let answer;
    try { answer = rex(fields[0], fields.slice(2, 2 + Number(fields[1]))); }
    catch (error) { process.stderr.write(`${error.stack}\n`); answer = { code: 70, output: '', hang: 0 }; }
    connection.end(`${answer.code} ${Math.ceil(answer.hang / 1000)}\n${answer.output}x`);
  });
}).listen(process.argv[2], () => process.stdout.write('ready\n'));
// the test file that started it is gone.
process.stdin.on('end', () => process.exit(0)).resume();
