// what of a new pane's screen is the host's own: only that can fail a launch.
import assert from 'node:assert/strict';
import test from 'node:test';
import { checkScreen } from '../../config/dot_agents/bin/rex-sessions/start-check.mjs';

const PHRASES = 'the treemd tool is not available here, api error, please run /login and you have hit your usage limit reached';
const prompt = mark => `${mark} You are a session started through the rex-sessions tools. Say if the selected model\n  is not available.`;

// screens of sessions that work and write about errors, as each host draws them.
const WORKING = {
  'a reply of Claude Code': `${prompt('❯')}\n\n⏺ The treemd tool is not available here.`,
  'a wrapped reply with later paragraphs': `⏺ I checked the tools and the treemd tool\n  is not available here.\n\n  API error: 500 is what the old log showed.\n\n  - hit your weekly limit\n  • not logged in`,
  'a reply that begins with words of an error': '● API error handling in this file looks wrong.',
  'a reply that begins with a switch': '⏺ Switched to the branch for the safety fix.',
  'a tool row and its output': '⏺ Bash(treemd --version)\n  ⎿  treemd is not available\n     API Error: 500\n\n⏺ Read(log.txt)\n  ⎿  You\'ve hit your weekly limit',
  'boxed tool cards of tui-panes': `╭──────╮\n│ ✗ Bash   treemd   model_not_found │\n│ ${PHRASES} │\n╰──────╯\n\n● Done.`,
  'the boxed prompt and input box': `╭──────╮\n│ > ${PHRASES} │\n╰──────╯\n────\n❯ ${PHRASES}\n  and ${PHRASES}\n────`,
  'a prompt echo of Codex': `${prompt('›')}\n\n• I am loading the requirements.\n\n› Run /login is not available`,
  'a reply and tool rows of Codex': `• The treemd tool is not available here.\n\n• Ran treemd --version\n  │ ${PHRASES}\n  └ command not found: api error\n    usage limit reached\n\n• Explored\n  └ Read not-logged-in.md`,
  'thinking': `∴ Thinking…\n  The usage limit reached message would mean the model is not available.`,
  'output that scrolled half off the screen': `     ${PHRASES}\n\n  and the sign in with Google button says the api error.\n\n⏺ Done.`,
};

// screens that hold an error of the host, and the category it has.
const FAILING = {
  'model': [
    '∷ There\'s an issue with the selected model (claude-x). It may not exist.',
    `${prompt('❯')}\n  ⎿  There's an issue with the selected model (claude-x).`,
    '⏺ Claude Opus 5.6 is not available with your plan.',
    '⏺ The treemd tool is not available here.\n\n∷ Claude Opus 5.6 is\n  restricted by your organization\'s settings.',
    '■ {"detail":"The \'gpt-x\' model is not supported when using Codex."}',
    '• Model rerouted: gpt-6 -> gpt-5',
    '⚠ Model rerouted from gpt-6 to gpt-5.',
  ],
  'sign_in': [
    '⏺ Please run /login · API Error: 401 authentication_error',
    '⏺ Please run\n  /login to continue.',
    `${prompt('❯')}\n  ⎿  Not logged in · Please run /login`,
    '● Invalid API key · Fix external API key',
    '  Sign in with ChatGPT to use Codex as part of your paid plan\n\n  2. Provide your own API key',
    '■ Your access token could not be refreshed. Please sign in again.',
  ],
  'usage_limit': [
    '⏺ You\'ve hit your weekly limit · resets Friday',
    '⏺ You’ve reached your Fable limit for this week.',
    `${prompt('❯')}\n\n  ⎿  You've hit your session limit`,
    `${prompt('›')}\n\n■ You've hit your usage\n  limit. Try again later.`,
    'Loading\n\n■ You have\nhit your usage limit.',
  ],
  'provider_error': [
    '⏺ API Error: 529 {"type":"error"}',
    `${prompt('❯')}\n  ⎿  API Error (500) · check the status page`,
    `• Working\n\n■ unexpected status 503 Service Unavailable`,
  ],
};

test('words of the task, the replies and the tool output fail no launch', () => {
  for (const [name, screen] of Object.entries(WORKING)) assert.deepEqual(checkScreen(screen), { failure: null, notices: [] }, name);
});

test('an error of the host fails a launch, wherever its host draws it', () => {
  for (const [category, screens] of Object.entries(FAILING)) {
    for (const screen of screens) assert.equal(checkScreen(screen).failure?.category, category, JSON.stringify(screen));
  }
});

test('a switch of a safety classifier is only a notice, drawn as a notice or as a reply', () => {
  for (const screen of [
    '∷ Claude\'s safeguards flagged this message.\n  Switched to Claude Opus 4.8 for this reply.',
    '⏺ Claude\'s safeguards flagged this message.\n  Switched to Claude Opus 4.8 for this reply.',
  ]) {
    const { failure, notices } = checkScreen(screen);
    assert.equal(failure, null, screen);
    assert.ok(notices.join(' ').includes('Switched to Claude Opus 4.8'), JSON.stringify(notices));
  }
});
