/**
 * Фотографии для слайдов: скачивает свободные снимки с Wikimedia Commons в
 * `public/photos/<колода>/` и записывает авторов и лицензии в
 * `public/photos/CREDITS.md`.
 *
 * Зачем скрипт, а не «скачал и положил»: у каждой фотографии есть автор и
 * условия, и через полгода никто не вспомнит, откуда снимок и можно ли его
 * показывать. Здесь источник записан рядом с именем файла, а список авторов
 * собирается сам — его же надо показывать в приложении (CC BY требует
 * указать автора).
 *
 * Берём не оригинал, а уменьшенную копию (1280px по длинной стороне): для
 * слайда хватает, а оригиналы по 5–10 МБ уроку ни к чему.
 *
 * Подписей автора на слайдах нет — детский экран не место для мелкого
 * текста, — поэтому в список идут только снимки CC0 и общественного
 * достояния: они подписи не требуют. Скрипт это проверяет и на другую
 * лицензию ругается, а не качает молча.
 *
 * `crop` вырезает кусок кадра в отдельный файл — для плитки ответа, где
 * нужен один предмет, а на снимке их несколько.
 *
 *   node scripts/fetch-photos.mjs             # недостающие
 *   node scripts/fetch-photos.mjs --force     # всё заново
 *   node scripts/fetch-photos.mjs motor       # одну
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jpeg from 'jpeg-js'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT = path.join(ROOT, 'public', 'photos')
const WIDTH = 1280
const UA = { 'User-Agent': 'robolab-lesson-photos/0.1 (https://github.com/robolab; lesson slides)' }

/**
 * Что скачать. `title` — имя файла на Commons без префикса `File:`.
 * Лицензию и автора скрипт спрашивает у самого Commons и пишет в CREDITS.md,
 * а `note` — зачем снимок в уроке, чтобы было понятно, чем его заменять.
 */
const PHOTOS = [
  { deck: 'dimetrodon', name: 'skeleton', title: 'Gfp-dimetrodon-skeleton.jpg', note: 'скелет диметродона в музее' },
  { deck: 'dimetrodon', name: 'museum', title: 'Dimetrodon (Mensch & Natur-Museum, München).jpg', note: 'модель диметродона в музее' },
  { deck: 'dimetrodon', name: 'motor', title: 'Lego WeDo 2.0 Motor and Sensors.jpg', note: 'мотор (посередине), хаб и датчики WeDo 2.0' },
  // Тот же снимок, только мотор: плитка ответа в вопросе про мотор. Рамка — в пикселях копии 1280px.
  { deck: 'dimetrodon', name: 'motor-tile', title: 'Lego WeDo 2.0 Motor and Sensors.jpg', note: 'мотор крупно — ответ в вопросе про мотор', crop: { x: 380, y: 290, w: 430, h: 430 } },
  { deck: 'dimetrodon', name: 'brick', title: 'Lego 2x4 brick.jpg', note: 'кубик 2x4 — ответ в вопросе про мотор' },
  { deck: 'dimetrodon', name: 'gears', title: 'Lego technic gears.jpg', note: 'шестерёнки — ответ в вопросе про мотор' },
]

async function info(title) {
  const url = 'https://commons.wikimedia.org/w/api.php?' + new URLSearchParams({
    action: 'query', titles: `File:${title}`, prop: 'imageinfo',
    iiprop: 'url|size|extmetadata', iiextmetadatafilter: 'LicenseShortName|LicenseUrl|Artist',
    iiurlwidth: String(WIDTH), format: 'json',
  })
  const json = await (await fetch(url, { headers: UA })).json()
  const page = Object.values(json.query.pages)[0]
  const ii = page?.imageinfo?.[0]
  if (!ii) throw new Error(`на Commons нет файла «${title}»`)
  const md = ii.extmetadata ?? {}
  return {
    // В адресе превью Commons дописывает utm-хвост — он для статистики, не для нас.
    src: ii.thumburl.replace(/\?utm_.*$/, ''),
    page: ii.descriptionurl,
    license: md.LicenseShortName?.value ?? 'лицензия не указана',
    licenseUrl: md.LicenseUrl?.value ?? '',
    artist: (md.Artist?.value ?? 'автор не указан').replace(/<[^>]+>/g, '').trim(),
  }
}

/** Лицензии, при которых подпись автора не обязательна. */
const FREE = /^(CC0|Public domain|Public Domain)/i

/** Вырезать кусок JPEG: декодировать, скопировать рамку построчно, закодировать. */
function cropJpeg(bytes, { x, y, w, h }) {
  const src = jpeg.decode(bytes, { useTArray: true })
  const x0 = Math.max(0, Math.min(x, src.width - 1))
  const y0 = Math.max(0, Math.min(y, src.height - 1))
  const cw = Math.min(w, src.width - x0)
  const ch = Math.min(h, src.height - y0)
  const out = new Uint8Array(cw * ch * 4)
  for (let row = 0; row < ch; row++) {
    const from = ((y0 + row) * src.width + x0) * 4
    out.set(src.data.subarray(from, from + cw * 4), row * cw * 4)
  }
  return jpeg.encode({ data: out, width: cw, height: ch }, 88).data
}

async function main() {
  const args = process.argv.slice(2)
  const force = args.includes('--force')
  const names = args.filter((a) => !a.startsWith('--'))
  const credits = []
  let done = 0

  // CREDITS.md всегда собирается по всему списку, даже если качаем одну
  // картинку: иначе запуск ради одного файла стирал бы авторов остальных.
  for (const item of PHOTOS) {
    const wanted = !names.length || names.includes(item.name)
    const dir = path.join(OUT, item.deck)
    fs.mkdirSync(dir, { recursive: true })
    const out = path.join(dir, `${item.name}.jpg`)
    process.stdout.write(`${item.deck}/${item.name}… `)
    try {
      const meta = await info(item.title)
      if (!FREE.test(meta.license)) throw new Error(`лицензия ${meta.license} требует подписи на экране — нужен снимок CC0 или общественного достояния`)
      credits.push({ ...item, ...meta })
      if (!wanted) { console.log('не просили') ; continue }
      if (!force && fs.existsSync(out)) { console.log('есть') ; continue }
      const res = await fetch(meta.src, { headers: UA })
      if (!res.ok) throw new Error(`${res.status} ${res.statusText}`)
      const bytes = Buffer.from(await res.arrayBuffer())
      fs.writeFileSync(out, item.crop ? Buffer.from(cropJpeg(bytes, item.crop)) : bytes)
      done++
      console.log(`готово, ${Math.round(fs.statSync(out).size / 1024)} КБ, ${meta.license}`)
    } catch (e) {
      console.log('не вышло:', e.message)
    }
  }

  if (credits.length) {
    const lines = [
      '# Фотографии в уроках',
      '',
      'Свободные снимки с Wikimedia Commons (CC0 и общественное достояние — подпись',
      'на экране не нужна). Список собирает `scripts/fetch-photos.mjs`.',
      '',
      '| файл | что это | автор | лицензия | источник |',
      '| --- | --- | --- | --- | --- |',
      ...credits.map((c) => `| \`${c.deck}/${c.name}.jpg\` | ${c.note} | ${c.artist} | ${c.licenseUrl ? `[${c.license}](${c.licenseUrl})` : c.license} | [Commons](${c.page}) |`),
      '',
    ]
    fs.writeFileSync(path.join(OUT, 'CREDITS.md'), lines.join('\n'))
  }
  console.log(`скачано ${done}, авторов записано ${credits.length}`)
}

main()
