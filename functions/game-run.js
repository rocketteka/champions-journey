import { FieldValue } from 'firebase-admin/firestore'
import { giveQuotaBack, takeQuota } from './quota.js'
import { actualShape, buildGame, designGame, missingMarkers } from './game-worker.js'

/**
 * Один заход воркера: взять просьбу из очереди, сходить к моделям, положить
 * результат. Всё, что здесь происходит, видно ребёнку в ленте работы через
 * подписку на документ — и это единственный способ, которым страница узнаёт
 * о ходе дела.
 *
 * Почему очередь в Firestore, а не HTTP-запрос с ожиданием ответа. Раньше
 * страница держала запрос сорок секунд, и закрытая вкладка означала потерянную
 * игру: ответ приходил в никуда, а деньги за него уже были списаны. Теперь
 * просьба — это документ. Ребёнок закрыл планшет, открыл ноутбук — игра там,
 * и если она ещё пишется, он видит, на каком шаге. Воркер не знает, смотрит
 * на него кто-нибудь или нет, и ему всё равно.
 *
 * Тот же код зовут двое: облачный триггер (`games.js`) и локальный воркер на
 * макбуке (`worker-local.js`). Поэтому здесь нет ни `onDocumentCreated`, ни
 * секретов — только база и ключи, переданные снаружи.
 */

/**
 * Сколько игр в день на одного родителя.
 *
 * Счётчик отдельный от моделей, и это не мелочь. Лепка модели стоит заметных
 * денег, ответ Claude — копеек, и складывать их в один счётчик значит запирать
 * ребёнку игровую мастерскую за то, что он утром печатал дракона.
 *
 * Шестьдесят — это примерно два часа непрерывных правок: ребёнок просит
 * сделать героя быстрее, потом добавить врага, потом ещё раз. Упереться в
 * потолок за один урок он не должен. Починку (`fix`) считаем наравне с
 * остальным: клиент сам называет вид просьбы, и бесплатный вид стал бы
 * единственным, которым пользуются.
 */
export const GAME_LIMIT = 60

/*
 * Счётчик ведёт общий модуль `quota.js`: сутки, транзакция, возврат — там же,
 * что и у помощника, чтобы у двух очередей не было двух арифметик.
 */
const takeGameQuota = (db, uid) => takeQuota(db, uid, 'games', GAME_LIMIT).then((r) => r.ok)
const giveGameQuotaBack = (db, uid) => giveQuotaBack(db, uid, 'games')

/**
 * Взять просьбу себе.
 *
 * Триггер Firestore обещает доставку «хотя бы раз», а не «ровно раз», и рядом
 * может работать локальный воркер разработчика. Без захвата одна просьба
 * ушла бы к модели дважды — и дважды оплатилась. Захват транзакцией: кто
 * первым перевёл `queued` в рабочее состояние, тот и делает; остальные видят
 * чужую метку и уходят.
 */
async function claim(db, turnRef, gameRef, worker) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(turnRef)
    if (!snap.exists) return null
    const turn = snap.data()
    if (turn.status !== 'queued') return null

    // Новой игре и просьбе «вдвоём» нужен замысел: дизайнер идёт первым.
    const first = turn.kind === 'new' || turn.kind === 'together' ? 'design' : 'write'
    tx.update(turnRef, { status: first, worker, startedAt: FieldValue.serverTimestamp() })
    tx.update(gameRef, { status: 'working', updatedAt: FieldValue.serverTimestamp() })
    return turn
  })
}

/**
 * Обработать один документ очереди.
 *
 * `turnRef` — документ `games/{gameId}/turns/{turnId}`, `worker` — кто
 * работает (для лога и для захвата), `keys`/`provider` — как ходить к модели.
 * Возвращает true, если просьба была наша и доведена до конца (хорошего или
 * плохого), false — если её уже взял кто-то другой.
 */
