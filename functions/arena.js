import { getFirestore } from 'firebase-admin/firestore'
import { onDocumentWritten } from 'firebase-functions/v2/firestore'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { logger } from 'firebase-functions'
import { finishChallenge, judgeOne, sweepEntries, tickCalendar } from './arena-judge.js'

/**
 * Арена: судья и часы лиги.
 *
 * `onArenaEntry` просыпается на каждую запись попытки и судит те, что стоят
 * в очереди. `arenaClock` раз в пять минут открывает задания по расписанию,
 * закрывает по сроку, подводит итоги и возвращает в очередь попытки, у
 * которых пропал судья. Часы — единственное место, откуда неделя движется
 * сама; всё остальное реагирует на записи.
 *
 * Регион — тот же, что у базы: триггер обязан жить рядом с ней. Память и
 * время — с запасом: заезд считается за миллисекунды, а вот итоги недели с
 * сотнями попыток и пачками записей — это минуты.
 */

export const onArenaEntry = onDocumentWritten(
  { document: 'arena/{cid}/entries/{eid}', region: 'europe-west1', timeoutSeconds: 60, memory: '256MiB' },
  async (event) => {
    const after = event.data?.after
    if (!after?.exists) return
    if (after.data()?.status !== 'queued') return
    const { cid, eid } = event.params
    await judgeOne(getFirestore(), cid, eid, { worker: `cloud:${event.id}`, log: logger })
  },
)

export const arenaClock = onSchedule(
  { schedule: 'every 5 minutes', region: 'europe-west1', timeoutSeconds: 540, memory: '512MiB' },
  async () => {
    const db = getFirestore()
    const worker = `clock:${Date.now()}`
    const now = Date.now()
    const deadline = now + 8 * 60_000
    const todo = await tickCalendar(db, { log: logger, now })
    for (const item of todo) {
      if (Date.now() > deadline) break
      if (typeof item === 'string') await finishChallenge(db, item, { worker, log: logger, now: Date.now(), deadline })
      else await sweepEntries(db, item.sweep, { worker, log: logger })
    }
  },
)
