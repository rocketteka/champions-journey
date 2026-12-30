import type { ArenaEvent, Debrief, Rule } from '../../shared/arena/index'
import { Icon } from '../ui/icons'
import { bipArt } from '../ui/mascot'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { atSecond, seconds } from './format'
import { statIcon, statSpeech, statValue } from './stat'

/**
 * Разбор после заезда — карточка Бипа поверх мозга.
 *
 * Считается ядром из той же трассы, без модели и без сервера: сколько раз
 * сработало каждое правило, где всё решилось, одна подсказка из таблицы.
 * Здесь это только раскладывается по карточке и произносится вслух.
 *
 * Карточка ложится на мозг, а не на сцену: сцена показывает, что было, а
 * карточка говорит, что менять, — и кнопка «добавить правило» вставляет
 * правило в тот самый список, который под ней.
 */

export interface DebriefActions {
  onAddRule(rule: Rule): void
  onReplay(): void
  onEdit(): void
  /** Открыть Бипа. Нет — кнопки «Спросить Бипа» на разборе не будет. */
  onAsk?: () => void
}

/** Решающий момент словами: «на 12-й секунде въехал в шипы». В миссии финиш — это дом. */
function keyMoment(e: ArenaEvent | null, mission: boolean): string | null {
  if (!e) return null
  const when = atSecond(e.tick)
  switch (e.kind) {
    case 'crash':
      return `${when} въехал в шипы`
    case 'bump':
      return `${when} упёрся в стену`
    case 'star':
      return `${when} взял звезду`
    case 'finish':
      return mission ? `${when} вернулся домой` : `${when} пересёк финиш`
    case 'stop':
      return `${when} остановился`
    case 'timeout':
      return 'Время вышло, а финиш так и не показался'
    case 'stall':
      return `${when} застрял и дальше не поехал`
    case 'off':
      return `${when} съехал с линии`
    case 'park':
      return `${when} отстоял парковку`
    case 'grab':
      return `${when} схватил кубик`
    case 'drop':
      return `${when} положил кубик мимо площадки`
    case 'deliver':
      return `${when} доставил кубик`
  }
}

function neverText(never: readonly number[]): string | null {
  if (never.length === 0) return null
  const nums = never.map((i) => i + 1)
  if (nums.length === 1) return `Правило ${nums[0]} не пригодилось`
  return `Правила ${nums.join(', ')} не пригодились`
}

function stat(icon: string, value: string, label: string, cls = ''): HTMLElement {
  const el = document.createElement('div')
  el.className = `debrief-stat ${cls}`
  el.innerHTML = `${icon}<b></b><i></i>`
  el.querySelector('b')!.textContent = value
  el.querySelector('i')!.textContent = label
  return el
}

export function showDebrief(host: HTMLElement, d: Debrief, actions: DebriefActions): void {
  const mission = d.discipline === 'mission'
  const title = d.finished
    ? mission ? 'Миссия выполнена!' : d.crashes === 0 ? 'Финиш!' : 'Доехал!'
    : mission ? 'Миссия не закончена' : 'Не доехал'
  const moment = keyMoment(d.keyEvent, mission)
  const never = neverText(d.never)

  const speech = [
    d.finished ? `${mission ? 'Миссия выполнена' : 'Финиш'} за ${seconds(d.ticks)}.` : mission ? 'Миссия не закончена.' : 'До финиша не доехал.',
    `${statSpeech(d.stat)}. Очков ${d.score}.`,
    moment ? `${moment}.` : '',
    never ? `${never}.` : '',
    d.hint ? d.hint.speech : '',
  ].join(' ')

  host.replaceChildren()
  host.className = 'debrief'

  const head = document.createElement('div')
  head.className = 'debrief-head'
  const face = document.createElement('div')
  face.className = 'debrief-face'
  // Разбор — большой момент: Бип здесь крупный, пластилиновый (public/art).
  face.innerHTML = bipArt(d.finished ? 'happy' : 'oops')
  const h = document.createElement('h3')
  h.textContent = title
  const say = document.createElement('button')
  say.type = 'button'
  say.className = 'icon-btn'
  say.title = 'Прочитать вслух'
  say.setAttribute('aria-label', 'Прочитать вслух')
  say.innerHTML = Icon.speaker
  say.addEventListener('click', () => speak(speech, { force: true }))
  head.append(face, h, say)

  const stats = document.createElement('div')
  stats.className = 'debrief-stats'
  stats.append(
    stat(Icon.clock, seconds(d.ticks), 'время'),
    stat(statIcon(d.stat.kind), statValue(d.stat), d.stat.label, d.stat.kind),
    stat(Icon.spark, String(d.score), 'очки'),
  )

  const notes = document.createElement('div')
  notes.className = 'debrief-notes'
  if (moment) {
    const p = document.createElement('p')
    p.className = 'debrief-moment'
    p.textContent = moment
    notes.append(p)
  }
  if (never) {
    const p = document.createElement('p')
    p.className = 'debrief-never'
    p.textContent = never
    notes.append(p)
  }

  const hint = document.createElement('div')
  hint.className = 'debrief-hint'
  if (d.hint) {
    const p = document.createElement('p')
    p.textContent = d.hint.text
    hint.append(p)
    const rule = d.hint.addRule
    if (rule) {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn'
      btn.innerHTML = `${Icon.spark}<span>Добавить правило</span>`
      btn.addEventListener('click', () => {
        sfx('ok')
        actions.onAddRule(rule)
      })
      hint.append(btn)
    }
  }

  // Не доехал или зацепил шипы — есть о чём спросить: Бип открывается
  // прямо из разбора, с разбором в снимке.
  if (actions.onAsk && (!d.finished || d.crashes > 0 || d.bumps > 0 || d.off > 0)) {
    const ask = document.createElement('button')
    ask.type = 'button'
    ask.className = 'btn'
    ask.innerHTML = `${Icon.hint}<span>Спросить Бипа</span>`
    ask.addEventListener('click', () => {
      sfx('tap')
      actions.onAsk?.()
    })
    hint.append(ask)
  }

  const acts = document.createElement('div')
  acts.className = 'debrief-actions'
  const again = document.createElement('button')
  again.type = 'button'
  again.className = 'btn primary huge'
  again.innerHTML = `${Icon.replay}<span>Ещё раз</span>`
  again.addEventListener('click', () => {
    sfx('tap')
    actions.onReplay()
  })
  const edit = document.createElement('button')
  edit.type = 'button'
  edit.className = 'btn huge'
  edit.innerHTML = `${Icon.pen}<span>Поправить</span>`
  edit.addEventListener('click', () => {
    sfx('tap')
    actions.onEdit()
  })
  acts.append(again, edit)

  host.append(head, stats, notes, hint, acts)
  host.hidden = false
  sfx(d.finished ? 'win' : 'nope')
  speak(speech)
}
