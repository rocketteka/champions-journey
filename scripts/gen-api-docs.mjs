/**
 * Генерирует docs/API.md из src/editor/api-reference.ts.
 * Справка в редакторе и документация читают один и тот же массив,
 * поэтому разъехаться они не могут. Запуск: npm run docs:api
 */
import { execFileSync } from 'node:child_process'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const out = join(mkdtempSync(join(tmpdir(), 'robolab-')), 'api.mjs')
execFileSync('npx', ['esbuild', 'src/editor/api-reference.ts', '--format=esm', '--bundle', `--outfile=${out}`], {
  stdio: ['ignore', 'ignore', 'inherit'],
})
const { API, EXAMPLE } = await import(out)

const lines = []
lines.push('# Библиотека `robot`')
lines.push('')
lines.push('Это всё, что видит программа ребёнка — и собранная из блоков, и написанная руками.')
lines.push('Блоки генерируют вызовы именно этих методов, так что переход с блоков на текст не требует учить второй набор имён.')
lines.push('')
lines.push('Файл сгенерирован из `src/editor/api-reference.ts` командой `npm run docs:api`. Руками не править.')
lines.push('')
lines.push('## Два правила, из которых всё следует')
lines.push('')
lines.push('**1. Программа работает не в браузере, а на хабе.** У SPIKE Prime нет команды «крути мотор»: собранное из блоков превращается в MicroPython, уезжает на хаб файлом и исполняется там. Поэтому язык здесь один, `await` нигде не нужен, а «Запустить» занимает почти секунду — это заливка.')
lines.push('')
lines.push('**2. «Стоп» снимает программу целиком.** Останов делает не наш цикл, а сам хаб по команде протокола, поэтому он срабатывает откуда угодно — хоть из середины `while True`. Мотор при этом гасит `finally` в самой программе: что бы её ни прервало, модель не останется ехать.')
lines.push('')

for (const group of API) {
  lines.push(`## ${group.title}`)
  lines.push('')
  lines.push('| Как пишется | Что делает |')
  lines.push('|---|---|')
  for (const e of group.entries) {
    lines.push(`| \`${e.py}\` | ${e.what} |`)
  }
  lines.push('')
}

lines.push('## Порты')
lines.push('')
lines.push('Шесть штук, буквами `A`–`F`, как написано на самом хабе. Мотор можно назвать по имени порта — `robot.forward(\'A\')` — или не называть вовсе, и тогда возьмётся первый найденный. Скорость и направление у каждого порта свои: два мотора крутятся независимо.')
lines.push('')
lines.push('Датчики порт искать не заставляют: расстояние, цвет и силу `robot` находит сам, а наклон меряет гироскоп внутри хаба, и деталь для него не нужна.')
lines.push('')
lines.push('## Цвета, которые различает датчик')
lines.push('')
lines.push('`красный`, `жёлтый`, `зелёный`, `синий`, `белый`, `чёрный`. Датчик умеет больше, но бирюзовый от синего и розовый от красного отличает через раз — в палитру блоков они не попали намеренно.')
lines.push('')
lines.push('## Ноты')
lines.push('')
lines.push('`до` 262, `ре` 294, `ми` 330, `фа` 349, `соль` 392, `ля` 440, `си` 494 герц. Можно передать и число.')
lines.push('')
lines.push('## Пример целиком')
lines.push('')
lines.push('```python')
lines.push(EXAMPLE.python.trimEnd())
lines.push('```')
lines.push('')
lines.push('## Чего библиотека не умеет')
lines.push('')
lines.push('- Один мотор за раз. `robot` работает с первым найденным мотором; для двух моторов нужен второй слой имён, его пока нет.')
lines.push('- Датчик наклона отдаёт направление, но не угол в градусах.')
lines.push('- Python сейчас только показывается, а исполняется JavaScript. Выбор рантайма для настоящего Python ещё не сделан.')
lines.push('')

writeFileSync('docs/API.md', lines.join('\n'))
console.log('docs/API.md записан:', lines.length, 'строк')
