/**
 * Игры ребёнка — в Firestore.
 *
 * Раньше они лежали в localStorage, и это было честное решение для первой
 * версии: игра — десяток килобайт текста, и облако ей было ни к чему. Причина
 * переезда не в размере, а в очереди: просьба ребёнка теперь обрабатывается
 * на сервере (`functions/game-run.js`), и результат должен лежать там, куда
 * сервер умеет писать. Заодно и планшет с ноутбуком видят одно и то же, и
 * игра, начатая дома, дописывается, пока ребёнок едет в школу.
 *
 * Здесь только чтение и записи, которые разрешены клиенту правилами
 * (`firestore.rules`): завести игру, положить просьбу, поправить файлы руками,
 * переименовать, удалить. Всё, что ведёт воркер — статус, замысел, версия, —
 * отсюда не пишется и не может быть записано.
 *
 * Кэш Firestore включён (`backend/app.ts`, persistent), поэтому витрина
 * открывается и без сети, а правка, сделанная в поезде, уедет, когда сеть
 * вернётся.
 */

import {
  collection, deleteDoc, doc, getDoc, increment, limit, onSnapshot, orderBy, query, serverTimestamp,
  updateDoc, where, writeBatch, type DocumentData, type QueryDocumentSnapshot,
} from 'firebase/firestore'
import { firestore } from '../backend/app'
import { DEFAULT_CHAMPION } from '../curriculum/avatars'
import type { Game, GameFiles, Source, Turn, TurnKind } from './types'
import { GameError } from './types'

const gamesRef = () => collection(firestore(), 'games')
const gameRef = (id: string) => doc(firestore(), 'games', id)
const turnsRef = (id: string) => collection(firestore(), 'games', id, 'turns')

/**
 * Кто сделал игру — так, как это увидят чужие дети в каталоге.
 *
 * Имя берётся из профиля ребёнка, но не целиком: первое слово и не длиннее
 * `AUTHOR_NAME_MAX`. В каталоге нужно «Айгерим», а не то, что родитель
 * вписал в поле имени полностью. То же ограничение стоит в правилах — там
 * оно и работает, здесь оно только избавляет от отказа.
 */
export const AUTHOR_NAME_MAX = 24

export interface Author {
  readonly name: string
  readonly champion: string
}

export function author(name: string, champion: string): Author {
  const first = name.trim().split(/\s+/)[0] ?? ''
  return { name: first.slice(0, AUTHOR_NAME_MAX) || 'Чемпион', champion: champion || DEFAULT_CHAMPION }
}

/**
 * Документ в объект. Поля, которых у старых документов может не быть, получают
 * значения по умолчанию здесь, а не на каждом экране: экран должен уметь
 * рисовать любую игру из базы, а не только сегодняшнюю.
 */
function toGame(snap: QueryDocumentSnapshot<DocumentData> | DocumentData, id: string): Game {
  const d = 'data' in snap && typeof snap.data === 'function' ? snap.data() : snap
  return {
    id,
    ownerUid: d.ownerUid,
    childId: d.childId ?? null,
    title: d.title ?? 'Моя игра',
    prompt: d.prompt ?? '',
    source: d.source ?? 'text',
    status: d.status ?? 'ready',
    files: d.files ?? {},
    design: d.design ?? null,
    version: d.version ?? 0,
    visibility: d.visibility ?? 'private',
    authorName: d.authorName ?? '',
    authorChampion: d.authorChampion ?? DEFAULT_CHAMPION,
    blocked: d.blocked === true,
    shape: d.shape ?? 'solo',
    playedCount: d.playedCount ?? 0,
    remixOf: d.remixOf ?? null,
    remixCount: d.remixCount ?? 0,
    createdAt: d.createdAt,
    updatedAt: d.updatedAt,
  }
}

/**
 * Фразы, написанные до того, как взрослого убрали из мастерской.
 *
 * Воркер больше не пишет «покажи это взрослому», но неудачи, случившиеся
 * раньше, лежат в базе с этим хвостом и всплывают каждый раз, когда ребёнок
 * листает ленту вверх. Переписывать документы ради одной фразы дороже, чем
 * срезать её здесь, — а здесь и так живёт вся совместимость со старыми
 * документами.
 *
 * Срезается только хвост после тире: перед ним стоит настоящая причина
 * («у мастерской кончились монетки»), и её ребёнку прочитать полезно.
 */
const OLD_ADULT = /\s*[—-]\s*(покажи|скажи) это взрослому\.?\s*$/i

const noAdult = (text: string | null): string | null =>
  text === null ? null : text.replace(OLD_ADULT, '.')

