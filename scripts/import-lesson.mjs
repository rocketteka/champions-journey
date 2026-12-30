#!/usr/bin/env node
/**
 * Разбирает папку урока (.rcx) в public/lessons/<id>/ — картинки плюс lesson.json.
 *
 *   node scripts/import-lesson.mjs "~/Downloads/01 - Mine railway" [--id mine-railway]
 *
 * Что такое .rcx. Контейнер уроков CityCamp: заголовок RCEX, за ним таблица
 * ассетов, за ней сами картинки подряд. На каждый ассет четыре варианта
 * разрешения — 1x, 1.33x, 1.67x, 2x. Таблица описывает их тройками
 * (ширина u16, высота u16, размер u24), и это сходится байт в байт с тем, что
 * лежит в данных. Раз сходится — таблицу можно не разбирать вовсе: мы идём по
 * сигнатурам JPEG/PNG и режем поток на границах маркеров. Так надёжнее, потому
 * что не зависит от неразобранных полей таблицы.
 *
 * Порядок ассетов и есть структура урока:
 *   1) баннер вкладки, 2) иконки кнопок 48x48, 3) шаги сборки, 4) детали.
 *
 * Шаг сборки — это две картинки подряд: разнесённая, со стрелками «поставь
 * сюда», и собранная. Кнопка с чемоданчиками в приложении переключает как раз
 * их, поэтому импортёр склеивает пару в один шаг. Отличаем по стрелкам, см.
 * hasArrows: в таблице .rcx признака вида нет.
 *
 * Детали выноски лежат между этими двумя картинками — проверено на шаге с
 * двумя пластинами 2x16 (ассеты 15, 16, 17).
 *
 * Чего в формате нет: количества деталей, того самого «2x» в выноске.
 */
import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'
import { basename, join, resolve } from 'node:path'
import { homedir } from 'node:os'

const args = process.argv.slice(2)
const srcArg = args.find((a) => !a.startsWith('--'))
const idArg = args.find((a) => a.startsWith('--id='))?.slice('--id='.length)

if (!srcArg) {
  console.error('укажите папку урока: node scripts/import-lesson.mjs "<папка>" [--id slug]')
  process.exit(1)
}

const SRC = resolve(srcArg.replace(/^~(?=$|\/)/, homedir()))
const OUT_ROOT = join(import.meta.dirname, '..', 'public', 'lessons')

/**
 * Вкладки урока в том порядке, в каком их проходит ребёнок.
 *
 * Четвёртой вкладки (`code-wedo2-wedo2`) здесь намеренно нет. Она учит блокам
 * чужого приложения — «Send Message», «Start On Message» и прочему, чего у нас
 * не существует. Показывать её ребёнку значит учить не тому редактору, в
 * котором он будет работать. Программу для урока мы пишем своими блоками, она
 * лежит в src/lesson/programs.ts и подставляется на вкладку «Программа».
 *
 * Заодно это минус два мегабайта картинок на урок.
 */
const TABS = [
  { key: 'consider', title: 'Обсуждение', kind: 'slides' },
  { key: 'create', title: 'Сборка', kind: 'build' },
  { key: 'check', title: 'Проверка', kind: 'slides' },
]

// ─── разбор картинок в потоке ────────────────────────────────────────────────

const u16be = (b, i) => (b[i] << 8) | b[i + 1]

function pngEnd(b, o) {
  let i = o + 8
  while (i + 8 <= b.length) {
    const len = b.readUInt32BE(i)
    const type = b.toString('latin1', i + 4, i + 8)
    i += 12 + len
    if (type === 'IEND') return i
  }
  return null
}

function pngSize(b, o) {
  if (b.toString('latin1', o + 12, o + 16) !== 'IHDR') return null
  return { w: b.readUInt32BE(o + 16), h: b.readUInt32BE(o + 20) }
}

/** Маркеры SOF, в которых лежат размеры кадра. DHT/DAC сюда не входят. */
const SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf])

function jpgSize(b, o) {
  let i = o + 2
  while (i + 4 <= b.length) {
    if (b[i] !== 0xff) {
      i++
      continue
    }
    const m = b[i + 1]
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2
      continue
    }
    if (SOF.has(m)) return { h: u16be(b, i + 5), w: u16be(b, i + 7) }
    i += 2 + u16be(b, i + 2)
  }
  return null
}

