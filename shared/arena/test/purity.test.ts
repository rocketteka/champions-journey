import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

/**
 * Ядро обязано считаться одинаково везде, поэтому в нём нет ничего, что
 * зависит от среды или времени. Линтера на папку пока нет — проверяет тест.
 */
const ROOT = join(import.meta.dirname, '..')

const BANNED: readonly RegExp[] = [
  /\bMath\.random\b/,
  /\bDate\b/,
  /\bperformance\b/,
  /\bparseFloat\b/,
  /\bdocument\b/,
  /\bwindow\b/,
  /\blocalStorage\b/,
  /\bsetTimeout\b/,
]

function files(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir).sort()) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) {
      if (name !== 'test') out.push(...files(path))
    } else if (name.endsWith('.ts')) {
      out.push(path)
    }
  }
  return out
}

test('в ядре нет случайности, времени и окна', () => {
  const list = files(ROOT)
  assert.ok(list.length >= 25, `файлов: ${list.length}`)
  for (const path of list) {
    const text = readFileSync(path, 'utf8')
    for (const re of BANNED) assert.doesNotMatch(text, re, path)
    for (const line of text.split('\n')) {
      const m = /from '([^']+)'/.exec(line)
      if (m && m[1]!.startsWith('.')) assert.ok(m[1]!.endsWith('.ts'), `${path}: ${line.trim()}`)
    }
  }
})
