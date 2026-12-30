/**
 * Сводка прогонов лаборатории в таблицу.
 *
 * Читает сами игры — `public/lab/*.json`, — а не общий журнал `_runs.jsonl`.
 * Причина простая: журнал один на всех, а модели гоняются параллельно, и две
 * строки, дописанные одновременно, слипаются в одну битую. У каждой игры свой
 * файл, и в нём лежит всё — и цена со временем, и файлы.
 *
 * Приметы качества считаются здесь заново, а не берутся из файла: мерка
 * ошибается и её приходится править, а прогон стоит денег, и повторять его
 * ради опечатки в регулярке никто не станет.
 *
 * Запуск: node scripts/lab-table.mjs [--prompt car]
 */
import { readdirSync, readFileSync } from 'node:fs'
import { measure } from './lab-measure.mjs'

const arg = (name) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : null
}
const only = arg('prompt')

const rows = readdirSync('public/lab')
  .filter((f) => f.endsWith('.json'))
  .map((f) => JSON.parse(readFileSync(`public/lab/${f}`, 'utf8')))
  .filter((r) => !only || r.promptKey === only)
  .map((r) => ({ ...r, ...measure(r.files ?? {}) }))

const pad = (s, n) => String(s).padEnd(n)
const num = (s, n) => String(s).padStart(n)
const yn = (b) => (b ? 'да' : '—')

const head = `${pad('модель', 31)}${num('сек', 6)}${num('$', 9)}${num('симв', 7)}${num('3D', 4)}${num('звук', 5)}${num('частицы', 8)}${num('тряска', 7)}${num('эмодзи', 7)}`
console.log(head)
console.log('-'.repeat(head.length))
for (const r of rows.sort((a, b) => b.chars - a.chars)) {
  const secs = (Number(r.tDesign) + Number(r.tBuild)).toFixed(1)
  console.log(
    pad(r.model, 31) + num(secs, 6) + num('$' + Number(r.cost).toFixed(4), 9) +
    num(r.chars, 7) + num(yn(r.three), 4) + num(yn(r.audio), 5) +
    num(yn(r.particles), 8) + num(yn(r.shake), 7) + num(r.emoji, 7),
  )
}
console.log()
for (const r of rows) {
  console.log(`## ${r.model}${r.maxTokens ? `  (потолок ${r.maxTokens})` : ''}`)
  console.log(`   «${r.title}» — ${r.files} файл(ов), из кита: ${(r.kit ?? []).join(', ') || '—'}`)
  console.log(`   note:  ${String(r.note).slice(0, 180)}`)
  console.log(`   мир:   ${String(r.design?.world ?? '').slice(0, 180)}`)
  console.log(`   стенд: /lab.html?f=${r.name}`)
  console.log()
}
