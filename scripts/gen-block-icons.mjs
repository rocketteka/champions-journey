/**
 * Картинки для блоков редактора: по одной на каждый блок.
 *
 * Зачем: ученику 7-11 лет, часть из них не читает. «крутить вперёд 2 секунд» —
 * это для того, кто уже умеет. Картинка на блоке говорит то же самое всем.
 *
 * Рисует Gemini «Nano Banana Pro» (`gemini-3-pro-image`), ключ лежит в `.env`
 * как `gemini_api_key`. Ключ в репозиторий не едет, `.env` в `.gitignore`.
 *
 *   node scripts/gen-block-icons.mjs            # только недостающие
 *   node scripts/gen-block-icons.mjs --force    # перерисовать всё
 *   node scripts/gen-block-icons.mjs start wait # перерисовать названные
 *
 * Две вещи, которые делает не модель, а этот скрипт.
 *
 * Первое — прозрачность. Модель её отдавать не умеет: на просьбу «фон
 * прозрачный» она честно рисует шахматку из фотошопа. Поэтому просим белый фон
 * и вырезаем его здесь заливкой от краёв — заливка не трогает белое внутри
 * самой картинки.
 *
 * Второе — белая кайма наклейки. Мягкая пластилиновая картинка красиво
 * читается на белой странице и расплывается на крашеном блоке: у неё нет
 * контура, а блок под ней оранжевый, синий, бирюзовый или фиолетовый. Кайма
 * вырезает картинку из фона, как наклейку из листа, и дальше цвет блока уже
 * неважен. Рисуем её сами по маске прозрачности, а не просим у модели: своя
 * ровно одной толщины на весь набор, а модель каждый раз рисует свою.
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import jpeg from 'jpeg-js'
import { PNG } from 'pngjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const OUT_DIR = path.join(ROOT, 'public', 'blocks')
const MODEL = 'gemini-3-pro-image'

/** Сторона готовой картинки. Блок рисует её в 40px, запас — на retina. */
const SIZE = 176
/** Сколько из них занимает сам рисунок: остальное — поля под кайму и тень. */
const ART = 132
/** Толщина белой каймы. */
const RING = 6
/** Тень наклейки: сдвиг вниз, размытие, плотность. */
const SHADOW = { dy: 4, blur: 5, alpha: 0.3 }

// ─────────────────────────────────────────────────────────────── общий стиль

/**
 * Один и тот же хвост у каждого запроса: без него набор расползается по стилям
 * и на палитре выглядит как коллекция чужих иконок.
 *
 * Мягкий пластилин, а не глянец: блики и стекло на сорока точках превращаются
 * в грязь, а матовая лепка держит форму. Отдельно просим не класть тень на
 * фон — свою тень мы добавим сами, ровно одинаковую на весь набор, а
 * нарисованная моделью серая клякса не вырезается заливкой и приезжает
 * на блок вместе с картинкой.
 */
const STYLE = `
Style rules, follow exactly:
- Soft 3D clay render: a cute chunky toy modelled out of matte plasticine. Thick rounded forms, fat soft edges, generously bevelled corners, everything squishy and friendly.
- Matte surface with a faint fine clay grain. Soft even studio light from the upper left, gentle occlusion in the creases. No glossy highlights, no glass, no metal, no chrome, no reflections.
- Bright cheerful candy palette: coral orange, warm yellow, mint green, sky blue, soft lilac, cream. Saturated and joyful, like a children's toy shelf.
- Straight-on front view with just a little depth. Not isometric, not tilted away, not a dramatic angle.
- Absolutely no text, no letters, no digits, no numbers, no logos.
- One single centered object, generous even margin, no frame, no ground plane, no props around it.
- The object floats on the background: no cast shadow, no reflection, nothing touching or under it.
- The object itself never uses pure white — use cream or light grey for its lightest parts.
- Chunky and simple enough to stay readable when shrunk to 40 pixels: few big forms, no thin sticks, no fine detail.
- Background: plain solid pure white (#FFFFFF), completely empty, edge to edge.
`

