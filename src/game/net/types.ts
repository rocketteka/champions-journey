/**
 * Что общего у всех частей мультиплеера.
 *
 * Слоёв три, и они не знают друг о друге по именам: страница держит
 * соединение (`engine.ts`), провод носит пакеты (`fake.ts`, `rtc.ts`),
 * присутствие говорит, кто в комнате и у кого сколько очков (`rooms.ts`
 * или память стенда). Игра в песочнице видит только объект `room`
 * (`../room-shell.js`) — и ничего из перечисленного здесь.
 *
 * Разделение по частоте, как решено в docs/MULTIPLAYER.md: всё редкое и
 * важное — через присутствие (база), всё частое и одноразовое — через провод
 * (напрямую между браузерами или через память стенда).
 */

/** Форма совместной игры. `solo` — игра сделана до мультиплеера и `room` не зовёт. */
export type Shape = 'solo' | 'score' | 'turns' | 'world'

/** Кто играет. Ровно то, что видит модель в `room.me` и `room.others`. */
export interface PlayerInfo {
  /** `uid + '_' + childId` в настоящих комнатах; в стенде — любой. */
  readonly id: string
  readonly name: string
  /** id героя из curriculum/avatars.ts */
  readonly champion: string
}

/**
 * Пакет между игроками.
 *
 * Только состояние, никаких событий с историей: потерянный пакет с позицией
 * не нужен, за ним через семьдесят миллисекунд придёт следующий. Единственные
 * события — передача хода и старт, и они идут надёжным каналом.
 */
export type Msg =
  /** Моё состояние: то, что игра положила в `room.send`. */
  | { readonly k: 'state'; readonly s: Record<string, unknown> }
  /** Снимок мира от ведущего. */
  | { readonly k: 'world'; readonly w: Record<string, unknown> }
  /** Чей ход. Шлёт только ведущий. */
  | { readonly k: 'turn'; readonly holder: string }
  /** Я закончил ход. Шлёт тот, чей ход. */
  | { readonly k: 'turnEnd' }
  /** Чужое состояние, пересланное ведущим: гость видит других гостей через него. */
  | { readonly k: 'relay'; readonly from: string; readonly s: Record<string, unknown> }

/**
 * Провод: пакеты между мной и остальными.
 *
 * `sure` — надёжно и по порядку (ход, старт), иначе — как UDP: потерянное не
 * повторяется, задержанное не ждут. Кто конкретно по ту сторону, провод
 * знает сам: у ведущего это все гости, у гостя — только ведущий.
 */
export interface Wire {
  send(to: string, msg: Msg, sure: boolean): void
  onMessage(cb: (from: string, msg: Msg) => void): () => void
  /** С кем провод открыт прямо сейчас. Меняется при соединении и разрыве. */
  onLinked(cb: (ids: readonly string[]) => void): () => void
  close(): void
}

/**
 * Присутствие: кто в комнате и у кого сколько очков.
 *
 * Медленный слой. В настоящей комнате это подколлекция игроков в Firestore,
 * в стенде — память. Гонка за очками живёт целиком здесь и провода не
 * требует: поэтому она работает у всех игр, даже когда напрямую соединиться
 * не вышло.
 */
export interface Presence {
  readonly me: PlayerInfo
  /** Все, кроме меня. Зовётся сразу и на каждое изменение. */
  onPeers(cb: (peers: readonly PlayerInfo[]) => void): () => void
  postScore(score: number): void
  onScore(cb: (id: string, score: number) => void): () => void
  close(): void
}

// ─── мост: страница ↔ песочница ──────────────────────────────────────────────

/** Что страница шлёт обвязке внутри песочницы. */
export type ShellIn =
  | {
      readonly type: 'hello'
      readonly me: PlayerInfo
      readonly isHost: boolean
      readonly shape: Shape
      readonly peers: readonly PlayerInfo[]
      readonly started: boolean
    }
  | { readonly type: 'join'; readonly peer: PlayerInfo }
  | { readonly type: 'leave'; readonly id: string }
  | { readonly type: 'start' }
  | { readonly type: 'state'; readonly from: string; readonly s: Record<string, unknown> }
  | { readonly type: 'world'; readonly w: Record<string, unknown> }
  | { readonly type: 'turn'; readonly holder: string | null }
  | { readonly type: 'score'; readonly id: string; readonly score: number }

/** Что обвязка шлёт странице. */
export type ShellOut =
  | { readonly type: 'ready' }
  | { readonly type: 'send'; readonly s: unknown }
  | { readonly type: 'world'; readonly w: unknown }
  | { readonly type: 'turnEnd' }
  | { readonly type: 'score'; readonly score: unknown }

/** Метка, по которой наши сообщения отличаются от сообщений самого бандлера. */
export const CJ = 'cj-room'

/** Пределы моста. Числа из docs/MULTIPLAYER.md, «Мост в песочницу». */
export const LIMITS = {
  /** Отправок состояния в секунду с айфрейма. Лишнее молча выбрасывается. */
  sendsPerSecond: 20,
  /** Байт JSON на состояние одного игрока. */
  stateBytes: 600,
  /** Байт JSON на снимок мира. */
  worldBytes: 4000,
  /** Очки — раз в секунду: это запись в базу. */
  scoresPerSecond: 1,
} as const
