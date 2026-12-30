/**
 * Серверная часть мастерской: ключи и слайсер.
 *
 * Два разных повода существовать, и оба сводятся к «в браузере этого нельзя».
 *
 * Первый — ключи. Meshy берёт деньги за каждую генерацию, Gemini тоже. Ключ,
 * уехавший в бандл, — это чужой счёт: страница отдаётся всем, `devtools`
 * открывается у любого. Поэтому браузер зовёт наши пути `/api/meshy/...`, а
 * заголовок с ключом дописывается здесь. В бандле ключа нет вообще.
 *
 * Второй — нарезка. `docs/3D-PRINT-SPIKE.md` закрыл вопрос так: детали в
 * каталоге не меняются, нарежем их один раз руками и положим gcode рядом. Там
 * же записано, где это сломается — «если деталь станет меняться, нарезать
 * заранее станет нечего». Мастерская и есть этот случай: модель ребёнок
 * придумал минуту назад, заранее её не существовало. Значит, слайсер нужен, и
 * запускаем мы штатный OrcaSlicer штатным профилем — свои профили выдумывать
 * опасно, чужой стартовый gcode роняет сопло в стол.
 *
 * Это dev-обвязка. В продакшене те же пути отдаёт облачная функция (ключи в
 * секретах) и слайсер-воркер; клиент не заметит разницы, потому что знает
 * только путь.
 */

import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'


const MESHY_ROOT = 'https://api.meshy.ai/openapi'
const GEMINI_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models'

/** Nano Banana Pro — та же модель, что рисует картинки блоков. */
const GEMINI_MODEL = 'gemini-3-pro-image'

const ORCA = '/Applications/OrcaSlicer.app/Contents/MacOS/OrcaSlicer'
const PROFILES = '/Applications/OrcaSlicer.app/Contents/Resources/profiles/BBL'

/**
 * Профили нарезки по принтерам. Только то, что проверено на железе: печать
 * чужим профилем — это сопло в стол, а не кривая деталь.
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

// ────────────────────────────────────────────────────────────────────── ключи

function readEnv(root) {
  const file = path.join(root, '.env')
  if (!fs.existsSync(file)) return {}
  return Object.fromEntries(
    fs
      .readFileSync(file, 'utf8')
      .split('\n')
      .filter((line) => line.trim() && !line.trim().startsWith('#'))
      .map((line) => {
        const eq = line.indexOf('=')
        return [line.slice(0, eq).trim(), line.slice(eq + 1).trim()]
      }),
  )
}

// ──────────────────────────────────────────────────────────────── мелкая связь

function send(res, status, body) {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  res.statusCode = status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(text)
}

function readBody(req, limitMb = 64) {
  return new Promise((resolve, reject) => {
    const chunks = []
    let size = 0
    req.on('data', (chunk) => {
      size += chunk.length
      if (size > limitMb * 1024 * 1024) {
        reject(new Error(`тело запроса больше ${limitMb} МБ`))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

// ─────────────────────────────────────────────────────────────────────── Meshy

/**
 * Прозрачный проброс к Meshy: путь после `/api/meshy/` идёт как есть, поэтому
 * версии эндпоинтов (`v2/text-to-3d`, `v1/image-to-3d`) знает клиент, а не мы.
 * Пробрасывать целиком, а не заводить метод на каждую задачу, — чтобы новый
 * тип генерации не требовал правок на сервере.
 */
