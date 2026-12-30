#!/usr/bin/env node
/**
 * Пакует модель LDraw (экспорт из Studio) в один файл для браузера.
 *
 *   node scripts/pack-ldraw.mjs "~/Downloads/Racer2 - Black gears.ldr" --id racer2
 *
 * Зачем. Полная библиотека LDraw — 145 МБ и 17 тысяч файлов. Тащить её в
 * браузер нельзя. Но модели нужны только те детали, которые в ней есть, а
 * деталь тянет за собой примитивы (шипы, цилиндры) — и так вглубь. Скрипт
 * идёт по ссылкам рекурсивно и складывает всё в один MPD: сначала сама модель,
 * за ней все зависимости секциями `0 FILE`. LDrawLoader читает такой файл
 * целиком, без единого дополнительного запроса.
 *
 * Библиотека нужна локально. Скачивается один раз:
 *
 *   curl -L -o /tmp/complete.zip https://library.ldraw.org/library/updates/complete.zip
 *   unzip -q /tmp/complete.zip -d ~ && mv ~/ldraw ~/.ldraw
 *
 * По умолчанию скрипт ищет её в `~/.ldraw`; другой путь — через LDRAW_DIR.
 * Класть библиотеку во временную папку не стоит: она там переживёт ровно до
 * первой уборки, а весит 145 МБ. Ходить за каждой
 * деталью по сети нельзя: на модель их выходит под три сотни, и сервер
 * LDraw.org отвечает на такое 429 Too Many Requests. Причём молча — если
 * ловить ошибку и считать деталь ненайденной, получишь список из полусотни
 * «отсутствующих» примитивов, которые на самом деле лежат на месте.
 *
 * Порядок поиска детали — parts/, потом p/, потом models/. Подпапки закодированы
 * в самом имени (`s\19071s01.dat`, `48\4-4cyli.dat`), поэтому обратные слэши
 * переводим в прямые и пробуем как есть.
 *
 * Про псевдонимы. Studio пишет имена деталей по каталогу BrickLink, а LDraw
 * зовёт их по-своему. Хаб WeDo 2.0 в модели записан как `19071c01.dat`, в
 * библиотеке лежит как `19071.dat` — и в его заголовке стоит ключевое слово
 * `BrickLink 19071c01`. Файл один и тот же, имена разные. Такие случаи
 * перечислены в ALIASES: читаем по имени LDraw, кладём под именем Studio.
 */
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { basename, join, resolve } from 'node:path'
import { homedir } from 'node:os'

/** Имя из Studio -> имя в библиотеке LDraw. */
const ALIASES = {
  '19071c01.dat': '19071.dat',
}

const args = process.argv.slice(2)
const srcArg = args.find((a) => !a.startsWith('--'))
const idFlag = args.indexOf('--id')
const idArg =
  args.find((a) => a.startsWith('--id='))?.slice('--id='.length) ??
  (idFlag >= 0 ? args[idFlag + 1] : undefined)

if (!srcArg) {
  console.error('укажите модель: node scripts/pack-ldraw.mjs "<файл.ldr>" [--id slug]')
  process.exit(1)
}

const LIB = (process.env.LDRAW_DIR ?? '~/.ldraw').replace(/^~/, homedir())
if (!existsSync(LIB)) {
  console.error(`библиотека LDraw не найдена: ${LIB}`)
  console.error('скачайте complete.zip и укажите путь в LDRAW_DIR (см. шапку скрипта)')
  process.exit(1)
}

const src = resolve(srcArg.replace(/^~/, homedir()))
const id =
  idArg ??
  basename(src)
    .replace(/\.(ldr|mpd|dat)$/i, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

/** Ссылки на подфайлы: строка типа `1 <цвет> x y z ...12 чисел... <имя>`. */
const refsOf = (text) =>
  text
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l.startsWith('1 '))
    .map((l) => l.split(/\s+/).slice(14).join(' '))
    .filter(Boolean)

const norm = (name) => name.replace(/\\/g, '/').trim()

/**
 * Имя секции ровно такое, каким его будет искать LDrawLoader.
 *
 * Загрузчик сам приводит ссылку к канону: меняет обратные слэши на прямые и
 * дописывает папку по префиксу — `s/...` лежит в `parts/`, `48/...` в `p/`
 * (см. разбор строки типа 1 в LDrawLoader). Если назвать секцию так, как она
 * записана в детали, — `s/32316s01.dat`, — загрузчик её не найдёт: он ищет
 * `parts/s/32316s01.dat`. И тогда молча полезет за деталью в сеть, получит от
 * дев-сервера index.html, споткнётся об `<!doctype` и выбросит деталь из
 * модели. Ошибки при этом нет: просто деталей на экране меньше, чем в наборе.
 */