function toTurn(snap: QueryDocumentSnapshot<DocumentData>): Turn {
  const d = snap.data()
  return {
    id: snap.id,
    kind: d.kind ?? 'edit',
    prompt: d.prompt ?? '',
    status: d.status ?? 'done',
    note: noAdult(d.note ?? null),
    error: noAdult(d.error ?? null),
    // Старые просьбы этих полей не знают: у них повтор разрешён, как и был.
    canRetry: d.canRetry !== false,
    grown: d.grown ?? null,
    design: d.design ?? null,
    at: d.at,
  }
}

// ─── чтение ──────────────────────────────────────────────────────────────────

/**
 * Витрина: свои игры, свежие сверху.
 *
 * Подписка, а не разовое чтение: игра, которая дописывается на сервере,
 * должна сменить «пишется» на «готово» у ребёнка на глазах, без обновления
 * страницы. Индекс под этот запрос — в `firestore.indexes.json`.
 */
export function watchGames(uid: string, cb: (games: Game[]) => void): () => void {
  const q = query(gamesRef(), where('ownerUid', '==', uid), orderBy('updatedAt', 'desc'))
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => toGame(d, d.id))),
    (err) => {
      console.error('витрина не читается:', err)
      cb([])
    },
  )
}

/**
 * Каталог: чужие игры, которые дети выложили сами.
 *
 * Два порядка, и оба — подписка, а не разовое чтение: ребёнок, открывший
 * каталог и ушедший играть, вернувшись должен увидеть свежее, а не то, что
 * было полчаса назад. Индексы под оба запроса — в `firestore.indexes.json`.
 *
 * `new` — свежие сверху: так каталог живёт и так видно, что здесь кто-то
 * есть прямо сейчас. `top` — по числу открытий: это и есть «во что играют».
 * Третьего порядка нет намеренно — выбор из двух ребёнок делает не думая.
 *
 * Потолок в сотню — не про экономию, а про экран: дальше сотни карточек
 * ребёнок не листает, а запрос без потолка однажды выкачает всю школу.
 */
export type CatalogSort = 'new' | 'top'

export const CATALOG_LIMIT = 100

export function watchCatalog(sort: CatalogSort, cb: (games: Game[] | null) => void): () => void {
  const by = sort === 'top' ? orderBy('playedCount', 'desc') : orderBy('updatedAt', 'desc')
  const q = query(gamesRef(), where('visibility', '==', 'public'), by, limit(CATALOG_LIMIT))
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map((d) => toGame(d, d.id))),
    (err) => {
      /*
       * `null`, а не пустой список, и это не педантизм.
       *
       * Пустой список экран показывает как «здесь пока пусто, будь первым» —
       * приглашение. Ровно это ребёнок и видел, когда запрос падал на
       * невыкаченном индексе: каталог полон, а ему сказано, что он пуст и что
       * первым быть ему. Отличить «никто ничего не выложил» от «я не смог
       * прочитать» может только это место.
       */
      console.error('каталог не читается:', err)
      cb(null)
    },
  )
}

/** Одна игра, живьём. null — удалили или нет доступа. */
export function watchGame(id: string, cb: (game: Game | null) => void): () => void {
  return onSnapshot(
    gameRef(id),
    (snap) => cb(snap.exists() ? toGame(snap, snap.id) : null),
    (err) => {
      console.error('игра не читается:', err)
      cb(null)
    },
  )
}

/** Лента просьб, по порядку. */
export function watchTurns(id: string, cb: (turns: Turn[]) => void): () => void {
  const q = query(turnsRef(id), orderBy('at', 'asc'))
  return onSnapshot(
    q,
    (snap) => cb(snap.docs.map(toTurn)),
    (err) => {
      console.error('лента не читается:', err)
      cb([])
    },
  )
}

/** Одна просьба, живьём: по ней страница ждёт ответа воркера. */
export function watchTurn(gameId: string, turnId: string, cb: (turn: Turn | null) => void): () => void {
  return onSnapshot(
    doc(turnsRef(gameId), turnId),
    (snap) => cb(snap.exists() ? toTurn(snap as QueryDocumentSnapshot<DocumentData>) : null),
    (err) => {
      console.error('просьба не читается:', err)
      cb(null)
    },
  )
}

/** Разово: игра целиком, свежая с сервера. */
export async function fetchGame(id: string): Promise<Game> {
  const snap = await getDoc(gameRef(id))
  if (!snap.exists()) throw new GameError('Эта игра куда-то делась', false)
  return toGame(snap, snap.id)
}

// ─── записи ──────────────────────────────────────────────────────────────────

/**
 * Завести игру и первую просьбу одним батчем.
 *
 * Именно батчем: игра без просьбы — это документ, который никто никогда не
 * обработает, а просьба без игры — документ, который правила не пропустят.
 * Либо оба, либо ничего.
 *
 * Название пока пустое: его придумает дизайнер через несколько секунд, и
 * заголовок на странице обновится сам по подписке.
 */