/**
 * Мотор лепим всюду одинаково — той самой коробочкой с круглым валом, которую
 * ребёнок держит в руках. Если на одном блоке он барабан, а на другом
 * вентилятор, ребёнок решит, что это два разных мотора.
 *
 * Круговые стрелки в сам мотор не кладём: они уже заняты блоком «повторить», и
 * два круга из стрелок на одной палитре не различаются.
 */
const MOTOR =
  'a chunky clay toy electric motor: a rounded upright brick of soft coral-orange clay, with one big cream circle on its front and a fat plus-shaped axle hole pressed into the middle of that circle'

/**
 * Датчики тоже должны быть узнаваемы как одна и та же железка на всех блоках.
 *
 * У датчика наклона нарочно нет «глаза»: с ним кубик читается как фотоаппарат,
 * а наклон — это про то, что деталь завалили набок, а не про то, что она
 * смотрит. Смотрит датчик движения, у него два глаза и волны.
 */
const TILT_SENSOR =
  'a chunky mint-green clay toy brick with two fat round studs on its top, tipped over onto its corner at a 35 degree angle. The brick has no eyes, no lens and no face'
const DISTANCE_SENSOR =
  'a chunky sky-blue clay toy sensor brick standing upright and facing straight forward, with two fat round studs along its top edge and two big friendly round cream eyes side by side on its front face'

/**
 * Две железки, которых у WeDo не было вовсе.
 *
 * Датчик силы для ребёнка — просто кнопка, и лепим мы именно кнопку: круглый
 * колпачок, который видно, что можно продавить. Датчик цвета смотрит вниз, а
 * не вперёд, — иначе он неотличим от датчика расстояния, у которого тоже
 * кубик и тоже кругляш на морде.
 */
const FORCE_SENSOR =
  'a chunky coral-red clay toy sensor brick standing upright and facing straight forward, with two fat round studs along its top edge and one big round cream push button cap sticking out of the middle of its front face'
const COLOR_SENSOR =
  'a chunky clay toy sensor brick in soft lilac clay, seen from the front and tilted slightly down so its underside shows, with two fat round studs on top and one big round cream lens on its bottom face pointing downwards'

