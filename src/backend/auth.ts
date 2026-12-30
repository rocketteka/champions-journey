import {
  GoogleAuthProvider, OAuthProvider, onAuthStateChanged,
  signInWithCustomToken, signInWithPopup, signOut as fbSignOut, type User,
} from 'firebase/auth'
import { auth } from './app'

/**
 * Вход родителя в браузере. Ребёнок не входит никогда — ему семь лет, он не
 * помнит пароль и не читает почту. Аккаунт всегда родительский, дети живут
 * профилями внутри.
 *
 * Этот файл работает только в браузере, и это не упущение. Внутри приложения
 * на iOS вход нативный (`ios/RoboLab/Core/SocialAuth.swift`): Google с 2021
 * года закрывает OAuth во встроенных вебвью и отвечает `disallowed_useragent`,
 * а подменять user-agent нельзя — это ровно то, что там проверяют, и за это же
 * прилетает от ревью App Store. Заодно на iPhone системный лист с Face ID
 * просто лучше формы в окне.
 *
 * Поэтому вебу внутри приложения не досталось ни входа, ни профилей: там он
 * играет только сам урок.
 */

export type ProviderId = 'google' | 'apple'

export async function signIn(provider: ProviderId): Promise<User> {
  const p = provider === 'google' ? new GoogleAuthProvider() : new OAuthProvider('apple.com')
  // Почта нужна, чтобы человек в админке понимал, кому он ставит оплату.
  // Apple всё равно может прислать прокси-адрес — это нормально, он рабочий.
  p.addScope('email')
  const result = await signInWithPopup(auth(), p)
  return result.user
}

export async function signOut(): Promise<void> {
  await fbSignOut(auth())
}

/** Текущий родитель. null — не вошёл. Зовётся сразу и на каждую смену. */
export function onUser(cb: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth(), cb)
}

/**
 * Разово дождаться первого ответа Firebase: вошёл или нет.
 *
 * Внутри приложения сначала входим пропуском от нативной части — иначе игры,
 * каталог и Бип видят анонима и честно пишут «здесь нужен вход», хотя родитель
 * давно вошёл на планшете.
 */
export async function currentUser(): Promise<User | null> {
  if (location.protocol === 'robolab:') return nativeUser()
  return firstUser()
}

function firstUser(): Promise<User | null> {
  return new Promise((resolve) => {
    const stop = onAuthStateChanged(auth(), (user) => {
      stop()
      resolve(user)
    })
  })
}

/** Зависший промис здесь хуже ошибки: страница молча остаётся без родителя. */
function within<T>(ms: number, work: Promise<T>, what: string): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${what}: нет ответа ${ms / 1000} с`)), ms)
    work.then(
      (v) => { clearTimeout(timer); resolve(v) },
      (e) => { clearTimeout(timer); reject(e) },
    )
  })
}

let nativeSignIn: Promise<User | null> | null = null

/**
 * Родитель, которого впустила нативная часть, — сессией в этой странице.
 *
 * Меняем его токен на пропуск (`/api/token`, тот же uid и те же правила) и
 * входим им. Пропуск выписываем один раз на страницу, а если Firebase сам
 * помнит того же родителя с прошлого раза — не выписываем вовсе.
 */
function nativeUser(): Promise<User | null> {
  return nativeSignIn ??= (async () => {
    const { nativeWho, apiJson } = await import('../make/api')
    const who = await nativeWho()
    if (!who?.signedIn || !who.uid) return null
    const remembered = auth().currentUser
    if (remembered?.uid === who.uid) return remembered
    try {
      const { token } = await within(15_000, apiJson<{ token: string }>('token', {}), 'пропуск')
      return (await within(15_000, signInWithCustomToken(auth(), token), 'вход пропуском')).user
    } catch (err) {
      console.error('Пропуск из приложения не сработал:', err)
      nativeSignIn = null
      return null
    }
  })()
}
