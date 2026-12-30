import { FieldValue } from 'firebase-admin/firestore'
import {
  judge, judgeStuck, LEAGUE, parseChallengeDoc, parseEntryDoc, rankEntries, resultsOf,
} from './shared/arena/index.js'

/**
 * Судья лиги: пересчёт попытки тем же ядром, что у ребёнка в браузере.
 *
 * Здесь всё, что функция делает с базой, разложено на маленькие шаги с одним
 * смыслом каждый, чтобы их можно было гонять по отдельности и из триггера, и
 * из часов, и из теста. Правила такие:
 *
 * - Счёт клиент не присылает вовсе — у попытки при отправке нет такого поля.
 *   Судья читает мозг, гоняет `simulate()` и пишет свои числа. Прислать
 *   чужой счёт некуда, а мозг с чужими блоками судья отвергает так же, как
 *   правила базы (`validateBrain` внутри `judge`).
 * - Попытку сперва занимают транзакцией (`queued` → `judging` со своей
 *   меткой). Триггер обещает доставку «хотя бы раз», рядом могут работать
 *   часы и локальный воркер — судить одну попытку дважды не страшно (ответ
 *   тот же), но незачем.
 * - Судья, который взял попытку и пропал (упал, кончилось время), виден по
 *   метке: `judging` старше `LEAGUE.judgeStuckMs`. Часы возвращают такую в
 *   очередь, и не больше `judgeTriesMax` раз: дальше честное «не вышло» с
 *   причиной, а не вечное «судья смотрит».
 * - Заезд конечен по построению: не больше `MAX_TICKS`, а застрявший робот
 *   заканчивает его раньше (`STALL_TICKS`). Таймаут самой функции — страховка
 *   от базы, не от ядра.
 */

const ERROR_MAX = 200

function short(err) {
  const s = err instanceof Error ? err.message : String(err)
  return s.length > ERROR_MAX ? `${s.slice(0, ERROR_MAX)}…` : s
}

/** Что судья запишет по попытке. Чистая функция — её и проверяет тест. */
export function verdictFields(challengeDoc, entryDoc, { cid, eid, now }) {
  const { challenge, errors } = parseChallengeDoc(cid, challengeDoc)
  if (!challenge) return { status: 'failed', error: `Задание сломано: ${errors[0] ?? '?'}` }
  const entry = parseEntryDoc(eid, entryDoc)
  if (!entry) return { status: 'failed', error: 'Попытка не по форме: имя, внешность или мозг' }
  try {
    const v = judge(challenge, entry.brain, eid)
    return {
      status: 'done',
      score: v.score,
      measures: { ...v.measures },
      traceHash: v.traceHash,
      core: v.core,
      error: null,
      judgedAtMs: now,
    }
  } catch (err) {
    return { status: 'failed', error: short(err) }
  }
}

/**
 * Занять попытку. `true` — она наша; `false` — её уже нет в очереди.
 * Превышение числа попыток судьи оформляется тут же, чтобы одна и та же
 * сломанная запись не крутилась в очереди вечно.
 */
export async function claim(db, ref, worker) {
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    if (!snap.exists) return false
    const data = snap.data()
    if (data.status !== 'queued') return false
    const tries = (data.judgeTries ?? 0) + 1
    if (tries > LEAGUE.judgeTriesMax) {
      tx.update(ref, {
        status: 'failed',
        error: 'Судья не справился с этим заездом несколько раз подряд',
        judgeTries: tries,
        judgedAt: FieldValue.serverTimestamp(),
      })
      return false
    }
    tx.update(ref, { status: 'judging', judgeTries: tries, worker, judgedAt: FieldValue.serverTimestamp() })
    return true
  })
}

/** Отсудить одну попытку целиком: занять, посчитать, записать. */
export async function judgeOne(db, cid, eid, { worker, log }) {
  const ref = db.doc(`arena/${cid}/entries/${eid}`)
  const ours = await claim(db, ref, worker)
  if (!ours) return null
  const started = Date.now()
  let fields
  try {
    const [challengeSnap, entrySnap] = await Promise.all([db.doc(`arena/${cid}`).get(), ref.get()])
    fields = verdictFields(challengeSnap.exists ? challengeSnap.data() : null, entrySnap.data(), { cid, eid, now: started })
  } catch (err) {
    fields = { status: 'failed', error: `Судья споткнулся: ${short(err)}` }
  }
  const { judgedAtMs, ...rest } = fields
  const judgeMs = Date.now() - started
  await ref.update({ ...rest, judgeMs, judgedAt: FieldValue.serverTimestamp(), worker })
  log?.info?.(`судья ${cid}/${eid}: ${fields.status} за ${judgeMs} мс${fields.error ? ` — ${fields.error}` : ''}`)
  return fields.status
}