export async function runTurn({ db, turnRef, worker, keys, provider, log = console }) {
  const gameRef = turnRef.parent.parent
  const turn = await claim(db, turnRef, gameRef, worker)
  if (!turn) return false

  const gameSnap = await gameRef.get()
  const game = gameSnap.data() ?? {}
  const tag = `${gameRef.id}/${turnRef.id} (${turn.kind})`

  /**
   * Неудача: фраза ребёнку в просьбу, игра — назад в то состояние, где была.
   *
   * Кроме фразы кладём две вещи. `canRetry` — стоит ли предлагать «попробовать
   * ещё»: на кончившихся деньгах кнопка повтора врёт ребёнку, что дело в его
   * словах. `grown` — та же причина по-английски, для лога разработчика,
   * который единственный может её починить.
   */
  const fail = async (message, { canRetry = true, grown = null } = {}) => {
    log.error(`игра ${tag}: ${message}${grown ? ` (${grown})` : ''}`)
    await db.runTransaction(async (tx) => {
      tx.update(turnRef, {
        status: 'failed',
        error: message,
        canRetry,
        grown,
        doneAt: FieldValue.serverTimestamp(),
      })
      tx.update(gameRef, {
        status: Object.keys(game.files ?? {}).length > 0 ? 'ready' : 'failed',
        updatedAt: FieldValue.serverTimestamp(),
      })
    })
    return true
  }

  // Квота — до обращения к модели, а не после: занять после значит не занять
  // вовсе, когда ответ упал по дороге, а деньги за него уже списаны.
  if (!(await takeGameQuota(db, game.ownerUid))) {
    return fail(`На сегодня хватит игр — ты сделал целых ${GAME_LIMIT}! Завтра утром можно снова.`, {
      canRetry: false,
      grown: `дневная квота ${GAME_LIMIT} исчерпана`,
    })
  }

  try {
    let design = game.design ?? null

    if (turn.kind === 'new' || turn.kind === 'together') {
      design = await designGame({ prompt: turn.prompt, design, together: turn.kind === 'together', keys, provider })
      // Замысел ложится в базу сразу: ребёнок читает его, пока пишется код.
      await db.runTransaction(async (tx) => {
        tx.update(turnRef, { status: 'write', design })
        tx.update(gameRef, { design, title: design.title, updatedAt: FieldValue.serverTimestamp() })
      })
      log.info(`игра ${tag}: замысел «${design.title}»`)
    }

    const made = await buildGame({
      mode: turn.kind,
      prompt: turn.prompt,
      title: game.title,
      files: game.files ?? {},
      design,
      keys,
      provider,
    })

    /*
     * Файлы сливаются, а не заменяются: при правке модель возвращает только
     * то, что тронула. Файл, оставшийся от прошлой версии и никем больше не
     * импортируемый, просто лежит — это дешевле, чем заставлять модель
     * переписывать всю игру ради возможности удалить один файл.
     *
     * Починка не переименовывает игру: «Мой котик», у которого поправили
     * скобку, обязан остаться «Моим котиком». Ребёнок не просил и не знает.
     */
    let files = turn.kind === 'new' || turn.kind === 'together' ? made.files : { ...(game.files ?? {}), ...made.files }
    const title = turn.kind === 'fix' ? game.title : made.title

    /*
     * Форма заявлена, а следов её в коде нет — один автоматический повтор с
     * прямым указанием, чего не хватает, ровно как с ошибками сборки. Не
     * сошлось второй раз — записываем то, что вышло на самом деле: ребёнок
     * получает работающую игру, а не отказ, и честный значок на витрине.
     */
    const wanted = design?.multiplayer?.shape ?? null
    if (wanted && missingMarkers(files, wanted).length > 0) {
      const missing = missingMarkers(files, wanted)
      log.info(`игра ${tag}: форма ${wanted}, в коде нет ${missing.join(', ')} — прошу дописать`)
      const patch = await buildGame({
        mode: 'fix',
        prompt: `Игра должна работать вдвоём (форма ${wanted}), но в коде нет: ${missing.join(', ')}. Допиши по правилам раздела «ВМЕСТЕ: ОБЪЕКТ room», не меняя остального. Это не ошибка сборки, а недостающая часть.`,
        title,
        files,
        design,
        keys,
        provider,
      }).catch(() => null)
      if (patch) files = { ...files, ...patch.files }
    }
    const shape = actualShape(files, wanted)

    await db.runTransaction(async (tx) => {
      tx.update(turnRef, { status: 'done', note: made.note, doneAt: FieldValue.serverTimestamp() })
      tx.update(gameRef, {
        status: 'ready',
        title,
        files,
        shape,
        version: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      })
    })
    log.info(`игра ${tag}: готово, файлов ${Object.keys(files).length}, форма ${shape}`)
    return true
  } catch (err) {
    /*
     * Квота возвращается, если к модели мы так и не сходили: кончившиеся у
     * взрослого деньги не должны съедать ребёнку дневной запас игр. Занимаем
     * до обращения (иначе упавший по дороге ответ не спишется вовсе), а
     * возвращаем ровно в тех случаях, где поставщик отказал на пороге.
     */
    if (err?.spent === false) await giveGameQuotaBack(db, game.ownerUid)
    return fail(err instanceof Error ? err.message : String(err), {
      canRetry: err?.retry !== false,
      grown: err?.grown ?? null,
    })
  }
}
