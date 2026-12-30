import {
  collection, deleteDoc, doc, onSnapshot, serverTimestamp, setDoc,
} from 'firebase/firestore'
import {
  deleteObject, getBytes, getDownloadURL, ref, uploadBytes,
} from 'firebase/storage'
import { signInWithCustomToken } from 'firebase/auth'
import { auth, firestore, storage } from '../backend/app'
import { initSession, onSession } from '../backend/session'
import { apiBlob, apiJson, nativeWho } from './api'
import type { Creation, Edit } from './types'

/**
 * Модели ребёнка в облаке.
 *
 * Разложено надвое, и не для симметрии: сетка весит мегабайты, а подпись к ней
 * — полсотни байт. Файлы уезжают в Storage, описания — в Firestore. Складывать
 * трёхмегабайтный STL в документ нельзя даже при желании: там лимит в мегабайт.
 *
 * Правило то же, что у прогресса (`src/backend/sync.ts`): местная копия —
 * источник правды, облако — вторая копия. Ребёнок не должен ждать сети, чтобы
 * покрутить фигурку, которую сам же слепил минуту назад. Поэтому save() пишет
 * на устройство и возвращает управление, а сюда уходит фоном.
 *
 * Зачем облако вообще, если всё уже есть на устройстве: IndexedDB браузер
 * вправе вычистить в любой момент, а фигурка, слепленная по фотографии, —
 * это не кэш, это то, ради чего всё затевалось. И второе — семья с планшетом
 * и ноутбуком видит одно и то же.
 */

/** Куда писать. null — родитель не вошёл, работаем только на устройстве. */
export interface Target {
  readonly uid: string
  readonly childId: string
}

let target: Target | null = null
let started = false
const listeners = new Set<(t: Target | null) => void>()

export const cloudTarget = (): Target | null => target

export function onCloud(cb: (t: Target | null) => void): () => void {
  listeners.add(cb)
  cb(target)
  return () => listeners.delete(cb)
}

function setTarget(next: Target | null): void {
  if (next?.uid === target?.uid && next?.childId === target?.childId) return
  target = next
  for (const cb of listeners) cb(target)
}

/**
 * Подключиться к облаку.
 *
 * Firebase поднимается лениво и только здесь: витрина и просмотр модели должны
 * открываться без сети и до всякого входа, как и вся остальная программа.
 *
 * Дальше пути расходятся, и это не дублирование, а два разных мира.
 *
 * В браузере страница сама держит сессию, и всё, что нужно, — дождаться
 * состояния «вошёл, оплачено, ребёнок выбран».
 *
 * Внутри приложения сессии у страницы нет: вход держит нативная часть, а веб
 * отдаётся по схеме `robolab://app/`, где вход просто не работает. Поэтому
 * меняем нативный токен на пропуск и входим им. Городить вокруг этого обычную
 * сессию нельзя: она потянет за собой синхронизацию прогресса, а прогресс
 * внутри приложения уже ведёт нативная карта — вышло бы два писателя на одну
 * запись.
 */
export function startCloud(): void {
  if (started) return
  started = true
  void connect()
}

async function connect(): Promise<void> {
  const native = await nativeWho()

  if (native) {
    if (!native.signedIn || !native.uid || !native.childId) return
    try {
      const { token } = await apiJson<{ token: string }>('token', {})
      await signInWithCustomToken(auth(), token)
      setTarget({ uid: native.uid, childId: native.childId })
    } catch {
      // Пропуск не выписался — модели просто останутся на устройстве.
      // Это заметно хуже, чем с облаком, но лучше, чем сломанная мастерская.
    }
    return
  }

  onSession((state) => {
    setTarget(
      state.kind === 'ready' ? { uid: state.user.uid, childId: state.child.id } : null,
    )
  })
  initSession()
}

// ───────────────────────────────────────────────────────────────────── пути

const docRef = (t: Target, id: string) =>
  doc(firestore(), 'users', t.uid, 'children', t.childId, 'creations', id)

const listRef = (t: Target) =>
  collection(firestore(), 'users', t.uid, 'children', t.childId, 'creations')

const fileRef = (t: Target, name: string) =>
  ref(storage(), `users/${t.uid}/children/${t.childId}/creations/${name}`)

// ──────────────────────────────────────────────────────────────────── запись

/**
 * Отправить модель в облако.
 *
 * Картинку забираем себе, а не сохраняем ссылку на Meshy: чужая раздача живёт
 * по своим правилам и однажды перестанет отвечать, а витрина у ребёнка должна
 * работать и через год. Не забралась — не беда, витрина переживёт кубик
 * вместо картинки, а модель нет.
 */
export async function pushCreation(
  made: Creation,
  stl: ArrayBuffer,
): Promise<{ thumb?: string } | null> {
  const t = target
  if (!t) return null

  await uploadBytes(fileRef(t, `${made.id}.stl`), new Uint8Array(stl), {
    contentType: 'model/stl',
  })

  let thumb: string | undefined
  if (made.thumb) {
    try {
      const src = made.thumb.startsWith('data:')
        ? await (await fetch(made.thumb)).blob()
        : await (await apiBlob(`file?url=${encodeURIComponent(made.thumb)}`)).blob()
      const shot = fileRef(t, `${made.id}.jpg`)
      await uploadBytes(shot, src, { contentType: src.type || 'image/jpeg' })
      thumb = await getDownloadURL(shot)
    } catch {
      // Картинка — украшение витрины, из-за неё терять модель нельзя.
    }
  }

  await setDoc(docRef(t, made.id), {
    title: made.title,
    source: made.source,
    prompt: made.prompt,
    at: made.at,
    edit: made.edit,
    thumb: thumb ?? null,
    updatedAt: serverTimestamp(),
  })

  return { thumb }
}

/** Правки меняются часто, сетка при этом не трогается — шлём только их. */
export async function pushEdit(id: string, edit: Edit): Promise<void> {
  const t = target
  if (!t) return
  await setDoc(docRef(t, id), { edit, updatedAt: serverTimestamp() }, { merge: true })
}

export async function removeRemote(id: string): Promise<void> {
  const t = target
  if (!t) return
  await deleteDoc(docRef(t, id)).catch(() => {})
  await deleteObject(fileRef(t, `${id}.stl`)).catch(() => {})
  await deleteObject(fileRef(t, `${id}.jpg`)).catch(() => {})
}

// ─────────────────────────────────────────────────────────────────── чтение

/** Скачать сетку, которой нет на этом устройстве. */
export async function pullModel(id: string): Promise<ArrayBuffer | null> {
  const t = target
  if (!t) return null
  try {
    return await getBytes(fileRef(t, `${id}.stl`))
  } catch {
    return null
  }
}

/**
 * Следить за списком в облаке.
 *
 * Отдаём наружу сырые описания: сливать их с местными — дело хранилища, а не
 * этого файла. Здесь только «вот что лежит в облаке прямо сейчас».
 */
export function watchCreations(cb: (list: readonly Creation[]) => void): () => void {
  const t = target
  if (!t) return () => {}

  return onSnapshot(listRef(t), (snap) => {
    const list = snap.docs.map((d) => {
      const data = d.data() as Partial<Creation> & { thumb?: string | null }
      return {
        id: d.id,
        title: data.title ?? 'Модель',
        source: data.source ?? 'text',
        prompt: data.prompt ?? '',
        thumb: data.thumb ?? undefined,
        at: data.at ?? 0,
        edit: data.edit as Edit,
      } as Creation
    })
    cb(list)
  })
}
