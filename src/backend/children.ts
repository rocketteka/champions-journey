import {
  collection, doc, getDocs, increment, onSnapshot, serverTimestamp,
  writeBatch, type Timestamp,
} from 'firebase/firestore'
import { firestore } from './app'
import { DEFAULT_CHAMPION } from '../curriculum/avatars'
import { userRef } from './users'

/**
 * Профили детей внутри родителя.
 *
 * Своего входа у ребёнка нет: аккаунт один, родительский, а дети выбираются
 * как в Netflix. Семилетнему не нужен пароль, ему нужен свой герой и своя
 * карта пути.
 *
 * Место — это товар. `childrenCount` куплено, `childrenUsed` занято. Поэтому
 * ребёнок заводится не одной записью, а батчем: документ ребёнка плюс
 * инкремент счётчика. Правило смотрит на состояние после батча (`getAfter`)
 * и не пропустит создание, если мест не осталось. Разнести это на две записи
 * значило бы отдать проверку клиенту, то есть не иметь её вовсе.
 */

export interface Child {
  readonly id: string
  readonly name: string
  /** Только год: возраст нужен для темпа, точная дата рождения — нет. */
  readonly birthYear: number | null
  readonly champion: string
  readonly championChosen: boolean
  readonly archived: boolean
  readonly createdAt?: Timestamp
  readonly updatedAt?: Timestamp
}

const childrenRef = (uid: string) => collection(firestore(), 'users', uid, 'children')

/** Все живые профили, свежие снизу. Архивные не показываем. */
export async function listChildren(uid: string): Promise<Child[]> {
  const snap = await getDocs(childrenRef(uid))
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }) as Child)
    .filter((c) => !c.archived)
    .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0))
}

/** Живая подписка: второй планшет в семье должен увидеть нового ребёнка сам. */
export function watchChildren(uid: string, cb: (children: Child[]) => void): () => void {
  return onSnapshot(childrenRef(uid), (snap) => {
    cb(snap.docs
      .map((d) => ({ id: d.id, ...d.data() }) as Child)
      .filter((c) => !c.archived)
      .sort((a, b) => (a.createdAt?.toMillis() ?? 0) - (b.createdAt?.toMillis() ?? 0)))
  })
}

/**
 * Завести ребёнка. Бросит, если мест не осталось: правило откажет всему батчу.
 * Имя — единственное обязательное, и его пишет родитель, а не ребёнок.
 */
export async function createChild(
  uid: string,
  name: string,
  birthYear: number | null = null,
): Promise<string> {
  const ref = doc(childrenRef(uid))
  const batch = writeBatch(firestore())
  batch.set(ref, {
    name: name.trim(),
    birthYear,
    champion: DEFAULT_CHAMPION,
    championChosen: false,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  batch.update(userRef(uid), { childrenUsed: increment(1), updatedAt: serverTimestamp() })
  await batch.commit()
  return ref.id
}

/** Имя, год, выбранный герой. Место этим не трогается. */
export async function updateChild(
  uid: string,
  childId: string,
  patch: Partial<Pick<Child, 'name' | 'birthYear' | 'champion' | 'championChosen'>>,
): Promise<void> {
  const batch = writeBatch(firestore())
  batch.update(doc(childrenRef(uid), childId), { ...patch, updatedAt: serverTimestamp() })
  await batch.commit()
}

/**
 * Убрать ребёнка. Место освобождается, документ и прогресс остаются.
 *
 * Не удаляем: родитель, опечатавшийся в имени, не должен терять оплаченное
 * место, а ребёнок, которого вернули через месяц, — свои звёзды.
 */
export async function archiveChild(uid: string, childId: string): Promise<void> {
  const batch = writeBatch(firestore())
  batch.update(doc(childrenRef(uid), childId), {
    archived: true,
    updatedAt: serverTimestamp(),
  })
  batch.update(userRef(uid), { childrenUsed: increment(-1), updatedAt: serverTimestamp() })
  await batch.commit()
}

/** Вернуть архивного обратно. Займёт место, поэтому тоже батчем. */
export async function restoreChild(uid: string, childId: string): Promise<void> {
  const batch = writeBatch(firestore())
  batch.update(doc(childrenRef(uid), childId), {
    archived: false,
    updatedAt: serverTimestamp(),
  })
  batch.update(userRef(uid), { childrenUsed: increment(1), updatedAt: serverTimestamp() })
  await batch.commit()
}
