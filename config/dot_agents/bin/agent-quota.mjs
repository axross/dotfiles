import { spawn } from 'node:child_process';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join, resolve, win32 } from 'node:path';
import { pathToFileURL } from 'node:url';

export const FRESH_MS = 15 * 60 * 1000;
// a caller recognises these in a reason, to say how a person gets past it.
export const SPEND_CONTROL_UNREADABLE = 'local spend-control state unavailable';
export const PROBE_BLOCKED = 'profile probe is busy or local state unavailable';
export const NEW_CLAUDE_SESSION_STEP = 'start a new interactive Claude Code session';
const WEEK_MS = 168 * 60 * 60 * 1000;
const WEEK_MINUTES = WEEK_MS / 60_000;
const LOCK_ATTEMPTS = 20;
const LOCK_RETRY_MS = 10;
const MAX_BYTES = 2 * 1024 * 1024;
const MAX_CLAUDE_LIMITS = 20;
const CLAUDE_BINDING_SALT_BYTES = 16;
const CLAUDE_BINDING_PATTERN = /^[a-f0-9]{32}\.[a-f0-9]{64}$/;
const EPOCH_MS_THRESHOLD = 1e12; // smaller numeric timestamps use epoch seconds.
const PROBE_MS = 10_000;
const MODELS_WAIT_MS = 2000;
const COMPARISON_TOLERANCE = 5;
const HIGH_CLAUDE_WEEKLY_MINIMUM = 5;
const SCORE_EPSILON = 1e-9;
const FIRST_CHOICE_CELL = 3; // after the leading empty cell, Complexity and Task in task-models.md
const PROVIDERS = ['codex', 'claude'];
const TIERS = ['low', 'moderate', 'high'];
const PLAN_INFO = {
  claude: { pro: ['Pro', 1], max: ['Max', 5], max_5x: ['Max', 5], ultra: ['Ultra', 10], max_20x: ['Ultra', 10] },
  codex: { plus: ['Plus', 1], prolite: ['Pro 100', 5], pro: ['Pro 200', 10], promax: ['Pro 500', 25] },
};
const CLAUDE_KINDS = { five_hour: 'session', seven_day: 'weekly', seven_day_sonnet: 'sonnet', seven_day_opus: 'opus', session: 'session', weekly: 'weekly', sonnet: 'sonnet', opus: 'opus' };
const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const hash = (...parts) => createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const unmappedModelKey = model => hash('unmapped', model);
const unknown = (provider, reason) => ({ provider, status: 'unknown', reason });
const unavailable = (provider, reason) => ({ provider, status: 'unavailable', reason });
const claudeAccountKey = (profile, oauth) => hash(profile, oauth.accountUuid, oauth.organizationUuid);
const codexProfile = (env, home) => resolve(env.CODEX_HOME || join(home, '.codex'));
const presentWindows = bucket => [bucket.primary, bucket.secondary].filter(window => window !== null && window !== undefined);
const eligibleProviders = tier => TIERS.includes(tier) ? PROVIDERS : [];
const isValidPercent = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;

export function epoch(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value > 0) {
    return value < EPOCH_MS_THRESHOLD ? value * 1000 : value;
  }
  if (typeof value !== 'string') return NaN;
  const match = value.match(/^(\d{4})-(\d\d)-(\d\d)T\d\d:\d\d:\d\d(?:\.\d{1,3})?(?:Z|[+-]\d\d:\d\d)$/);
  if (!match) return NaN;
  const calendar = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  if (calendar.getUTCFullYear() !== Number(match[1]) || calendar.getUTCMonth() !== Number(match[2]) - 1 || calendar.getUTCDate() !== Number(match[3])) return NaN;
  return Date.parse(value);
}

function planInfo(provider, plan) {
  const key = typeof plan === 'string' ? plan.toLowerCase() : '';
  return Object.hasOwn(PLAN_INFO[provider] || {}, key) ? PLAN_INFO[provider][key] : ['unrecognized plan', null];
}

export function planWeight(provider, plan) {
  return planInfo(provider, plan)[1];
}

export function isAbsolutePath(value, platform = process.platform) {
  return typeof value === 'string' && (platform === 'win32'
    ? /^(?:[a-z]:[\\/]|\\\\[^\\/]+[\\/][^\\/]+[\\/])/i.test(value)
    : isAbsolute(value));
}

function localAppData(env, home, platform) {
  return isAbsolutePath(env.LOCALAPPDATA, platform) ? env.LOCALAPPDATA : win32.join(home, 'AppData', 'Local');
}

export function managedExecutable(provider, { env = process.env, home = homedir(), platform = process.platform } = {}) {
  if (!PROVIDERS.includes(provider) || !isAbsolutePath(home, platform)) throw new Error('trusted provider CLI unavailable');
  const path = platform === 'win32' ? win32 : { join };
  const base = platform === 'win32'
    ? localAppData(env, home, platform)
    : path.join(home, '.local', 'share');
  return path.join(base, 'mise', 'shims', `${provider}${platform === 'win32' ? '.exe' : ''}`);
}