const canonical = (name) => {
  const n = norm(name)
  if (n.startsWith('s/')) return `parts/${n}`
  if (n.startsWith('48/')) return `p/${n}`
  return n
}

async function readPart(name) {
  for (const dir of ['parts', 'p', 'models']) {
    const file = join(LIB, dir, name)
    if (existsSync(file)) return { dir, text: await readFile(file, 'utf8') }
  }
  return null
}

const rawSource = await readFile(src, 'utf8')
// A plain .ldr has no FILE header. Give it a main section before appending
// library files; otherwise the first library part becomes the MPD's root.
const source = /^0\s+FILE\s/im.test(rawSource)
  ? rawSource
  : `0 FILE ${basename(src)}\n${rawSource.trimEnd()}\n0 NOFILE\n`

/**
 * Разбираем MPD на секции `0 FILE`. Внутри каждой нас интересуют только
 * ссылки `1` и метки `0 STEP` — в том порядке, в каком они лежат в файле.
 */
function sections(text) {
  const out = new Map()
  let name = null
  let items = []
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (line.toLowerCase().startsWith('0 file ')) {
      if (name) out.set(name, items)
      name = norm(line.slice(7)).toLowerCase()
      items = []
    } else if (line === '0 STEP') {
      items.push({ step: true })
    } else if (line.startsWith('1 ')) {
      items.push({ ref: norm(line.split(/\s+/).slice(14).join(' ')) })
    }
  }
  if (name) out.set(name, items)
  return out
}

/**
 * Кто какие детали добавляет на каждом шаге.
 *
 * Считаем не по сцене three.js, а по самому файлу, и вот почему: LDrawLoader
 * вплавляет примитивы в геометрию родителя и отдельной группы на каждую деталь
 * не заводит. По дереву сцены выходит двадцать деталей вместо тридцати восьми.
 * В файле же всё однозначно.
 *
 * Нумерация шагов повторяет ту, что делает загрузчик: обход в глубину, прямой
 * порядок, счётчик увеличивается на первой ссылке после `0 STEP`. Совпадение
 * проверяется по `numBuildingSteps` на странице — если разойдётся, будет видно
 * сразу, панель деталей перестанет соответствовать картинке.
 */
function stepsOf(text) {
  const files = sections(text)
  const main = [...files.keys()][0]
  const perStep = new Map()
  let step = 0
  let starting = false

  const walk = (fileName) => {
    for (const item of files.get(fileName) ?? []) {
      if (item.step) {
        starting = true
        continue
      }
      if (starting) {
        step += 1
        starting = false
      }
      const key = item.ref.toLowerCase()
      if (files.has(key) && !key.endsWith('.dat')) {
        walk(key)
      } else {
        const bucket = perStep.get(step) ?? new Map()
        bucket.set(item.ref, (bucket.get(item.ref) ?? 0) + 1)
        perStep.set(step, bucket)
      }
    }
  }
  walk(main)

  const max = Math.max(0, ...perStep.keys())
  return Array.from({ length: max + 1 }, (_, n) => ({
    n,
    parts: Object.fromEntries(perStep.get(n) ?? []),
  }))
}

/** Имена секций внутри самой модели — их искать в библиотеке не надо. */
const internal = new Set(
  source
    .split('\n')
    .filter((l) => l.trim().toLowerCase().startsWith('0 file '))
    .map((l) => norm(l.trim().slice(7)).toLowerCase()),
)

const fetched = new Map()
const missing = []

/** Идём вширь: разбираем текущий слой ссылок, из него собираем следующий. */
let layer = [...new Set(refsOf(source).map(norm))]
while (layer.length) {
  const next = []
  for (const raw of layer) {
    const key = raw.toLowerCase()
    if (internal.has(key) || fetched.has(key)) continue

    const found = await readPart(ALIASES[key] ?? raw)
    if (!found) {
      fetched.set(key, null)
      missing.push(raw)
      continue
    }
    fetched.set(key, { name: raw, text: found.text, dir: found.dir })
    for (const r of refsOf(found.text)) next.push(norm(r))
  }
  layer = [...new Set(next)]
}

if (missing.length) {
  console.error(`\nне нашлись в библиотеке LDraw (${missing.length}):`)
  for (const m of missing) console.error(`  ${m}`)
  console.error('\nдобавьте их в ALIASES или положите рядом вручную')
  process.exit(1)
}

const parts = [...fetched.values()].filter(Boolean)
const chunks = [source.trimEnd(), '']
for (const { name, text } of parts) {
  chunks.push(`0 FILE ${canonical(name)}`, text.trimEnd(), '0 NOFILE', '')
}
const packed = chunks.join('\n')

