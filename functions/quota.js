import { FieldValue } from 'firebase-admin/firestore'

/**
 * Дневные счётчики на родителя: `users/{uid}/quota/{день}`.
 *
 * Поля — по виду траты, а не один общий: `count` — модели Meshy (дорого),
 * `games` — ходы игровой мастерской (копейки), `asks` — вопросы Бипу (доли
 * копейки). Общий счётчик запирал бы ребёнку помощника за то, что он утром
 * печатал дракона. Сутки — по Алматы: они должны совпадать с сутками ребёнка.
 *
 * Занимать — транзакцией и ДО обращения к модели: два планшета одной семьи,
 * нажавшие одновременно, иначе оба прочитали бы «59» и оба записали бы «60»;
 * а занять после — значит не занять вовсе, когда ответ упал по дороге, а
 * деньги уже списаны. Вернуть можно (`giveBack`), если к модели так и не
 * сходили, — и не ниже нуля: воркер может упасть дважды на одной просьбе.
 *
 * Здесь только сами операции. Кто и сколько — решают вызывающие
 * (`game-run.js`, `assist-run.js`, `api.js`).
 */

export function today() {
  return new Date(Date.now() + 5 * 3600 * 1000).toISOString().slice(0, 10)
}

/**
 * Занять единицу в поле `field`, если до `limit` ещё не дошли.
 *
 * `cooldownMs` — минимальная пауза между двумя занятиями одного поля. Нужна
 * помощнику: ребёнок, жмущий «помоги» десять раз подряд, потому что ответ
 * не появился мгновенно, — это не злоумышленник, а обычный вторник, и
 * каждое нажатие не должно уходить к модели. Метка последнего занятия
 * лежит тут же, в документе дня, и читается той же транзакцией.
 *
 * Возвращает `{ ok, used, why }`, где `why` — 'limit' | 'cooldown'.
 */
export async function takeQuota(db, uid, field, limit, { cooldownMs = 0 } = {}) {
  const ref = db.doc(`users/${uid}/quota/${today()}`)
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref)
    const data = snap.exists ? snap.data() : {}
    const used = data[field] ?? 0
    if (used >= limit) return { ok: false, used, why: 'limit' }
    const lastAt = data[`${field}At`]?.toMillis?.() ?? 0
    if (cooldownMs > 0 && Date.now() - lastAt < cooldownMs) return { ok: false, used, why: 'cooldown' }
    tx.set(
      ref,
      { [field]: used + 1, [`${field}At`]: FieldValue.serverTimestamp(), updatedAt: FieldValue.serverTimestamp() },
      { merge: true },
    )
    return { ok: true, used: used + 1 }
  })
}

/** Вернуть занятую единицу. Молча: возврат — вежливость, а не гарантия. */
export async function giveQuotaBack(db, uid, field) {
  const ref = db.doc(`users/${uid}/quota/${today()}`)
  await db
    .runTransaction(async (tx) => {
      const snap = await tx.get(ref)
      const used = snap.exists ? (snap.data()[field] ?? 0) : 0
      tx.set(ref, { [field]: Math.max(0, used - 1), updatedAt: FieldValue.serverTimestamp() }, { merge: true })
    })
    .catch(() => {})
}