async function trustedProbe(command, { env, home }) {
  if (!isAbsolutePath(home)) throw new Error('trusted provider home unavailable');
  const executable = PROVIDERS.includes(command) ? managedExecutable(command, { env, home }) : command;
  if (!isAbsolutePath(executable)) throw new Error('trusted provider CLI unavailable');
  try {
    const info = await stat(executable);
    if (!info.isFile() || (process.platform !== 'win32' && !(info.mode & 0o111))) throw new Error();
  } catch { throw new Error('trusted provider CLI unavailable'); }
  return { executable, cwd: home };
}

export function stateDirectory(env = process.env, home = homedir(), platform = process.platform) {
  const path = platform === 'win32' ? win32 : { join };
  const base = isAbsolutePath(env.XDG_STATE_HOME, platform) ? env.XDG_STATE_HOME : platform === 'win32'
    ? localAppData(env, home, platform)
    : path.join(home, '.local', 'state');
  return path.join(base, 'agent-quota');
}

async function readJson(file) {
  try {
    if ((await stat(file)).size > MAX_BYTES) return null;
    return JSON.parse(await readFile(file, 'utf8'));
  } catch { return null; }
}

async function atomicWrite(file, value) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await writeFile(temporary, JSON.stringify(value), { mode: 0o600, flag: 'wx' });
    await rename(temporary, file);
  } finally { await rm(temporary, { force: true }); }
}

async function locked(file, action) {
  await mkdir(dirname(file), { recursive: true, mode: 0o700 });
  const lock = `${file}.lock`;
  for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
    try { await mkdir(lock); break; }
    catch (error) {
      if (error.code !== 'EEXIST' || attempt === LOCK_ATTEMPTS - 1) throw error;
      await new Promise(resolveWait => setTimeout(resolveWait, LOCK_RETRY_MS));
    }
  }
  try { return await action(); }
  finally { await rm(lock, { recursive: true, force: true }); }
}

function stopProbe(child, terminate) {
  for (const stream of [child.stdin, child.stdout, child.stderr]) stream?.destroy();
  if (terminate && process.platform !== 'win32' && child.pid) {
    try { process.kill(-child.pid, 'SIGKILL'); }
    catch { child.kill('SIGKILL'); }
  } else if (terminate) child.kill('SIGKILL');
  child.unref();
}

async function boundedProbe(command, args, { env, home, timeout, stdin, label, launch = spawn }, configure) {
  const { executable, cwd } = await trustedProbe(command, { env, home });
  return new Promise((resolveResult, reject) => {
    const child = launch(executable, args, { env, cwd, stdio: [stdin, 'pipe', 'pipe'], windowsHide: true, detached: process.platform !== 'win32' });
    let size = 0;
    let isDone = false;
    let isClosed = false;
    let handlers;
    const finish = (error, value) => {
      if (isDone) return;
      // a handler that already holds all that was asked for ends with it instead.
      if (error && handlers?.completeHeld?.()) return;
      isDone = true;
      clearTimeout(timer);
      stopProbe(child, !isClosed);
      if (error) reject(error); else resolveResult(value);
    };
    const timer = setTimeout(() => finish(new Error(`${label} probe timed out`)), timeout);
    for (const stream of [child.stdin, child.stdout, child.stderr]) stream?.on('error', () => finish(new Error(`${label} probe stream failed`)));
    for (const stream of [child.stdout, child.stderr]) stream.on('data', chunk => {
      if (isDone) return;
      size += chunk.length;
      if (size > MAX_BYTES) return finish(new Error(`${label} probe exceeded output bound`));
      if (stream === child.stdout) handlers.read(chunk);
    });
    child.on('error', () => finish(new Error(`${label} CLI unavailable`)));
    child.on('close', code => {
      isClosed = true;
      if (!isDone) handlers.close(code);
    });
    try {
      handlers = configure({ child, finish, isFinished: () => isDone });
      handlers.start?.();
    } catch { finish(new Error(`${label} probe stream failed`)); }
  });
}

export async function runJson(command, args, { env = process.env, home = homedir(), timeout = PROBE_MS, launch, acceptsExitOne } = {}) {
  return boundedProbe(command, args, { env, home, timeout, launch, stdin: 'ignore', label: 'provider' }, ({ finish }) => {
    let output = '';
    return {
      read: chunk => { output += chunk; },
      close: code => {
        if (code !== 0 && code !== 1) return finish(new Error('provider sign-in or CLI probe failed'));
        let value;
        try { value = JSON.parse(output); }
        catch { return finish(new Error('provider returned invalid data')); }
        if (code === 1 && !acceptsExitOne?.(value)) return finish(new Error('provider sign-in or CLI probe failed'));
        finish(null, value);
      },
    };
  });
}