async function meshy(req, res, key, rest, search) {
  if (!key) return send(res, 501, { error: 'в .env нет meshy_api_key' })

  const body = req.method === 'POST' ? await readBody(req) : undefined
  // `search` тащим отдельно: путь мы взяли из `pathname`, и без этого у списков
  // молча пропадает разбивка на страницы — запрос уходит, но не тот.
  const upstream = await fetch(`${MESHY_ROOT}/${rest}${search}`, {
    method: req.method,
    headers: {
      authorization: `Bearer ${key}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body,
  })

  const text = await upstream.text()
  res.statusCode = upstream.status
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.end(text)
}

/**
 * Скачать готовую модель.
 *
 * Meshy кладёт файлы на свою раздачу, а она не ставит заголовок CORS, и
 * `fetch` из вкладки в неё не проходит: браузер видит чужой домен без
 * разрешения и рвёт запрос. Сервер этим правилом не связан, поэтому качает он,
 * а страница получает файл уже со своего домена.
 *
 * Список доменов закрытый, и это не формальность: проксировать что попало —
 * значит дать любому желающему ходить нашим сервером по чужим адресам, в том
 * числе внутрисетевым.
 */
const ASSET_HOSTS = ['assets.meshy.ai', 'meshy.ai']

async function file(req, res, url) {
  const target = url.searchParams.get('url')
  if (!target) return send(res, 400, { error: 'нет url' })

  let parsed
  try {
    parsed = new URL(target)
  } catch {
    return send(res, 400, { error: 'битый url' })
  }
  const allowed =
    parsed.protocol === 'https:' &&
    ASSET_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))
  if (!allowed) return send(res, 403, { error: `качать с ${parsed.hostname} мы не будем` })

  const upstream = await fetch(target)
  if (!upstream.ok) return send(res, upstream.status, { error: `файл не отдался (${upstream.status})` })

  res.statusCode = 200
  res.setHeader('content-type', upstream.headers.get('content-type') ?? 'application/octet-stream')
  res.end(Buffer.from(await upstream.arrayBuffer()))
}

// ────────────────────────────────────────────────────────────────────── Gemini

/**
 * Одна картинка по описанию и, если дали, по образцам.
 *
 * Отдаём и получаем data URI: у страницы файла на диске нет, а Meshy
 * принимает картинку тем же самым data URI, так что промежуточное хранилище
 * не нужно вовсе.
 */
async function gemini(req, res, key) {
  if (!key) return send(res, 501, { error: 'в .env нет gemini_api_key' })

  const { prompt, images = [], wide = false } = JSON.parse((await readBody(req)).toString('utf8'))
  if (!prompt) return send(res, 400, { error: 'нет prompt' })

  const parts = [{ text: prompt }]
  for (const uri of images) {
    const m = /^data:([^;]+);base64,(.+)$/.exec(uri)
    if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } })
  }

  // Модель иногда отвечает текстом вместо картинки — тогда просто пробуем ещё.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const upstream = await fetch(`${GEMINI_ROOT}/${GEMINI_MODEL}:generateContent?key=${key}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          responseModalities: ['IMAGE'],
          // Широкий кадр — под лист с тремя видами в ряд. Квадрат ужал бы
          // каждую фигуру до трети ширины, и лепить было бы не с чего.
          imageConfig: { aspectRatio: wide ? '16:9' : '1:1', imageSize: wide ? '2K' : '1K' },
        },
      }),
    })
    const json = await upstream.json()
    if (!upstream.ok) {
      const message = json?.error?.message || upstream.statusText
      if (upstream.status === 429 || upstream.status >= 500) {
        await new Promise((r) => setTimeout(r, 3000 * attempt))
        continue
      }
      return send(res, upstream.status, { error: message })
    }
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (part) {
      const mime = part.inlineData.mimeType || 'image/png'
      return send(res, 200, { image: `data:${mime};base64,${part.inlineData.data}` })
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt))
  }
  send(res, 502, { error: 'модель не вернула картинку за три попытки' })
}

// ───────────────────────────────────────────────────────────────────── нарезка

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
 * по-прежнему приходит от Bambu. Придумывать профиль целиком опасно, про это
 * сказано в `docs/3D-PRINT-SPIKE.md`.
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

function sliceAvailable() {
  return fs.existsSync(ORCA)
}

/**
 * STL внутрь, `.gcode.3mf` наружу.
 *
 * Именно `.gcode.3mf`, а не простой gcode: принтер отвечает отказом на команду
 * `gcode_file` и печатает только по `project_file` с архивом внутри. Полдня на
 * это уже потрачено, подробности в `docs/3D-PRINT-SPIKE.md`.
 */
async function slice(req, res, url) {
  if (!sliceAvailable()) {
    return send(res, 501, {
      error: 'на этой машине нет OrcaSlicer — brew install --cask orcaslicer',
    })
  }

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
    const args = [
      '--load-settings',
      `${path.join(PROFILES, 'machine', profile.machine)};${processProfile(profile, dir)}`,
      '--load-filaments',
      path.join(PROFILES, 'filament', profile.filament),
      '--arrange',
      '1',
      '--orient',
      '1',
      '--slice',
      '0',
      '--export-3mf',
      output,
      input,
    ]
    const log = await run(ORCA, args)

    if (!fs.existsSync(output)) {
      return send(res, 500, { error: 'слайсер не отдал файл', log: log.slice(-1500) })
    }

    const file = fs.readFileSync(output)
    res.statusCode = 200
    res.setHeader('content-type', 'application/octet-stream')

    // Оценки отдаём заголовками: тело занято самим файлом.
    const facts = await estimates(output)
    if (facts.time) res.setHeader('x-print-time', encodeURIComponent(facts.time))
    if (facts.grams) res.setHeader('x-print-grams', facts.grams.toFixed(1))
    res.end(file)
  } catch (err) {
    send(res, 500, { error: String(err instanceof Error ? err.message : err) })
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
}