export async function createGame(o: {
  uid: string
  childId: string | null
  author: Author
  prompt: string
  source: Source
}): Promise<{ gameId: string; turnId: string }> {
  const game = doc(gamesRef())
  const turn = doc(turnsRef(game.id))
  const batch = writeBatch(firestore())

  batch.set(game, {
    ownerUid: o.uid,
    childId: o.childId,
    title: '',
    prompt: o.prompt,
    source: o.source,
    status: 'queued',
    files: {},
    design: null,
    version: 0,
    visibility: 'private',
    authorName: o.author.name,
    authorChampion: o.author.champion,
    blocked: false,
    shape: 'solo',
    playedCount: 0,
    remixOf: null,
    remixCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  batch.set(turn, {
    kind: 'new',
    prompt: o.prompt,
    status: 'queued',
    note: null,
    error: null,
    design: null,
    at: serverTimestamp(),
  })

  await batch.commit().catch(rethrow)
  return { gameId: game.id, turnId: turn.id }
}

/** Положить просьбу в очередь. Возвращает её id — по нему ждут ответа. */
export async function askTurn(gameId: string, kind: Exclude<TurnKind, 'hand'>, prompt: string): Promise<string> {
  const turn = doc(turnsRef(gameId))
  await writeBatch(firestore())
    .set(turn, { kind, prompt, status: 'queued', note: null, error: null, design: null, at: serverTimestamp() })
    .commit()
    .catch(rethrow)
  return turn.id
}

/**
 * Ребёнок поправил код руками.
 *
 * Модель не нужна, но лента должна это показать — поэтому файлы и просьба
 * вида `hand` пишутся вместе, и просьба рождается сразу готовой.
 */
export async function saveFiles(gameId: string, files: GameFiles, path: string): Promise<void> {
  const turn = doc(turnsRef(gameId))
  await writeBatch(firestore())
    .update(gameRef(gameId), { files, updatedAt: serverTimestamp() })
    .set(turn, {
      kind: 'hand',
      prompt: `(правка руками: ${path})`,
      status: 'done',
      note: 'Ты поправил код сам',
      error: null,
      design: null,
      at: serverTimestamp(),
    })
    .commit()
    .catch(rethrow)
}

export async function rename(gameId: string, title: string): Promise<void> {
  await updateDoc(gameRef(gameId), { title, updatedAt: serverTimestamp() }).catch(rethrow)
}

/**
 * Открыть игру по ссылке, выложить в каталог или убрать обратно.
 *
 * Отдельного идентификатора для ссылки нет: автоматический id Firestore —
 * двадцать случайных символов, подобрать его нельзя. Весь доступ — в этом
 * поле, и «Убрать» — это одна запись сюда.
 *
 * Автора пишем на каждой публикации, а не только при создании: игры,
 * сделанные до каталога, автора не знают, а карточка без имени в каталоге
 * выглядит ничьей. Обновляем и имя: ребёнок мог сменить героя, и в каталоге
 * должен стоять тот, что у него сейчас.
 */
export async function setVisibility(
  gameId: string,
  visibility: 'private' | 'link' | 'public',
  by?: Author,
): Promise<void> {
  const patch: Record<string, unknown> = { visibility, updatedAt: serverTimestamp() }
  if (by) {
    patch.authorName = by.name
    patch.authorChampion = by.champion
  }
  await updateDoc(gameRef(gameId), patch).catch(rethrow)
}

/** Выложить в каталог. */
export const publish = (gameId: string, by: Author): Promise<void> => setVisibility(gameId, 'public', by)

/**
 * Убрать из каталога.
 *
 * Обратно в `private`, а не в `link`: «Убрать» ребёнок читает как «пусть
 * никто не видит», и оставить при этом работающую ссылку значит обмануть
 * его. Позовёт друга ещё раз — ссылка откроется снова сама (`invite`).
 */
export const unpublish = (gameId: string): Promise<void> => setVisibility(gameId, 'private')

/**
 * Друг открыл игру по ссылке: плюс один. Единственное, что чужой может
 * записать в чужую игру, и правила пускают только это поле.
 */
export async function countPlay(gameId: string): Promise<void> {
  await updateDoc(gameRef(gameId), { playedCount: increment(1) }).catch(() => {
    // Счётчик — не повод не пустить в игру.
  })
}

/**
 * Игру взяли себе из каталога: плюс один автору.
 *
 * Второе и последнее, что чужой может записать в чужую игру. Тому, кто её
 * выложил, это единственная обратная связь: «в мою играли столько раз, и
 * столько раз забрали себе».
 */
export async function countRemix(gameId: string): Promise<void> {
  await updateDoc(gameRef(gameId), { remixCount: increment(1) }).catch(() => {
    // Счётчик — не повод не отдать копию.
  })
}

/** Удалить игру. Её просьбы приберёт триггер `onGameDeleted`. */
export async function remove(gameId: string): Promise<void> {
  await deleteDoc(gameRef(gameId)).catch(rethrow)
}

/**
 * Взять чужую игру себе как есть.
 *
 * Копия и ничего больше: файлы уже написаны, менять их никто не просил, и
 * звать за этим модель незачем. Поэтому игра рождается сразу `ready` — у неё
 * нет ни одной просьбы, и воркер её никогда не увидит. Дальше ребёнок правит
 * её обычной строкой на рабочем столе, как свою: она и есть его.
 *
 * `shape` копируется вместе с файлами: если в чужой игре есть комната, то она
 * есть и в копии, и предлагать «сделаю на двоих» бессмысленно — уже сделано.
 * Правила это проверяют по игре-источнику, а не верят клиенту.
 *
 * Плюс один к `remixCount` источника — вторым батчем и без `await` на
 * провал: счётчик у чужой игры не повод не отдать ребёнку копию.
 */
export async function forkGame(o: {
  uid: string
  childId: string | null
  author: Author
  from: Game
}): Promise<string> {
  const game = doc(gamesRef())
  await writeBatch(firestore())
    .set(game, {
      ownerUid: o.uid,
      childId: o.childId,
      title: o.from.title,
      prompt: o.from.prompt,
      source: 'remix',
      status: 'ready',
      files: o.from.files,
      design: o.from.design,
      version: 0,
      visibility: 'private',
      authorName: o.author.name,
      authorChampion: o.author.champion,
      blocked: false,
      shape: o.from.shape,
      playedCount: 0,
      remixOf: o.from.id,
      remixCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    })
    .commit()
    .catch(rethrow)

  void countRemix(o.from.id)
  return game.id
}

/**
 * Ремикс чужой игры: копия файлов к себе плюс просьба, что поменять.
 *
 * Отличие от копии одно, и оно в цене: здесь есть просьба, а значит есть
 * обращение к модели. Поэтому в каталоге это отдельная кнопка со своим
 * полем, а не то, что случается само при нажатии «Хочу такую же».
 *
 * `shape` тут `solo`, а не как у источника: строитель перепишет столько,
 * сколько нужно, и форму по итогу проставит воркер по маркерам в коде.
 */
export async function remixGame(o: {
  uid: string
  childId: string | null
  author: Author
  from: Game
  prompt: string
}): Promise<{ gameId: string; turnId: string }> {
  const game = doc(gamesRef())
  const turn = doc(turnsRef(game.id))
  const batch = writeBatch(firestore())

  batch.set(game, {
    ownerUid: o.uid,
    childId: o.childId,
    title: o.from.title,
    prompt: o.prompt,
    source: 'remix',
    status: 'queued',
    files: o.from.files,
    design: o.from.design,
    version: 0,
    visibility: 'private',
    authorName: o.author.name,
    authorChampion: o.author.champion,
    blocked: false,
    shape: 'solo',
    playedCount: 0,
    remixOf: o.from.id,
    remixCount: 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  })
  batch.set(turn, {
    kind: 'remix',
    prompt: o.prompt,
    status: 'queued',
    note: null,
    error: null,
    design: null,
    at: serverTimestamp(),
  })

  await batch.commit().catch(rethrow)
  void countRemix(o.from.id)
  return { gameId: game.id, turnId: turn.id }
}

/**
 * Ошибка Firestore — в фразу для ребёнка.
 *
 * `permission-denied` раньше переводился как «нужно войти в аккаунт
 * родителя», и это оказалось вредно вдвойне. Во-первых, это отправка ребёнка
 * к взрослому, которой здесь быть не должно (CLAUDE.md, «кто перед экраном»).
 * Во-вторых, это чаще всего неправда: вошедший ребёнок получает тот же
 * `permission-denied`, когда правила базы не пускают запись — например,
 * когда на сервер ещё не выкачена новая версия правил. Ребёнок при этом
 * читает «войди в аккаунт», хотя он в нём уже сидит, и идти ему некуда.
 *
 * Поэтому теперь одна честная фраза про то, что не сохранилось, а настоящая
 * причина уходит в лог: чинить её всё равно нам.
 */
function rethrow(err: unknown): never {
  const code = (err as { code?: string })?.code ?? ''
  if (code === 'permission-denied') {
    console.warn('firestore отказал в записи:', err)
    throw new GameError('Сейчас не сохраняется. Это не из-за тебя — я скоро починюсь.', false)
  }
  if (code === 'unavailable') throw new GameError('Нет связи. Проверь интернет и попробуй ещё раз.')
  throw new GameError('Не получилось сохранить. Попробуй ещё раз.')
}