const ICONS = [
  {
    name: 'start',
    block: 'robolab_start',
    subject: `a cheerful clay pennant flag: a fat triangular coral-orange flag on a short cream pole, with a chunky yellow starburst behind it`,
    alt: 'запустить',
  },
  {
    name: 'motor-on',
    block: 'robolab_motor_on',
    subject: `${MOTOR}. Three short fat curved yellow motion strokes fly off the left side of the brick and three off the right side, showing that it is spinning`,
    alt: 'мотор',
  },
  {
    name: 'motor-speed',
    block: 'robolab_motor_speed',
    subject: `a round clay speedometer dial: a fat cream disc with three chunky tick marks around the top and one thick coral-orange pointer needle swung to the right. No numbers anywhere on it`,
    alt: 'скорость',
  },
  {
    name: 'motor-direction',
    block: 'robolab_motor_direction',
    subject: `${MOTOR}. One very fat solid yellow arrow points to the right, standing to the right of the motor brick`,
    alt: 'сторона вращения',
  },
  {
    name: 'motor-for',
    block: 'robolab_motor_for',
    subject: `${MOTOR}. A fat round clay stopwatch with a little top button and one thick pointer hand overlaps its lower right corner. No numbers on the dial`,
    alt: 'крутить столько-то',
  },
  {
    name: 'wait',
    block: 'robolab_wait',
    subject: `a fat clay hourglass sand timer with a wide top and bottom in cream clay, a thin stream of sand falling through the middle and a chunky pile of warm yellow sand at the bottom`,
    alt: 'ждать',
  },
  {
    name: 'repeat',
    block: 'robolab_repeat',
    subject: `two thick clay arrows chasing each other in a closed circle, forming one fat ring; the ring is sky blue and both arrowheads are big, solid and coral orange`,
    alt: 'повторить',
  },
  {
    name: 'forever',
    block: 'robolab_forever',
    subject: `a fat clay infinity symbol: a sideways figure eight rolled from one thick soft lilac ribbon, with one big solid coral-orange arrowhead riding on it`,
    alt: 'всегда',
  },
  {
    name: 'if-tilt',
    block: 'robolab_if_tilt',
    subject: `${TILT_SENSOR}, with one short fat curved coral-orange arrow beside it showing the tipping, and a big chunky yellow question mark floating above it`,
    alt: 'если наклон',
  },
  {
    name: 'wait-tilt',
    block: 'robolab_wait_tilt',
    subject: `${TILT_SENSOR}, with one short fat curved coral-orange arrow beside it showing the tipping, and a small fat clay hourglass sand timer standing next to it on the right`,
    alt: 'ждать наклона',
  },
  {
    name: 'if-distance',
    block: 'robolab_if_distance',
    subject: `${DISTANCE_SENSOR}, with two fat curved coral-orange signal waves coming out of its upper right side and a big chunky yellow question mark floating above it`,
    alt: 'если датчик видит',
  },
  {
    name: 'wait-distance',
    block: 'robolab_wait_distance',
    subject: `${DISTANCE_SENSOR}, with two fat curved coral-orange signal waves coming out of its upper right side, and a small fat clay hourglass sand timer standing next to it on the right`,
    alt: 'ждать датчик',
  },
  {
    name: 'sound',
    block: 'robolab_sound',
    subject: `one big fat clay musical note with a round lilac head and a thick stem with a flag on it, with two short chunky coral-orange sound waves curving off to its right`,
    alt: 'звук',
  },
  {
    name: 'led',
    block: 'robolab_led',
    subject: `a fat round clay light bulb with a chunky cream screw base and a glowing warm yellow glass, with four short fat rays sticking out around it`,
    alt: 'лампочка',
  },
  {
    name: 'if-force',
    block: 'robolab_if_force',
    subject: `${FORCE_SENSOR}. A fat cream cartoon finger comes in from the upper right and presses down onto the round button cap`,
    alt: 'если кнопка',
  },
  {
    name: 'wait-force',
    block: 'robolab_wait_force',
    subject: `${FORCE_SENSOR}. A fat clay hourglass sand timer in cream and warm yellow clay overlaps its lower right corner`,
    alt: 'ждать кнопку',
  },
  {
    name: 'if-color',
    block: 'robolab_if_color',
    subject: `${COLOR_SENSOR}. Directly underneath it lies one flat fat rounded tile of bright coral-orange clay that the lens is looking at`,
    alt: 'если цвет',
  },
]

// ─────────────────────────────────────────────────────────────── запрос к сети

function readKey() {
  const file = path.join(ROOT, '.env')
  if (!fs.existsSync(file)) throw new Error('нет .env в корне проекта')
  const env = Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('#'))
      .map((line) => {
        const eq = line.indexOf('=')
        return [line.slice(0, eq).trim(), line.slice(eq + 1).trim()]
      }),
  )
  const key = env.gemini_api_key || env.GEMINI_API_KEY
  if (!key) throw new Error('в .env нет gemini_api_key')
  return key
}

