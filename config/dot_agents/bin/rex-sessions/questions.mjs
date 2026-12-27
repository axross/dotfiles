// a direct question to the human, which the calling agent neither sees nor answers, and the one form of its
// text. neither host shows a long question whole: Claude Code's dialog shows its first three lines, so the mod
// prints it above the dialog, and Codex cuts what does not fit the pane without any sign.
import { READ_ABOVE } from './contract.mjs';
import { Refusal } from './errors.mjs';

const QUESTION_MS = 10 * 60 * 1000;

// the display that a question is measured for.
export const COLUMNS = 76;
export const ROWS = 30;
const TAB_COLUMNS = 8;

const CODEX_HINT = '(if you do not see "end of the question" below, make the pane taller)';
const CODEX_END = '(end of the question; if you do not see this line, make the pane taller)';
const CLAUDE_END = '(end of the question)';

// what a human does not see, or what reorders what is seen: every code point that is ignored by default, such
// as a tag, a filler or a variation selector, and the separators that are not line breaks here. the two
// joiners and the emoji selector are needed by emoji and by some scripts, so they are judged by their place.
const IGNORABLE = /(?![\u200c\u200d\ufe0f])[\p{Default_Ignorable_Code_Point}\u2028\u2029\ufff9-\ufffb]/u;
// the scripts in which a joiner changes how the letters beside it are drawn.
const JOINING_SCRIPTS = [
  'Adlam', 'Arabic', 'Balinese', 'Bengali', 'Chakma', 'Devanagari', 'Gujarati', 'Gurmukhi', 'Hanifi_Rohingya', 'Javanese', 'Kannada',
  'Khmer', 'Malayalam', 'Mandaic', 'Manichaean', 'Meetei_Mayek', 'Mongolian', 'Myanmar', 'Nko', 'Oriya', 'Phags_Pa', 'Psalter_Pahlavi',
  'Sinhala', 'Syriac', 'Tai_Tham', 'Tamil', 'Telugu', 'Thaana', 'Tibetan',
];
const BEFORE_A_JOINER = ['\\p{Extended_Pictographic}', '\\p{Emoji_Modifier}', ...JOINING_SCRIPTS.map(name => `\\p{Script_Extensions=${name}}`)].join('');
// the selector stands only after an emoji, or in the keycap of an ASCII character.
const MISPLACED_SELECTOR = '(?<!(?![\\x00-\\x7f])\\p{Emoji})(?<![0-9#*](?=\\ufe0f\\u20e3))\\ufe0f';
// a joiner stands only after what it can join, so no run of them, and none inside plain text, carries data.
const MISPLACED_JOINER = `(?<![${BEFORE_A_JOINER}])(?<!\\p{Emoji}\\ufe0f)[\\u200c\\u200d]`;
export const HIDING_CHARACTERS = new RegExp(`${IGNORABLE.source}|${MISPLACED_SELECTOR}|${MISPLACED_JOINER}`, 'u');
const UNSHOWABLE = new RegExp(`[\\u0000-\\u001f\\u007f-\\u009f]|${HIDING_CHARACTERS.source}`, 'gu');

const NO_COLUMN = /[\p{Mn}\p{Me}\u200c\u200d\ufe00-\ufe0f]/u;
// East Asian wide characters and emoji.
const TWO_COLUMNS = /[\p{Emoji_Presentation}\p{Extended_Pictographic}\u1100-\u115f\u2e80-\u303e\u3041-\u33ff\u3400-\u4dbf\u4e00-\u9fff\ua000-\ua4cf\ua960-\ua97f\uac00-\ud7a3\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe6f\uff00-\uff60\uffe0-\uffe6\u{1b000}-\u{1b2ff}\u{1f200}-\u{1f2ff}\u{20000}-\u{3fffd}]/u;

// whether a text holds what a reader could take for the end of the question: either end line, in any case and
// spacing, in brackets of any width, or those words at the start of a line.
const END_LIKE = /(?:^|[([{<])[^\p{L}\p{N}\n]*end of the question\b/mu;
export const couldEndQuestion = text => END_LIKE.test(text.normalize('NFKC').toLowerCase().replace(/[^\S\n]+/g, ' '));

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
    : [title, READ_ABOVE, ...details, CLAUDE_END];
  return lines.join('\n');
}

// a question about a path shows it as it is and whole, over as many rows as it takes: the human decides about
// that very folder. one that cannot be shown so is refused.
export function pathQuestion(host, title, { before = [], name, path, after = [] }) {
  if (oneLine(path, Infinity) !== path) throw new Refusal(`${name} holds a character that a question cannot show`);
  const details = [...before, `${name}: ${path}`, ...after];
  if (rowsOf(questionText(host, title, details)) > ROWS) throw new Refusal(`${name} is too long to be shown whole in a question to the human`);
  return { title, details };
}

// asks a yes-or-no question: only a clear yes allows.
export const isAllowed = async (ask, question, signal) => await ask({ ...question, choices: ['no', 'yes'], safe: 'no', signal }) === 'yes';

export function createAsker(connection, { host, timeout = QUESTION_MS } = {}) {
  // returns the chosen value, or `safe` whenever there is no clear choice; a caller that must tell the two
  // apart gives `unanswered`. with a `field`, the human can also type a text, and both are returned.
  return async function ask({ title, details, choices, safe, signal, field, unanswered = safe }) {
    const capability = connection.clientCapabilities?.elicitation;
    if (!capability || (Object.keys(capability).length && !capability.form)) return unanswered;
    try {
      const reply = await connection.request('elicitation/create', {
        message: questionText(host, title, details),
        requestedSchema: {
          type: 'object',
          properties: {
            choice: { type: 'string', title: 'Choice', enum: choices, default: safe },
            ...field ? { [field.name]: { type: 'string', title: field.title, default: '' } } : {},
          },
          required: ['choice'],
        },
      }, { timeout, signal });
      // a yes that arrives after the call was cancelled must not act.
      if (signal?.aborted || reply?.action !== 'accept' || !choices.includes(reply.content?.choice)) return unanswered;
      return field ? { choice: reply.content.choice, [field.name]: String(reply.content[field.name] ?? '') } : reply.content.choice;
    } catch { return unanswered; }
  };
}
