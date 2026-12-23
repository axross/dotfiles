// widths are terminal cells: East Asian wide characters and emoji take two,
// combining marks none. doubtful cases count wide, so a cut never overflows.

const WIDE_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1100, 0x115f], [0x231a, 0x231b], [0x2329, 0x232a], [0x23e9, 0x23ec],
  [0x23f0, 0x23f0], [0x23f3, 0x23f3], [0x25fd, 0x25fe], [0x2614, 0x2615],
  [0x2648, 0x2653], [0x267f, 0x267f], [0x2693, 0x2693], [0x26a1, 0x26a1],
  [0x26aa, 0x26ab], [0x26bd, 0x26be], [0x26c4, 0x26c5], [0x26ce, 0x26ce],
  [0x26d4, 0x26d4], [0x26ea, 0x26ea], [0x26f2, 0x26f3], [0x26f5, 0x26f5],
  [0x26fa, 0x26fa], [0x26fd, 0x26fd], [0x2705, 0x2705], [0x270a, 0x270b],
  [0x2728, 0x2728], [0x274c, 0x274c], [0x274e, 0x274e], [0x2753, 0x2755],
  [0x2757, 0x2757], [0x2795, 0x2797], [0x27b0, 0x27b0], [0x27bf, 0x27bf],
  [0x2b1b, 0x2b1c], [0x2b50, 0x2b50], [0x2b55, 0x2b55], [0x2e80, 0x303e],
  [0x3041, 0x33ff], [0x3400, 0x4dbf], [0x4e00, 0x9fff], [0xa000, 0xa4cf],
  [0xa960, 0xa97f], [0xac00, 0xd7a3], [0xf900, 0xfaff], [0xfe10, 0xfe19],
  [0xfe30, 0xfe6f], [0xff00, 0xff60], [0xffe0, 0xffe6], [0x16fe0, 0x18cff],
  [0x1aff0, 0x1b2ff], [0x1f004, 0x1f004], [0x1f0cf, 0x1f0cf],
  [0x1f18e, 0x1f18e], [0x1f191, 0x1f19a], [0x1f200, 0x1f2ff],
  [0x1f300, 0x1f64f], [0x1f680, 0x1f6ff], [0x1f7e0, 0x1f7eb],
  [0x1f900, 0x1f9ff], [0x1fa70, 0x1faff], [0x20000, 0x3fffd],
]

const ZERO_WIDTH = /^[\p{Mn}\p{Me}\u200B-\u200F\u2060-\u2064\uFEFF]$/u
const SKIN_TONE = /^[\u{1F3FB}-\u{1F3FF}]$/u
const JOINER = '\u200D'
const EMOJI_PRESENTATION_SELECTOR = '\uFE0F'
const ELLIPSIS = '…'
const WIDE_CELLS = 2
const FIRST_WIDE = 0x1100
const PRINTABLE_ASCII = /^[\x20-\x7e]*$/

type Cluster = { text: string; cells: number }

function codePointCells(character: string): number {
  if (ZERO_WIDTH.test(character)) return 0
  const code = character.codePointAt(0) ?? 0
  if (code < FIRST_WIDE) return 1
  return WIDE_RANGES.some(([low, high]) => code >= low && code <= high) ? WIDE_CELLS : 1
}

function clusters(text: string): Cluster[] {
  const found: Cluster[] = []
  let isJoining = false
  for (const character of text) {
    const last = found[found.length - 1]
    const attaches =
      isJoining || ZERO_WIDTH.test(character) || SKIN_TONE.test(character)
    if (last !== undefined && attaches) {
      last.text += character
      if (character === EMOJI_PRESENTATION_SELECTOR) last.cells = WIDE_CELLS
    } else {
      found.push({ text: character, cells: codePointCells(character) })
    }
    isJoining = character === JOINER
  }
  return found
}

export function cellWidth(text: string): number {
  // most text is plain, and a drawing measures hundreds of strings.
  if (PRINTABLE_ASCII.test(text)) return text.length
  return clusters(text).reduce((sum, cluster) => sum + cluster.cells, 0)
}

export function cut(text: string, cells: number): string {
  if (cells <= 0) return ''
  if (cellWidth(text) <= cells) return text
  let kept = ''
  let used = cellWidth(ELLIPSIS)
  for (const cluster of clusters(text)) {
    if (used + cluster.cells > cells) break
    kept += cluster.text
    used += cluster.cells
  }
  return kept.trimEnd() + ELLIPSIS
}

export function padEnd(text: string, cells: number): string {
  return text + ' '.repeat(Math.max(0, cells - cellWidth(text)))
}

export function wrapLines(text: string, cells: number, limit: number): string[] {
  const lines: string[] = []
  // split once: an answer can be thousands of characters long.
  const all = clusters(text.trim())
  const textBetween = (start: number, end?: number) =>
    all.slice(start, end).map(cluster => cluster.text).join('')
  let start = 0
  while (start < all.length && lines.length < limit - 1) {
    let end = start
    let used = 0
    let space = -1
    for (let next = all[end]; next && used + next.cells <= cells; next = all[end]) {
      if (next.text === ' ') space = end
      used += next.cells
      end += 1
    }
    if (end === all.length || end === start) break
    // a space far back would leave most of the line empty.
    const isMidWord = all[end]?.text !== ' '
    if (isMidWord && space - start > (end - start) / 2) end = space
    lines.push(textBetween(start, end).trimEnd())
    start = end
    while (all[start]?.text.trim() === '') start += 1
  }
  const rest = textBetween(start)
  if (rest !== '') lines.push(cut(rest, cells))
  return lines
}
