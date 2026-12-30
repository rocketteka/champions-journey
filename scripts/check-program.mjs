/**
 * Собирает программу из блоков без браузера и проверяет её питоном.
 *
 * Зачем отдельный скрипт: программа ребёнка теперь исполняется на хабе, и
 * единственное, что мы узнаём о синтаксической ошибке, — строчка «SyntaxError»
 * в консоли хаба, без номера строки и без самого текста. Найти по ней опечатку
 * в генераторе невозможно.
 *
 * Здесь та же самая программа собирается на месте, печатается целиком и
 * скармливается настоящему компилятору питона. Он показывает и строку, и
 * колонку. MicroPython на хабе разбирает синтаксис так же, как CPython 3, —
 * расхождения начинаются в библиотеках, а не в грамматике.
 *
 *   node scripts/check-program.mjs                 # программа урока mine-railway
 *   node scripts/check-program.mjs --lesson=t-rex  # программа одного урока
 *   node scripts/check-program.mjs --all           # все уроки: питон и лесенки
 *   node scripts/check-program.mjs --starter       # пустая мастерская
 *   node scripts/check-program.mjs --motors        # два мотора на разных портах
 */

import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const dir = mkdtempSync(path.join(tmpdir(), 'cj-check-'))
// Сборка кладётся внутрь проекта, а не во временную папку: Blockly в node
// подтягивает jsdom обычным require, и резолвиться он должен из наших
// node_modules. Из /tmp этот путь не виден, и импорт падает на «Dynamic
// require of path is not supported» — ошибка, которая про jsdom не говорит.
const cache = path.join('node_modules', '.cache', 'cj')
mkdirSync(cache, { recursive: true })
const bundle = path.resolve(cache, 'program-entry.cjs')

// Блоки и генератор написаны на TypeScript и тянут Blockly. Собираем их в один
// файл esbuild'ом — ровно так же, как это делает генератор docs/API.md.
execFileSync(
  'npx',
  [
    'esbuild',
    'scripts/_program-entry.ts',
    // CommonJS, а не ESM: у внешнего jsdom остаётся обычный require, а в
    // ESM-выводе esbuild подменяет его заглушкой, которая сразу бросает.
    '--format=cjs',
    '--bundle',
    '--platform=node',
    // Внешним оставляем только jsdom: Blockly в node тянет его обычным require,
    // и внутрь сборки он не заворачивается — падает на «Dynamic require of path».
    // Сам Blockly, наоборот, бандлим, иначе esbuild не построит для него
    // пространство имён и `Blockly.defineBlocksWithJsonArray` окажется пустым.
    '--external:jsdom',
    `--outfile=${bundle}`,
  ],
  { stdio: ['ignore', 'ignore', 'inherit'] },
)

const loaded = await import(pathToFileURL(bundle).href)
const { buildLessonProgram, buildStarterProgram, buildTwoMotorProgram, checkGuide, lessonIds } = loaded.default ?? loaded

const lessonArg = process.argv.find((a) => a.startsWith('--lesson='))?.slice('--lesson='.length)

/**
 * `--all`: каждая программа курса печатается и компилируется, а её лесенка
 * сверяется с ней же. Лесенка, которая не сходится с программой, — это
 * ступенька, которую ребёнок не сможет закрыть, что бы ни собрал.
 */
if (process.argv.includes('--all')) {
  let failed = 0
  for (const id of lessonIds()) {
    const program = buildLessonProgram(id)
    const file = path.join(dir, `${id}.py`)
    writeFileSync(file, program)
    let syntax = 'ок'
    try {
      execFileSync('python3', ['-c', `compile(open(${JSON.stringify(file)}).read(), 'program.py', 'exec')`], { stdio: ['ignore', 'inherit', 'inherit'] })
    } catch {
      syntax = 'ОШИБКА'
      failed += 1
    }
    const guide = checkGuide(id)
    const guideOk = guide.matched === guide.steps
    if (!guideOk) failed += 1
    console.log(`${id.padEnd(16)} питон: ${syntax}   лесенка: ${guide.matched}/${guide.steps}${guideOk ? '' : '  НЕ СХОДИТСЯ'}`)
  }
  process.exit(failed > 0 ? 1 : 0)
}

const mode = process.argv.includes('--starter')
  ? { title: 'ПУСТАЯ МАСТЕРСКАЯ', build: buildStarterProgram }
  : process.argv.includes('--motors')
    ? { title: 'ДВА МОТОРА НА РАЗНЫХ ПОРТАХ', build: buildTwoMotorProgram }
    : { title: `ПРОГРАММА УРОКА ${lessonArg ?? 'mine-railway'}`, build: () => buildLessonProgram(lessonArg) }
const program = mode.build()

console.log('='.repeat(70))
console.log(mode.title, '— то, что уезжает на хаб')
console.log('='.repeat(70))
program.split('\n').forEach((line, i) => {
  console.log(String(i + 1).padStart(4) + ' | ' + line)
})
console.log('='.repeat(70))

const file = path.join(dir, 'program.py')
writeFileSync(file, program)
try {
  execFileSync('python3', ['-c', `compile(open(${JSON.stringify(file)}).read(), 'program.py', 'exec')`], {
    stdio: ['ignore', 'inherit', 'inherit'],
  })
  console.log('синтаксис: в порядке')
} catch {
  console.log('синтаксис: ОШИБКА, смотри выше')
  process.exit(1)
}