function jpgEnd(b, o) {
  let i = o + 2
  while (i + 2 <= b.length) {
    if (b[i] !== 0xff) {
      i++
      continue
    }
    const m = b[i + 1]
    if (m === 0xd9) return i + 2
    if (m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2
      continue
    }
    if (m === 0xda) {
      // Начались сжатые данные: до конца кадра тут только заполнители FF00
      // и маркеры рестарта, всё остальное — уже следующий маркер.
      i += 2 + u16be(b, i + 2)
      while (i + 2 <= b.length) {
        if (b[i] === 0xff && b[i + 1] !== 0x00 && !(b[i + 1] >= 0xd0 && b[i + 1] <= 0xd7)) break
        i++
      }
      continue
    }
    i += 2 + u16be(b, i + 2)
  }
  return null
}

const PNG_SIG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])

/** Режет контейнер на картинки по сигнатурам. Порядок сохраняется. */
function scanAssets(buf) {
  const found = []
  let i = 0
  while (i < buf.length - 8) {
    if (buf.compare(PNG_SIG, 0, 8, i, i + 8) === 0) {
      const end = pngEnd(buf, i)
      const size = pngSize(buf, i)
      if (end && size) {
        found.push({ ext: 'png', off: i, len: end - i, ...size })
        i = end
        continue
      }
    }
    if (buf[i] === 0xff && buf[i + 1] === 0xd8 && buf[i + 2] === 0xff) {
      const end = jpgEnd(buf, i)
      const size = jpgSize(buf, i)
      if (end && size) {
        found.push({ ext: 'jpg', off: i, len: end - i, ...size })
        i = end
        continue
      }
    }
    i++
  }
  return found
}

// ─── стрелки сборки ──────────────────────────────────────────────────────────

/**
 * Есть ли на картинке красные стрелки «поставь сюда».
 *
 * Этим отличается разнесённый вид шага от собранного, а другого признака в
 * .rcx нет: флаг в таблице отвечает за формат картинки, а не за вид.
 *
 * Ловушки, из-за которых порог именно такой:
 *   - оранжевые и жёлтые детали модели тоже «краснее синего», поэтому в маске
 *     стоит жёсткое условие на зелёный;
 *   - красный штифт WeDo сам по себе даёт пару сотен красных пикселей, но он
 *     компактный, а стрелки растянуты по кадру — отсюда проверка на разброс;
 *   - стрелки бывают диагональными, так что длину непрерывной линии мерить
 *     нельзя, только габарит облака точек.
 *
 * Ошибка стоит недорого: если вид не опознан, шаг просто не склеится с
 * соседним и останется отдельной картинкой — ребёнок увидит всё то же самое.
 */
function hasArrows(buf, variant) {
  const bytes = buf.subarray(variant.off, variant.off + variant.len)
  const { width, height, data } = decodeImage(bytes)
  let count = 0
  let x0 = Infinity
  let y0 = Infinity
  let x1 = -1
  let y1 = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      if (r > 90 && r < 215 && g < 70 && b < 70 && r - g > 60 && r - b > 60) {
        count++
        if (x < x0) x0 = x
        if (x > x1) x1 = x
        if (y < y0) y0 = y
        if (y > y1) y1 = y
      }
    }
  }
  if (x1 < 0) return false
  const span = Math.hypot(x1 - x0, y1 - y0)
  return count >= 80 && span >= 45
}

/**
 * Силуэт модели: маска непустых пикселей и её площадь. Фон в инструкции белый,
 * поэтому «непустое» — это просто «не белое». Уменьшаем на лету: нам нужна
 * форма пятна, а не детали.
 */
function silhouette(buf, variant) {
  const { width, height, data } = decodeImage(buf.subarray(variant.off, variant.off + variant.len))
  const W = 180
  const H = 113
  const mask = new Uint8Array(W * H)
  let ink = 0
  for (let y = 0; y < H; y++) {
    const sy = Math.floor((y * height) / H)
    for (let x = 0; x < W; x++) {
      const sx = Math.floor((x * width) / W)
      const i = (sy * width + sx) * 4
      if (!(data[i] > 235 && data[i + 1] > 235 && data[i + 2] > 235)) {
        mask[y * W + x] = 1
        ink++
      }
    }
  }
  return { mask, ink }
}

/**
 * Тот же самый собранный узел, но с другого ракурса?
 *
 * Два признака вместе, порознь оба врут:
 *   - силуэты почти не пересекаются — значит камеру переставили, а не добавили
 *     деталь (от лишнего кубика пятно почти не меняется);
 *   - площади пятен близки — значит на картинке та же модель. Без этого условия
 *     под «другой ракурс» попадает частый в инструкциях приём «собери узел
 *     отдельно, потом присоедини»: там кадр тоже меняется полностью, но на
 *     первой картинке маленький узел, а на второй вся модель.
 *
 * На Mine railway пороги разводят настоящие ракурсы (0.78…0.83 по площади) и
 * отдельно собираемые узлы (0.20…0.71) без пересечения.
 */
