/**
 * Ключи проекта `champions-journey-97f98`.
 *
 * Лежат в репозитории открыто, и это не оплошность: конфиг веб-приложения
 * Firebase публичен по устройству — он всё равно уезжает в бандл, который
 * любой откроет в devtools. Доступ закрывают правила Firestore и Storage,
 * а не секретность `apiKey`. Единственное, что этот ключ умеет, — обращаться
 * к нашему проекту, и что ему там разрешено, решают `firestore.rules`.
 *
 * Через .env не пускаем сознательно: файл в .gitignore, и сборка iOS у того,
 * кто склонирует репозиторий, молча собралась бы без конфига.
 */
export const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyDpUrcCTYJLaptsdENPk673sfa5gEplVxg',
  authDomain: 'champions-journey-97f98.firebaseapp.com',
  projectId: 'champions-journey-97f98',
  storageBucket: 'champions-journey-97f98.firebasestorage.app',
  messagingSenderId: '969122820990',
  appId: '1:969122820990:web:fe0cf1173d869ab6fd792f',
} as const

/** Первый семестр. Прогресс хранится по семестрам, см. docs/FIREBASE.md. */
export const CURRENT_SEMESTER = 's1'

/**
 * Откуда друг открывает чужую игру.
 *
 * Код, написанный моделью по просьбе чужого ребёнка, не должен лежать на том
 * же origin, где живёт сессия родителя, поэтому в продакшене `play.html`
 * отдаётся со второго сайта Hosting того же проекта. На макбуке и в любом
 * другом месте — тот же origin: второй сайт там неоткуда взять.
 */
export const PLAY_ORIGIN =
  location.hostname === 'champions-journey-97f98.web.app' || location.hostname === 'champions-journey-97f98.firebaseapp.com'
    ? 'https://champions-journey-play.web.app'
    : location.protocol === 'robolab:' ? '' : location.origin

/**
 * Ссылка, которую ребёнок отправляет другу. Внутри приложения на iPad
 * страница живёт на `robolab://app` — такая ссылка у друга не откроется,
 * поэтому зовём на боевую площадку.
 */
export const SHARE_PLAY_ORIGIN = location.protocol === 'robolab:' ? 'https://champions-journey-play.web.app' : PLAY_ORIGIN

/** Главный сайт: с площадки друга обратно в мастерскую. */
export const MAIN_ORIGIN =
  location.hostname === 'champions-journey-play.web.app'
    ? 'https://champions-journey-97f98.web.app'
    : location.protocol === 'robolab:' ? '' : location.origin
