import { getApps, initializeApp } from 'firebase-admin/app'
import { getFirestore } from 'firebase-admin/firestore'
import { getMessaging } from 'firebase-admin/messaging'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { logger } from 'firebase-functions'

/**
 * Разнести событие ребёнка по устройствам родителя.
 *
 * Зачем нужна функция, а не клиент. Ребёнок занимается на планшете дома,
 * родитель в это время на работе с телефоном. Между двумя устройствами связи
 * нет: клиент умеет показать уведомление только себе. Событие уже лежит в
 * Firestore — остаётся разослать его тем, кто в этот момент не здесь.
 *
 * Текст собран так же, как в приложении (`Core/Events.swift`). Дублирование
 * формулировок осознанное и ограниченное: правило «одна фраза на событие»
 * держится тем, что и там, и тут фраза выводится из вида события, а виды
 * перечислены в одном месте — схеме в docs/FIREBASE.md.
 */

// Проверка не лишняя: `api.js` поднимает Admin SDK для проверки токена, а его
// импорт выполняется раньше этой строки. Без проверки второй вызов бросает.
if (getApps().length === 0) initializeApp()

/** Совпадает с curriculum.json: нужны только названия и значки. */
const LESSONS = {
  'mine-railway': ['Шахтная вагонетка', '🚃'],
  'race-car': ['Гоночная машина', '🏎️'],
  'tow-truck': ['Робот-тягач', '🚜'],
  helicopter: ['Вертолёт', '🚁'],
  frog: ['Лягушка', '🐸'],
  crane: ['Подъёмный кран', '🏗️'],
  rover: ['Луноход', '🛸'],
  sorter: ['Сортировщик', '📦'],
  'robo-arm': ['Робо-рука', '🦾'],
  windmill: ['Ветряк', '🌬️'],
  goalkeeper: ['Вратарь', '🥅'],
  'own-robot': ['Свой робот', '🏆'],
}

const STAGE_NAMES = ['', 'Новичок', 'Ученик', 'Мастер', 'Герой', 'Чемпион']

/** Русский счёт: 1 день, 2 дня, 5 дней. */
function plural(n, one, few, many) {
  const mod100 = Math.abs(n) % 100
  const mod10 = mod100 % 10
  if (mod100 >= 11 && mod100 <= 14) return many
  if (mod10 === 1) return one
  if (mod10 >= 2 && mod10 <= 4) return few
  return many
}

/**
 * Фразы без рода: пол ребёнка мы не знаем и ради подписи спрашивать не станем.
 * Отсюда «урок пройден», а не «прошла урок».
 */
function describe(event, name) {
  const [title, emoji] = LESSONS[event.lessonId] ?? ['урок', '📘']
  const where = LESSONS[event.lessonId] ? `«${title}»` : 'урок'

  switch (event.kind) {
    case 'lesson':
      return { title: 'Урок пройден целиком', body: `${name} · ${where} · три звезды из трёх`, emoji }
    case 'grew':
      return {
        title: 'Герой вырос',
        body: `${name} · ступень ${event.n} из 5, ${(STAGE_NAMES[event.n] ?? '').toLowerCase()}`,
        emoji: '🎖️',
      }
    case 'streak':
      return {
        title: `${event.n} ${plural(event.n, 'день', 'дня', 'дней')} подряд`,
        body: `${name} занимается без пропусков`,
        emoji: '🔥',
      }
    case 'semester':
      return { title: 'Семестр пройден!', body: `${name} · все двенадцать уроков`, emoji: '🏆' }
    /*
     * Вида `help` больше нет. Он появлялся по кнопке «Позвать взрослого» у
     * Бипа и будил родителя пушем на телефон. Кнопка убрана: платформа
     * заменяет взрослого как учителя, а не зовёт его. Старые документы этого
     * вида могут лежать в ленте — они просто не рассылаются.
     */
    default:
      return null
  }
}

export const onFamilyEvent = onDocumentCreated(
  { document: 'users/{uid}/events/{eventId}', region: 'europe-west1' },
  async (context) => {
    const event = context.data?.data()
    if (!event) return

    // Части урока по отдельности не рассылаем: три сообщения за один урок —
    // повод выключить уведомления совсем. Их видно в ленте.
    if (event.kind === 'stage') return

    const { uid, eventId } = context.params
    const db = getFirestore()

    const [childSnap, tokenSnap] = await Promise.all([
      db.doc(`users/${uid}/children/${event.childId}`).get(),
      db.collection(`users/${uid}/tokens`).get(),
    ])

    const said = describe(event, childSnap.data()?.name ?? 'Ребёнок')
    if (!said) return

    // Устройство, где ребёнок занимался, исключаем: там уведомление уже
    // показано локально, и пуш приехал бы вторым таким же.
    const tokens = tokenSnap.docs.map((d) => d.id).filter((t) => t !== event.source)
    if (tokens.length === 0) {
      logger.info(`нет адресов для ${uid}: событие ${eventId} осталось в ленте`)
      return
    }

    const response = await getMessaging().sendEachForMulticast({
      tokens,
      notification: { title: said.title, body: said.body },
      apns: {
        // Тот же ключ, что у локального уведомления: если оба всё-таки
        // доедут, система покажет одно вместо двух.
        headers: { 'apns-collapse-id': eventId },
        payload: { aps: { sound: 'default' } },
      },
    })

    // Токены умирают при переустановке приложения, и узнать об этом можно
    // только по ответу FCM — клиент про свой мёртвый токен ничего не знает.
    const dead = []
    response.responses.forEach((result, i) => {
      const code = result.error?.code
      if (code === 'messaging/registration-token-not-registered' ||
          code === 'messaging/invalid-registration-token') {
        dead.push(tokens[i])
      }
    })
    await Promise.all(dead.map((t) => db.doc(`users/${uid}/tokens/${t}`).delete()))

    logger.info(`событие ${eventId}: доставлено ${response.successCount} из ${tokens.length}, убрано мёртвых ${dead.length}`)
  },
)

/**
 * Мастерская: прокси к Meshy и Gemini плюс счётчик генераций.
 * Отдельным файлом, потому что общего с пушами у неё ничего нет.
 */
export { api } from './api.js'

/**
 * Игровая мастерская: воркер, который пишет игру по документу-просьбе.
 * Тоже отдельно — у него своя очередь, свои секреты и свой регион.
 */
export { onGameDeleted, onGameTurn } from './games.js'
export { sweepRooms } from './rooms.js'

/**
 * Бип-помощник: воркер, который отвечает на вопрос ребёнка из редактора
 * блоков или игровой мастерской. Своя очередь `users/{uid}/asks`, своя
 * квота и свой бюджет задержки — см. docs/ASSIST-MODULE.md.
 */
export { onAssistAsk } from './assist.js'

/**
 * Арена: судья попыток и часы лиги. Ядро гонки — то же, что в браузере,
 * собранное в `functions/shared/arena` перед выкаткой (scripts/sync-shared.cjs).
 */
export { arenaClock, onArenaEntry } from './arena.js'
