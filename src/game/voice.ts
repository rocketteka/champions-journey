/**
 * Сказать голосом вместо того, чтобы печатать.
 *
 * Половина детей семи-девяти лет печатает по букве в секунду, и просьба «игра
 * про кота, который прыгает по крышам» превращается в минуту работы. Голосом —
 * четыре секунды. Для страницы, где просьба и есть основное действие, это
 * разница между «работает» и «не пользуются».
 *
 * Распознавание браузерное: своего сервера речи у нас нет, а Chrome на макбуке
 * справляется. Где его нет — кнопка прячется целиком, а не гасится: погашенная
 * кнопка выглядит сломанной (CLAUDE.md, «Кто перед экраном»).
 *
 * В приложении на iPad слушает система через мост, как в мастерской моделей
 * (`MakeBridge.swift`). Здесь этого пока нет сознательно: игровая мастерская в
 * приложении ещё не открывается, а мост под неё придётся заводить свой.
 * Признак готовности — появление `robolabGame` среди обработчиков.
 */

type SpeechCtor = new () => {
  lang: string
  interimResults: boolean
  onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

const Recognition =
  (window as unknown as { SpeechRecognition?: SpeechCtor }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: SpeechCtor }).webkitSpeechRecognition

/** Есть ли кого слушать. Нет — кнопку микрофона показывать не надо. */
export const canListen = (): boolean => Boolean(Recognition)

export interface Listening {
  /** Прервать, если ребёнок передумал. */
  stop(): void
}

/**
 * Послушать одну фразу.
 *
 * `onEnd` зовётся всегда — и после удачи, и после ошибки, и после молчания.
 * Без этого кнопка микрофона остаётся пульсировать навсегда, когда ребёнок
 * нажал и отошёл: `onresult` в этом случае не приходит вовсе.
 */
export function listen(opts: {
  onText: (text: string) => void
  onFail: (why: string) => void
  onEnd: () => void
}): Listening | null {
  if (!Recognition) return null

  const rec = new Recognition()
  rec.lang = 'ru-RU'
  // Промежуточные догадки нам не нужны: показывать «иг… игра про ко…» в
  // поле, которое ребёнок читает по слогам, — только сбивать.
  rec.interimResults = false

  let heard = false

  rec.onresult = (e) => {
    heard = true
    const text = e.results[0][0].transcript.trim()
    if (text) opts.onText(text)
  }

  rec.onerror = () => {
    opts.onFail('Не расслышала.')
  }

  rec.onend = () => {
    if (!heard) opts.onFail('Ничего не услышала.')
    opts.onEnd()
  }

  try {
    rec.start()
  } catch {
    // `start()` бросает, если уже слушаем. Для ребёнка это двойное нажатие —
    // не ошибка, просто ничего не происходит.
    opts.onEnd()
    return null
  }

  return { stop: () => rec.stop() }
}
