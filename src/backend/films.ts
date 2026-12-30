import { doc, getDoc } from 'firebase/firestore'
import { getDownloadURL, ref } from 'firebase/storage'
import { firestore, storage } from './app'
import { hasNativeFilm, nativeFilm } from '../native/film-bridge'

/**
 * Ролики уроков: один источник правды — документ Firestore `films/{урок}`.
 *
 *   films/{lessonId}
 *     ru | en   { path, poster, seconds }   пути в Storage (`films/...`), длина
 *     updatedAt
 *
 * Сам файл лежит в Storage и закрыт оплатой (`storage.rules`): ссылку выдаёт
 * SDK каждому зрителю после проверки правил. Так ролик можно заменить, не
 * пересобирая ни сайт, ни приложение: загрузил файл, поправил документ —
 * `scripts/lesson-films/film/publish.mjs` делает и то, и другое.
 *
 * Внутри приложения на iOS у страницы нет сессии Firebase, и то же самое
 * делает нативный мост (`native/film-bridge.ts`).
 *
 * Нет документа — нет ролика: слайд показывает честную заглушку. Ошибки сети
 * и прав тоже сводятся к «нет ролика»: ребёнку не показывают, почему.
 */

export interface Film {
  readonly url: string
  readonly poster?: string
  readonly seconds?: number
}

interface FilmDoc {
  readonly path?: string
  readonly poster?: string
  readonly seconds?: number
}

const cache = new Map<string, Promise<Film | null>>()

/**
 * Язык ролика: английский только тому, у кого английский интерфейс — то есть
 * по языку самой страницы (`<html lang>`), а не по локали устройства: на
 * английском iPad приложение всё равно русское.
 */
export const filmLang = (): 'ru' | 'en' => ((document.documentElement.lang || 'ru').toLowerCase().startsWith('en') ? 'en' : 'ru')

async function resolve(lessonId: string, lang: string): Promise<Film | null> {
  if (hasNativeFilm()) return nativeFilm(lessonId, lang)
  const snap = await getDoc(doc(firestore(), 'films', lessonId))
  if (!snap.exists()) return null
  const data = snap.data() as Record<string, FilmDoc | undefined>
  const entry = data[lang] ?? data.ru ?? data.en
  if (!entry?.path) return null
  const url = await getDownloadURL(ref(storage(), entry.path))
  const poster = entry.poster ? await getDownloadURL(ref(storage(), entry.poster)).catch(() => undefined) : undefined
  return { url, poster, seconds: entry.seconds }
}

/** Ролик урока на языке интерфейса, или `null`, если его (пока) нет. */
export function filmFor(lessonId: string, lang = filmLang()): Promise<Film | null> {
  const key = `${lessonId}:${lang}`
  if (!cache.has(key)) cache.set(key, resolve(lessonId, lang).catch(() => null))
  return cache.get(key)!
}
