import { getFirestore } from 'firebase-admin/firestore'
import { onSchedule } from 'firebase-functions/v2/scheduler'
import { logger } from 'firebase-functions'

/**
 * Уборка комнат.
 *
 * Комната — одна партия здесь и сейчас, живёт часы, не дни. Клиент её не
 * удаляет: подколлекции из браузера целиком не удалить, а ушедший с
 * разряженным планшетом хозяин не удалил бы и документ. Поэтому раз в сутки
 * функция сносит всё, чей срок вышел, рекурсивно — вместе с игроками и
 * сигналами. Коды — той же метлой.
 *
 * Партии это не мешает: срок у комнаты шесть часов, а самая долгая партия
 * двух детей — минуты.
 */
export const sweepRooms = onSchedule(
  { schedule: 'every 24 hours', region: 'europe-west1', timeoutSeconds: 300 },
  async () => {
    const db = getFirestore()
    const now = new Date()

    const rooms = await db.collection('rooms').where('expiresAt', '<', now).limit(500).get()
    for (const doc of rooms.docs) await db.recursiveDelete(doc.ref)

    const codes = await db.collection('codes').where('expiresAt', '<', now).limit(500).get()
    const batch = db.batch()
    for (const doc of codes.docs) batch.delete(doc.ref)
    if (codes.size > 0) await batch.commit()

    logger.info(`уборка: комнат ${rooms.size}, кодов ${codes.size}`)
  },
)