// `onModels` also asks the same app-server for its models, for a caller that needs their efforts.
export async function codexExchange({ env = process.env, home = homedir(), timeout = PROBE_MS, command = 'codex', commandArgs = ['app-server'], onModels } = {}) {
  return boundedProbe(command, commandArgs, { env, home, timeout, stdin: 'pipe', label: 'Codex' }, ({ child, finish, isFinished }) => {
    let pending = '';
    const results = {};
    const expected = new Set([1]);
    let modelsTimer;
    const complete = () => {
      clearTimeout(modelsTimer);
      finish(null, { account: results[2], limits: results[3] });
    };
    const send = message => child.stdin.write(`${JSON.stringify(message)}\n`);
    return {
      read: chunk => {
        pending += chunk;
        while (!isFinished() && pending.includes('\n')) {
          const newline = pending.indexOf('\n');
          const line = pending.slice(0, newline);
          pending = pending.slice(newline + 1);
          let message;
          try { message = JSON.parse(line); }
          catch { return finish(new Error('Codex returned invalid data')); }
          if (!isObject(message)) return finish(new Error('Codex returned invalid data'));
          if (!Object.hasOwn(message, 'id')) continue;
          if (!expected.has(message.id)) return finish(new Error('Codex returned an unsolicited or duplicate response'));
          expected.delete(message.id);
          // the model list is extra: without it, or with an error for it, the account answers stand.
          if (message.id === 4) {
            if (Array.isArray(message.result?.data)) onModels(message.result.data);
            if (results[2] && results[3]) return complete();
            continue;
          }
          if (message.error || !Object.hasOwn(message, 'result')) return finish(new Error('Codex account probe failed'));
          if (!isObject(message.result)) return finish(new Error('Codex returned invalid result data'));
          if (message.id === 1) {
            expected.add(2);
            expected.add(3);
            send({ method: 'initialized' });
            send({ id: 2, method: 'account/read', params: { refreshToken: false } });
            send({ id: 3, method: 'account/rateLimits/read' });
            if (onModels) {
              expected.add(4);
              send({ id: 4, method: 'model/list', params: { includeHidden: true, limit: 200 } });
            }
          } else results[message.id] = message.result;
        }
        if (isFinished() || !results[2] || !results[3]) return;
        if (!expected.has(4)) complete();
        else modelsTimer ??= setTimeout(complete, MODELS_WAIT_MS);
      },
      close: () => finish(new Error('Codex probe ended before a complete response')),
      // the account answers are in once the model list is waited for.
      completeHeld: () => {
        if (modelsTimer === undefined) return false;
        complete();
        return true;
      },
      start: () => send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'agent-quota', version: '1.0.0' }, capabilities: { experimentalApi: true } } }),
    };
  });
}

function isUsableWindow(window, now) {
  if (!window || !isValidPercent(window.percentUsed)) return false;
  const reset = epoch(window.resetsAt);
  return Number.isFinite(reset) && reset > now;
}

function isFresh(observedAt, now) {
  return Number.isSafeInteger(observedAt) && observedAt <= now && now - observedAt <= FRESH_MS;
}

function claudeLimits(limits, now, normalize = false) {
  if (!Array.isArray(limits) || limits.length === 0 || limits.length > MAX_CLAUDE_LIMITS) return null;
  const kinds = new Set();
  const result = [];
  for (const limit of limits) {
    const kind = typeof limit?.kind === 'string' && Object.hasOwn(CLAUDE_KINDS, limit.kind) ? CLAUDE_KINDS[limit.kind] : null;
    if (!kind || (!normalize && kind !== limit.kind) || kinds.has(kind) || !isUsableWindow(limit, now)) return null;
    kinds.add(kind);
    result.push({ kind, percentUsed: limit.percentUsed, resetsAt: epoch(limit.resetsAt) });
  }
  return result;
}

function isSubscriptionAuth(env) {
  const credentials = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'ANTHROPIC_BASE_URL', 'ANTHROPIC_CUSTOM_HEADERS', 'CLAUDE_CODE_OAUTH_TOKEN', 'ANTHROPIC_FOUNDRY_API_KEY', 'ANTHROPIC_FOUNDRY_BASE_URL'];
  const providers = ['CLAUDE_CODE_USE_BEDROCK', 'CLAUDE_CODE_USE_VERTEX', 'CLAUDE_CODE_USE_FOUNDRY'];
  return !credentials.some(key => typeof env[key] === 'string' && env[key].trim()) &&
    !providers.some(key => typeof env[key] === 'string' && env[key].trim() && !['0', 'false'].includes(env[key].trim().toLowerCase()));
}

async function bindingLogin(env, home) {
  if (!isSubscriptionAuth(env)) return null;
  const identity = await claudeIdentity(env, home);
  if (typeof identity.oauth?.accountUuid !== 'string' || !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(identity.oauth.accountUuid) ||
      typeof identity.oauth.organizationUuid !== 'string' || !identity.oauth.organizationUuid) return null;
  return identity;
}

function bindingDigest(salt, { profile, oauth }) {
  return hash(salt, profile, oauth.accountUuid, oauth.organizationUuid);
}

export async function beginClaude({ env = process.env, home = homedir() } = {}) {
  const identity = await bindingLogin(env, home);
  if (!identity) return null;
  const salt = randomBytes(CLAUDE_BINDING_SALT_BYTES).toString('hex');
  return `${salt}.${bindingDigest(salt, identity)}`;
}

