/**
 * Ролик урока, когда урок открыт внутри приложения на iOS.
 *
 * У страницы за стеклом WKWebView нет своей сессии Firebase, а файл ролика
 * закрыт оплатой (`storage.rules`, `films/**`). Поэтому ссылку на него
 * спрашиваем у нативной части: та вошла как родитель, читает `films/{урок}`
 * и просит у Storage ссылку своими правами (`FilmBridge.swift`).
 *
 * В браузере моста нет, и `backend/films.ts` делает то же самое сам.
 */

export interface NativeFilm {
  readonly url: string
  readonly poster?: string
  readonly seconds?: number
}

interface Handler {
  postMessage(message: unknown): Promise<unknown>
}

const bridge = (): Handler | undefined => window.webkit?.messageHandlers?.robolabFilm

export const hasNativeFilm = (): boolean => typeof bridge()?.postMessage === 'function'

export async function nativeFilm(lessonId: string, lang: string): Promise<NativeFilm | null> {
  try {
    const reply = (await bridge()!.postMessage({ method: 'film', lessonId, lang })) as { url?: string; poster?: string; seconds?: number } | null
    return reply?.url ? { url: reply.url, poster: reply.poster, seconds: reply.seconds } : null
  } catch {
    return null
  }
}
