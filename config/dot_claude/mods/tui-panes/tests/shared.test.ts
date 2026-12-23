import { describe, expect, test } from 'claude-code/testing'

import { clean, cleanLine } from '../hooks/shared/clean'
import { compactNumber } from '../hooks/shared/format'
import { relativePath, shortenPath } from '../hooks/shared/path'
import { cellWidth, cut, padEnd } from '../hooks/shared/text'

describe('cell widths', () => {
  test('counts east asian wide characters and emoji as two cells', () => {
    expect(cellWidth('abc')).toBe(3)
    expect(cellWidth('日本語ｱ')).toBe(7)
    expect(cellWidth('テスト，。')).toBe(10)
    expect(cellWidth('🚀👍🏽👨‍👩‍👧')).toBe(6)
  })

  test('counts combining marks as no cells', () => {
    expect(cellWidth('é')).toBe(1)
    expect(cellWidth('が')).toBe(2)
  })

  test('cuts by cells without splitting a wide character', () => {
    expect(cut('日本語のタイトル', 7)).toBe('日本語…')
    expect(cut('日本語のタイトル', 8)).toBe('日本語…')
    expect(cut('short', 5)).toBe('short')
    expect(cut('short', 4)).toBe('sho…')
    expect(cut('short', 0)).toBe('')
  })

  test('pads by cells', () => {
    expect(padEnd('日本', 6)).toBe('日本  ')
  })
})

describe('cleaning outside text', () => {
  test('removes ansi sequences, expands tabs and turns other controls into spaces', () => {
    expect(clean('\x1b[31merror\x1b[0m\r\n\tdone\x07')).toBe('error \n    done ')
    expect(clean('a\tb')).toBe('a   b')
    expect(clean('\x1b]8;;https://example.com\x07link\x1b]8;;\x07')).toBe('link')
  })

  test('leaves no escape character behind', () => {
    expect(clean('task \x1b text \x1b')).not.toContain('\x1b')
    expect(clean('a\x00b\x7fc\x9fd')).toBe('a b c d')
  })

  test('joins lines into one', () => {
    expect(cleanLine('first\r\n  second\n')).toBe('first second')
  })
})

describe('paths', () => {
  test('are relative to the session folder on either separator', () => {
    expect(relativePath('/repo/src/a.ts', '/repo')).toBe('src/a.ts')
    expect(relativePath('C:\\repo\\src\\a.ts', 'C:\\repo')).toBe('src\\a.ts')
    expect(relativePath('/repository/a.ts', '/repo')).toBe('/repository/a.ts')
  })

  test('lose leading folders first, then the end of the name', () => {
    expect(shortenPath('src/auth/session.ts', 30)).toBe('src/auth/session.ts')
    expect(shortenPath('src/auth/session.ts', 15)).toBe('auth/session.ts')
    expect(shortenPath('src/auth/session.ts', 12)).toBe('session.ts')
    expect(shortenPath('src/auth/session.ts', 8)).toBe('session…')
    expect(shortenPath('src/auth/session.ts', 17, '…/')).toBe('…/auth/session.ts')
    expect(shortenPath('ドキュメント/設定.md', 8)).toBe('設定.md')
  })
})

test('large numbers are compact', () => {
  expect(compactNumber(950)).toBe('950')
  expect(compactNumber(48_200)).toBe('48k')
  expect(compactNumber(1_234_000)).toBe('1.2M')
})
