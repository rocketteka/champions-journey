import { getApps, initializeApp } from 'firebase-admin/app'
import { getAuth } from 'firebase-admin/auth'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { onRequest } from 'firebase-functions/v2/https'
import { defineSecret } from 'firebase-functions/params'

import { GAME_LIMIT } from './game-run.js'

/**
 * Серверная часть мастерской: ключи и счётчик генераций.
 *
 * Ровно то же, что делает `server/dev-api.mjs` на макбуке разработчика, только
 * это работает всегда и для всех. Пути и ответы совпадают побайтово — клиент
 * знает лишь путь `/api/...`, поэтому переезд с ноутбука в облако не потребовал
 * ни строчки правок в браузере.
 *
 * Чего здесь нет: нарезки. Ей нужен бинарник OrcaSlicer и виртуальный экран,
 * а Functions — это Node без того и другого. Она уезжает в Cloud Run
 * (`server/slicer/`), тем же путём `/api/slice`.
 *
 * Три причины, по которым это вообще сервер, а не код страницы:
 *
 * 1. Ключи. Meshy берёт деньги за каждую генерацию. Ключ, уехавший в бандл, —
 *    это чужой счёт: страница отдаётся всем, devtools открывается у любого.
 * 2. CORS. Раздача Meshy не ставит заголовок, и скачать модель из вкладки
 *    нельзя вовсе — снаружи это выглядит как «модель сделалась и пропала».
 * 3. Счётчик. Кнопка «слепить заново» стоит рядом с ребёнком, а каждое нажатие
 *    стоит денег. Клиенту такой счётчик доверить нельзя по определению.
 */

if (getApps().length === 0) initializeApp()

const MESHY_KEY = defineSecret('MESHY_API_KEY')
const GEMINI_KEY = defineSecret('GEMINI_API_KEY')

/**
 * Адрес службы нарезки в Cloud Run.
 *
 * Не секрет и незачем им притворяться: за ним стоит та же проверка токена, что
 * и здесь, так что знание адреса ничего не даёт. Зато он единственный на обе
 * мастерских и на веб — поэтому лежит на сервере, а не в приложении: сменить
 * регион или откатить версию можно, не выпуская новую сборку в App Store.
 *
 * Пусто — значит службы ещё нет, и ступень «нарезать» не показывается вовсе.
 * Пустая кнопка хуже отсутствующей, а тут она была бы ещё и платной.
 *
 * Взять адрес после развёртывания:
 *   gcloud run services describe slicer --region us-central1 \
 *     --format='value(status.url)'
 */
const SLICER_URL = process.env.SLICER_URL ?? 'https://slicer-969122820990.us-central1.run.app'

/** Принтеры, под которые в образе слайсера лежит проверенный профиль. */
const SLICE_PRINTERS = ['bambu-a1-mini', 'bambu-a1']

const MESHY_ROOT = 'https://api.meshy.ai/openapi'
const GEMINI_ROOT = 'https://generativelanguage.googleapis.com/v1beta/models'

/** Nano Banana Pro — та же модель, что рисует картинки блоков. */
const GEMINI_MODEL = 'gemini-3-pro-image'

/**
 * Сколько генераций в день на одного родителя.
 *
 * Считаем на родителя, а не на ребёнка: платит он, и это настоящая единица
 * счёта. Один маскот по фотографии — это четыре обращения (три ракурса и
 * лепка), одна модель по описанию — одно. Тридцати хватает на семь маскотов
 * или тридцать выдумок в день, и это заметно больше, чем ребёнок успевает
 * напечатать.
 */
const DAILY_LIMIT = 30

/**
 * Куда мы согласны ходить за файлами.
 *
 * Список закрытый, и это не формальность: проксировать что попало — значит
 * дать любому желающему ходить нашим сервером по чужим адресам, в том числе
 * по внутренним адресам Google Cloud.
 */
const ASSET_HOSTS = ['assets.meshy.ai', 'meshy.ai']

/**
 * Обращения, которые стоят денег. Опросы статуса — не стоят.
 *
 * `print/repair` здесь не за компанию: он тоже списывает кредиты, и без него
 * в списке остаётся оплаченный нами эндпоинт, открытый любому, кто вошёл и
 * открыл devtools. `print/analyze` бесплатен и в список не попадает.
 *
 * Побочный эффект: генерация, которой понадобилась починка, съедает две
 * единицы дневной квоты вместо одной. Меняем счёт на защиту сознательно —
 * промах в счётчике переживём, открытый платный эндпоинт нет. Клиент к отказу
 * готов: `mended()` в `src/make/meshy.ts` печатает то, что есть.
 */
const BILLED = /^v\d+\/(text-to-3d|image-to-3d|multi-image-to-3d|remesh|print\/repair)$/

// ─────────────────────────────────────────────────────────────────── WebRTC

const STUN = [{ urls: 'stun:stun.l.google.com:19302' }]

/**
 * TURN у Cloudflare: комната-час — это около пяти мегабайт, копейки.
 * Ключ — обычная переменная окружения, а не секрет функции: секрет без
 * значения не даёт выкатить функцию вовсе, а TURN — необязательная ступень.
 */
