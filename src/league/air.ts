import {
  LEAGUE, simulate,
  type Brain, type LeagueChallenge, type Measures, type Skin, challengeFor,
} from '../../shared/arena/index'
import { seconds } from '../arena/format'
import { statOf, statValue } from '../arena/stat'
import { createPlayer, type Player } from '../arena/player'
import { robotPreview } from '../arena/render/preview'
import { createArenaView, type ArenaView } from '../arena/render/view'
import { toast } from '../arena/toast'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { placeWord, points } from './time'

/**
 * Эфир: восемь лучших заездов недели подряд, снизу вверх, с голосом Бипа.
 *
 * Это не лист и не окно, а весь экран: пока идёт передача, лобби прячется.
 * Смотрят её обычно классом с одного планшета, и полкартинки, обрамлённые
 * таблицей, тут не годятся.
 *
 * От последнего места к первому — чтобы победитель был последним, а не
 * первым: иначе оставшиеся семь заездов смотреть незачем. Заезды не хранятся,
 * они пересчитываются из мозга ровно так же, как в повторе (`replay.ts`).
 */

export interface AirRow {
  readonly name: string
  readonly skin: Skin
  readonly brain: Brain
  readonly score: number
  readonly ticks: number
  readonly stars: number
  readonly finished: boolean
  readonly rank: number
  /** Имя попытки: на случайной карте от него зависит сама карта. */
  readonly who: string
  /** Меры судьи, если есть: по ним — главная мера игры рядом с очками. */
  readonly measures: Measures | null
}

export interface Air {
  stop(): void
}

/** Одна фраза о заезде: место, имя, очки и то, чем он запомнился. */
function comment(row: AirRow, challenge: LeagueChallenge): string {
  const st = statOf(challenge, row.measures)
  const all = st.total !== null && st.total > 0 && st.value >= st.total
  const tail = all && st.kind === 'stars'
    ? ', все звёзды!'
    : all && st.kind === 'tasks'
      ? ', все задания!'
      : row.finished
        ? challenge.discipline === 'mission' ? ', миссия выполнена!' : ', доехал до финиша!'
        : '!'
  return `${placeWord(row.rank)} место — ${row.name}, ${points(row.score)}${tail}`
}

export function startAir(
  host: HTMLElement,
  challenge: LeagueChallenge,
  rows: readonly AirRow[],
  onStop: () => void,
): Air {
  // Снизу вверх и не длиннее итогов: восьми заездов хватает на перемену.
  const order = [...rows].sort((a, b) => b.rank - a.rank).slice(-LEAGUE.topSize)

  host.hidden = false
  host.innerHTML = `
    <div class="lg-air-head">
      <span class="lg-air-place"></span>
      <i class="bot-dot"></i>
      <b class="lg-air-name"></b>
      <span class="lg-air-score"></span>
    </div>
    <div class="lg-stage lg-air-stage"></div>
    <div class="lg-podium" hidden></div>
    <div class="lg-air-tools">
      <button class="btn primary huge lg-air-next" type="button"></button>
      <button class="btn lg-air-stop" type="button">${Icon.stop}<span>Стоп</span></button>
    </div>`

  const head = host.querySelector<HTMLElement>('.lg-air-head')!
  const place = host.querySelector<HTMLElement>('.lg-air-place')!
  const dot = host.querySelector<HTMLElement>('.bot-dot')!
  const name = host.querySelector<HTMLElement>('.lg-air-name')!
  const score = host.querySelector<HTMLElement>('.lg-air-score')!
  const stage = host.querySelector<HTMLElement>('.lg-air-stage')!
  const podium = host.querySelector<HTMLElement>('.lg-podium')!
  const nextBtn = host.querySelector<HTMLButtonElement>('.lg-air-next')!
  const stopBtn = host.querySelector<HTMLButtonElement>('.lg-air-stop')!

  let view: ArenaView | null = null
  let player: Player | null = null
  let spinners: { destroy(): void }[] = []
  let at = -1
  let live = true
  let told = false

  function dropStage(): void {
    player?.destroy()
    player = null
    view?.destroy()
    view = null
  }

  function dropSpinners(): void {
    for (const s of spinners) s.destroy()
    spinners = []
  }

  function stop(): void {
    if (!live) return
    live = false
    dropStage()
    dropSpinners()
    host.hidden = true
    host.replaceChildren()
    onStop()
  }

  /** Пьедестал: трое сверху, средний выше остальных. Порядок в разметке — 2, 1, 3. */
  function showPodium(): void {
    dropStage()
    head.hidden = true
    stage.hidden = true
    podium.hidden = false
    podium.replaceChildren()

    const top = [...rows].sort((a, b) => a.rank - b.rank).slice(0, 3)
    for (const idx of [1, 0, 2]) {
      const row = top[idx]
      if (!row) continue
      const slot = document.createElement('div')
      slot.className = `lg-slot p${row.rank}`
      slot.innerHTML = `
        <div class="lg-slot-robot"></div>
        <div class="lg-slot-rank">${row.rank}</div>
        <b class="lg-slot-name"></b>
        <span class="lg-slot-score"></span>`
      slot.querySelector<HTMLElement>('.lg-slot-name')!.textContent = row.name
      slot.querySelector<HTMLElement>('.lg-slot-score')!.textContent = points(row.score)
      podium.append(slot)
      spinners.push(robotPreview(slot.querySelector<HTMLElement>('.lg-slot-robot')!, row.skin))
    }

    const first = top[0]
    nextBtn.innerHTML = `${Icon.check}<span>Вернуться</span>`
    stopBtn.hidden = true
    sfx('win')
    speak(first ? `Победитель недели — ${first.name}! ${points(first.score)}` : 'Эфир окончен')
  }

  function next(): void {
    if (!live) return
    at += 1
    if (at >= order.length) {
      showPodium()
      return
    }
    const row = order[at]
    if (!row) {
      showPodium()
      return
    }

    dropStage()
    const mine = challengeFor(challenge, row.who)
    let trace
    try {
      trace = simulate(mine, [row.brain])
    } catch {
      // Один непоказуемый заезд эфир не рушит: говорим один раз и едем дальше.
      if (!told) {
        told = true
        toast('Этот заезд не показать')
      }
      next()
      return
    }

    place.textContent = `Место ${row.rank}`
    dot.style.background = row.skin.body
    name.textContent = row.name
    score.textContent = `${points(row.score)} · ${seconds(row.ticks)} · ${statValue(statOf(challenge, row.measures))}`

    const v = createArenaView(stage, mine.map, [{ skin: row.skin, ghost: false }])
    view = v
    const p = createPlayer({
      trace,
      view: v,
      brains: [row.brain],
      // Показ кончился — сам переходим к следующему: эфир смотрят, а не листают.
      onEnd: () => {
        if (live) next()
      },
    })
    player = p
    speak(comment(row, challenge))
    p.play()
  }

  nextBtn.addEventListener('click', () => {
    sfx('tap')
    if (podium.hidden) next()
    else stop()
  })
  stopBtn.addEventListener('click', () => {
    sfx('tap')
    stop()
  })

  nextBtn.innerHTML = `${Icon.next}<span>Дальше</span>`
  next()

  return { stop }
}
