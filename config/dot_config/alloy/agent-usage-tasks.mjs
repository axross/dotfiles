// the issue job of agent usage telemetry, which a LaunchAgent runs every 15
// minutes on axmb. it reads with gh which session each of the account's issues
// names, and sends the local Alloy every pair of issue and session that it has
// seen in the last 14 days, so that an overwritten session is not forgotten.
// an issue's title and text are never read.

import { execFile } from "node:child_process";
import { accessSync, constants, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import http from "node:http";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { promisify } from "node:util";

import { batchLogRequest, ghCandidates, ghInstall, logsUrl } from "./agent-usage-core.mjs";

const OWNER = "axross";
// Grafana keeps the records this long.
const KEPT_MS = 14 * 24 * 60 * 60 * 1000;
const GH_TIMEOUT_MS = 60_000;
const GH_OUTPUT_LIMIT_BYTES = 16 * 1024 * 1024;
const SEND_TIMEOUT_MS = 10_000;
// the work Mac sends no usage, so its sessions have nothing to join.
const SESSION = /^(claude-code|codex):([A-Za-z0-9_-]{1,128})@(axmb|axpc)$/;
const REPOSITORY = /^[a-z0-9_.-]{1,100}$/;

const QUERY = `
query($search: String!, $after: String) {
  search(type: ISSUE, query: $search, first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes {
      ... on Issue {
        number
        repository { name }
        issueFieldValues(first: 20) {
          nodes {
            ... on IssueFieldValueCommon { field { ... on IssueFieldCommon { name } } }
            ... on IssueFieldSingleSelectValue { option: name }
            ... on IssueFieldTextValue { text: value }
          }
        }
      }
    }
  }
}`;

const home = homedir();
const stateFile = join(home, ".local/state/alloy/task-sessions.json");

function warn(message) {
  process.stderr.write(`${new Date().toISOString()} agent-usage tasks: ${message}\n`);
}

function isProgram(file) {
  try {
    accessSync(file, constants.X_OK);
    return statSync(file).isFile();
  } catch {
    return false;
  }
}

// mise's gh by its full path, which no shim or PATH decides, else one in an
// absolute folder of PATH.
function findGh() {
  const install = ghInstall({ home, isWindows: false });
  const names = existsSync(install) ? readdirSync(install) : [];
  const search = { searchPath: process.env.PATH, workFolders: [process.cwd()], isWindows: false };
  const path = ghCandidates(install, names, search).find(isProgram);
  if (!path) throw new Error(`no gh under ${install} or on PATH`);
  return path;
}

async function* search(gh, terms) {
  let after = null;
  do {
    const args = ["api", "graphql", "-f", `query=${QUERY}`, "-f", `search=${terms}`];
    if (after) args.push("-f", `after=${after}`);
    const { stdout } = await promisify(execFile)(gh, args, {
      env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" },
      maxBuffer: GH_OUTPUT_LIMIT_BYTES,
      timeout: GH_TIMEOUT_MS,
    });
    const page = JSON.parse(stdout).data.search;
    yield* page.nodes;
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
}

function field(issue, name) {
  const value = issue.issueFieldValues?.nodes.find((node) => node?.field?.name === name);
  return value?.text ?? value?.option;
}

function remember(pairs, issue, now) {
  const repository = issue.repository?.name?.toLowerCase();
  if (!REPOSITORY.test(repository ?? "") || !Number.isInteger(issue.number)) return;
  const task = `${repository}#${issue.number}`;
  const complexity = field(issue, "Complexity");
  // the latest complexity counts for every session that the issue has had.
  for (const pair of Object.values(pairs)) {
    if (`${pair.repository}#${pair.number}` === task) pair.complexity = complexity;
  }
  const match = SESSION.exec(field(issue, "Agent Session ID")?.trim() ?? "");
  if (!match) return;
  const [value, agent, session, machine] = match;
  pairs[`${task} ${value}`] = { repository, number: issue.number, complexity, agent, session, machine, seenAt: now };
}

function readPairs() {
  try {
    return JSON.parse(readFileSync(stateFile, "utf8")).pairs ?? {};
  } catch (error) {
    if (error.code !== "ENOENT") warn("the state file could not be read; starting over");
    return {};
  }
}

function writePairs(pairs) {
  mkdirSync(dirname(stateFile), { recursive: true, mode: 0o700 });
  const temporary = `${stateFile}.${process.pid}`;
  writeFileSync(temporary, `${JSON.stringify({ pairs })}\n`, { mode: 0o600 });
  renameSync(temporary, stateFile);
}

// one record for each pair, under the fields that Alloy accepts.
function payload(pairs, now) {
  const tasks = new Map();
  for (const pair of pairs) {
    const key = `${pair.agent}:${pair.session}`;
    tasks.set(key, (tasks.get(key) ?? new Set()).add(`${pair.repository}#${pair.number}`));
  }
  const records = pairs.map((pair) => ({
    event: "agent_usage.task",
    fields: {
      agent: pair.agent,
      task_repository: pair.repository,
      task_number: pair.number,
      complexity: pair.complexity,
      session_id: pair.session,
      task_machine: pair.machine,
      session_tasks: tasks.get(`${pair.agent}:${pair.session}`).size,
    },
    loggedAt: now,
  }));
  return JSON.stringify(batchLogRequest(records));
}

// to loopback only, and past any proxy that the environment names. the port
// override exists for tests.
function send(body) {
  return new Promise((resolve, reject) => {
    const options = {
      method: "POST",
      agent: false,
      timeout: SEND_TIMEOUT_MS,
      headers: { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) },
    };
    const request = http.request(logsUrl(process.env.AGENT_USAGE_PORT), options, (response) => {
      response.resume();
      response.on("end", () => (response.statusCode < 300 ? resolve() : reject(new Error(`HTTP ${response.statusCode}`))));
    });
    request.on("timeout", () => request.destroy(new Error("no answer")));
    request.on("error", reject);
    request.end(body);
  });
}

const now = Date.now();
const pairs = readPairs();
try {
  const gh = findGh();
  const [closedSinceDate] = new Date(now - KEPT_MS).toISOString().split("T");
  // open issues and those closed lately, not those lately updated: setting a
  // field does not change an issue's update time.
  for (const terms of ["is:open", `is:closed closed:>=${closedSinceDate}`]) {
    for await (const issue of search(gh, `user:${OWNER} is:issue ${terms}`)) remember(pairs, issue, now);
  }
} catch (error) {
  // what is already known is still sent.
  warn(`gh failed: ${String(error.stderr || error.message).split("\n")[0]}`);
}

// a pair without a time, as an earlier form of the state file had it, goes too.
for (const [key, pair] of Object.entries(pairs)) {
  if (!(now - pair.seenAt <= KEPT_MS)) delete pairs[key];
}
writePairs(pairs);

if (Object.keys(pairs).length > 0) {
  try {
    await send(payload(Object.values(pairs), now));
  } catch (error) {
    warn(`Alloy did not take the records: ${error.message}`);
  }
}