async function iceServers() {
  const id = process.env.TURN_KEY_ID
  const token = process.env.TURN_KEY_TOKEN
  if (!id || !token) return STUN
  try {
    const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${id}/credentials/generate-ice-servers`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ ttl: 3600 }),
    })
    if (!res.ok) return STUN
    const json = await res.json()
    return Array.isArray(json?.iceServers) && json.iceServers.length > 0 ? [...STUN, ...json.iceServers] : STUN
  } catch {
    return STUN
  }
}

// ────────────────────────────────────────────────────────────────── мелочи

function cors(res) {
  res.set('Access-Control-Allow-Origin', '*')
  res.set('Access-Control-Allow-Headers', 'authorization, content-type')
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')
  res.set('Access-Control-Expose-Headers', 'x-print-time, x-print-grams')
}

function fail(res, status, error) {
  res.status(status).json({ error })
}

/** Сегодняшний день по Алматы: сутки квоты должны совпадать с сутками ребёнка. */
function today() {
  return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
}

// ──────────────────────────────────────────────────────────────────── вход

/**
 * Кто спрашивает.
 *
 * Без токена не пускаем никуда, кроме `capabilities`: генерация стоит денег, а
 * открытый эндпоинт с чужим ключом внутри — это тот же ключ в бандле, только
 * дороже, потому что найдут его позже.
 */
async function whoIs(req) {
  const header = req.get('authorization') ?? ''
  const token = header.startsWith('Bearer ') ? header.slice(7) : null
  if (!token) return null
  try {
    return await getAuth().verifyIdToken(token)
  } catch {
    return null
  }
}

/**
 * Занять одну генерацию.
 *
 * Считает и проверяет транзакцией: два планшета одной семьи, нажавшие
 * одновременно, иначе оба прочитали бы «29» и оба записали бы «30».
 */
async function takeQuota(uid, field = 'count', limit = DAILY_LIMIT) {
  const ref = getFirestore().doc(`users/${uid}/quota/${today()}`)
  return getFirestore().runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const used = snap.exists ? (snap.data()[field] ?? 0) : 0
    if (used >= limit) return { ok: false, used }
    tx.set(ref, { [field]: used + 1, updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    return { ok: true, used: used + 1 }
  })
}

// ─────────────────────────────────────────────────────────────────── Meshy

/**
 * Прозрачный проброс к Meshy: путь после `/api/meshy/` идёт как есть, поэтому
 * версии эндпоинтов знает клиент, а не мы. Новый вид генерации не потребует
 * правок на сервере.
 */
async function meshy(req, res, rest, search) {
  const body = req.method === 'POST' ? JSON.stringify(req.body ?? {}) : undefined
  const upstream = await fetch(`${MESHY_ROOT}/${rest}${search}`, {
    method: req.method,
    headers: {
      authorization: `Bearer ${MESHY_KEY.value()}`,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    body,
  })
  const text = await upstream.text()
  res.status(upstream.status).type('application/json').send(text)
}

// ────────────────────────────────────────────────────────────────── Gemini

async function gemini(req, res) {
  const { prompt, images = [], wide = false } = req.body ?? {}
  if (!prompt) return fail(res, 400, 'нет prompt')

  const parts = [{ text: prompt }]
  for (const uri of images) {
    const m = /^data:([^;]+);base64,(.+)$/.exec(uri)
    if (m) parts.push({ inline_data: { mime_type: m[1], data: m[2] } })
  }

  // Модель иногда отвечает текстом вместо картинки — тогда просто пробуем ещё.
  for (let attempt = 1; attempt <= 3; attempt++) {
    const upstream = await fetch(
      `${GEMINI_ROOT}/${GEMINI_MODEL}:generateContent?key=${GEMINI_KEY.value()}`,
      {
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
      },
    )
    const json = await upstream.json()
    if (!upstream.ok) {
      const message = json?.error?.message || upstream.statusText
      if (upstream.status === 429 || upstream.status >= 500) {
        await new Promise((r) => setTimeout(r, 3000 * attempt))
        continue
      }
      return fail(res, upstream.status, message)
    }
    const part = (json.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData)
    if (part) {
      const mime = part.inlineData.mimeType || 'image/png'
      return res.json({ image: `data:${mime};base64,${part.inlineData.data}` })
    }
    await new Promise((r) => setTimeout(r, 1500 * attempt))
  }
  fail(res, 502, 'модель не вернула картинку за три попытки')
}

// ──────────────────────────────────────────────────────────────── файлы

/**
 * Скачать готовую модель.
 *
 * Раздача Meshy не ставит заголовок CORS, и `fetch` из вкладки в неё не
 * проходит вовсе. Сервер этим правилом не связан, поэтому качает он, а
 * страница получает файл уже со своего адреса.
 */
async function file(req, res, url) {
  const target = url.searchParams.get('url')
  if (!target) return fail(res, 400, 'нет url')

  let parsed
  try {
    parsed = new URL(target)
  } catch {
    return fail(res, 400, 'битый url')
  }
  const allowed =
    parsed.protocol === 'https:' &&
    ASSET_HOSTS.some((h) => parsed.hostname === h || parsed.hostname.endsWith(`.${h}`))
  if (!allowed) return fail(res, 403, `качать с ${parsed.hostname} мы не будем`)

  const upstream = await fetch(target)
  if (!upstream.ok) return fail(res, upstream.status, `файл не отдался (${upstream.status})`)

  res.type(upstream.headers.get('content-type') ?? 'application/octet-stream')
  res.send(Buffer.from(await upstream.arrayBuffer()))
}

// ─────────────────────────────────────────────────────────────────── точка

export const api = onRequest(
  {
    secrets: [MESHY_KEY, GEMINI_KEY],
    // Лепка идёт минутами, и всё это время висит опрос статуса.
    timeoutSeconds: 300,
    memory: '512MiB',
    region: 'us-central1',
    cors: true,
  },
  async (req, res) => {
    cors(res)
    if (req.method === 'OPTIONS') return res.status(204).send('')

    const path = req.path.replace(/^\/+/, '').replace(/^api\//, '')
    const url = new URL(req.url, 'http://localhost')

    try {
      // Что мастерская умеет. Отвечает и без токена: страница спрашивает это
      // до входа, чтобы знать, какие кнопки вообще показывать.
      if (path === 'capabilities') {
        const who = await whoIs(req)
        return res.json({
          meshy: who !== null,
          gemini: who !== null,
          ai: who !== null,
          // Нарезка живёт в Cloud Run, а не здесь: ей нужен бинарник
          // OrcaSlicer и виртуальный экран, чего в Functions нет. Служба уже
          // стоит, поэтому заглушка `slice: false` заменена настоящим адресом:
          // без `sliceUrl` приложение прячет печать целиком.
          slice: SLICER_URL !== '',
          sliceUrl: SLICER_URL || null,
          slicePrinters: SLICER_URL ? SLICE_PRINTERS : [],
          signedIn: who !== null,
          dailyLimit: DAILY_LIMIT,
          gameLimit: GAME_LIMIT,
        })
      }

      const who = await whoIs(req)
      if (!who) return fail(res, 401, 'Нужно войти в аккаунт родителя.')

      /**
       * Серверы для WebRTC (docs/MULTIPLAYER.md, «Транспорт»).
       *
       * STUN публичный и бесплатный, TURN стоит денег за трафик, и его ключи
       * на страницу попадать не должны: ключ, уехавший в бандл, — это чужой
       * трафик за наш счёт, ровно та же история, что с ключами моделей.
       * Cloudflare выдаёт короткоживущие данные по ключу; ключа нет — только
       * STUN, и двое за соседними партами всё равно соединятся напрямую.
       */
      if (path === 'ice') return res.json({ iceServers: await iceServers() })

      if (path.startsWith('meshy/')) {
        const rest = path.slice('meshy/'.length)
        if (req.method === 'POST' && BILLED.test(rest)) {
          const quota = await takeQuota(who.uid)
          if (!quota.ok) {
            return fail(res, 429, `На сегодня хватит: ${DAILY_LIMIT} моделей уже сделано. Завтра можно снова.`)
          }
        }
        return await meshy(req, res, rest, url.search)
      }

      if (path === 'gemini/image' && req.method === 'POST') {
        const quota = await takeQuota(who.uid)
        if (!quota.ok) {
          return fail(res, 429, `На сегодня хватит: ${DAILY_LIMIT} моделей уже сделано. Завтра можно снова.`)
        }
        return await gemini(req, res)
      }

      // Игровая мастерская здесь больше не отвечает: просьба ребёнка — это
      // документ в Firestore, и её берёт триггер `onGameTurn` (`games.js`).
      // Квота при этом та же, что и раньше, и считает её он.

      if (path === 'file') return await file(req, res, url)

      /**
       * Пропуск для страницы внутри приложения.
       *
       * Там своей сессии Firebase у неё нет: веб отдаётся по схеме
       * `robolab://app/`, где ни всплывающее окно входа, ни редирект не
       * работают, а вход держит нативная часть. Без сессии страница не может
       * ни положить файл в Storage, ни записать в Firestore — правила видят
       * анонима и отказывают, как и должны.
       *
       * Поэтому меняем уже проверенный токен родителя на пропуск для того же
       * самого родителя. Никаких новых прав это не даёт: uid тот же, правила
       * те же. Токен, по которому мы сюда попали, выпущен Firebase и проверен
       * выше — придумать его нельзя.
       */
      if (path === 'token' && req.method === 'POST') {
        try {
          return res.json({ token: await getAuth().createCustomToken(who.uid) })
        } catch (err) {
          // Подпись токенов требует отдельного права у служебного аккаунта.
          // Нет его — модели просто останутся на устройстве, это не поломка.
          return fail(res, 501, `пропуск не выписался: ${err.message}`)
        }
      }

      fail(res, 404, `нет обработчика для /api/${path}`)
    } catch (err) {
      fail(res, 500, String(err instanceof Error ? err.message : err))
    }
  },
)
