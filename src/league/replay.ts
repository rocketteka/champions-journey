import {
  challengeFor, simulate, speakBrain,
  type Brain, type LeagueChallenge, type Skin, type Trace,
} from '../../shared/arena/index'
import { statIcon, statOf, statValue } from '../arena/stat'
import { brainList } from '../arena/peek'
import { seconds } from '../arena/format'
import { createPlayer, type Player } from '../arena/player'
import { createArenaView, type ArenaView } from '../arena/render/view'
import { openSheet } from '../arena/sheet'
import { toast } from '../arena/toast'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { points } from './time'

/**
 * Чужой заезд листом снизу.
 *
 * Записи заезда в базе нет и не будет: там лежит мозг — двести байт. Показ
 * пересчитывается на месте тем же `simulate`, что крутится на арене, и это
 * не экономия, а свойство ядра: оно детерминированное, и один и тот же мозг
 * на одной и той же карте даёт тот же самый заезд у судьи в облаке и у
 * ребёнка на планшете. Хранить кадры значило бы хранить то, что и так
 * выводится за миллисекунды.
 *
 * Мозг победителя открывается только после итогов недели: пока приём идёт,
 * это списывание, а после — самая быстрая учёба, какая у нас есть.
 */

export interface ReplayRow {
  readonly name: string
  readonly skin: Skin
  readonly brain: Brain
  /** Очки от судьи. Нет — покажем прочерк: считать их сами мы не вправе. */
  readonly score: number | null
  /** Имя попытки: на случайной карте от него зависит сама карта. */
  readonly who: string
}

// Контекст WebGL один на страницу: два вида одновременно съедают память и
// на планшете гасят первый же. Поэтому старый разбирается до нового.
let view: ArenaView | null = null
let player: Player | null = null

function drop(): void {
  player?.destroy()
  player = null
  view?.destroy()
  view = null
}

const rulesList = brainList

/**
 * Открыть повтор. Ядро умеет бросить (неизвестная дисциплина, карта из
 * будущей версии) — тогда честно говорим «не показать» и не открываем
 * пустой лист: сломанная сцена пугает сильнее, чем её отсутствие.
 */
export function openReplay(league: LeagueChallenge, row: ReplayRow): void {
  const challenge = challengeFor(league, row.who)
  let trace: Trace
  try {
    trace = simulate(challenge, [row.brain])
  } catch {
    sfx('nope')
    toast('Этот заезд не показать')
    speak('Этот заезд не показать')
    return
  }

  const measures = trace.outcome.measures[0]
  const ticks = measures?.ticks ?? trace.ticks
  const st = statOf(challenge, measures ?? null)
  const opened = challenge.status === 'done'
  const scoreText = row.score === null ? '—' : String(row.score)

  drop()
  openSheet({
    title: row.name,
    speech: `${row.name}: ${row.score === null ? 'заезд' : points(row.score)}, ${seconds(ticks)}`,
    build(body) {
      const stage = document.createElement('div')
      stage.className = 'lg-stage'

      const line = document.createElement('div')
      line.className = 'lg-scoreline'
      line.innerHTML = `
        <span class="lg-cell name"><i class="bot-dot"></i><b></b></span>
        <span class="lg-cell">${Icon.spark}<b>${scoreText}</b></span>
        <span class="lg-cell">${Icon.clock}<b>${seconds(ticks)}</b></span>
        <span class="lg-cell ${st.kind}">${statIcon(st.kind)}<b>${statValue(st)}</b></span>`
      line.querySelector<HTMLElement>('.bot-dot')!.style.background = row.skin.body
      line.querySelector<HTMLElement>('.lg-cell.name b')!.textContent = row.name

      const bar = document.createElement('div')
      bar.className = 'lg-playbar'
      const again = document.createElement('button')
      again.type = 'button'
      again.className = 'icon-btn'
      again.title = 'Сначала'
      again.setAttribute('aria-label', 'Сначала')
      again.innerHTML = Icon.replay
      const play = document.createElement('button')
      play.type = 'button'
      play.className = 'icon-btn big'
      const speed = document.createElement('button')
      speed.type = 'button'
      speed.className = 'icon-btn lg-speed'
      speed.title = 'Скорость показа'
      speed.setAttribute('aria-label', 'Скорость показа')
      bar.append(again, play, speed)

      let rate: 1 | 2 = 1
      const paint = (): void => {
        const on = player?.playing ?? false
        play.innerHTML = on ? Icon.pause : Icon.play
        play.title = on ? 'Пауза' : 'Смотреть'
        play.setAttribute('aria-label', play.title)
        speed.textContent = `×${rate}`
        speed.classList.toggle('on', rate === 2)
      }

      const brainBox = document.createElement('div')
      if (opened) {
        const head = document.createElement('h3')
        head.className = 'lg-sub'
        head.textContent = 'Мозг открыт'
        const say = document.createElement('button')
        say.type = 'button'
        say.className = 'btn'
        say.innerHTML = `${Icon.speaker}<span>Прочитать вслух</span>`
        say.addEventListener('click', () => speak(speakBrain(row.brain), { force: true }))
        brainBox.append(head, rulesList(row.brain), say)
      } else {
        brainBox.className = 'lg-note'
        brainBox.innerHTML = `${Icon.lock}<p>Мозги откроются, когда судья подведёт итоги</p>`
      }

      body.append(stage, line, bar, brainBox)

      const v = createArenaView(stage, challenge.map, [{ skin: row.skin, ghost: false }])
      view = v
      const p = createPlayer({ trace, view: v, brains: [row.brain], onEnd: paint })
      player = p

      again.addEventListener('click', () => {
        sfx('tap')
        p.seek(0)
        p.play()
        paint()
      })
      play.addEventListener('click', () => {
        sfx('tap')
        p.toggle()
        paint()
      })
      speed.addEventListener('click', () => {
        sfx('tap')
        rate = rate === 1 ? 2 : 1
        p.setSpeed(rate)
        paint()
      })

      // Показ начинается сам: ребёнок нажал на строку таблицы, чтобы
      // посмотреть заезд, а не чтобы найти вторую кнопку «смотреть».
      p.play()
      paint()
    },
    onClose: drop,
  })
}
