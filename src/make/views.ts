import { apiJson } from './api'
import { MakeError, type OnProgress } from './types'

/**
 * Что лепить — сначала рисунком, и только потом объёмом.
 *
 * Порядок здесь важнее кода. Лепка идёт полторы минуты и стоит денег, а
 * рисунок — двадцать секунд. Поэтому сперва показываем ребёнку картинку: он
 * либо соглашается, либо просит другую, и неудачная выдумка отсеивается до
 * того, как за неё заплачено ожиданием.
 *
 * Рисуем один кадр с тремя видами сразу — спереди, сбоку и со спины, — а не
 * три по очереди. Причин две. Ребёнку так понятнее: персонаж на одной
 * картинке, а не три отдельных, между которыми ещё надо догадаться, что это
 * один и тот же. И три вида в одном кадре модель держит согласованными сама,
 * тогда как три отдельных запроса каждый раз слегка расходятся в деталях.
 *
 * Meshy при этом коллаж не примет: многоракурсной лепке нужны отдельные
 * картинки, а склейку она попробует слепить как есть — вместе с соседями по
 * кадру. Поэтому перед отправкой режем её на три (`splitViews`).
 */

/** Сколько видов в кадре. Режем ровно на столько же равных частей. */
const VIEWS = 3

/**
 * Общий хвост стиля. Тот же приём, что в `scripts/gen-block-icons.mjs`.
 *
 * Отдельно просим толстые формы и никаких тонких деталей — это уже не про
 * красоту, а про печать: тонкий рог ломается прямо на столе.
 */
const STYLE = `
Style rules, follow exactly:
- Cute stylized 3D toy, like a soft vinyl figurine. Simple rounded chunky shapes.
- For a creature: big friendly head, small chunky body, simple face.
- For an object: the toy version of that object — chunky, rounded, friendly in shape, with no face and no limbs.
- Thick sturdy forms everywhere. No thin spikes, no wires, no separate floating parts, no long fragile limbs. Everything is one connected solid piece.
- Standing upright on a flat stable base, the whole thing visible from top to bottom in every view.
- Matte surface, soft even studio light. No glossy highlights, no reflections.
- Plain solid pure white (#FFFFFF) background, completely empty. No shadow on the ground, no ground plane, no props.
- Absolutely no text, no letters, no numbers, no logos, no watermark.
`

/**
 * Раскладка кадра.
 *
 * Просим ровно три равные колонки и одинаковый масштаб фигуры в каждой — по
 * этим границам мы потом и режем. Отдельно и настойчиво запрещаем рамки,
 * подписи и разделители: любая линия между видами уедет в Meshy как часть
 * модели, и на печати вылезет полоской поперёк фигурки.
 */
const LAYOUT = `
Subject, decide this first:
- If the request names a living thing — a person, an animal, a creature, a robot — draw it as a character with a face.
- If the request names an object — a boat, a rocket, a car, a medal, a house, a tool — draw that object and nothing else. No face, no eyes, no smile, no arms, no legs. A boat is a boat.
- Only the request decides this. Never add a face or limbs to something that would not have them.

Layout, follow exactly:
- One single image divided into exactly three equal vertical panels of the same width.
- Left panel: the subject seen from the front. Middle panel: the same subject seen from its left side. Right panel: the same subject seen from directly behind.
- It is the same subject in all three panels: identical shapes, colours and proportions.
- The subject is drawn at the same size in each panel and centered in it, with an even margin, filling the panel from top to bottom.
- No dividing lines, no borders, no frames, no panel outlines, no labels, no captions, no arrows, no numbers. The three panels are separated only by empty white background.
`

async function draw(prompt: string, images: readonly string[] = []): Promise<string> {
  let json: { image?: string }
  try {
    json = await apiJson<{ image?: string }>('gemini/image', { prompt, images, wide: true })
  } catch (err) {
    throw new MakeError(err instanceof Error ? err.message : String(err), err)
  }
  if (!json.image) throw new MakeError('не получилось нарисовать персонажа')
  return json.image
}

/**
 * Кадр с тремя видами: по описанию, по фотографии или по обоим сразу.
 *
 * По фотографии просим маскота «по мотивам», а не портрет: узнаваемы должны
 * быть причёска, тон кожи и цвета одежды, но лепим мы игрушку, а не человека.
 *
 * Описание может отсутствовать — так и бывает, когда ребёнок просто дал
 * фотографию и ничего не сказал. Тогда строку с описанием не пишем вовсе:
 * «character: .» модель читает как часть задания и начинает выдумывать вокруг
 * пустого места.
 */
export async function drawSheet(
  idea: string,
  photo: string | null,
  report: OnProgress,
): Promise<string> {
  report({ stage: 'views', percent: 15, text: 'Придумываю героя' })

  // «mascot» в самой просьбе превращал в маскота что угодно: кораблик приезжал
  // с лицом, руками и ногами. Про игрушечность говорит стиль ниже, а здесь
  // называем только предмет — каким ребёнок его и назвал.
  const what = idea.trim()
    ? `A three-view turnaround sheet of ${idea.trim()}, as a 3D toy.`
    : 'A three-view turnaround sheet of a cute 3D toy character.'
  const from = photo
    ? ' Design the mascot after the person in the attached photo: keep their hairstyle, hair colour, skin tone and the colours of their clothes recognisable, but make it a chunky toy character, not a portrait.'
    : ''

  const sheet = await draw(`${what}${from}\n${LAYOUT}${STYLE}`, photo ? [photo] : [])
  report({ stage: 'views', percent: 100, text: 'Вот что получилось', previews: [sheet] })
  return sheet
}

