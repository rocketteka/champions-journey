import { getFirestore } from 'firebase-admin/firestore'
import { onDocumentCreated, onDocumentDeleted } from 'firebase-functions/v2/firestore'
import { defineSecret } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { runTurn } from './game-run.js'

/**
 * Игровая мастерская: воркер в облаке.
 *
 * Просьба ребёнка — это документ `games/{gameId}/turns/{turnId}`, который
 * кладёт страница. На его появление срабатывает эта функция, ходит к моделям
 * и записывает результат обратно. Страница всё это время только смотрит на
 * документ; закрылась — ничего не теряется, открылась заново — увидит, на
 * каком шаге дело.
 *
 * Регион — тот же, что у Firestore (`eur3`): триггер обязан жить рядом с
 * базой, иначе каждая запись едет через океан. HTTP-функция `api` при этом
 * остаётся в `us-central1` — она с базой почти не разговаривает, а Meshy и
 * модели у неё в Штатах.
 *
 * Время — девять минут, потолок для событийных функций. Два обращения к
 * модели укладываются в минуту, но модель бывает занята, и повтор лучше, чем
 * оборванная на середине просьба.
 */

/*
 * Секрет один — OpenRouter. Прямой путь в Anthropic у воркера тоже есть
 * (`game-worker.js`), но секрет под него не заведён, а объявленный секрет
 * без значения не даёт выкатить функцию вовсе. Появится ключ — добавить
 * `defineSecret('ANTHROPIC_API_KEY')` сюда и в `keys` ниже.
 */
const OPENROUTER_KEY = defineSecret('OPENROUTER_API_KEY')

export const onGameTurn = onDocumentCreated(
  {
    document: 'games/{gameId}/turns/{turnId}',
    region: 'europe-west1',
    secrets: [OPENROUTER_KEY],
    timeoutSeconds: 540,
    memory: '512MiB',
    // Одна просьба — один экземпляр: ответы моделей приходят по одному, и
    // параллельные инстансы на пустом месте только грели бы холодный старт.
    concurrency: 1,
  },
  async (event) => {
    const turnRef = event.data?.ref
    if (!turnRef) return

    const keys = { openrouter: OPENROUTER_KEY.value() }
    const done = await runTurn({
      db: getFirestore(),
      turnRef,
      worker: `cloud:${event.id}`,
      keys,
      provider: process.env.GAME_MODEL,
      log: logger,
    })
    if (!done) logger.info(`просьба ${turnRef.path} уже взята кем-то другим`)
  },
)

/**
 * Игру удалили — убрать и её просьбы.
 *
 * Клиент удаляет один документ, а подколлекцию из браузера целиком не
 * удалить: Firestore этого не умеет, и десяток `deleteDoc` подряд из вкладки
 * ребёнка — не то, на что стоит рассчитывать. Сироты никому не мешают, но
 * они занимают место и путают каталог. Триггер прибирает за клиентом.
 */
export const onGameDeleted = onDocumentDeleted(
  { document: 'games/{gameId}', region: 'europe-west1' },
  async (event) => {
    const ref = event.data?.ref
    if (!ref) return
    await getFirestore().recursiveDelete(ref.collection('turns'))
    logger.info(`игра ${ref.id} удалена вместе с просьбами`)
  },
)
