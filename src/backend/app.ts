import { initializeApp, type FirebaseApp } from 'firebase/app'
import {
  initializeFirestore, memoryLocalCache, persistentLocalCache, persistentMultipleTabManager,
  type Firestore,
} from 'firebase/firestore'
import { getAuth, inMemoryPersistence, initializeAuth, type Auth } from 'firebase/auth'
import { getStorage, type FirebaseStorage } from 'firebase/storage'
import { FIREBASE_CONFIG } from './config'

/**
 * Firebase поднимается лениво: карта пути и урок должны открываться и без сети,
 * и до всякого входа. Пока ребёнок не дошёл до экрана входа, SDK не грузится.
 *
 * Кэш — persistent, и это здесь не оптимизация, а требование: планшет в классе
 * теряет wi-fi посреди урока, и сборка не должна на этом останавливаться.
 * Firestore в офлайне отдаёт из кэша и досылает записи, когда сеть вернётся.
 */

let app: FirebaseApp | null = null
let db: Firestore | null = null

export function firebaseApp(): FirebaseApp {
  if (!app) app = initializeApp(FIREBASE_CONFIG)
  return app
}

export function firestore(): Firestore {
  if (!db) {
    // Внутри приложения на iPad (схема `robolab://`) постоянный кэш с
    // менеджером вкладок не поднимается: первый же `getDoc` висел вечно, и
    // «код от друга», мои игры и каталог крутили заставку без конца. Там кэш в
    // памяти и длинные опросы вместо WebChannel-потока; офлайн-урок это не
    // трогает — прогресс в приложении держит нативная часть.
    db = initializeFirestore(firebaseApp(), location.protocol === 'robolab:'
      ? { localCache: memoryLocalCache(), experimentalForceLongPolling: true }
      : { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) })
  }
  return db
}

let authed: Auth | null = null

export function auth(): Auth {
  if (!authed) {
    // В приложении (`robolab://`) `getAuth` поднимает IndexedDB-хранилище и
    // обработчик всплывающих окон, и на iPhone первый `onAuthStateChanged`
    // так и не приходил: страница игр оставалась без родителя — пустая
    // витрина и мёртвая «Сделать игру». Помнить сессию там незачем: вход
    // держит нативная часть, пропуск выписывается заново на каждую страницу.
    authed = location.protocol === 'robolab:'
      ? initializeAuth(firebaseApp(), { persistence: inMemoryPersistence })
      : getAuth(firebaseApp())
  }
  return authed
}
export const storage = (): FirebaseStorage => getStorage(firebaseApp())
