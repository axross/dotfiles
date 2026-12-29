// host, model and effort of a start: the tier table and agent-quota decide, or the human named them.
import {
  NEW_CLAUDE_SESSION_STEP, PROBE_BLOCKED, SPEND_CONTROL_UNREADABLE, describe, evaluateSelection,
} from '../agent-quota.mjs';
import { Refusal } from './errors.mjs';

const EFFORTS = {
  claude: ['low', 'medium', 'high', 'xhigh', 'max'],
  codex: ['minimal', 'low', 'medium', 'high', 'xhigh', 'max', 'ultra'],
};
const MODELS = {
  claude: /^claude-[a-z0-9][a-z0-9.-]{0,60}(\[1m\])?$/,
  codex: /^gpt-[a-z0-9][a-z0-9.-]{0,60}$/,
};

export function checkNamed({ host, model, effort }) {
  if (!MODELS[host].test(model)) throw new Refusal(`${model} is not a model of ${host}`);
  if (!EFFORTS[host].includes(effort)) throw new Refusal(`${host} has no effort ${effort}`);
}

const isUsable = (host, model, effort) => Boolean(model && effort && MODELS[host].test(model) && EFFORTS[host].includes(effort));

// returns {status: 'selected', choice}, {status: 'ask', offered, lines}, {status: 'unavailable', lines} or
// {status: 'unsupported', reason}.
export async function chooseModel({ agent, exclude }, options) {
  const isNamed = agent.mode === 'named';
  // any tier will do for a named host: only the High tier chooses differently, and never for a pinned host.
  const selection = isNamed ? { tier: 'moderate', host: agent.host } : { tier: agent.complexity, exclude };
  // codex says which efforts each model takes. no source says it for claude, so its efforts are checked per host
  // only: one that the named model does not take is not refused here.
  let listed = [];
  const selectionOptions = isNamed && agent.host === 'codex' ? { ...options, onModels: models => { listed = models; } } : options;
  const result = await evaluateSelection(selection, selectionOptions, isNamed ? { models: { [agent.host]: agent.model } } : {});
  const efforts = listed.find(entry => entry?.model === agent.model)?.supportedReasoningEfforts?.map(entry => entry?.reasoningEffort);
  if (efforts?.length && !efforts.includes(agent.effort)) {
    return { status: 'unsupported', reason: `${agent.model} does not support the effort ${agent.effort}; it takes ${efforts.join(', ')}` };
  }
  const launch = host => isNamed
    ? { host, model: agent.model, effort: agent.effort }
    : { host, model: result.models[host], effort: result.efforts[host] };
  const lines = result.considered.map(describe);
  if (result.status === 'selected') {
    const choice = launch(result.selected.provider);
    if (!isUsable(choice.host, choice.model, choice.effort)) return { status: 'unavailable', lines: ['the tier table row cannot be read'] };
    return { status: 'selected', choice: { ...choice, reason: isNamed ? 'named by the human' : result.reason }, lines };
  }
  const offered = result.considered
    .filter(candidate => candidate.status !== 'unavailable')
    .map(candidate => launch(candidate.provider))
    .filter(choice => isUsable(choice.host, choice.model, choice.effort));
  return { status: offered.length ? 'ask' : 'unavailable', offered, lines, reason: result.reason };
}

export function quotaRecovery(lines) {
  const says = (...fragments) => lines.some(line => fragments.some(fragment => line.includes(fragment)));
  if (says(PROBE_BLOCKED, SPEND_CONTROL_UNREADABLE)) {
    return 'An interrupted agent-quota check may have left a lock. Follow "Recover an interrupted quota check" in ~/.agents/docs/child-session-models.md.';
  }
  if (says(NEW_CLAUDE_SESSION_STEP)) {
    return 'Start a new interactive Claude Code session with the intended login and get one response, then continue this launch.';
  }
  return undefined;
}
