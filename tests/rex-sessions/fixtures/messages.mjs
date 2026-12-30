// the arguments of the message tools, as the tests send them, the form of a question and a family to send in.
import assert from 'node:assert/strict';
import { rename } from 'node:fs/promises';
import { join } from 'node:path';
import { CLAIMED_SUFFIX, INBOX } from '../../../config/dot_agents/bin/rex-sessions/contract.mjs';
import { createWorld, named, newRequest } from './harness.mjs';

export const EXACT = 'line one\nline "two"\tand \'three\' cost $HOME `x`\r\nend\n';
export const OTHER = '22222222-2222-4222-8222-222222222222';
export const NEXT = '77777777-7777-4777-8777-777777777777';
// characters that reorder or hide text: what is ignored by default, fillers and variation selectors among
// them, and the separators and annotation marks.
export const HIDDEN = [
  0xad, 0x34f, 0x61c, 0x115f, 0x17b4, 0x180b, 0x200b, 0x200e, 0x200f, 0x2028, 0x2029, 0x202a, 0x202e, 0x2060, 0x2064,
  0x2066, 0x206f, 0x3164, 0xfe00, 0xfe0e, 0xfeff, 0xffa0, 0xfff0, 0xfff9, 0xfffb, 0x1d173, 0xe0000, 0xe007f, 0xe0100, 0xe01ef,
].map(code => String.fromCodePoint(code));
// joiners and the emoji selector where nothing needs them: at the start, in plain text, after a blank and in runs.
export const MISPLACED = [
  '\u200cab', 'a\u200cb', 'a\u200db', 'a \u200db', 'a\ufe0f', '1\ufe0f', '\ufe0f', '\u3042\u200c', '\u{1F469}\u200d\u200d\u{1F4BB}',
  '\u{1F469}\u200c\u200c', '\u0645\u200c\u200d', '\u2764\ufe0f\ufe0f', '\u2764\ufe0f\u200c\u200d',
];
// emoji sequences, keycaps, and Persian and Indic text that need them.
export const JOINED = [
  '\u{1F469}\u200d\u{1F4BB}', '\u{1F3F3}\ufe0f\u200d\u{1F308}', '\u2764\ufe0f\u200d\u{1F525}', '\u{1F441}\ufe0f\u200d\u{1F5E8}\ufe0f',
  '\u{1F9D1}\u{1F3FD}\u200d\u{1F91D}\u200d\u{1F9D1}\u{1F3FF}', '1\ufe0f\u20e3 #\ufe0f\u20e3', '\u2705\ufe0f \u00a9\ufe0f',
  '\u0645\u06cc\u200c\u062e\u0648\u0627\u0647\u0645', '\u062e\u0627\u0646\u0647\u0650\u200c\u0647\u0627', '\u0915\u094d\u200d\u0937',
  '\u09b0\u200d\u09cd\u09af', '\u0dc1\u0dca\u200d\u0dbb\u0dd3', '\u0d28\u0d4d\u200d', '\u1798\u17d2\u200c',
];

export const note = (to, text = EXACT) => ({ message: { type: 'note', to, text } });
export const report = (outcome = 'done', text = 'Traced it.') => ({ message: { type: 'report', outcome, text } });
export const resend = id => ({ message: { type: 'resend', message_id: id } });
export const read = id => ({ message_id: id });

export function claimNotice(world, conversation, messageId) {
  const notice = join(world.stateRoot, INBOX, conversation, `${messageId}.json`);
  return rename(notice, `${notice}${CLAIMED_SUFFIX}`);
}

// checks the one form of a question to the human, and returns its title and details.
export function form(message, host = 'claude') {
  const lines = message.split('\n');
  const [title, second] = lines;
  assert.ok([...title].length <= 60, title);
  if (host === 'codex') {
    assert.equal(second, '(if you do not see "end of the question" below, make the pane taller)');
    assert.equal(lines.at(-1), '(end of the question; if you do not see this line, make the pane taller)');
  } else {
    assert.equal(second, 'Read the full question printed above this box.');
    assert.equal(lines.at(-1), '(end of the question)');
  }
  return { title, details: lines.slice(2, -1).join('\n') };
}

// a parent and the child that it started, both connected.
export async function family(t, { host = 'claude', options } = {}) {
  const world = await createWorld(t);
  const parentSession = world.addSession();
  const parent = world.connect(parentSession, { waitMs: 20_000, ...options });
  const started = await world.startAndAccept(parent, newRequest({ agent: named(host) }));
  assert.equal(started.answer.status, 'started', JSON.stringify(started.answer));
  const child = world.connect(started.session, options);
  return { world, parent, parentSession, child, childSession: started.session, launchId: started.answer.launch_id };
}