async function draw(key, icon) {
  const prompt = `A single icon showing: ${icon.subject}.\n${STYLE}`
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${key}`

  // Модель иногда отдаёт только текст вместо картинки — тогда просто пробуем ещё.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          imageConfig: { aspectRatio: '1:1', imageSize: '1K' },
        },
      }),
    })
    const json = await res.json()
    if (!res.ok) {
      const message = json?.error?.message || res.statusText
      if (res.status === 429 || res.status >= 500) {
        await new Promise((r) => setTimeout(r, 4000 * attempt))
        continue
      }
      throw new Error(`${res.status}: ${message}`)
    }
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (part) return Buffer.from(part.inlineData.data, 'base64')
    await new Promise((r) => setTimeout(r, 2000 * attempt))
  }
  throw new Error('модель не вернула картинку за три попытки')
}

// ────────────────────────────────────────────────────── белый фон в прозрачность

/**
 * Заливка от краёв кадра по белому. Именно от краёв, а не «все белые пиксели»:
 * внутри картинки светлого полно, и убивать его нельзя. Поэтому же в стиле
 * записано, что сам предмет чисто белым не бывает — только кремовым.
 */
function cutBackground(rgba, width, height) {
  const outside = new Uint8Array(width * height)
  const isPaper = (i) => {
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    return r > 228 && g > 228 && b > 228 && Math.max(r, g, b) - Math.min(r, g, b) < 22
  }

  const stack = []
  for (let x = 0; x < width; x++) stack.push(x, (height - 1) * width + x)
  for (let y = 0; y < height; y++) stack.push(y * width, y * width + width - 1)

  while (stack.length) {
    const i = stack.pop()
    if (outside[i] || !isPaper(i)) continue
    outside[i] = 1
    const x = i % width
    const y = (i - x) / width
    if (x > 0) stack.push(i - 1)
    if (x < width - 1) stack.push(i + 1)
    if (y > 0) stack.push(i - width)
    if (y < height - 1) stack.push(i + width)
  }

  // Кайма антиалиасинга: пиксель почти белый и стоит вплотную к вырезанному
  // фону — гасим его пропорционально светлоте, иначе по контуру остаётся ореол.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x
      if (outside[i]) {
        rgba[i * 4 + 3] = 0
        continue
      }
      const near =
        (x > 0 && outside[i - 1]) ||
        (x < width - 1 && outside[i + 1]) ||
        (y > 0 && outside[i - width]) ||
        (y < height - 1 && outside[i + width])
      if (!near) continue
      const luma = 0.299 * rgba[i * 4] + 0.587 * rgba[i * 4 + 1] + 0.114 * rgba[i * 4 + 2]
      if (luma > 190) rgba[i * 4 + 3] = Math.round(Math.max(0, (255 - luma) / 65) * 255)
    }
  }
  return rgba
}

/** Обрезать пустоту вокруг и вернуть квадрат: иначе иконки в палитре пляшут. */
function trimToSquare(rgba, width, height) {
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (rgba[(y * width + x) * 4 + 3] > 24) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return { rgba, width, height }

  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const half = Math.max(maxX - minX, maxY - minY) / 2
  const size = Math.ceil(half * 2)
  const out = new Uint8Array(size * size * 4)
  const x0 = Math.round(cx - half)
  const y0 = Math.round(cy - half)

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const sx = x0 + x
      const sy = y0 + y
      if (sx < 0 || sy < 0 || sx >= width || sy >= height) continue
      const s = (sy * width + sx) * 4
      const d = (y * size + x) * 4
      out[d] = rgba[s]
      out[d + 1] = rgba[s + 1]
      out[d + 2] = rgba[s + 2]
      out[d + 3] = rgba[s + 3]
    }
  }
  return { rgba: out, width: size, height: size }
}

/** Усреднение по квадрату исходника с домножением на альфу — иначе кайма грязная. */
function downscale(rgba, size, target) {
  const out = new Uint8Array(target * target * 4)
  const step = size / target
  for (let y = 0; y < target; y++) {
    for (let x = 0; x < target; x++) {
      const x0 = Math.floor(x * step)
      const y0 = Math.floor(y * step)
      const x1 = Math.min(size, Math.ceil((x + 1) * step))
      const y1 = Math.min(size, Math.ceil((y + 1) * step))
      let r = 0
      let g = 0
      let b = 0
      let a = 0
      let n = 0
      for (let sy = y0; sy < y1; sy++) {
        for (let sx = x0; sx < x1; sx++) {
          const s = (sy * size + sx) * 4
          const alpha = rgba[s + 3] / 255
          r += rgba[s] * alpha
          g += rgba[s + 1] * alpha
          b += rgba[s + 2] * alpha
          a += alpha
          n++
        }
      }
      const d = (y * target + x) * 4
      if (a > 0) {
        out[d] = Math.round(r / a)
        out[d + 1] = Math.round(g / a)
        out[d + 2] = Math.round(b / a)
      }
      out[d + 3] = Math.round((a / Math.max(1, n)) * 255)
    }
  }
  return out
}

// ───────────────────────────────────────────────────────────── наклейка

/**
 * Расстояние от каждой точки до фигуры, чемферный проход туда и обратно.
 * Точного евклидова тут не нужно: кайма шириной в шесть точек, ошибка в
 * десятую доли пикселя её не портит, а два прохода по массиву — это мгновенно.
 */
function distanceField(alpha, size) {
  const d = new Float32Array(size * size)
  const INF = 1e9
  const DIAG = Math.SQRT2
  for (let i = 0; i < d.length; i++) d[i] = alpha[i] >= 128 ? 0 : INF

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = y * size + x
      let v = d[i]
      if (x > 0) v = Math.min(v, d[i - 1] + 1)
      if (y > 0) v = Math.min(v, d[i - size] + 1)
      if (x > 0 && y > 0) v = Math.min(v, d[i - size - 1] + DIAG)
      if (x < size - 1 && y > 0) v = Math.min(v, d[i - size + 1] + DIAG)
      d[i] = v
    }
  }
  for (let y = size - 1; y >= 0; y--) {
    for (let x = size - 1; x >= 0; x--) {
      const i = y * size + x
      let v = d[i]
      if (x < size - 1) v = Math.min(v, d[i + 1] + 1)
      if (y < size - 1) v = Math.min(v, d[i + size] + 1)
      if (x < size - 1 && y < size - 1) v = Math.min(v, d[i + size + 1] + DIAG)
      if (x > 0 && y < size - 1) v = Math.min(v, d[i + size - 1] + DIAG)
      d[i] = v
    }
  }
  return d
}

/** Скользящее среднее в три прохода: от гаусса на глаз не отличить. */
function boxBlur(src, size, radius) {
  let a = Float32Array.from(src)
  let b = new Float32Array(src.length)
  for (let pass = 0; pass < 3; pass++) {
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        let sum = 0
        let n = 0
        for (let k = -radius; k <= radius; k++) {
          const sx = x + k
          if (sx < 0 || sx >= size) continue
          sum += a[y * size + sx]
          n++
        }
        b[y * size + x] = sum / n
      }
    }
    for (let x = 0; x < size; x++) {
      for (let y = 0; y < size; y++) {
        let sum = 0
        let n = 0
        for (let k = -radius; k <= radius; k++) {
          const sy = y + k
          if (sy < 0 || sy >= size) continue
          sum += b[sy * size + x]
          n++
        }
        a[y * size + x] = sum / n
      }
    }
  }
  return a
}

/** Обычное «поверх»: src кладётся на dst, оба с прямой (не домноженной) альфой. */
function over(dst, sr, sg, sb, sa) {
  const outA = sa + dst[3] * (1 - sa)
  if (outA <= 0) return [0, 0, 0, 0]
  return [
    (sr * sa + dst[0] * dst[3] * (1 - sa)) / outA,
    (sg * sa + dst[1] * dst[3] * (1 - sa)) / outA,
    (sb * sa + dst[2] * dst[3] * (1 - sa)) / outA,
    outA,
  ]
}

/**
 * Белая кайма плюс мягкая тень под ней. Кайма — это расширение самой фигуры,
 * поэтому она повторяет её силуэт, а не обводит прямоугольник.
 */
function stickerize(rgba, size) {
  const alpha = new Uint8Array(size * size)
  for (let i = 0; i < alpha.length; i++) alpha[i] = rgba[i * 4 + 3]

  const dist = distanceField(alpha, size)
  // Силуэт наклейки: сама фигура плюс кайма, с одной точкой сглаживания с краю.
  const sticker = new Float32Array(size * size)
  for (let i = 0; i < sticker.length; i++) {
    sticker[i] = Math.max(0, Math.min(1, RING + 0.5 - dist[i]))
  }

  // Тень — тот же силуэт, сдвинутый вниз и размытый.
  const dropped = new Float32Array(size * size)
  for (let y = 0; y < size; y++) {
    const sy = y - SHADOW.dy
    if (sy < 0) continue
    for (let x = 0; x < size; x++) dropped[y * size + x] = sticker[sy * size + x]
  }
  const shadow = boxBlur(dropped, size, SHADOW.blur)

  const out = new Uint8Array(size * size * 4)
  for (let i = 0; i < size * size; i++) {
    let px = [0, 0, 0, 0]
    px = over(px, 22, 26, 24, shadow[i] * SHADOW.alpha)
    px = over(px, 255, 255, 255, sticker[i])
    px = over(px, rgba[i * 4], rgba[i * 4 + 1], rgba[i * 4 + 2], rgba[i * 4 + 3] / 255)
    out[i * 4] = Math.round(px[0])
    out[i * 4 + 1] = Math.round(px[1])
    out[i * 4 + 2] = Math.round(px[2])
    out[i * 4 + 3] = Math.round(px[3] * 255)
  }
  return out
}

function toPng(jpegBuffer) {
  const raw = jpeg.decode(jpegBuffer, { useTArray: true })
  const cut = cutBackground(raw.data, raw.width, raw.height)
  const trimmed = trimToSquare(cut, raw.width, raw.height)
  const art = downscale(trimmed.rgba, trimmed.width, ART)

  // Рисунок ставится в холст побольше: по краям нужно место под кайму и тень.
  const canvas = new Uint8Array(SIZE * SIZE * 4)
  const offset = Math.round((SIZE - ART) / 2)
  for (let y = 0; y < ART; y++) {
    for (let x = 0; x < ART; x++) {
      const s = (y * ART + x) * 4
      const d = ((y + offset) * SIZE + (x + offset)) * 4
      canvas[d] = art[s]
      canvas[d + 1] = art[s + 1]
      canvas[d + 2] = art[s + 2]
      canvas[d + 3] = art[s + 3]
    }
  }

  const final = stickerize(canvas, SIZE)
  const png = new PNG({ width: SIZE, height: SIZE })
  png.data = Buffer.from(final.buffer, final.byteOffset, final.length)
  return PNG.sync.write(png)
}

// ────────────────────────────────────────────────────────────────────── запуск

const args = process.argv.slice(2)
const force = args.includes('--force')
const only = args.filter((a) => !a.startsWith('--'))
const wanted = only.length ? ICONS.filter((i) => only.includes(i.name)) : ICONS
if (only.length && wanted.length !== only.length) {
  throw new Error(`неизвестное имя. Есть только: ${ICONS.map((i) => i.name).join(', ')}`)
}

fs.mkdirSync(OUT_DIR, { recursive: true })
const key = readKey()

for (const icon of wanted) {
  const file = path.join(OUT_DIR, `${icon.name}.png`)
  if (!force && !only.length && fs.existsSync(file)) {
    console.log(`· ${icon.name} — уже есть`)
    continue
  }
  process.stdout.write(`… ${icon.name} `)
  try {
    const png = toPng(await draw(key, icon))
    fs.writeFileSync(file, png)
    console.log(`→ public/blocks/${icon.name}.png (${(png.length / 1024).toFixed(0)} КБ)`)
  } catch (error) {
    console.log(`✗ ${error.message}`)
  }
}

console.log('\nблоки без картинки:')
const missing = ICONS.filter((i) => !fs.existsSync(path.join(OUT_DIR, `${i.name}.png`)))
console.log(missing.length ? missing.map((i) => i.name).join(', ') : '  нет, все на месте')
