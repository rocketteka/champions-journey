import { getFirestore } from 'firebase-admin/firestore'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { defineInt, defineSecret } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { runAsk } from './assist-run.js'

/**
 * Помощник Бип: воркер в облаке.
 *
 * Вопрос ребёнка — документ `users/{uid}/asks/{askId}`. На его появление
 * срабатывает эта функция, идёт к модели и пишет ответ обратно; страница
 * смотрит на документ по подписке. Регион — рядом с базой, как у игр.
 *
 * ОТЛИЧИЯ ОТ ИГРОВОГО ТРИГГЕРА — всё про задержку. Игра ждёт полминуты, и
 * это нормально, потому что ребёнок в это время играет во Флэппи. Бипу
 * столько нельзя: «почему не едет мотор» с ответом через тридцать секунд —
 * функция, которой не пользуются. Отсюда:
 *
 *   - таймаут короткий: если модель не ответила за минуту, честнее сказать
 *     «спроси ещё раз», чем держать ребёнка;
 *   - `concurrency` большая: класс из тридцати детей спрашивает в одну
 *     минуту, а ответ — это один сетевой запрос, экземпляр их держит десятки;
 *   - `minInstances` — единственное место, где мы платим за простой.
 *     Холодный старт функции на Node — секунды, и это половина бюджета.
 *     Включается параметром `ASSIST_MIN_INSTANCES` (по умолчанию 0, чтобы не
 *     платить на пустом проекте); перед живым уроком ставить 1.
 *
 * Ключ: прямой путь в Anthropic предпочтительнее (кэш с внятной диагностикой
 * попаданий), но секрет под него пока не заведён, а объявленный секрет без
 * значения не даёт выкатить функцию вовсе — та же история, что у `games.js`.
 * Появится ключ — добавить `defineSecret('ANTHROPIC_API_KEY')` сюда и в
 * `keys` ниже; воркер сам предпочтёт прямой путь.
 */

const OPENROUTER_KEY = defineSecret('OPENROUTER_API_KEY')
const MIN_INSTANCES = defineInt('ASSIST_MIN_INSTANCES', { default: 0 })

export const onAssistAsk = onDocumentCreated(
  {
    document: 'users/{uid}/asks/{askId}',
    region: 'europe-west1',
    secrets: [OPENROUTER_KEY],
    timeoutSeconds: 60,
    memory: '256MiB',
    concurrency: 40,
    minInstances: MIN_INSTANCES,
    maxInstances: 10,
  },
  async (event) => {
    const askRef = event.data?.ref
    if (!askRef) return
    const keys = { openrouter: OPENROUTER_KEY.value() || undefined, anthropic: process.env.ANTHROPIC_API_KEY || undefined }
    const done = await runAsk({
      db: getFirestore(),
      askRef,
      worker: `cloud:${event.id}`,
      keys,
      provider: process.env.ASSIST_PROVIDER || process.env.GAME_MODEL,
      log: logger,
    })
    if (!done) logger.info(`просьба ${askRef.path} уже взята кем-то другим`)
  },
)
