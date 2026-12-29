// how a question to the human is measured and laid out. neither host shows a long one whole.
import assert from 'node:assert/strict';
import test from 'node:test';
import { COLUMNS, HIDING_CHARACTERS, ROWS, oneLine, pathQuestion, questionText, rowsOf } from '../../config/dot_agents/bin/rex-sessions/questions.mjs';
import { HIDDEN, JOINED, MISPLACED, form } from './fixtures/messages.mjs';

test('rows are counted at 76 columns, with wide characters and emoji as two', () => {
  assert.deepEqual([COLUMNS, ROWS], [76, 30]);
  for (const [text, rows] of [
    ['', 1], ['x'.repeat(76), 1], ['x'.repeat(77), 2], ['x'.repeat(229), 4], ['a\nb', 2], ['a\r\nb\rc', 3], ['a\n', 2],
    ['\u3042'.repeat(38), 1], ['\u3042'.repeat(39), 2], ['\u6f22'.repeat(76), 2], ['\uac00'.repeat(39), 2], ['\uff21'.repeat(39), 2],
    ['\u{1f600}'.repeat(38), 1], ['\u{1f600}'.repeat(39), 2], ['\u2764\ufe0f'.repeat(39), 2], ['e\u0301'.repeat(76), 1],
    // a word that does not fit goes to the next row, and blanks and tabs take room.
    [`${'x'.repeat(40)} `.repeat(3), 3], [' '.repeat(153), 3], ['\t'.repeat(10), 2],
  ]) assert.equal(rowsOf(text), rows, JSON.stringify(text));
});

test('a value from outside is one line that loses its middle, never its ends', () => {
  assert.equal(oneLine('/a/b', 10), '/a/b');
  const path = `/home/me/${'deep/'.repeat(60)}end`;
  const short = oneLine(path, 40);
  assert.ok([...short].length <= 40 && short.startsWith('/home/me/') && short.endsWith('/end') && short.includes('\u2026'), short);
  assert.ok(rowsOf(oneLine('\u3042'.repeat(400), 2 * COLUMNS)) <= 2);
  assert.equal(oneLine('a\nb\u202ec\u0007d', 20), 'a b c d');
});

test('a question keeps the start that its host shows and ends with a line that shows nothing was cut', () => {
  for (const host of ['claude', 'codex']) {
    assert.deepEqual(form(questionText(host, 'Title?', ['one', '', 'two\nthree']), host), { title: 'Title?', details: 'one\n\ntwo\nthree' });
  }
});

test('characters that hide are found wherever they stand, joiners only where nothing needs them', () => {
  for (const text of [...HIDDEN.map(character => `a${character}b`), ...MISPLACED]) {
    assert.match(text, HIDING_CHARACTERS, JSON.stringify(text));
    assert.ok(![...oneLine(text, 80)].join('').match(HIDING_CHARACTERS), JSON.stringify(text));
  }
  for (const text of JOINED) {
    assert.doesNotMatch(text, HIDING_CHARACTERS, JSON.stringify(text));
    assert.equal(oneLine(text, 80), text);
  }
});

test('a question holds a path whole, or refuses one that does not fit its rows', () => {
  for (const host of ['claude', 'codex']) {
    const ask = path => pathQuestion(host, 'Title?', { before: ['Session: a'], name: 'Path', path, after: ['Note.'] });
    const path = `/${'deep/'.repeat(200)}end`;
    assert.deepEqual(ask(path).details, ['Session: a', `Path: ${path}`, 'Note.']);
    assert.throws(() => ask(`/${'x'.repeat(COLUMNS * ROWS)}`), /Path is too long to be shown whole/);
    assert.throws(() => ask('/a\u202eb'), /holds a character that a question cannot show/);
  }
});
