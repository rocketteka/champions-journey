import { onSnapshot } from 'firebase/firestore'
import { onUser } from './auth'
import { userRef, type ParentUser } from './users'
import { startNativeProgress } from '../native/progress-bridge'

/**
 * Дверь на каждой странице с содержимым: без входа и без оплаты дальше
 * кабинета родителя не пускаем.
 *
 * Страница зовёт `await requireAccess()` первой строкой после импортов, и до
 * ответа ничего не рисует и ничего не грузит. Пока ждём, документ спрятан
 * целиком — иначе карта пути мигнула бы перед тем, кого сейчас уведут.
 *
 * Пускаем, если родитель вошёл и у него `approved` (или он админ). Всех
 * остальных — на `account.html?next=…`: там вход и «ждём подтверждения
 * оплаты», а когда всё готово, кабинет сам вернёт на страницу, откуда пришли.
 *
 * Проверка живая, как и сессия: админ снял оплату или родитель вышел в другой
 * вкладке — страница уходит в кабинет сама, без перезагрузки.
 *
 * Это дверь, а не сейф. Код и картинки уроков лежат в бандле, и кто откроет
 * devtools, их прочтёт. Данные закрывают `firestore.rules` и `storage.rules`,
 * платные действия — проверки в облачных функциях.
 *
 * Внутри приложения на iOS страницы открываются по схеме `robolab://`, а вход
 * и оплату там уже проверила нативная часть (`Core/Session.swift`); своей
 * сессии Firebase у вебвью нет, так что там проверять здесь нечего и нечем.
 */

const HIDE = 'cj-gate'

export const hasAccess = (p: ParentUser | null): boolean =>
  !!p && (p.approved === true || p.role === 'admin')

function hide(): void {
  const style = document.createElement('style')
  style.id = HIDE
  // Прячем содержимое, а не весь документ: фон и рейл мест (он вклеен в HTML
  // сборкой, см. `vite.config.ts`) остаются — иначе каждый переход начинался
  // с пустого экрана. Контента за рейлом нет, это просто вкладки.
  style.textContent = 'body>:not(nav.nav){visibility:hidden!important}'
  document.head.append(style)
}

function reveal(): void {
  document.getElementById(HIDE)?.remove()
}

function toAccount(): void {
  const next = location.pathname + location.search + location.hash
  location.replace(`/account.html?next=${encodeURIComponent(next)}`)
}

let pending: Promise<void> | null = null

export function requireAccess(): Promise<void> {
  if (location.protocol === 'robolab:') return startNativeProgress()
  if (pending) return pending

  hide()
  let open = false
  let stopDoc: (() => void) | null = null

  pending = new Promise<void>((resolve) => {
    onUser((user) => {
      stopDoc?.()
      stopDoc = null
      if (!user) return toAccount()

      stopDoc = onSnapshot(
        userRef(user.uid),
        { includeMetadataChanges: true },
        (snap) => {
          // Кэш ещё не знает документа — это не «нет доступа», ждём сервер.
          // Без этого новый планшет на секунду уводил бы оплатившего в кабинет.
          if (!snap.exists() && snap.metadata.fromCache) return
          const parent = snap.exists() ? (snap.data() as ParentUser) : null
          if (!hasAccess(parent)) return toAccount()
          if (!open) {
            open = true
            reveal()
            resolve()
          }
        },
        () => toAccount(),
      )
    })
  })
  return pending
}
