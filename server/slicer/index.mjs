/**
 * Служба нарезки. STL внутрь, `.gcode.3mf` наружу.
 *
 * Договор ровно тот же, что у `/api/slice` в `server/dev-api.mjs`:
 *
 *   POST /slice?printer=bambu-a1-mini   тело — STL
 *   -> 200, тело — .gcode.3mf, заголовки x-print-time и x-print-grams
 *
 * Совпадение не случайное. Клиент знает только путь, поэтому переезд нарезки
 * с макбука разработчика в облако не требует ни строчки правок ни в браузере,
 * ни в приложении: меняется адрес, а не код.
 *
 * Отдаём именно `.gcode.3mf`, а не простой gcode. На команду `gcode_file`
 * принтер отвечает отказом и печатает только по `project_file` с архивом
 * внутри — это стоило половины дня, подробности в `docs/3D-PRINT-SPIKE.md`.
 *
 * Что проверено на 03.09.2026. Образ собирается (Ubuntu 24.04 — та же база, на
 * которой Orca собирает свой AppImage; на Debian bookworm сборка не доходит до
 * слайсера, там нет `libwebkit2gtk-4.0-37`). OrcaSlicer стартует без экрана —
 * это утверждает сама сборка, шагом `AppRun --help` под xvfb. Профили A1 mini
 * лежат там, где их ищет `SLICE_PROFILES`, — тоже проверено на сборке. Служба
 * отвечает на `/health` и отдаёт 401 без токена.
 *
 * Что НЕ проверено: сквозная нарезка. Ни одна модель через эту службу ещё не
 * прошла, и сличения с эталоном (`public/parts/2x2.bambu-a1-mini.gcode.3mf`,
 * напечатанным на настоящем A1 mini) не было. Первая настоящая проверка —
 * с планшета под входом родителя.
 */

import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'

// Учётные данные берутся из окружения Cloud Run — служебный аккаунт проекта
// уже там, и складывать ключ в образ не нужно.
if (getApps().length === 0) initializeApp()

const ORCA = process.env.ORCA_BIN ?? '/opt/orcaslicer/AppRun'
const PROFILES = process.env.ORCA_PROFILES ?? '/opt/orcaslicer/resources/profiles/BBL'
const PORT = Number(process.env.PORT ?? 8080)

/** Плотность PLA, г/см³. Та же, что в `src/print/measure.ts`. */
const PLA_DENSITY = 1.24

/** Больше этого на стол всё равно не влезает; заодно отсекает мусорные тела. */
const MAX_STL_MB = 64

/**
 * Профили нарезки. Только проверенное на железе: печать чужим профилем — это
 * сопло в стол, а не кривая деталь.
 */
const SLICE_PROFILES = {
  'bambu-a1-mini': {
    machine: 'Bambu Lab A1 mini 0.4 nozzle.json',
    process: '0.20mm Standard @BBL A1M.json',
    filament: 'Bambu PLA Basic @BBL A1M.json',
  },
  'bambu-a1': {
    machine: 'Bambu Lab A1 0.4 nozzle.json',
    process: '0.20mm Standard @BBL A1.json',
    filament: 'Bambu PLA Basic @BBL A1.json',
  },
}

/**
 * Поддержки: печатаем так, чтобы снимал их ребёнок.
 *
 * В штатном профиле они выключены, и для каталога это верный дефолт — те
 * детали нарисованы печатаемыми. Фигурка, придуманная минуту назад, такой не
 * нарисована: рука, ухо, хвост висят в воздухе, и под ними ничего нет.
 *
 * Числа подобраны под то, что отламывать будет семилетний. Древовидные ветки
 * вместо решётки отходят одним куском. Интерфейсный слой убран в ноль: он
 * держит намертво и рассчитан на кусачки, а не на пальцы. Порог 40° вместо
 * штатных 30° — меньше веток там, где склон печатается и сам.
 *

 * Решётка, а не деревья, и это исправление по факту падения. Древовидные
 * отламываются приятнее, но растут от стола тонкими стволами: на фигурке в
 * 70 мм это башня в два миллиметра толщиной, и она валится вместе с печатью —
 * проверено, 97-й слой. Решётка — связная конструкция, она сама себя держит.
 *
 * Заодно оказалась дешевле: 1ч20м против 1ч29м и 5.40 см³ против 6.19.
 * Деревья тратятся на стволы, решётка строит только под нависаниями.
 *
 * Плотность 25% и три стенки вместо 20% и двух. Прочность игрушки держит
 * стенка, а не начинка: об пол фигурка бьётся боком. Замер: 50% заполнения
 * стоят 1ч30м и 6.39 см³, три стенки с 25% — 1ч25м и 5.97, и это прочнее
 * там, где ломают.
 *
 * Цена решения — след на поверхности снизу. Она принята сознательно: рука,
 * которой нет, хуже руки, которая шершавая.
 *
 * Держать эти числа одинаковыми с `server/dev-api.mjs` обязательно: деталь на
 * 60 мм должна выйти одинаковой, с ноутбука её отправили или с планшета.
 */