function sameModelOtherAngle(a, b) {
  let inter = 0
  let union = 0
  for (let i = 0; i < a.mask.length; i++) {
    if (a.mask[i] | b.mask[i]) union++
    if (a.mask[i] & b.mask[i]) inter++
  }
  const iou = union > 0 ? inter / union : 1
  const ratio = Math.min(a.ink, b.ink) / Math.max(a.ink, b.ink)
  return iou < 0.5 && ratio >= 0.75
}

/**
 * Склеивает соседние шаги, которые оказались одним действием с двух ракурсов.
 * Второй ракурс не приносит новых деталей, поэтому выноска у него пустая — это
 * дешёвая предварительная проверка, картинки сравниваем только после неё.
 */
function mergeAngles(buf, steps) {
  const out = []
  let i = 0
  while (i < steps.length) {
    const cur = steps[i]
    const next = steps[i + 1]
    const pairable =
      next !== undefined &&
      next.parts.length === 0 &&
      cur.assembled !== null &&
      next.assembled !== null &&
      sameModelOtherAngle(
        silhouette(buf, cur.assembled[SCALE_1X]),
        silhouette(buf, next.assembled[SCALE_1X]),
      )
    if (pairable) {
      out.push({ ...cur, alt: next })
      i += 2
    } else {
      out.push(cur)
      i += 1
    }
  }
  return out
}

function decodeImage(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    return jpeg.decode(bytes, { useTArray: true, formatAsRGBA: true })
  }
  return PNG.sync.read(Buffer.from(bytes))
}

/** Четыре подряд идущих варианта одного ассета — это один логический ассет. */
function groupAssets(list) {
  if (list.length % 4 !== 0) {
    throw new Error(`ассетов ${list.length}, не делится на 4 — формат не тот, что ожидали`)
  }
  const out = []
  for (let i = 0; i < list.length; i += 4) out.push(list.slice(i, i + 4))
  return out
}

// ─── текст ───────────────────────────────────────────────────────────────────

/** Поля заголовка RCEX, которые не являются текстом урока. */
const HEADER_WORDS = new Set(['RCEX', 'TRANSLATION', 'UNIVERSAL', 'BASE'])

/** Заголовок RCEX: магия, дата, хеш, имя урока, вкладка, язык. Дальше идёт таблица. */
const HEADER_LEN = 0xb0

/**
 * Строки в *-text-*.rcx лежат подряд, выровненные нулями. Отдельного индекса
 * длин мы не разобрали, поэтому берём печатные куски между нулями — для
 * заголовка и абзацев этого достаточно.
 */