async function boundLogin(binding, env, home) {
  if (typeof binding !== 'string' || !CLAUDE_BINDING_PATTERN.test(binding)) return null;
  const identity = await bindingLogin(env, home);
  if (!identity) return null;
  const [salt, digest] = binding.split('.');
  return timingSafeEqual(Buffer.from(digest, 'hex'), Buffer.from(bindingDigest(salt, identity), 'hex')) ? identity : null;
}

export async function observeClaude(input, { env = process.env, home = homedir(), now, clock = Date.now, state = stateDirectory(env, home) } = {}) {
  const initialNow = now ?? clock();
  if (!isObject(input) || Object.keys(input).some(key => !['binding', 'observedAt', 'limits'].includes(key)) ||
      !Number.isSafeInteger(input.observedAt) || !isFresh(input.observedAt, initialNow)) return false;
  const identity = await boundLogin(input.binding, env, home);
  if (!identity) return false;
  const { profile, oauth } = identity;
  const file = join(state, `claude-${claudeAccountKey(profile, oauth)}.json`);
  try {
    return await locked(file, async () => {
      const previous = await readJson(file);
      if (!await boundLogin(input.binding, env, home)) return false;
      const lockNow = now ?? clock();
      if (!isFresh(input.observedAt, lockNow)) return false;
      const limits = claudeLimits(input.limits, lockNow, true);
      if (previous?.version === 1 && Number.isSafeInteger(previous.observedAt) && previous.observedAt <= lockNow && previous.observedAt >= input.observedAt) return false;
      const unsupportedNonweekly = Array.isArray(input.limits) && input.limits.length > 0 && input.limits.every(limit => limit?.kind === 'spend_limit');
      await atomicWrite(file, { version: 1, observedAt: input.observedAt, limits: limits || [], unknown: !limits, unsupportedNonweekly });
      return Boolean(limits);
    });
  } catch { return false; }
}

async function claudeIdentity(env, home) {
  const profile = resolve(env.CLAUDE_CONFIG_DIR || join(home, '.claude'));
  const file = env.CLAUDE_CONFIG_DIR ? join(profile, '.claude.json') : join(home, '.claude.json');
  return { profile, oauth: (await readJson(file))?.oauthAccount };
}

async function claudeUnknown({ profile, oauth, state, now, refreshable = true }, reason) {
  if (!refreshable) return unknown('claude', 'Claude allowance cannot be confirmed without supported weekly evidence; human input required');
  const notice = join(state, `claude-notice-${claudeAccountKey(profile, oauth)}.json`);
  let remind = false;
  try {
    await locked(notice, async () => {
      const previous = await readJson(notice);
      if (!Number.isFinite(previous?.remindedAt) || now < previous.remindedAt || now - previous.remindedAt >= WEEK_MS) {
        remind = true;
        await atomicWrite(notice, { version: 1, remindedAt: now });
      }
    });
  } catch {
    // a failed reminder cannot establish allowance.
  }
  return unknown('claude', remind ? `${reason}; ${NEW_CLAUDE_SESSION_STEP} with the intended login and get one response to refresh the local observation` : `${reason}; awaiting new response evidence`);
}

export async function probeClaude({ env = process.env, home = homedir(), now: fixedNow, clock = Date.now, state = stateDirectory(env, home), run = runJson, model } = {}) {
  if (!isSubscriptionAuth(env)) return unavailable('claude', 'local subscription auth cannot be established');
  let auth;
  try {
    auth = await run('claude', ['auth', 'status', '--json'], {
      env, home, acceptsExitOne: value => value?.loggedIn === false,
    });
  }
  catch { return unknown('claude', 'CLI or sign-in status could not be confirmed'); }
  if (typeof auth?.loggedIn !== 'boolean') return unknown('claude', 'sign-in status missing or invalid');
  if (!auth.loggedIn || auth.authMethod === 'api_key' || auth.authMethod === 'apiKey') return unavailable('claude', 'personal sign-in unavailable');
  const { profile, oauth } = await claudeIdentity(env, home);
  if (!oauth?.accountUuid || !oauth.organizationUuid || !oauth.emailAddress || auth?.orgId !== oauth.organizationUuid || auth?.email !== oauth.emailAddress) {
    return unknown('claude', 'login/profile identity cannot be matched');
  }
  const observation = await readJson(join(state, `claude-${claudeAccountKey(profile, oauth)}.json`));
  const now = fixedNow ?? clock();
  const hasWeeklyEvidence = Array.isArray(observation?.limits) && observation.limits.some(limit => limit?.kind === 'weekly');
  const enterprise = auth.planTier === 'enterprise' || auth.subscriptionType === 'enterprise';
  const refreshable = hasWeeklyEvidence || (!enterprise && observation?.unsupportedNonweekly !== true);
  const context = { profile, oauth, state, now, refreshable };
  // a reset cannot cancel a separate, still-active denial or establish allowance.
  const limits = isFresh(observation?.observedAt, now) && claudeLimits(observation.limits, observation.observedAt);
  if (observation?.version !== 1 || typeof observation.unknown !== 'boolean' || observation.unknown || observation.unsupportedNonweekly === true ||
      (observation.unsupportedNonweekly !== undefined && typeof observation.unsupportedNonweekly !== 'boolean') || !limits) {
    return claudeUnknown(context, 'fresh valid limits missing');
  }
  const applicable = limits.filter(limit => ['session', 'weekly'].includes(limit.kind) ||
    (limit.kind === 'sonnet' && model?.includes('sonnet')) || (limit.kind === 'opus' && model?.includes('opus')));
  const freshUntil = observation.observedAt + FRESH_MS + 1;
  const exhausted = applicable.filter(limit => limit.percentUsed >= 100 && limit.resetsAt > now);
  if (exhausted.length) return {
    ...unavailable('claude', 'applicable usage limit exhausted'),
    validUntil: Math.min(freshUntil, Math.max(...exhausted.map(limit => limit.resetsAt))),
  };
  if (limits.some(limit => limit.resetsAt <= now)) return claudeUnknown(context, 'fresh valid limits missing');
  const weekly = applicable.find(limit => limit.kind === 'weekly');
  const [plan, weight] = planInfo('claude', auth.planTier);
  if (!weekly || (plan !== 'Ultra' && !applicable.some(limit => limit.kind === 'session'))) {
    return claudeUnknown(context, 'applicable short or weekly budget missing');
  }
  return { provider: 'claude', status: 'usable', plan, weight, weekly: true,
    remaining: 100 - weekly.percentUsed, resetsAt: weekly.resetsAt,
    validUntil: Math.min(freshUntil, ...applicable.map(limit => limit.resetsAt)),
    reason: 'fresh applicable limits' };
}

