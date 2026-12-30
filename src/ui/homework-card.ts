import { openSheet, type SheetHandle } from '../arena/sheet'
import { setHomeworkDone } from '../curriculum/progress'
import { homeworkState, type HomeworkItem } from '../lesson/homework'
import { confetti } from './celebrate'
import { Icon } from './icons'
import { mascot } from './mascot'
import { sfx } from './sound'
import { speak } from './speak'

/**
 * Карточка домашки — одна на три экрана: панель урока, лист поверх урока и
 * вкладка «Домашка». Ребёнок должен узнавать её с первого взгляда, поэтому
 * она везде одинаковая: наклейка «Домашка», Бип с заголовком (нажал —
 * прочитал вслух), картинки деталей, которые надо распечатать, лампочка
 * «а ещё попробуй» и одна зелёная кнопка «Сделал!».
 *
 * Текст на карточке есть, но он вторичен: нечитающий ребёнок видит фигурку,
 * принтер и Бипа, а что делать — слышит. Стили — `homework.css`.
 */

export interface HomeworkCardOptions {
  /** Показать обложку и номер урока — на вкладке, где карточек много. */
  readonly withLesson?: boolean
  /** Ребёнок отметил или снял отметку — экран перерисовывает счётчики. */
  readonly onChange?: () => void
}

/** Что Бип говорит про домашку: заголовок, задание и «а ещё попробуй». */
export function homeworkSpeech(item: HomeworkItem): string {
  const { title, text, twist } = item.homework
  return [`Домашка: ${title}.`, text, twist ? `А ещё попробуй: ${twist}` : ''].filter(Boolean).join(' ')
}

/** Подпись на плитке — по имени детали, без служебного префикса. */
export function partLabel(id: string): string {
  const names: Record<string, string> = {
    'dino-stand': 'Подставка', 'dino-sun': 'Солнце', 'dino-palm': 'Пальма', 'dino-ammonite': 'Аммонит',
    'dino-allosaurus': 'Аллозавр', 'dino-fish': 'Рыба', 'dino-ramp': 'Горка', 'dino-flower': 'Цветок',
    'dino-rock': 'Валун', 'dino-megalania': 'Мегалания', 'dino-bone': 'Кость', 'dino-x-head': 'Голова',
  }
  return names[id] ?? id
}

/** Деталь — картинкой: что печатать, видно без слов. Нажал — деталь в 3D на странице печати. */
function partTile(id: string): HTMLAnchorElement {
  const link = document.createElement('a')
  link.className = 'part-tile'
  link.href = `/print.html?part=${encodeURIComponent(id)}`
  link.target = '_blank'
  link.rel = 'noopener'
  link.innerHTML = `<img src="/parts/${id}.png" alt=""><span class="part-badge">${Icon.printer}</span><span class="part-name"></span>`
  link.querySelector('.part-name')!.textContent = partLabel(id)
  return link
}

export function homeworkCard(item: HomeworkItem, options: HomeworkCardOptions = {}): HTMLElement {
  const { lesson, homework } = item
  const card = document.createElement('article')
  card.className = 'hw-card'
  card.dataset.lesson = lesson.id
  const said = homeworkSpeech(item)

  card.innerHTML = `
    <div class="hw-top">
      <span class="pill home hw-pill">${Icon.homework}<span>Домашка</span></span>
      ${options.withLesson ? `<span class="hw-lesson">УРОК ${String(lesson.n).padStart(2, '0')} · ${lesson.title}</span>` : ''}
      <span class="hw-state" aria-live="polite"></span>
    </div>
    <button class="hw-say" type="button" title="Прочитать вслух">
      ${options.withLesson ? `<img class="hw-art" src="/art/lesson-${lesson.id}.png" alt="" draggable="false">` : `<span class="hw-bip">${mascot('happy')}</span>`}
      <span class="hw-title"></span>
      <span class="hw-speaker">${Icon.speaker}</span>
    </button>
    <p class="hw-text"></p>
    <div class="hw-parts"></div>
    ${homework.twist ? `<div class="hw-twist">${Icon.bulb}<span class="hw-twist-text"></span></div>` : ''}
    <div class="hw-actions">
      <button class="btn huge hw-done" type="button"></button>
      ${options.withLesson ? `<a class="btn hw-open" href="/lesson.html?lesson=${encodeURIComponent(lesson.id)}">${Icon.puzzle}<span>Открыть урок</span></a>` : ''}
    </div>`

  const say = card.querySelector<HTMLButtonElement>('.hw-say')!
  say.setAttribute('aria-label', said)
  say.addEventListener('click', () => { sfx('tap'); speak(said, { force: true }) })
  card.querySelector('.hw-title')!.textContent = homework.title
  card.querySelector('.hw-text')!.textContent = homework.text
  card.querySelector('.hw-parts')!.replaceChildren(...homework.parts.map(partTile))
  const twist = card.querySelector('.hw-twist-text')
  if (twist) twist.textContent = homework.twist ?? ''

  const done = card.querySelector<HTMLButtonElement>('.hw-done')!
  const stateTag = card.querySelector<HTMLElement>('.hw-state')!

  function paint(): void {
    const state = homeworkState(lesson.id)
    const isDone = state === 'done'
    card.dataset.state = state
    // Пока урок не пройден, отмечать нечего: кнопки нет вовсе, а не погашена.
    done.hidden = state === 'locked'
    done.className = `btn huge hw-done${isDone ? ' soft' : ' primary'}`
    done.innerHTML = `${Icon.check}<span>${isDone ? 'Сделано' : 'Сделал!'}</span>`
    done.setAttribute('aria-pressed', String(isDone))
    done.title = isDone ? 'Нажми ещё раз, если хочешь снять отметку' : 'Отметить, что домашка сделана'
    stateTag.innerHTML = isDone ? `<span class="pill act">${Icon.check}<span>Сделано</span></span>` : ''
  }
  paint()

  // Отметка снимается тем же нажатием: нажал случайно — вернул, как в проверке.
  done.addEventListener('click', () => {
    const next = homeworkState(lesson.id) !== 'done'
    setHomeworkDone(lesson.id, next)
    if (next) {
      sfx('win')
      confetti(22)
      speak('Домашка сделана! Так держать.', { force: true })
    } else sfx('tap')
    paint()
    options.onChange?.()
  })

  return card
}

/** Домашка листом поверх экрана — из шапки урока и с праздника «Урок пройден!». */
export function openHomeworkSheet(item: HomeworkItem, options: HomeworkCardOptions = {}): SheetHandle {
  return openSheet({
    title: 'Что сделать дома',
    speech: homeworkSpeech(item),
    build(body) {
      body.append(homeworkCard(item, options))
    },
  })
}
