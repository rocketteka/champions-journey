import type { Creation, Edit } from './types'
import { DEFAULT_EDIT } from './types'

/**
 * Что ребёнок уже сделал.
 *
 * Разложено по двум хранилищам, и это не усложнение ради усложнения: описание
 * модели — это полсотни байт, а сама сетка — единицы мегабайт. В localStorage
 * помещается только первое, и складывать туда второе значит выбить квоту на
 * третьей фигурке. Поэтому карточки лежат в localStorage, а STL — в IndexedDB.
 *
 * Прогресс уроков переезжает в облако (`src/backend/`), а мастерская пока нет:
 * модель весит слишком много, чтобы возить её на каждый вход, и до первого
 * ребёнка со вторым устройством эта задача не стоит.
 */

const KEY = 'cj.make.creations'
const DB = 'cj-make'
const STORE = 'models'

export const MAKE_EVENT = 'cj:make-changed'

// ─────────────────────────────────────────────────────────────────── карточки

export function creations(): readonly Creation[] {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return []
    const list = JSON.parse(raw) as Creation[]
    return Array.isArray(list) ? list.sort((a, b) => b.at - a.at) : []
  } catch {
    return []
  }
}

function write(list: readonly Creation[]): void {
  localStorage.setItem(KEY, JSON.stringify(list))
  dispatchEvent(new Event(MAKE_EVENT))
}

export function creation(id: string): Creation | undefined {
  return creations().find((c) => c.id === id)
}

export async function save(
  meta: Omit<Creation, 'id' | 'at' | 'edit'> & { edit?: Edit },
  stl: ArrayBuffer,
): Promise<Creation> {
  const made: Creation = {
    ...meta,
    edit: meta.edit ?? DEFAULT_EDIT,
    id: `m${Date.now().toString(36)}`,
    at: Date.now(),
  }
  await putModel(made.id, stl)
  write([made, ...creations()])
  return made
}

/** Правки меняются часто (ползунок размера), сама сетка при этом не трогается. */
export function updateEdit(id: string, edit: Edit): void {
  write(creations().map((c) => (c.id === id ? { ...c, edit } : c)))
}

/** Подпись на карточке после того, как картинку забрали себе в Storage. */
export function updateThumb(id: string, thumb: string): void {
  write(creations().map((c) => (c.id === id ? { ...c, thumb } : c)))
}

/**
 * Влить список из облака.
 *
 * Объединяем, а не заменяем. Ребёнок мог слепить что-то на планшете в самолёте:
 * этой модели в облаке ещё нет, и стереть её приходом пустого списка нельзя.
 * Совпавшие по id берём из облака — там свежая подпись и правки с другого
 * устройства; чего в облаке нет, оставляем как было.
 *
 * Удаление поэтому не разъезжается только в одну сторону: стёртое здесь
 * стирается и там (`removeRemote`), а стёртое на другом устройстве вернётся
 * сюда при следующем показе. Для мастерской это правильный перекос — потерять
 * фигурку хуже, чем увидеть лишнюю.
 */
export function mergeRemote(remote: readonly Creation[]): void {
  const byId = new Map(creations().map((c) => [c.id, c]))
  for (const one of remote) {
    const local = byId.get(one.id)
    byId.set(one.id, local ? { ...local, ...one } : one)
  }
  write([...byId.values()])
}

export async function remove(id: string): Promise<void> {
  write(creations().filter((c) => c.id !== id))
  await deleteModel(id)
}

// ───────────────────────────────────────────────────────────────────── сетки

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1)
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) {
        request.result.createObjectStore(STORE)
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transact<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const request = run(db.transaction(STORE, mode).objectStore(STORE))
        request.onsuccess = () => resolve(request.result)
        request.onerror = () => reject(request.error)
      }),
  )
}

export function putModel(id: string, stl: ArrayBuffer): Promise<unknown> {
  return transact('readwrite', (s) => s.put(stl, id))
}

export function getModel(id: string): Promise<ArrayBuffer | undefined> {
  return transact('readonly', (s) => s.get(id) as IDBRequest<ArrayBuffer | undefined>)
}

export function deleteModel(id: string): Promise<unknown> {
  return transact('readwrite', (s) => s.delete(id))
}