const outDir = resolve('public/models')
await mkdir(outDir, { recursive: true })
const out = join(outDir, `${id}.mpd`)
await writeFile(out, packed)

/**
 * Названия деталей — то, что в .rcx приходилось считать руками. Первая строка
 * любого файла LDraw это заголовок вида `0 Technic Beam 5`. Берём его только у
 * настоящих деталей из parts/ и только у верхнего уровня: подфайлы (`s/...`) и
 * примитивы из p/ — это внутренности детали, ребёнку они не показываются.
 *
 * Тильда в начале заголовка — соглашение LDraw: «это не самостоятельная деталь,
 * а кусок другой». Стекло и кнопка хаба отдельно в руки не берутся, поэтому в
 * список деталей урока они не попадают.
 */
/**
 * Названия деталей: первая строка файла.
 *
 * Мешают переезды. Когда LDraw переименовывает деталь, на старом имени остаётся
 * заглушка «~Moved to 4287a», а настоящее описание живёт в новом файле. Studio
 * же пишет в модель старое имя, и если заглушку просто пропустить (она начинается
 * с тильды), деталь останется без названия: в выноске у ребёнка «1x» и пустота.
 * Поэтому по переезду проходим до конца — и кладём найденное название под тем
 * именем, которым деталь названа в модели.
 */
const titles = {}
// Fitted flexible parts are embedded as physical DAT parts in the source.
let sourceFile
for (const line of source.split('\n')) {
  const file = /^0 FILE (.+)$/i.exec(line.trim())
  if (file) { sourceFile = norm(file[1]).toLowerCase(); continue }
  if (sourceFile?.endsWith('.dat') && /^0 [^!]/.test(line) && !titles[sourceFile]) {
    titles[sourceFile] = line.slice(2).trim()
  }
}
for (const { name, text, dir } of parts) {
  if (dir !== 'parts' || name.includes('/')) continue
  titles[name] = text.split('\n', 1)[0].replace(/^0\s+/, '').trim()
}

const nameOf = (file, seen = new Set()) => {
  const title = titles[file]
  if (!title || seen.has(file)) return undefined
  const moved = /^~Moved to\s+(\S+)/i.exec(title)
  if (!moved) return title.startsWith('~') ? undefined : title
  seen.add(file)
  const target = moved[1].toLowerCase()
  return nameOf(target.endsWith('.dat') ? target : `${target}.dat`, seen)
}

const names = {}
let moved = 0
for (const file of Object.keys(titles)) {
  const title = nameOf(file)
  if (!title) continue
  names[file] = title
  if (titles[file].startsWith('~Moved')) moved++
}
await writeFile(join(outDir, `${id}.parts.json`), JSON.stringify(names, null, 2))

/**
 * Таблица цветов LDraw — одна на все модели, и без неё детали выходят
 * малиновыми. Она не генерируется, а просто лежит в библиотеке, поэтому
 * копируем её рядом с моделью: тогда для запуска достаточно прогнать скрипт,
 * а не помнить про ещё один файл, который надо принести руками.
 */
const colors = join(outDir, 'LDConfig.ldr')
if (!existsSync(colors)) await copyFile(join(LIB, 'LDConfig.ldr'), colors)

/**
 * Сколько деталей в модели — считаем по файлу, чтобы было с чем сверить
 * картинку. Страница считает то же самое по сцене three.js, и числа обязаны
 * сойтись: на Racer2 обе стороны дают 38 штук и 17 наименований. Разойдутся —
 * значит загрузчик опять что-то тихо потерял, и это надо чинить, а не терпеть.
 *
 * А вот число шагов у нас и у загрузчика разное: меток `0 STEP` в файле 30, а
 * шагов на экране 29. Причина в том, что загрузчик считает шаги по дереву
 * сцены, где подмодель — одна группа, а не по меткам в файле. Поэтому шаги для
 * показа берутся только у него; наше число — справочное, для глаз.
 */
const stepList = stepsOf(source)

const instances = stepList.reduce(
  (sum, s) => sum + Object.values(s.parts).reduce((a, b) => a + b, 0),
  0,
)
const kinds = new Set(stepList.flatMap((s) => Object.keys(s.parts))).size
const kb = (Buffer.byteLength(packed) / 1024).toFixed(0)
console.log(basename(src))
console.log(`  меток 0 STEP:   ${stepList.length - 1}`)
console.log(`  деталей:        ${instances} штук, ${kinds} наименований`)
console.log(`  файлов вложено: ${parts.length}`)
console.log(`  названий деталей: ${Object.keys(names).length}`)
console.log(`  результат:      public/models/${id}.mpd  (${kb} КБ)`)
