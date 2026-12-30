import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { runTurn } from './game-run.js'
import { runAsk } from './assist-run.js'

/**
 * Локальный воркер: тот же код, что в облаке, но на макбуке разработчика.
 *
 * Зачем. Подсказка модели правится десятками заходов подряд, и выкатывать
 * функцию на каждый («firebase deploy», две минуты) — значит не править её
 * вовсе. Локальный воркер берёт просьбы из той же самой очереди в Firestore и
 * отвечает через те же документы, поэтому страница не отличает его от
 * облачного. Правка `game-worker.js` — перезапуск — следующая просьба уже
 * идёт по новой подсказке.
 *
 * Облачный триггер при этом не выключается, и двух ответов на одну просьбу не
 * бывает: захват в `game-run.js` транзакционный, и кто первым взял — тот и
 * делает. На практике локальный воркер успевает раньше почти всегда — он
 * уже тёплый, а функции нужен холодный старт.
 *
 * Как запустить:
 *
 *   npm --prefix functions install      # один раз
 *   npm run worker                      # из корня
 *
 * Нужны учётные данные для Admin SDK — `gcloud auth application-default
 * login` или `GOOGLE_APPLICATION_CREDENTIALS` с ключом сервисного аккаунта.
 * Ключи моделей берутся из корневого `.env`, как и у dev-сервера.
 */

/** Корневой `.env` в том же виде, что читает `server/dev-api.mjs`. */
function readEnv() {
  try {
    const text = readFileSync(resolve(import.meta.dirname, '..', '.env'), 'utf8')
    const env = {}
    for (const line of text.split('\n')) {
      const m = /^\s*([\w.-]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (m && !line.trim().startsWith('#')) env[m[1]] = m[2].replace(/^["']|["']$/g, '')
    }
    return env
  } catch {
    return {}
  }
}

const env = readEnv()
const keys = {
  anthropic: env.anthropic_api_key || env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_API_KEY,
  openrouter: env.openrouter_api_key || env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY,
}
const provider = env.game_model || env.GAME_MODEL || process.env.GAME_MODEL
const assistProvider = env.assist_provider || env.ASSIST_PROVIDER || process.env.ASSIST_PROVIDER || provider

if (getApps().length === 0) initializeApp({ projectId: 'champions-journey-97f98' })
const db = getFirestore()

const worker = `local:${process.pid}`
let busy = Promise.resolve()

console.log(`воркер ${worker}: слушаю очередь, модель через ${provider || 'auто'}`)

/*
 * Подписка на все `turns` со статусом `queued` — и старые, застрявшие, и
 * новые. По одной за раз, цепочкой: параллельные обращения к модели на
 * ноутбуке ничего не ускоряют, а лимит запросов у поставщика общий.
 */
db.collectionGroup('turns')
  .where('status', '==', 'queued')
  .onSnapshot(
    (snap) => {
      for (const change of snap.docChanges()) {
        if (change.type === 'removed') continue
        const ref = change.doc.ref
        busy = busy.then(async () => {
          const took = await runTurn({ db, turnRef: ref, worker, keys, provider })
          if (!took) console.log(`просьба ${ref.path} уже взята`)
        })
      }
    },
    (err) => {
      console.error('подписка на очередь упала:', err.message)
      process.exit(1)
    },
  )

/*
 * Вторая очередь — вопросы Бипу. Та же подписка по `status == queued`, но
 * без цепочки: ответ помощника — один короткий запрос, и десять детей,
 * спросивших разом, не должны ждать друг друга. Правка подсказки в
 * `functions/assist/modules/*.js` — перезапуск — следующий вопрос уже по ней.
 */
db.collectionGroup('asks')
  .where('status', '==', 'queued')
  .onSnapshot(
    (snap) => {
      for (const change of snap.docChanges()) {
        if (change.type === 'removed') continue
        const ref = change.doc.ref
        void runAsk({ db, askRef: ref, worker, keys, provider: assistProvider }).then((took) => {
          if (!took) console.log(`вопрос ${ref.path} уже взят`)
        })
      }
    },
    (err) => {
      console.error('подписка на вопросы упала:', err.message)
      process.exit(1)
    },
  )
