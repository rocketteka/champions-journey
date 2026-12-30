import {
  doc, getDoc, onSnapshot, serverTimestamp, setDoc, updateDoc, type Timestamp,
} from 'firebase/firestore'
import type { User } from 'firebase/auth'
import { firestore } from './app'

/**
 * Документ родителя. Создаётся при первом входе, дальше правится только
 * профильными полями.
 *
 * `approved` и `childrenCount` отсюда не пишутся никогда. Их ставит человек:
 * из консоли Firestore или из админки через Admin SDK — и то, и другое правила
 * не проверяют. Со стороны клиента они read-only, и правила это требуют явно
 * (см. firestore.rules): иначе любой родитель открыл бы devtools и выдал себе
 * оплату на двенадцать уроков.
 */

export interface ParentUser {
  readonly email: string | null
  readonly displayName: string | null
  readonly photoURL: string | null
  readonly providers: readonly string[]
  readonly locale: string
  readonly role: 'parent' | 'admin'
  /** Оплачено. Ставит админ. */
  readonly approved: boolean
  /** Сколько мест куплено. Ставит админ. */
  readonly childrenCount: number
  /** Сколько мест занято живыми профилями. */
  readonly childrenUsed: number
  /**
   * Согласие на Бипа-помощника. Вопрос ребёнка и снимок его экрана уезжают в
   * модель за пределы Европы; без явного «да» родителя воркер отвечает
   * отказом. Ставит родитель в кабинете; поле профильное, правила пускают.
   */
  readonly assist?: boolean
  readonly createdAt?: Timestamp
  readonly updatedAt?: Timestamp
  readonly lastSeenAt?: Timestamp
}

export const userRef = (uid: string) => doc(firestore(), 'users', uid)

/** Новичок: одно место, оплаты нет. Всё остальное — по факту входа. */
function fresh(user: User) {
  return {
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    providers: user.providerData.map((p) => p.providerId),
    locale: navigator.language.slice(0, 2),
    role: 'parent' as const,
    approved: false,
    childrenCount: 1,
    childrenUsed: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    lastSeenAt: serverTimestamp(),
  }
}

/**
 * Документ есть — обновляем только то, что мог поменять сам провайдер
 * (человек сменил имя или фото в Google). Документа нет — заводим.
 *
 * Слепой `setDoc(merge: true)` тут был бы ошибкой: он затирал бы `approved`
 * и `childrenCount` дефолтами на каждом входе, то есть снимал бы оплату.
 */
export async function ensureUser(user: User): Promise<ParentUser> {
  const ref = userRef(user.uid)
  const snap = await getDoc(ref)

  if (!snap.exists()) {
    const created = fresh(user)
    await setDoc(ref, created)
    return { ...created, createdAt: undefined, updatedAt: undefined, lastSeenAt: undefined }
  }

  await updateDoc(ref, {
    email: user.email,
    displayName: user.displayName,
    photoURL: user.photoURL,
    providers: user.providerData.map((p) => p.providerId),
    lastSeenAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  return snap.data() as ParentUser
}

/**
 * Живая подписка на родителя.
 *
 * Именно подписка, а не разовое чтение: админ ставит `approved` руками в
 * консоли, пока родитель сидит на экране «ждём подтверждения оплаты». Экран
 * должен открыться сам, без просьбы перезапустить приложение.
 */
export function watchUser(uid: string, cb: (user: ParentUser | null) => void): () => void {
  return onSnapshot(userRef(uid), (snap) => {
    cb(snap.exists() ? (snap.data() as ParentUser) : null)
  })
}

/** Сколько мест ещё свободно. Отрицательным не бывает. */
export const seatsLeft = (u: ParentUser): number =>
  Math.max(0, u.childrenCount - u.childrenUsed)

/** Включить или выключить Бипа. Проверяет воркер, а не клиент, — но и кнопка честная. */
export async function setAssist(uid: string, on: boolean): Promise<void> {
  await updateDoc(userRef(uid), { assist: on, updatedAt: serverTimestamp() })
}