export function applicableBuckets(response, model) {
  const map = response?.rateLimitsByLimitId;
  let shared;
  const models = [];
  if (map != null && !isObject(map)) return null;
  if (map != null) {
    for (const [key, bucket] of Object.entries(map)) {
      if (!isObject(bucket)) return null;
      if (bucket.limitId && bucket.limitId !== key) return null;
      if (key === 'codex') {
        if (shared) return null;
        shared = { id: key, value: bucket };
      } else if (bucket.normalModelSlug === model || key === model) {
        models.push({ id: key, value: bucket });
      }
    }
  } else if (response?.rateLimits?.limitId === 'codex') {
    shared = { id: 'codex', value: response.rateLimits };
  }
  const legacy = response?.rateLimits;
  if (isObject(legacy)) {
    if (typeof legacy.limitId !== 'string' || !legacy.limitId) return null;
    if (legacy.limitId !== 'codex' && (legacy.normalModelSlug === model || legacy.limitId === model) && !models.some(bucket => bucket.id === legacy.limitId)) {
      models.push({ id: legacy.limitId, value: legacy });
    }
  }
  if (!shared || models.length > 1) return null;
  return [shared, ...models];
}

function identifiableBuckets(limits) {
  const entries = [];
  const map = limits?.rateLimitsByLimitId;
  if (isObject(map)) {
    for (const [key, value] of Object.entries(map)) {
      if (isObject(value)) entries.push({ id: typeof value.limitId === 'string' && value.limitId ? value.limitId : key, value });
    }
  }
  if (isObject(limits?.rateLimits)) {
    entries.push({ id: typeof limits.rateLimits.limitId === 'string' && limits.rateLimits.limitId ? limits.rateLimits.limitId : null, value: limits.rateLimits });
  }
  return entries;
}

function isSpendDenied(value) {
  return value.spendControlReached === true ||
    String(value.rateLimitReachedType || '').includes('credits_depleted') ||
    String(value.rateLimitReachedType || '').includes('usage_limit_reached') ||
    (isValidPercent(value.individualLimit?.remainingPercent) && value.individualLimit.remainingPercent <= 0);
}

function isValidBudget(value, now) {
  const isDecimal = amount => typeof amount === 'string' && /^(?:0|[1-9]\d*)(?:\.\d+)?$/.test(amount) && Number.isFinite(Number(amount));
  return isObject(value) && isDecimal(value.limit) && Number(value.limit) > 0 && isDecimal(value.used) && Number(value.used) < Number(value.limit) &&
    Number.isInteger(value.remainingPercent) && isValidPercent(value.remainingPercent) && value.remainingPercent > 0 &&
    (value.unit === undefined || ['credit', 'usd'].includes(value.unit)) && Number.isInteger(value.resetsAt) && epoch(value.resetsAt) > now;
}

function isValidBucketEvidence(value, now) {
  if (!isObject(value) || (value.spendControlReached != null && typeof value.spendControlReached !== 'boolean')) return false;
  const windows = presentWindows(value);
  return windows.length > 0 && windows.every(window => isObject(window) && Number.isInteger(window.windowDurationMins) && window.windowDurationMins > 0 &&
    Number.isInteger(window.usedPercent) && isUsableWindow({ percentUsed: window.usedPercent, resetsAt: window.resetsAt }, now)) &&
    (value.individualLimit == null || isValidBudget(value.individualLimit, now));
}