const SUPPORTS = {
  enable_support: '1',
  support_type: 'normal(auto)',
  support_style: 'default',
  support_threshold_angle: '40',
  support_top_z_distance: '0.2',
  support_interface_top_layers: '0',
  support_interface_bottom_layers: '0',
  sparse_infill_density: '25%',
  wall_loops: '3',
}

/**
 * Профиль процесса с нашими поддержками.
 *
 * Копия штатного, а не свой с нуля: `inherits` остаётся на месте, и обновления
 * OrcaSlicer доезжают до нас сами. Своего здесь — семь ключей выше, остальное
 * по-прежнему приходит от Bambu.
 *
 * Вторым файлом в `--load-settings` это не положить: слайсер отвечает
 * `duplicate process config file` и выходит с ошибкой. Отсюда слияние.
 */
function processProfile(profile, dir) {
  const base = JSON.parse(
    fs.readFileSync(path.join(PROFILES, 'process', profile.process), 'utf8'),
  )
  const merged = path.join(dir, 'process.json')
  fs.writeFileSync(merged, JSON.stringify({ ...base, ...SUPPORTS }))
  return merged
}

/**
 * Кто спрашивает.
 *
 * Та же проверка, что в `functions/api.js`, и по той же причине: нарезка — это
 * процесс на двух ядрах, запущенный по чужой просьбе. Открытый эндпоинт здесь
 * не утечка данных, а чужой счёт за наш процессор, и найдут его ровно так же
 * быстро, как нашли бы ключ в бандле.
 *
 * Токен тот же самый, что мастерская уже носит в `/api/...`, — отдельного
 * входа для нарезки не появляется.
 */
async function whoIs(req) {
  const header = req.headers.authorization ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return null
  try {
    return await getAuth().verifyIdToken(token)
  } catch {
    return null
  }
}

/**
 * Заголовки для браузера.
 *
 * `expose-headers` здесь обязателен: время и вес приезжают заголовками, а без
 * этой строки страница их не увидит вовсе — но увидит сам файл, и выглядеть
 * это будет как «слайсер не посчитал», а не как политика браузера.
 */
function cors(res) {
  res.setHeader('access-control-allow-origin', '*')
  res.setHeader('access-control-allow-headers', 'authorization, content-type')
  res.setHeader('access-control-allow-methods', 'POST, GET, OPTIONS')
  res.setHeader('access-control-expose-headers', 'x-print-time, x-print-grams')
}

function send(res, status, body) {
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(JSON.stringify(body))
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > MAX_STL_MB * 1024 * 1024) {
        reject(new Error(`STL больше ${MAX_STL_MB} МБ`))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

/**
 * Запуск слайсера.
 *
 * Через `xvfb-run` всегда, а не только когда упало. OrcaSlicer собран одним
 * бинарником вместе с интерфейсом, и часть инициализации GTK выполняется до
 * того, как он посмотрит на аргументы: на машине без экрана он падает, ещё не
 * поняв, что его позвали в консольном режиме. Виртуальный экран стоит
 * миллисекунды, а разбирательство «почему в консоли пусто» — часы.
 */
function run(args) {
  return new Promise((resolve, reject) => {
    const child = spawn('xvfb-run', ['-a', ORCA, ...args])
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', reject)
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('слайсер не уложился в 4 минуты'))
    }, 4 * 60 * 1000)
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, out })
    })
  })
}

