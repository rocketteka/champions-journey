import type { User } from 'firebase/auth'
import { onUser } from './auth'
import { ensureUser, seatsLeft, watchUser, type ParentUser } from './users'
import { listChildren, watchChildren, type Child } from './children'
import { startSync, stopSync } from './sync'
import { setActiveChild } from '../curriculum/progress'

/**
 * Одно место, где сходятся вход, оплата, дети и прогресс.
 *
 * Экранам не нужно знать про Firestore. Они подписываются сюда и получают
 * состояние, у которого ровно один смысл: что показывать прямо сейчас.
 *
 * Состояние живое, а не разовое. Админ ставит `approved` руками в консоли,
 * пока родитель смотрит на «ждём подтверждения оплаты», — экран должен
 * открыться сам, без просьбы перезапустить приложение.
 */

export type SessionState =
  /** Ещё не знаем, вошёл ли. Показываем заставку, не экран входа: иначе он мигнёт. */
  | { kind: 'loading' }
  | { kind: 'signed-out' }
  /** Вошёл, но оплата не подтверждена. */
  | { kind: 'unapproved'; user: User; parent: ParentUser }
  /** Оплачено, но ни одного ребёнка ещё не завели. */
  | { kind: 'onboarding'; user: User; parent: ParentUser; seatsLeft: number }
  /** Всё готово: выбран ребёнок, прогресс синхронизируется. */
  | { kind: 'ready'; user: User; parent: ParentUser; children: Child[]; child: Child; seatsLeft: number }

/** Кого выбрали в прошлый раз: между запусками ребёнок не должен меняться. */
const PICKED = 'robolab.child.picked'

let state: SessionState = { kind: 'loading' }
const listeners = new Set<(s: SessionState) => void>()

function emit(next: SessionState): void {
  state = next
  for (const cb of listeners) cb(next)
}

export function onSession(cb: (s: SessionState) => void): () => void {
  listeners.add(cb)
  cb(state)
  return () => listeners.delete(cb)
}

export const session = (): SessionState => state

/** Выбрать ребёнка: переключает прогресс и синхронизацию на него. */
export function pickChild(uid: string, child: Child): void {
  localStorage.setItem(PICKED, child.id)
  setActiveChild(child.id)
  startSync(uid, child.id)
}

function choose(children: Child[]): Child | null {
  const remembered = localStorage.getItem(PICKED)
  return children.find((c) => c.id === remembered) ?? children[0] ?? null
}

let stopParent: (() => void) | null = null
let stopKids: (() => void) | null = null

function detach(): void {
  stopParent?.()
  stopKids?.()
  stopParent = null
  stopKids = null
  stopSync()
}

/**
 * Запустить сессию. Зовётся один раз при старте страницы.
 *
 * До первого ответа Firebase состояние — `loading`, и это важно: показать
 * экран входа раньше значит мигнуть им перед уже вошедшим родителем.
 */
export function initSession(): () => void {
  const stopAuth = onUser(async (user) => {
    detach()

    if (!user) {
      setActiveChild(null)
      emit({ kind: 'signed-out' })
      return
    }

    await ensureUser(user)

    let parent: ParentUser | null = null
    let children: Child[] = []
    let picked: string | null = null

    const settle = (): void => {
      if (!parent) return
      if (!parent.approved) {
        picked = null
        emit({ kind: 'unapproved', user, parent })
        return
      }
      const child = choose(children)
      if (!child) {
        picked = null
        emit({ kind: 'onboarding', user, parent, seatsLeft: seatsLeft(parent) })
        return
      }
      // Переключаем прогресс только когда ребёнок действительно сменился:
      // иначе каждый снимок Firestore дёргал бы перерисовку всех экранов.
      if (picked !== child.id) {
        picked = child.id
        pickChild(user.uid, child)
      }
      emit({ kind: 'ready', user, parent, children, child, seatsLeft: seatsLeft(parent) })
    }

    children = await listChildren(user.uid).catch(() => [])
    stopParent = watchUser(user.uid, (p) => { parent = p; settle() })
    stopKids = watchChildren(user.uid, (c) => { children = c; settle() })
  })

  return () => {
    stopAuth()
    detach()
  }
}