function codexEvidence(account, limits, buckets, entries, now) {
  if (account?.account?.type !== 'chatgpt') return unavailable('codex', 'personal sign-in unavailable');
  if (!buckets) return unknown('codex', 'shared or model bucket identity is ambiguous');
  if (limits.ordinaryUsageAllowed !== true) return unknown('codex', 'ordinary usage permission missing');
  const applicableIds = new Set(buckets.map(bucket => bucket.id));
  const applicable = entries.filter(entry => applicableIds.has(entry.id));
  if (applicable.some(entry => entry.value.rateLimitReachedType || isSpendDenied(entry.value) ||
      presentWindows(entry.value).some(window => isObject(window) && isValidPercent(window.usedPercent) && window.usedPercent >= 100))) {
    return unavailable('codex', 'applicable usage limit exhausted');
  }
  let validUntil = now + FRESH_MS + 1;
  for (const { value } of applicable) {
    if (!isValidBucketEvidence(value, now)) return unknown('codex', 'applicable limits or budget invalid or expired');
    validUntil = Math.min(validUntil, ...presentWindows(value).map(window => epoch(window.resetsAt)));
  }
  const shared = buckets[0].value;
  const sharedWindows = presentWindows(shared);
  const weekly = sharedWindows.filter(window => window.windowDurationMins === WEEK_MINUTES);
  if (weekly.length > 1) return unknown('codex', 'weekly window is ambiguous');
  const plan = shared.planType || account.account.planType;
  const explicitBudget = shared.individualLimit;
  if (!weekly.length) {
    const plans = [shared.planType, account.account.planType].filter(value => value != null && value !== 'unknown');
    const usageBased = plans.length && plans.every(value => ['self_serve_business_usage_based', 'enterprise_cbp_usage_based'].includes(value));
    const contradictoryWeekly = applicable.some(({ value }) => presentWindows(value).some(window => window?.windowDurationMins === WEEK_MINUTES));
    if (!usageBased || contradictoryWeekly || !isValidBudget(explicitBudget, now)) return unknown('codex', 'affirmative nonweekly entitlement or budget missing');
    validUntil = Math.min(validUntil, epoch(explicitBudget.resetsAt));
  }
  return { provider: 'codex', status: 'usable', plan: planInfo('codex', plan)[0], weight: planWeight('codex', plan), weekly: weekly.length === 1,
    remaining: weekly.length ? 100 - weekly[0].usedPercent : explicitBudget.remainingPercent,
    resetsAt: epoch(weekly.length ? weekly[0].resetsAt : explicitBudget.resetsAt), validUntil,
    reason: weekly.length ? 'fresh ordinary-usage permission and applicable limits' : 'confirmed nonweekly budget' };
}

export async function evaluateCodex({ account, limits }, { env = process.env, home = homedir(), now = Date.now(), state = stateDirectory(env, home), model } = {}) {
  if (typeof limits?.accountId !== 'string' || !limits.accountId) return unknown('codex', 'account identity missing');
  const profile = codexProfile(env, home);
  const accountKey = hash(profile, limits.accountId);
  const buckets = applicableBuckets(limits, model);
  const entries = identifiableBuckets(limits);
  const evidence = codexEvidence(account, limits, buckets, entries, now);
  const stateFile = join(state, `codex-${accountKey}.json`);
  let blocked = false;
  try {
    blocked = await locked(stateFile, async () => {
      const previous = await readJson(stateFile);
      let existed = false;
      try { await stat(stateFile); existed = true; } catch (error) { if (error.code !== 'ENOENT') throw error; }
      const validState = previous?.version === 1 && isObject(previous.blocks) &&
        Object.entries(previous.blocks).every(([key, value]) => /^[a-f0-9]{64}$/.test(key) && (value === null || (typeof value === 'string' && /^[a-f0-9]{64}$/.test(value)))) &&
        (previous.ordinaryBlocked === undefined || typeof previous.ordinaryBlocked === 'boolean') &&
        typeof previous.unknown === 'boolean' && (previous.unresolvedBlocked === undefined || typeof previous.unresolvedBlocked === 'boolean');
      let unknownState = (existed && !validState) || previous?.unknown === true;
      const blocks = validState ? { ...previous.blocks } : {};
      let ordinaryBlocked = validState && previous.ordinaryBlocked === true;
      let unresolvedBlocked = validState && previous.unresolvedBlocked === true;
      if (entries.some(entry => entry.id === null && isSpendDenied(entry.value))) unresolvedBlocked = true;
      const mayClear = evidence.status === 'usable' && !unresolvedBlocked;
      if (limits.ordinaryUsageAllowed === false) ordinaryBlocked = true;
      else if (mayClear) ordinaryBlocked = false;
      let allClear = mayClear && entries.length > 0;
      const groups = new Map();
      for (const entry of entries) {
        if (entry.id !== null) groups.set(entry.id, [...(groups.get(entry.id) || []), entry.value]);
      }
      for (const [id, values] of groups) {
        const key = hash(id);
        const denied = values.some(isSpendDenied);
        const confirmed = mayClear && !denied && values.some(value => value.spendControlReached === false) &&
          values.every(value => value.rateLimitReachedType == null && isValidBucketEvidence(value, now));
        allClear &&= confirmed;
        const modelNames = new Set(values.map(value => value.normalModelSlug).filter(value => typeof value === 'string' && value));
        if (denied) {
          const placeholder = unmappedModelKey(id);
          const previousMapping = Object.hasOwn(blocks, key) ? blocks[key] : undefined;
          const known = previousMapping === placeholder ? undefined : previousMapping;
          const declaredMapping = modelNames.size === 1 ? hash([...modelNames][0]) : undefined;
          const conflict = known !== undefined && declaredMapping !== undefined && known !== declaredMapping;
          blocks[key] = id === 'codex' || known === null || modelNames.size > 1 || conflict
            ? null : known ?? declaredMapping ?? placeholder;
        }
        else if (confirmed && buckets.some(bucket => bucket.id === id)) delete blocks[key];
      }
      if (allClear) unknownState = false;
      await atomicWrite(stateFile, { version: 1, blocks, ordinaryBlocked, unresolvedBlocked: Boolean(unresolvedBlocked), unknown: unknownState });
      return ordinaryBlocked || unresolvedBlocked || unknownState || buckets?.some(bucket => Object.hasOwn(blocks, hash(bucket.id))) ||
        Object.values(blocks).some(modelKey => modelKey === null || modelKey === hash(model) || modelKey === unmappedModelKey(model));
    });
  } catch { return unknown('codex', SPEND_CONTROL_UNREADABLE); }
  if (blocked || limits.ordinaryUsageAllowed === false) return unavailable('codex', 'ordinary usage or spend control blocked');
  return evidence;
}