/**
 * Время и расход берём из самого gcode внутри архива, а не из вывода слайсера:
 * в консоль он этих чисел не печатает вовсе. Расход он даёт в кубических
 * сантиметрах — плотность филамента в профиле нулевая, — поэтому граммы
 * считаем сами.
 */
async function estimates(archive) {
  try {
    const gcode = await new Promise((resolve, reject) => {
      const child = spawn('unzip', ['-p', archive, 'Metadata/plate_1.gcode'])
      let out = ''
      child.stdout.on('data', (d) => (out += d))
      child.on('error', reject)
      child.on('close', () => resolve(out))
    })
    const time = /total estimated time:\s*([^\n;]+)/i.exec(gcode)?.[1]?.trim()
    const cm3 = /filament used \[cm3\]\s*=\s*([\d.]+)/i.exec(gcode)?.[1]
    return { time, grams: cm3 ? Number(cm3) * PLA_DENSITY : undefined }
  } catch {
    // Без оценок деталь всё равно печатается — это подпись, а не файл.
    return {}
  }
}

async function slice(req, res, url) {
  const printerId = url.searchParams.get('printer') ?? 'bambu-a1-mini'
  const profile = SLICE_PROFILES[printerId]
  if (!profile) return send(res, 400, { error: `нет профиля нарезки для ${printerId}` })

  const stl = await readBody(req)
  if (stl.length === 0) return send(res, 400, { error: 'пустой STL' })

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cj-slice-'))
  const input = path.join(dir, 'model.stl')
  const output = path.join(dir, 'model.gcode.3mf')
  fs.writeFileSync(input, stl)

  try {
    // Порядок в --load-settings обязателен: сначала машина, потом процесс.
    // Наоборот профиль молча не применяется: ошибки нет, а нарезано не тем.
    const { out } = await run([
      '--load-settings',
      `${path.join(PROFILES, 'machine', profile.machine)};${processProfile(profile, dir)}`,
      '--load-filaments',
      path.join(PROFILES, 'filament', profile.filament),
      '--arrange', '1',
      '--orient', '1',
      '--slice', '0',
      '--export-3mf', output,
      input,
    ])

    if (!fs.existsSync(output)) {
      return send(res, 500, { error: 'слайсер не отдал файл', log: out.slice(-1500) })
    }

    const facts = await estimates(output)
    res.statusCode = 200
    res.setHeader('content-type', 'application/octet-stream')
    if (facts.time) res.setHeader('x-print-time', encodeURIComponent(facts.time))
    if (facts.grams) res.setHeader('x-print-grams', facts.grams.toFixed(1))
    res.end(fs.readFileSync(output))
  } catch (err) {
    send(res, 500, { error: String(err instanceof Error ? err.message : err) })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

createServer(async (req, res) => {
  const url = new URL(req.url ?? '/', 'http://localhost')
  cors(res)
  try {
    if (req.method === 'OPTIONS') {
      res.statusCode = 204
      return res.end()
    }

    // Cloud Run опрашивает это перед тем, как пускать трафик. Без токена: тут
    // нечего охранять, а проба ходит без всякого входа.
    if (url.pathname === '/health') {
      return send(res, 200, { ok: true, printers: Object.keys(SLICE_PROFILES) })
    }

    // Путь принимаем в двух видах. Приложение зовёт службу напрямую и приходит
    // на `/slice`, а переадресация Firebase Hosting сохраняет исходный путь и
    // приносит `/api/slice`. Один и тот же обработчик на оба — иначе веб
    // получал бы 404 там, где приложение работает, и разница выглядела бы как
    // поломка нарезки, а не как разница маршрутов.
    const sliceRoute = url.pathname === '/slice' || url.pathname === '/api/slice'
    if (sliceRoute && req.method === 'POST') {
      const who = await whoIs(req)
      if (!who) return send(res, 401, { error: 'Нужно войти в аккаунт родителя.' })
      return await slice(req, res, url)
    }

    send(res, 404, { error: 'нет такого пути' })
  } catch (err) {
    send(res, 500, { error: String(err instanceof Error ? err.message : err) })
  }
}).listen(PORT, () => console.log(`слайсер слушает :${PORT}`))
