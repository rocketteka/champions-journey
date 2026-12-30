/**
 * Разговор с моделью: попросили игру — получили файлы.
 *
 * Разговора здесь, строго говоря, больше нет. Страница кладёт просьбу в
 * очередь (`store.ts`) и ждёт, пока воркер (`functions/game-run.js`) не
 * переведёт её в `done` или `failed`. Всё, что видно ребёнку по дороге —
 * замысел, стадии, — приходит с того же документа по подписке.
 *
 * Зачем так, а не запросом, который ждёт ответ. Запрос живёт, пока жива
 * вкладка; ребёнок закрыл планшет — ответ пришёл в никуда, а деньги за него
 * списаны. Документ в очереди живёт сам по себе: воркер его обработает,
 * даже если на него никто не смотрит, а страница, открытая через час, застанет
 * готовую игру. Ради этого `waitTurn` умеет подцепиться и к просьбе, которую
 * положили в прошлый раз, — страница зовёт его, найдя в ленте недоделанную.
 *
 * Ключей здесь нет и быть не может: они у воркера. Страница не знает даже
 * адреса модели — только базу.
 */

import { askTurn, fetchGame, watchTurn } from './store'
import { type Design, type Game, GameError, type OnProgress, type Turn, type TurnKind } from './types'

export interface Made {
  readonly title: string
  readonly note: string
  readonly files: Game['files']
  readonly design: Design | null
}

/**
 * Сколько ждать воркера.
 *
 * Два обращения к модели укладываются в минуту, но модель бывает занята, и
 * воркеру дано девять. Страница ждёт меньше — три: ребёнок, сидящий перед
 * птичкой пять минут, заслуживает честного «долго нет ответа», а не
 * бесконечной полосы. Просьба при этом не отменяется: воркер доведёт её до
 * конца, и игра появится на витрине сама.
 */
const TIMEOUT_MS = 180_000

/**
 * Ожидание в словах, а не в процентах.
 *
 * Стадии приходят с сервера, а полоса ползёт сама по времени и упирается в
 * 0.92: последний кусок добавляет настоящий ответ. Числа подобраны по
 * типичному заходу: замысел на пятой секунде, код на тридцатой.
 */
function pacer(on: OnProgress | undefined, first: boolean): { tick(turn: Turn): void; stop(): void } {
  const started = Date.now()
  let last: Turn | null = null
  let design: Design | null = null

  const say = (): void => {
    if (!on || !last) return
    const sec = (Date.now() - started) / 1000
    const value = Math.min(0.92, 1 - Math.exp(-sec / 26))
    if (last.status === 'queued' || last.status === 'design') {
      on({ stage: 'think', value: Math.min(value, 0.3), text: first ? 'Придумываю игру' : 'Читаю, что ты просишь', design })
    } else {
      on({ stage: 'write', value: Math.max(value, 0.32), text: first ? 'Пишу код игры' : 'Меняю код', design })
    }
  }

  const timer = setInterval(say, 400)

  return {
    tick(turn) {
      last = turn
      if (turn.design) design = turn.design
      say()
    },
    stop() {
      clearInterval(timer)
    },
  }
}

/**
 * Дождаться, пока воркер закончит с просьбой.
 *
 * Подписка на документ, а не опрос: Firestore сам сообщит о каждой смене
 * статуса, и замысел приедет в ту же секунду, когда воркер его записал.
 */
export function waitTurn(gameId: string, turnId: string, kind: TurnKind, on?: OnProgress): Promise<Made> {
  const pace = pacer(on, kind === 'new')

  return new Promise<Made>((resolve, reject) => {
    let stop: (() => void) | null = null
    let settled = false

    const finish = (fn: () => void): void => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      pace.stop()
      stop?.()
      fn()
    }

    const timer = setTimeout(
      () => finish(() => reject(new GameError('Долго нет ответа. Игра допишется сама — загляни на витрину чуть позже.'))),
      TIMEOUT_MS,
    )

    stop = watchTurn(gameId, turnId, (turn) => {
      if (!turn) return finish(() => reject(new GameError('Эта просьба куда-то делась', false)))
      pace.tick(turn)

      if (turn.status === 'failed') {
        return finish(() => reject(new GameError(turn.error ?? 'Что-то пошло не так', turn.canRetry, turn.grown)))
      }
      if (turn.status === 'done') {
        finish(() => {
          on?.({ stage: 'show', value: 0.97, text: 'Запускаю игру', design: turn.design })
          fetchGame(gameId)
            .then((game) => resolve({ title: game.title, note: turn.note ?? 'Готово', files: game.files, design: game.design }))
            .catch(reject)
        })
      }
    })
  })
}

/** Правка того, что уже есть. Воркер видит текущие файлы и переписывает нужные. */
export async function editGame(game: Game, prompt: string, on?: OnProgress): Promise<Made> {
  const turnId = await askTurn(game.id, 'edit', prompt)
  return waitTurn(game.id, turnId, 'edit', on)
}

/**
 * Починить то, что не собралось.
 *
 * Модель иногда пишет код с опечаткой — забытая скобка, импорт того, чего нет
 * в списке зависимостей. Для платформы это рабочий случай, а не поломка:
 * ошибку показывает бандлер, мы её ловим и отдаём обратно.
 *
 * Ребёнку про это не сообщается ни слова. Он попросил игру — он получит игру;
 * то, что по дороге пришлось сходить к модели второй раз, — наша забота, а не
 * его. Показывать восьмилетке «SyntaxError: Unexpected token» нельзя ни в
 * каком виде: он решит, что сломал он.
 */
export async function fixGame(game: Game, error: string, on?: OnProgress): Promise<Made> {
  const turnId = await askTurn(game.id, 'fix', error)
  return waitTurn(game.id, turnId, 'fix', on)
}

/** Просьба ещё не готова: её положили раньше, а страницу открыли только что. */
export const pending = (turn: Turn): boolean =>
  turn.status === 'queued' || turn.status === 'design' || turn.status === 'write'
