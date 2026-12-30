/**
 * Прогнать дизайнера и строителя на одной просьбе — без базы и без выкатки.
 *
 * Самое дорогое в мультиплеере не сеть, а надёжность генерации: заставить
 * модель стабильно писать игру под форму сложнее, чем соединить два браузера.
 * Этот скрипт и есть измерение: замысел с формой, код с маркерами, и что
 * вышло на самом деле (`actualShape`). Ключи — из корневого `.env`, как у
 * локального воркера. Каждый запуск стоит копеек, но настоящих.
 *
 * Запуск: node scripts/try-worker.mjs "змейка" [together]
 */
import { readFileSync } from 'node:fs'
import { actualShape, buildGame, designGame, missingMarkers } from '../functions/game-worker.js'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const keys = { openrouter: env.openrouter_api_key, anthropic: env.anthropic_api_key }
const provider = env.game_model

const prompt = process.argv[2] ?? 'змейка'
const t0 = Date.now()
const design = await designGame({ prompt, keys, provider })
console.log(`замысел за ${((Date.now() - t0) / 1000).toFixed(1)} с:`, design.title, '—', JSON.stringify(design.multiplayer))

const t1 = Date.now()
const made = await buildGame({ mode: 'new', prompt, title: design.title, files: {}, design, keys, provider })
const wanted = design.multiplayer.shape
const missing = missingMarkers(made.files, wanted)
console.log(`код за ${((Date.now() - t1) / 1000).toFixed(1)} с: файлов ${Object.keys(made.files).length}, ${Object.values(made.files).join('').length} симв.`)
console.log(`форма ${wanted}: не хватает [${missing.join(', ')}] → на самом деле ${actualShape(made.files, wanted)}`)
console.log('note:', made.note)
const out = `/private/tmp/claude-501/-Users-yerkebulanyelzhan-Desktop-projectss/eb11d25e-a75c-476e-8d7f-b60f50a11ebb/scratchpad/made-${Date.now()}.json`
const { writeFileSync } = await import('node:fs')
writeFileSync(out, JSON.stringify({ design, files: made.files }, null, 2))
console.log('файлы:', out)