function extractText(buf, slug) {
  const out = []
  for (const raw of buf.toString('utf8', HEADER_LEN).split('\u0000')) {
    const s = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim()
    if (s.length < 2) continue
    if (HEADER_WORDS.has(s) || s === slug) continue
    if (/^[a-z0-9_-]+$/i.test(s) && s.length < 24 && !/\s/.test(s)) continue // служебные id вкладок
    if (!/[a-zA-Zа-яА-Я]/.test(s)) continue
    // Куски таблицы тоже расшифровываются в «строки»: там мусорные кодовые
    // точки и битые последовательности UTF-8. Пропускаем всё, что не текст.
    if (s.includes('\uFFFD')) continue
    if (!/^[\p{L}\p{N}<«"'(]/u.test(s)) continue
    if (!/^[\p{L}\p{N}\p{P}\p{Zs}\p{S}\s]+$/u.test(s)) continue
    out.push(s)
  }
  return out
}

/** <p>…</p> из выгрузки в обычный текст. Разметка нам в вьюере не нужна. */
function toParagraphs(chunks) {
  const paras = []
  for (const c of chunks) {
    const inner = [...c.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => m[1])
    for (const p of inner.length > 0 ? inner : [c]) {
      const text = p
        .replace(/<[^>]+>/g, '')
        .replace(/&nbsp;/g, ' ')
        .replace(/&amp;/g, '&')
        .replace(/\s+/g, ' ')
        .trim()
      if (text) paras.push(text)
    }
  }
  return paras
}

// ─── сборка урока ────────────────────────────────────────────────────────────

const files = await readdir(join(SRC, 'slides', 'raw')).catch(() => {
  console.error(`нет ${join(SRC, 'slides', 'raw')} — это не папка урока CityCamp`)
  process.exit(1)
})

const id = idArg ?? slugify(basename(SRC))
const OUT = join(OUT_ROOT, id)
await rm(OUT, { recursive: true, force: true })
await mkdir(join(OUT, 'img'), { recursive: true })

function slugify(s) {
  return s
    .toLowerCase()
    .replace(/^\d+\s*-\s*/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
}

/** 1x для обычного экрана, 1.67x для retina. Все четыре варианта — это 25 МБ на урок. */
const SCALE_1X = 0
const SCALE_2X = 2

let written = 0
async function writeVariant(buf, variant, name) {
  await writeFile(join(OUT, 'img', name), buf.subarray(variant.off, variant.off + variant.len))
  written += variant.len
  return name
}

/** Кладёт ассет в двух разрешениях и возвращает описание для манифеста. */
async function emit(buf, group, name) {
  const one = group[SCALE_1X]
  const two = group[SCALE_2X]
  const src = await writeVariant(buf, one, `${name}.${one.ext}`)
  const src2x = await writeVariant(buf, two, `${name}@2x.${two.ext}`)
  return { src, src2x, w: one.w, h: one.h }
}

const tabs = []
let icons = null

// Вкладки в .rcx пронумерованы tab1..tab4 и идут в том же порядке, что TABS.
for (const [index, tab] of TABS.entries()) {
  const n = index + 1
  const assetName = files.find((f) => f.startsWith(`tab${n}-assets-`))
  const textName = files.find((f) => f.startsWith(`tab${n}-text-`))
  if (!assetName) {
    console.warn(`  вкладка ${tab.key}: нет tab${n}-assets-*.rcx, пропускаем`)
    continue
  }

  const buf = await readFile(join(SRC, 'slides', 'raw', assetName))
  const groups = groupAssets(scanAssets(buf))

  // Подписи в .rcx проверяются по заголовку: вкладка обязана совпасть.
  const declared = buf.toString('latin1', 0x50, 0x90).replace(/\u0000+$/g, '').replace(/\u0000/g, '')
  if (!declared.startsWith(tab.key)) {
    console.warn(`  вкладка ${tab.key}: в файле заявлено "${declared}" — порядок вкладок другой?`)
  }

  const text = textName
    ? toParagraphs(extractText(await readFile(join(SRC, 'slides', 'raw', textName)), id))
    : []

  // Классификация. Шаг — самый частый крупный размер во вкладке; всё крупное,
  // но другого размера, это вводная картинка; мелкие PNG — детали в выноске.
  const big = groups.filter((g) => g[0].w >= 400 && g[0].h >= 300)
  const stepDim = modeBy(big, (g) => `${g[0].w}x${g[0].h}`)

  const steps = []
  const slides = []
  let intro = null

  for (const [gi, g] of groups.entries()) {
    const { w, h } = g[0]
    const key = `${w}x${h}`
    const isIcon = w === h && w <= 96 && g[0].ext === 'png'
    const isSpacer = w <= 2 && h <= 2
    const isBanner = gi === 0 && h <= 200 && w > h * 3

    if (isSpacer || isBanner) continue

    if (isIcon) {
      // Иконки кнопок одинаковы во всех уроках — забираем один раз.
      if (!icons) icons = []
      icons.push({ gi, group: g, buf })
      continue
    }

    if (key === stepDim) {
      if (tab.kind !== 'build') {
        slides.push({ n: slides.length + 1, image: await emit(buf, g, `${tab.key}-step-${pad(slides.length + 1)}`), parts: [] })
        continue
      }

      // Шаг сборки хранится двумя картинками подряд: сперва разнесённой, со
      // стрелками, потом собранной. Кнопка с чемоданчиками переключает как раз
      // их, поэтому собранный вид пристаёт к открытому разнесённому.
      //
      // Файлы тут ещё не пишем: номера шагов сдвинутся после склейки ракурсов.
      const exploded = hasArrows(buf, g[SCALE_1X])
      const open = steps.at(-1)
      if (!exploded && open?.exploded && open.assembled === null) open.assembled = g
      else steps.push({ exploded, image: g, assembled: null, parts: [] })
      continue
    }

    if (w >= 400 && h >= 300) {
      intro = await emit(buf, g, `${tab.key}-intro`)
      continue
    }

    // Мелкая картинка после шага — деталь этого шага.
    if (tab.kind === 'build') steps.at(-1)?.parts.push({ g, gi })
    else slides.at(-1)?.parts.push(await emit(buf, g, `${tab.key}-part-${pad(gi)}`))
  }

  // Ракурсы склеиваем до записи, чтобы номера файлов совпали с номерами шагов.
  const built = []
  if (tab.kind === 'build') {
    for (const [i, raw] of mergeAngles(buf, steps).entries()) {
      const n = i + 1
      const step = { n, image: await emit(buf, raw.image, `${tab.key}-step-${pad(n)}`), parts: [] }
      if (raw.assembled) step.assembled = await emit(buf, raw.assembled, `${tab.key}-step-${pad(n)}-done`)
      for (const { g, gi } of raw.parts) step.parts.push(await emit(buf, g, `${tab.key}-part-${pad(gi)}`))
      if (raw.alt) {
        step.alt = { image: await emit(buf, raw.alt.image, `${tab.key}-step-${pad(n)}-alt`) }
        if (raw.alt.assembled) {
          step.alt.assembled = await emit(buf, raw.alt.assembled, `${tab.key}-step-${pad(n)}-alt-done`)
        }
      }
      built.push(step)
    }
  }

  tabs.push({
    id: tab.key,
    title: tab.title,
    kind: tab.kind,
    ...(intro ? { intro } : {}),
    ...(text.length > 0 ? { text } : {}),
    steps: tab.kind === 'build' ? built : slides,
  })

  const shown = tab.kind === 'build' ? built : slides
  const parts = shown.reduce((a, s) => a + s.parts.length, 0)
  const alts = shown.filter((s) => s.alt).length
  console.log(`  ${tab.key}: шагов ${shown.length}, деталей ${parts}, вторых ракурсов ${alts}, абзацев ${text.length}`)
}

function pad(n) {
  return String(n).padStart(3, '0')
}

function modeBy(list, keyOf) {
  const counts = new Map()
  for (const item of list) {
    const k = keyOf(item)
    counts.set(k, (counts.get(k) ?? 0) + 1)
  }
  let best = null
  let bestN = 0
  for (const [k, n] of counts) if (n > bestN) [best, bestN] = [k, n]
  return best
}

// Иконки кнопок: две в выносках («ящик деталей») и одна со стрелками поворота.
await mkdir(join(OUT, 'ui'), { recursive: true })
const ICON_NAMES = ['parts-bin', 'rotate', 'part-box']
for (const [i, icon] of (icons ?? []).slice(0, ICON_NAMES.length).entries()) {
  const v = icon.group[3] // самая крупная, 96x96
  await writeFile(join(OUT, 'ui', `${ICON_NAMES[i]}.png`), icon.buf.subarray(v.off, v.off + v.len))
}

// Обложка и описание лежат рядом с .rcx обычными файлами.
const info = await readFile(join(SRC, 'info.md'), 'utf8').catch(() => '')
const title = info.match(/^#\s*(.+)$/m)?.[1]?.trim() ?? basename(SRC)
const course = info.match(/^Course:\s*(.+)$/m)?.[1]?.trim()
const summary = info
  .split('\n')
  .filter((l) => l.trim() && !l.startsWith('#') && !l.startsWith('-') && !l.startsWith('Course:'))
  .join(' ')
  .replace(/\s+/g, ' ')
  .trim()

let thumb = null
const thumbSrc = files.length > 0 ? join(SRC, 'thumbnail.jpg') : null
if (thumbSrc) {
  const t = await readFile(thumbSrc).catch(() => null)
  if (t) {
    await writeFile(join(OUT, 'thumb.jpg'), t)
    thumb = 'thumb.jpg'
  }
}

const manifest = {
  id,
  title,
  ...(course ? { course } : {}),
  ...(summary ? { summary } : {}),
  ...(thumb ? { thumb } : {}),
  tabs,
}

await writeFile(join(OUT, 'lesson.json'), JSON.stringify(manifest, null, 2) + '\n')

// Индекс уроков — по нему страница строит список, не зная имён папок.
const dirs = (await readdir(OUT_ROOT, { withFileTypes: true }))
  .filter((d) => d.isDirectory())
  .map((d) => d.name)
  .sort()
const index = []
for (const dir of dirs) {
  const m = await readFile(join(OUT_ROOT, dir, 'lesson.json'), 'utf8').catch(() => null)
  if (!m) continue
  const parsed = JSON.parse(m)
  const build = parsed.tabs.find((t) => t.kind === 'build')
  index.push({
    id: parsed.id,
    title: parsed.title,
    ...(parsed.summary ? { summary: parsed.summary } : {}),
    ...(parsed.thumb ? { thumb: parsed.thumb } : {}),
    steps: build?.steps.length ?? 0,
  })
}
await writeFile(join(OUT_ROOT, 'index.json'), JSON.stringify({ lessons: index }, null, 2) + '\n')

console.log(`\nурок «${title}» собран в public/lessons/${id} (${(written / 1024 / 1024).toFixed(1)} МБ)`)
