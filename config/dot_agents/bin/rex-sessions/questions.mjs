// a direct question to the human, which the calling agent neither sees nor answers, and the one form of its
// text. neither host shows a long question whole: Claude Code's dialog shows its first three lines, so the mod
// prints it above the dialog, and Codex cuts what does not fit the pane without any sign.
const QUESTION_MS = 10 * 60 * 1000;

// the display that a question is measured for.
export const COLUMNS = 76;
export const ROWS = 30;
const TAB_COLUMNS = 8;

const CODEX_HINT = '(if you do not see "end of the question" below, make the pane taller)';
const CODEX_END = '(end of the question; if you do not see this line, make the pane taller)';
const CLAUDE_READ = 'Read the full question printed above this box.';
const CLAUDE_END = '(end of the question)';

// characters that reorder or hide text where a human reads it. U+200C and U+200D stay: emoji and some scripts
// need them.
export const HIDING_CHARACTERS = /[\u061c\u200b\u200e\u200f\u2028\u2029\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufeff\u{e0000}-\u{e007f}]/u;
const UNSHOWABLE = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f]|${HIDING_CHARACTERS.source}`, 'gu');

const NO_COLUMN = /[\p{Mn}\p{Me}\u200c\u200d\ufe00-\ufe0f]/u;
// East Asian wide characters and emoji.
const TWO_COLUMNS = /[\p{Emoji_Presentation}\p{Extended_Pictographic}\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1b000}-\u{1b2ff}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}]/u;

const widthOf = character => character === '\t' ? TAB_COLUMNS : NO_COLUMN.test(character) ? 0 : TWO_COLUMNS.test(character) ? 2 : 1;
const columnsOf = text => [...text].reduce((columns, character) => columns + widthOf(character), 0);

// the rows that `text` takes, wrapping between words, at a blank or beside a wide character.
export function rowsOf(text) {
  let rows = 0;
  for (const line of text.split(/\r\n|\r|\n/)) {
    rows++;
    let column = 0;
    let word = 0;
    const place = width => {
      if (column + width > COLUMNS && column) {
        rows++;
        column = 0;
      }
      // what is longer than a row is cut wherever the row ends.
      for (column += width; column > COLUMNS; column -= COLUMNS) rows++;
    };
    for (const character of line) {
      const width = widthOf(character);
      if (width !== 2 && character !== ' ' && character !== '\t') {
        word += width;
        continue;
      }
      place(word);
      place(width);
      word = 0;
    }
    place(word);
  }
  return rows;
}

// a value from outside, such as a label or a path, as one line of at most `columns`: its middle is left out.
export function oneLine(value, columns) {
  const characters = [...String(value).replace(UNSHOWABLE, ' ')];
  if (columnsOf(characters.join('')) <= columns) return characters.join('');
  const ends = ['', ''];
  let used = 1;
  for (let start = 0, end = characters.length - 1, side = 0; start <= end; side = 1 - side) {
    const character = side ? characters[end--] : characters[start++];
    used += widthOf(character);
    if (used > columns) break;
    ends[side] = side ? character + ends[side] : ends[side] + character;
  }
  return ends.join('…');
}

// the title holds no name from outside, so that it is never the part that is cut.
export function questionText(host, title, details) {
  const lines = host === 'codex'
    ? [title, CODEX_HINT, ...details, CODEX_END]
    : [title, CLAUDE_READ, ...details, CLAUDE_END];
  return lines.join('\n');
}

export function createAsker(connection, { host, timeout = QUESTION_MS } = {}) {
  // returns the chosen value, or `safe` whenever there is no clear choice.
  return async function ask({ title, details, choices, safe, signal }) {
    const capability = connection.clientCapabilities?.elicitation;
    if (!capability || (Object.keys(capability).length && !capability.form)) return safe;
    try {
      const reply = await connection.request('elicitation/create', {
        message: questionText(host, title, details),
        requestedSchema: {
          type: 'object',
          properties: { choice: { type: 'string', title: 'Choice', enum: choices, default: safe } },
          required: ['choice'],
        },
      }, { timeout, signal });
      return reply?.action === 'accept' && choices.includes(reply.content?.choice) ? reply.content.choice : safe;
    } catch { return safe; }
  };
}