/**
 * Пропавшие судьи и забытые попытки открытого задания.
 *
 * `judging` старше срока — вернуть в очередь (триггер сработает на запись).
 * `queued` старше срока — триггер не пришёл; судим прямо здесь.
 */
export async function sweepEntries(db, cid, { worker, log, now = Date.now() }) {
  const col = db.collection(`arena/${cid}/entries`)
  let requeued = 0
  let judged = 0

  const stuck = await col.where('status', '==', 'judging').get()
  for (const d of stuck.docs) {
    const e = parseEntryDoc(d.id, d.data())
    const startedAt = d.data().judgedAt?.toMillis?.() ?? null
    if (!e || !judgeStuck({ ...e, judgedAt: startedAt }, now)) continue
    await d.ref.update({ status: 'queued' })
    requeued++
  }

  const old = await col.where('status', '==', 'queued').get()
  for (const d of old.docs) {
    const at = d.data().submittedAt?.toMillis?.() ?? 0
    if (now - at < LEAGUE.judgeStuckMs) continue
    if (await judgeOne(db, cid, d.id, { worker, log })) judged++
  }
  if (requeued || judged) log?.info?.(`уборка ${cid}: возвращено ${requeued}, отсужено ${judged}`)
  return { requeued, judged }
}

/**
 * Закрыть неделю: досудить всех, расставить места, записать итоги.
 *
 * Идемпотентно: можно звать снова, пока не станет `done`. Если бюджета
 * времени не хватило (`deadline`), выходим на «judging», и следующие часы
 * продолжат с того же места — места всё равно считаются заново целиком.
 */
export async function finishChallenge(db, cid, { worker, log, now = Date.now(), deadline = now + 8 * 60_000 }) {
  const ref = db.doc(`arena/${cid}`)
  const snap = await ref.get()
  if (!snap.exists) return 'gone'
  if (snap.data().status === 'closed') await ref.update({ status: 'judging', updatedAt: FieldValue.serverTimestamp() })

  const col = ref.collection('entries')
  // Сначала — пропавшие и забытые, они же остаются последними «не done».
  await sweepEntries(db, cid, { worker, log, now })
  const pending = await col.where('status', 'in', ['queued', 'judging']).get()
  for (const d of pending.docs) {
    if (Date.now() > deadline) {
      log?.warn?.(`итоги ${cid}: не успели, продолжим в следующий раз`)
      return 'judging'
    }
    if (d.data().status === 'judging') await d.ref.update({ status: 'queued' })
    await judgeOne(db, cid, d.id, { worker, log })
  }

  const all = await col.get()
  const entries = []
  for (const d of all.docs) {
    const e = parseEntryDoc(d.id, d.data())
    if (e) entries.push({ ...e, submittedAt: d.data().submittedAt?.toMillis?.() ?? e.submittedAt })
  }
  const ranked = rankEntries(entries)
  const rankOf = new Map(ranked.map((e) => [e.id, e.rank]))

  // Места пачками по 400: лимит батча 500, и запас на итоговый документ.
  let batch = db.batch()
  let n = 0
  for (const d of all.docs) {
    batch.update(d.ref, { rank: rankOf.get(d.id) ?? null })
    n++
    if (n % 400 === 0) {
      await batch.commit()
      batch = db.batch()
    }
  }
  const results = resultsOf(entries, Date.now())
  batch.update(ref, {
    status: 'done',
    results: { ...results, top: results.top.map((r) => ({ ...r, skin: { ...r.skin } })) },
    judgedAt: FieldValue.serverTimestamp(),
    updatedAt: FieldValue.serverTimestamp(),
  })
  await batch.commit()
  log?.info?.(`итоги ${cid}: ${results.total} в зачёте из ${entries.length}`)
  return 'done'
}

/** Открыть по расписанию и закрыть по сроку. Возвращает id заданий, которым пора считать итоги. */
export async function tickCalendar(db, { log, now = Date.now() }) {
  const col = db.collection('arena')
  const toFinish = []

  const scheduled = await col.where('status', '==', 'scheduled').get()
  for (const d of scheduled.docs) {
    const at = d.data().opensAt?.toMillis?.() ?? null
    if (at !== null && at <= now) {
      await d.ref.update({ status: 'open', updatedAt: FieldValue.serverTimestamp() })
      log?.info?.(`задание ${d.id} открыто по расписанию`)
    }
  }

  const open = await col.where('status', '==', 'open').get()
  for (const d of open.docs) {
    const at = d.data().closesAt?.toMillis?.() ?? null
    if (at !== null && at <= now) {
      await d.ref.update({ status: 'closed', closedAt: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() })
      log?.info?.(`задание ${d.id} закрыто по сроку`)
      toFinish.push(d.id)
    } else {
      toFinish.push({ sweep: d.id })
    }
  }

  const waiting = await col.where('status', 'in', ['closed', 'judging']).get()
  for (const d of waiting.docs) if (!toFinish.includes(d.id)) toFinish.push(d.id)
  return toFinish
}
