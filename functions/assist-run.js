import { FieldValue } from 'firebase-admin/firestore'
import { answerAsk } from './assist-worker.js'
import { giveQuotaBack, takeQuota } from './quota.js'

/**
 * Один заход воркера помощника: взять просьбу, сходить к модели, записать
 * ответ. Та же схема, что `game-run.js`, и по тем же причинам — очередь в
 * Firestore, захват транзакцией, квота до модели.
 *
 * Почему очередь, хотя помощник обязан быть быстрым и вкладку никто не
 * закрывает: чтобы не заводить второй способ разговора с моделью. Очередь
 * даёт бесплатно то, за что в HTTP пришлось бы платить руками: захват
 * (триггер обещает «хотя бы раз»), квоту до обращения, локальный воркер для
 * правки подсказок без выкатки, живую доставку без опроса. Цена — задержка
 * доставки триггера и холодный старт, и она измеряется, а не угадывается:
 * в документе лежат `at` (клиент), `startedAt` (захват), `modelMs`
 * (модель) и `doneAt` — разбивка задержки без дополнительной обвязки.
 */

/**
 * Сколько вопросов Бипу в день на родителя.
 *
 * Сто пятьдесят — заведомо больше, чем ребёнок способен потратить
 * осмысленно: счётчик не про экономию (ответ стоит доли копейки), а про то,
 * чтобы залипший цикл или чужой скрипт не выставил счёт за ночь.
 */
export const ASK_LIMIT = 150

/** Пауза между вопросами. Столько же — на клиенте, чтобы кнопка не врала. */
export const ASK_COOLDOWN_MS = 3000

/** Сколько живёт просьба: тридцать дней. Стирает TTL-политика Firestore по `expiresAt`. */
export const ASK_TTL_DAYS = 30

async function claim(db, askRef, worker) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(askRef)
    if (!snap.exists) return null
    const ask = snap.data()
    if (ask.status !== 'queued') return null
    tx.update(askRef, { status: 'thinking', worker, startedAt: FieldValue.serverTimestamp() })
    return ask
  })
}

/**
 * Обработать один документ `users/{uid}/asks/{askId}`.
 *
 * Возвращает true, если просьба была наша и доведена до конца, false — если
 * её уже взял кто-то другой.
 */
export async function runAsk({ db, askRef, worker, keys, provider, log = console }) {
  const uid = askRef.parent.parent.id
  const ask = await claim(db, askRef, worker)
  if (!ask) return false
  const tag = `${uid}/${askRef.id} (${ask.moduleId}/${ask.mode})`

  const fail = async (message, { canRetry = true, grown = null } = {}) => {
    log.error(`бип ${tag}: ${message}${grown ? ` (${grown})` : ''}`)
    await askRef.update({
      status: 'failed',
      error: message,
      canRetry,
      grown,
      doneAt: FieldValue.serverTimestamp(),
    })
    return true
  }

  /*
   * Согласие родителя — до квоты и до модели. Просьба и снимок экрана
   * уезжают в модель за пределы Европы; без явного «да» родителя в кабинете
   * Бип молчит. Проверяет сервер, а не клиент: клиент может и соврать.
   */
  const parent = (await db.doc(`users/${uid}`).get()).data() ?? {}
  if (parent.assist !== true) {
    return fail('Бип пока выключен. Как включат — я сразу отвечу.', {
      canRetry: false,
      grown: 'нет согласия родителя (users/{uid}.assist)',
    })
  }

  const quota = await takeQuota(db, uid, 'asks', ASK_LIMIT, { cooldownMs: ASK_COOLDOWN_MS })
  if (!quota.ok) {
    if (quota.why === 'cooldown') return fail('Подожди секундочку — я ещё думаю над прошлым.', { grown: 'пауза между вопросами' })
    return fail(`На сегодня Бип наговорился — целых ${ASK_LIMIT} ответов! Завтра снова.`, {
      canRetry: false,
      grown: `дневная квота ${ASK_LIMIT} исчерпана`,
    })
  }

  try {
    const out = await answerAsk(ask, { keys, provider })
    await askRef.update({
      status: 'done',
      say: out.say,
      focus: out.focus,
      calls: out.calls,
      verdict: out.verdict ?? null,
      usage: out.usage,
      modelMs: out.modelMs,
      dropped: out.dropped,
      doneAt: FieldValue.serverTimestamp(),
    })
    log.info(
      `бип ${tag}: ${out.usage.model}, модель ${out.modelMs} мс, кэш ${out.usage.cacheRead}/${out.usage.input}, вызовов ${out.calls.length}${out.dropped ? `, отброшено ${out.dropped}` : ''}`,
    )
    return true
  } catch (err) {
    if (err?.spent === false) await giveQuotaBack(db, uid, 'asks')
    return fail(err instanceof Error ? err.message : String(err), {
      canRetry: err?.retry !== false,
      grown: err?.grown ?? null,
    })
  }
}