export async function probeCodex(options = {}) {
  const env = options.env || process.env;
  const home = options.home || homedir();
  const state = options.state || stateDirectory(env, home);
  const profile = codexProfile(env, home);
  try {
    return await locked(join(state, `codex-profile-${hash(profile)}`), async () => {
      let response;
      try { response = await (options.exchange || codexExchange)(options); }
      catch { return unavailable('codex', 'CLI, sign-in or bounded refresh unavailable'); }
      return evaluateCodex(response, { ...options, env, home, state, now: options.now ?? Date.now() });
    });
  } catch { return unknown('codex', PROBE_BLOCKED); }
}

export function choose(candidates, { tier, host, exclude, order = PROVIDERS, now = Date.now() }) {
  const eligible = eligibleProviders(tier);
  // keep diagnostics for providers whose model cell could not be parsed.
  const preference = host ? [host] : [...new Set([...order, ...PROVIDERS])];
  const considered = preference.filter(provider => eligible.includes(provider) && provider !== exclude)
    .map(provider => candidates.find(candidate => candidate.provider === provider) || unknown(provider, 'no observation'))
    .map(candidate => candidate.validUntil <= now || (candidate.status === 'usable' && candidate.resetsAt <= now)
      ? unknown(candidate.provider, 'limits expired before selection') : candidate);
  const usable = considered.filter(candidate => candidate.status === 'usable');
  if (tier === 'high' && !host && exclude !== 'claude') {
    const claude = considered.find(candidate => candidate.provider === 'claude');
    if (claude?.status === 'usable') {
      const codex = usable.find(candidate => candidate.provider === 'codex');
      if (claude.weekly === true && codex?.weekly === true && isValidPercent(claude.remaining) && isValidPercent(codex.remaining) &&
          claude.remaining < HIGH_CLAUDE_WEEKLY_MINIMUM && codex.remaining > claude.remaining) {
        return { status: 'selected', selected: codex, reason: `Claude has less than ${HIGH_CLAUDE_WEEKLY_MINIMUM}% weekly allowance left and Codex has more remaining`, considered };
      }
      return { status: 'selected', selected: claude, reason: 'High tier prefers confirmed usable Claude', considered };
    }
    if (claude?.status !== 'unavailable') return { status: 'ask', reason: 'Claude availability must be confirmed for an unpinned High launch', considered };
  }
  if (!usable.length) return { status: 'ask', reason: host && !eligible.includes(host) ? 'host pin conflicts with tier restrictions' : 'no eligible provider has confirmed availability', considered };
  if (usable.length === 1) return { status: 'selected', selected: usable[0], reason: host ? 'explicit host pin' : 'only confirmed usable provider', considered };
  const [first, second] = usable;
  if (!first.weekly || !second.weekly) return { status: 'selected', selected: first, reason: 'confirmed nonweekly plan; tier order', considered };
  const weights = first.weight && second.weight ? [first.weight, second.weight] : [1, 1];
  const scores = usable.map((candidate, index) => (candidate.remaining - ((candidate.resetsAt - now) / WEEK_MS * 100)) * weights[index]);
  const gap = (scores[1] - scores[0]) / Math.max(...weights);
  return { status: 'selected', selected: gap > COMPARISON_TOLERANCE + SCORE_EPSILON ? second : first,
    reason: Math.abs(gap) <= COMPARISON_TOLERANCE + SCORE_EPSILON ? 'within five points; tier first choice' : 'greater weighted weekly headroom relative to time left', considered };
}