/** Плотность PLA, г/см³. Та же, что в `src/print/measure.ts`. */
const PLA_DENSITY = 1.24

/**
 * Сколько печатать и сколько уйдёт пластика.
 *
 * Читаем из самого gcode внутри архива, а не из вывода слайсера: в консоль он
 * этих чисел не печатает вовсе — там только ход подбора ориентации. В gcode же
 * они лежат всегда, время в шапке, расход в подвале.
 *
 * Расход слайсер даёт в кубических сантиметрах, а не в граммах: плотность
 * филамента в профиле нулевая, и посчитать граммы он не может. Считаем сами по
 * плотности PLA — другого пластика в школе не держим.
 */
async function estimates(archive) {
  try {
    const gcode = await run('/usr/bin/unzip', ['-p', archive, 'Metadata/plate_1.gcode'])
    const time = /total estimated time:\s*([^\n;]+)/i.exec(gcode)?.[1]?.trim()
    const cm3 = /filament used \[cm3\]\s*=\s*([\d.]+)/i.exec(gcode)?.[1]
    return { time, grams: cm3 ? Number(cm3) * PLA_DENSITY : undefined }
  } catch {
    // Без оценок деталь всё равно печатается — это подпись, а не файл.
    return {}
  }
}

/** Слайсер пишет и в stdout, и в stderr; для разбора оценок нужны оба. */
function run(command, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { env: { ...process.env, DISPLAY: '' } })
    let out = ''
    child.stdout.on('data', (d) => (out += d))
    child.stderr.on('data', (d) => (out += d))
    child.on('error', reject)
    // Нарезка идёт десятками секунд; фигурка на 60 мм укладывается в минуту.
    const timer = setTimeout(() => {
      child.kill('SIGKILL')
      reject(new Error('слайсер не уложился в 4 минуты'))
    }, 4 * 60 * 1000)
    child.on('close', () => {
      clearTimeout(timer)
      resolve(out)
    })
  })
}

// ──────────────────────────────────────────────────────────────────── плагин

/** @returns {import('vite').Plugin} */
export function devApi() {
  return {
    name: 'cj-dev-api',
    configureServer(server) {
      const env = readEnv(server.config.root)
      const meshyKey = env.meshy_api_key || env.MESHY_API_KEY
      const geminiKey = env.gemini_api_key || env.GEMINI_API_KEY
      const claudeKey = env.anthropic_api_key || env.ANTHROPIC_API_KEY
      const openrouterKey = env.openrouter_api_key || env.OPENROUTER_API_KEY

      server.middlewares.use(async (req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        const url = new URL(req.url, 'http://localhost')
        const route = url.pathname.slice('/api/'.length)

        try {
          // Чем мастерская вообще располагает на этой машине. Кнопки, за
          // которыми ничего нет, лучше не показывать вовсе, чем показать
          // сломанными.
          if (route === 'capabilities') {
            return send(res, 200, {
              meshy: Boolean(meshyKey),
              gemini: Boolean(geminiKey),
              ai: Boolean(claudeKey || openrouterKey),
              slice: sliceAvailable(),
              slicePrinters: Object.keys(SLICE_PROFILES),
              // На разработке вход не спрашиваем: ключи лежат рядом, и
              // заставлять разработчика логиниться ради своей же машины незачем.
              signedIn: true,
            })
          }
          if (route.startsWith('meshy/')) {
            return await meshy(req, res, meshyKey, route.slice('meshy/'.length), url.search)
          }
          if (route === 'file') {
            return await file(req, res, url)
          }
          if (route === 'gemini/image' && req.method === 'POST') {
            return await gemini(req, res, geminiKey)
          }
          if (route === 'slice' && req.method === 'POST') {
            return await slice(req, res, url)
          }
          // Серверы для WebRTC. На макбуке — только публичный STUN: TURN
          // нужен через чужие сети, а тут оба игрока сидят на одной машине.
          if (route === 'ice') {
            return send(res, 200, { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] })
          }
          // Игровая мастерская здесь не отвечает: просьба ребёнка — это
          // документ в Firestore, и её берёт воркер — облачный (`functions/
          // games.js`) или локальный (`npm run worker`). Ключи моделей поэтому
          // нужны воркеру, а не этому серверу; `ai` в capabilities — про них.
          send(res, 404, { error: `нет обработчика для /api/${route}` })
        } catch (err) {
          send(res, 500, { error: String(err instanceof Error ? err.message : err) })
        }
      })
    },
  }
}
