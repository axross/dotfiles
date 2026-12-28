// MCP over standard input and output: newline-delimited JSON-RPC in both directions.

import { SANDBOX_META } from './contract.mjs';

const PROTOCOL_VERSIONS = ['2024-11-05', '2025-03-26', '2025-06-18', '2025-11-25'];
const PARSE_ERROR = -32700;
const UNKNOWN_METHOD = -32601;
const INTERNAL_ERROR = -32603;

// splits on line feeds alone: readline also splits at U+2028 and U+2029, which JSON leaves raw in a string.
export function readLines(input, onLine, onEnd = () => {}) {
  let rest = '';
  input.setEncoding('utf8');
  input.on('data', chunk => {
    const lines = `${rest}${chunk}`.split('\n');
    rest = lines.pop();
    for (const line of lines) onLine(line);
  });
  input.once('end', () => {
    if (rest) onLine(rest);
    onEnd();
  });
}

export function createConnection({ input, output, tools, callTool }) {
  const pending = new Map();
  const running = new Map();
  let nextId = 0;
  const connection = { clientCapabilities: {} };
  const send = message => output.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);

  // a request to the client, such as a question to the human.
  connection.request = (method, params, { timeout, signal } = {}) => new Promise((resolve, reject) => {
    // nothing is asked on behalf of a call that was cancelled already.
    if (signal?.aborted) {
      reject(new Error('cancelled'));
      return;
    }
    const id = `server-${++nextId}`;
    const settle = (action, value) => {
      if (!pending.delete(id)) return;
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      action(value);
    };
    const abort = () => {
      send({ method: 'notifications/cancelled', params: { requestId: id } });
      settle(reject, new Error('cancelled'));
    };
    const timer = timeout ? setTimeout(abort, timeout) : undefined;
    pending.set(id, { resolve: value => settle(resolve, value), reject: error => settle(reject, error) });
    signal?.addEventListener('abort', abort, { once: true });
    send({ id, method, params });
  });

  const methods = {
    initialize: params => {
      connection.clientCapabilities = params?.capabilities ?? {};
      return {
        protocolVersion: PROTOCOL_VERSIONS.includes(params?.protocolVersion) ? params.protocolVersion : PROTOCOL_VERSIONS.at(-1),
        // the second capability makes Codex report the caller's sandbox with each call.
        capabilities: { tools: {}, experimental: { [SANDBOX_META]: {} } },
        serverInfo: { name: 'rex-sessions', version: '1.0.0' },
      };
    },
    ping: () => ({}),
    'tools/list': () => ({ tools }),
    'tools/call': (params, signal) => callTool(params?.name, params?.arguments ?? {}, params?._meta ?? {}, signal),
  };

  async function handle(message) {
    const { id, method, params } = message;
    if (method === undefined) {
      const waiting = pending.get(id);
      if (message.error) waiting?.reject(new Error('the client answered with an error'));
      else waiting?.resolve(message.result);
      return;
    }
    if (id === undefined) {
      if (method === 'notifications/cancelled') running.get(params?.requestId)?.abort();
      return;
    }
    if (!Object.hasOwn(methods, method)) return send({ id, error: { code: UNKNOWN_METHOD, message: 'method not found' } });
    const controller = new AbortController();
    running.set(id, controller);
    try {
      const result = await methods[method](params, controller.signal);
      if (!controller.signal.aborted) send({ id, result });
    } catch {
      send({ id, error: { code: INTERNAL_ERROR, message: 'internal error' } });
    } finally { running.delete(id); }
  }

  const receive = line => {
    if (!line.trim()) return;
    let message;
    try { message = JSON.parse(line); }
    catch { return send({ id: null, error: { code: PARSE_ERROR, message: 'invalid JSON' } }); }
    if (message && typeof message === 'object') handle(message);
  };
  // a closed client can answer nothing: every question ends as unanswered and every wait stops.
  readLines(input, receive, () => {
    for (const waiting of [...pending.values()]) waiting.reject(new Error('closed'));
    for (const controller of running.values()) controller.abort();
  });
  return connection;
}