class UsageError extends Error {}

const USAGE = 'Usage: agent-quota select --tier Low|Moderate|High [--host claude|codex] [--exclude claude|codex]';

export function parseArgs(args) {
  if (args[0] !== 'select') throw new UsageError(USAGE);
  const options = {};
  for (let index = 1; index < args.length; index += 2) {
    const name = args[index];
    const value = args[index + 1]?.toLowerCase();
    if (!['--tier', '--host', '--exclude'].includes(name) || !value || Object.hasOwn(options, name.slice(2))) throw new UsageError(USAGE);
    options[name.slice(2)] = value;
  }
  if (!TIERS.includes(options.tier) || (options.host && !PROVIDERS.includes(options.host)) ||
      (options.exclude && !PROVIDERS.includes(options.exclude))) throw new UsageError(USAGE);
  return options;
}

export async function tierRow(tier, { home = homedir() } = {}) {
  try {
    const content = await readFile(join(home, '.agents', 'docs', 'task-models.md'), 'utf8');
    if (Buffer.byteLength(content) > MAX_BYTES) return { models: {}, efforts: {}, order: [] };
    const row = content.split('\n').find(line => new RegExp(`^\\|\\s*${tier}\\s*\\|`, 'i').test(line));
    const models = {};
    const efforts = {};
    const order = [];
    for (const cell of row?.split('|').slice(FIRST_CHOICE_CELL) || []) {
      const [model, effort] = cell.matchAll(/`([^`]+)`/g);
      const provider = /Claude Code/i.test(cell) ? 'claude' : /Codex/i.test(cell) ? 'codex' : null;
      if (model && provider && !Object.hasOwn(models, provider)) {
        models[provider] = model[1];
        efforts[provider] = effort?.[1];
        order.push(provider);
      }
    }
    return { models, efforts, order };
  } catch { return { models: {}, efforts: {}, order: [] }; }
}

export function describe(candidate) {
  if (candidate.status !== 'usable') return `${candidate.provider}: ${candidate.status}; ${candidate.reason}`;
  const basis = candidate.weight === null ? 'unknown capacity' : `${candidate.weight} capacity units`;
  return `${candidate.provider}: ${candidate.plan}, ${basis}; ${candidate.remaining}% remaining; reset ${new Date(candidate.resetsAt).toISOString()}`;
}

export async function evaluateSelection(selection, options = {}, { models: replaced } = {}) {
  const env = options.env || process.env;
  const home = options.home || homedir();
  const state = options.state || stateDirectory(env, home);
  const configured = await tierRow(selection.tier, { home });
  const models = { ...configured.models, ...replaced };
  const providers = eligibleProviders(selection.tier);
  const candidates = await Promise.all(providers.filter(provider => provider !== selection.exclude && (!selection.host || provider === selection.host)).map(async provider => {
    if (!models[provider]) return unknown(provider, 'matching task-models row unavailable');
    return (provider === 'claude' ? probeClaude : probeCodex)({ ...options, env, home, state, model: models[provider] });
  }));
  const decisionNow = options.now ?? Date.now();
  const claudeIndex = candidates.findIndex(candidate => candidate.provider === 'claude' && candidate.validUntil <= decisionNow);
  if (claudeIndex !== -1) {
    const identity = await claudeIdentity(env, home);
    candidates[claudeIndex] = identity.oauth?.organizationUuid
      ? await claudeUnknown({ ...identity, state, now: decisionNow }, 'limits expired before selection')
      : unknown('claude', 'limits expired before selection');
  }
  const result = choose(candidates, { ...selection, order: configured.order, now: decisionNow });
  return { ...result, models, efforts: configured.efforts };
}

export async function main(args = process.argv.slice(2), options = {}) {
  const env = options.env || process.env;
  const home = options.home || homedir();
  const state = options.state || stateDirectory(env, home);
  if (args.length === 1 && args[0] === 'begin-claude') {
    try {
      const binding = await beginClaude({ env, home });
      if (!binding) return 1;
      (options.output || (text => process.stdout.write(text)))(`${binding}\n`);
      return 0;
    } catch { return 1; }
  }
  if (args.length === 1 && args[0] === 'observe-claude') {
    let input = '';
    for await (const chunk of options.stdin || process.stdin) {
      input += chunk;
      if (Buffer.byteLength(input) > MAX_BYTES) return 1;
    }
    try { return await observeClaude(JSON.parse(input), { env, home, state }) ? 0 : 1; }
    catch { return 1; }
  }
  const result = await evaluateSelection(parseArgs(args), options);
  const output = options.output || (text => process.stdout.write(text));
  for (const candidate of result.considered) output(`${describe(candidate)}\n`);
  if (result.status === 'ask') { output(`Human input required: ${result.reason}.\n`); return 2; }
  output(`Selected: ${result.selected.provider}; ${result.reason}.\n`);
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().then(code => { process.exitCode = code; }).catch(error => {
    process.stderr.write(error instanceof UsageError ? `${USAGE}\n` : 'agent-quota: local selection failure; human input required.\n');
    process.exitCode = 2;
  });
}