/**
 * Разрезать кадр на отдельные виды.
 *
 * Делается в браузере, а не на сервере: картинка уже здесь, и гонять её туда и
 * обратно ради трёх обрезков незачем.
 *
 * Режем не по третям, хотя ровно о них модель и просили. На деле панели выходят
 * разной ширины — вид сбоку у́же остальных, — и рез по трети отрезает соседу
 * руку или антенну. Обрубок уезжает в Meshy как часть формы и вылезает на
 * печати.
 *
 * Поэтому ищем, где между фигурами пусто: столбцы без единого заметно небелого
 * пикселя. Пустых промежутков находится много (между ног, под руками), поэтому
 * из них выбираем не самый широкий, а самый широкий рядом с ожидаемой границей —
 * иначе выбор уходит внутрь фигуры. Не нашлось ничего — падаем обратно на трети,
 * это хуже, но лучше, чем ничего.
 */
export async function splitViews(sheet: string): Promise<readonly string[]> {
  const image = await load(sheet)
  const width = image.naturalWidth
  const height = image.naturalHeight

  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new MakeError('не получилось разрезать картинку')
  ctx.drawImage(image, 0, 0)

  const cuts = findGutters(ctx.getImageData(0, 0, width, height).data, width, height)
  const seam = Math.round(width * SEAM)
  const bounds = [
    [0, cuts[0] - seam],
    [cuts[0] + seam, cuts[1] - seam],
    [cuts[1] + seam, width],
  ] as const

  return bounds.map(([from, to]) => {
    const part = document.createElement('canvas')
    part.width = to - from
    part.height = height
    const pen = part.getContext('2d')
    if (!pen) throw new MakeError('не получилось разрезать картинку')
    // Белым, а не прозрачным: прозрачность Meshy читает как часть формы.
    pen.fillStyle = '#ffffff'
    pen.fillRect(0, 0, part.width, part.height)
    pen.drawImage(image, from, 0, to - from, height, 0, 0, part.width, height)
    return part.toDataURL('image/jpeg', 0.92)
  })
}

/** Ниже этого столбец считаем закрашенным: белый у модели не идеально белый. */
const WHITE = 236

/**
 * Отступ от найденной границы внутрь каждой части, доля ширины кадра.
 * Съедает белое поле и заодно остатки разделительной линии на самом шве.
 */
const SEAM = 0.004

function findGutters(data: Uint8ClampedArray, width: number, height: number): [number, number] {
  const rows = Math.ceil(height / 4)
  const empty = new Uint8Array(width)

  for (let x = 0; x < width; x++) {
    let ink = 0
    // Через строку: одиночная тёмная точка бывает шумом сжатия, а пропуск
    // трёх четвертей строк втрое ускоряет проход по двум мегапикселям.
    for (let y = 0; y < height; y += 4) {
      const i = (y * width + x) * 4
      if (data[i]! < WHITE || data[i + 1]! < WHITE || data[i + 2]! < WHITE) ink++
    }
    /*
     Столбец, закрашенный сверху донизу, — это линия, а не фигура: у стоящего
     персонажа над головой и под ногами всегда белое. Разделители мы просили
     не рисовать, но модель иногда рисует их всё равно, и без этой поправки
     линия делит промежуток надвое, а разрез уезжает вплотную к соседу.

     Считаем такие столбцы пустыми: тогда промежуток снова цельный, разрез
     ложится по центру линии, а её остатки срезает `SEAM`.
    */
    empty[x] = ink > 2 && ink < rows * 0.9 ? 0 : 1
  }

  const gaps: { mid: number; span: number }[] = []
  let start = -1
  for (let x = 0; x < width; x++) {
    if (empty[x] && start < 0) start = x
    if ((!empty[x] || x === width - 1) && start >= 0) {
      gaps.push({ mid: (start + x) / 2, span: x - start })
      start = -1
    }
  }

  /** Ближайший к ожидаемой границе из широких промежутков. */
  const pick = (ideal: number): number | null => {
    let best: number | null = null
    let bestScore = 0
    for (const gap of gaps) {
      const pos = gap.mid / width
      // Поля кадра — не разделители, и внутрь фигуры залезать тоже незачем.
      if (pos < 0.15 || pos > 0.85 || gap.span < width * 0.01) continue
      const score = gap.span / (1 + 20 * Math.abs(pos - ideal))
      if (score > bestScore) {
        bestScore = score
        best = Math.round(gap.mid)
      }
    }
    return best
  }

  const left = pick(1 / VIEWS) ?? Math.round(width / VIEWS)
  const right = pick(2 / VIEWS) ?? Math.round((width * 2) / VIEWS)
  return left <= right ? [left, right] : [right, left]
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => reject(new MakeError('картинка не читается'))
    image.src = src
  })
}
