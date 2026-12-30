import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/homework.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { CELEBRATE_CSS } from './ui/celebrate'
import { coachOnce } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS, bipArt } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { homeworkCard, homeworkSpeech } from './ui/homework-card'
import { allHomework, onHomeworkChange, type HomeworkItem } from './lesson/homework'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Вкладка «Домашка»: всё, что ребёнку осталось сделать дома, одним списком.
 *
 * В уроке домашка — карточка в конце панели, и до неё доходят не все. Здесь
 * она первая и единственная: сначала те, что ждут (урок пройден, дома не
 * сделано), потом сделанные, потом «впереди» — какие откроются после
 * следующих уроков, чтобы было понятно, что домашка есть у каждого урока.
 *
 * Отметку «Сделал!» ставит сам ребёнок: проверить, стоит ли фигурка перед
 * датчиком, мы не можем, и это честнее, чем делать вид. Отметка уезжает в
 * прогресс (`curriculum/progress.ts`) и в облако вместе со звёздами.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS + MASCOT_CSS + CELEBRATE_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  logo: $('logo'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),
  empty: $('empty'),
  emptyArt: $('empty-art'),
  emptyGo: $<HTMLAnchorElement>('empty-go'),
  todo: $('todo'),
  todoTitle: $('todo-title'),
  todoList: $('todo-list'),
  done: $('done'),
  doneList: $('done-list'),
  ahead: $('ahead'),
  aheadList: $('ahead-list'),
}

els.logo.innerHTML = LOGO
els.help.innerHTML = Icon.help
els.themeSlot.append(themeButton())
els.emptyArt.innerHTML = bipArt('wave')
els.emptyGo.innerHTML = `${Icon.map}<span>На карту пути</span>`
mountNav('homework')

// ─── голос ───────────────────────────────────────────────────────────────────

function paintVoice(): void {
  els.voice.innerHTML = voiceOn() ? Icon.sound : Icon.mute
  els.voice.classList.toggle('on', voiceOn())
}
if (!speechSupported()) els.voice.hidden = true
paintVoice()
els.voice.addEventListener('click', () => {
  setVoiceOn(!voiceOn())
  paintVoice()
  sfx('tap')
  if (voiceOn()) speak('Теперь я буду читать подсказки вслух', { force: true })
})

// ─── список ──────────────────────────────────────────────────────────────────

/** Впереди: обложка, название урока и замок — не кнопка, а обещание. */
function teaser(item: HomeworkItem): HTMLElement {
  const row = document.createElement('div')
  row.className = 'hw-teaser'
  row.innerHTML = `
    <img src="/art/lesson-${item.lesson.id}.png" alt="" draggable="false">
    <span class="hw-teaser-text"><b></b><i>после урока ${item.lesson.n}</i></span>
    <span class="pill">${Icon.lock}<span>Скоро</span></span>`
  row.querySelector('b')!.textContent = item.homework.title
  return row
}

const wanted = new URLSearchParams(location.search).get('lesson')

function render(): void {
  const all = allHomework()
  const todo = all.filter((h) => h.state === 'todo')
  const done = all.filter((h) => h.state === 'done')
  const ahead = all.filter((h) => h.state === 'locked')
  const opened = todo.length + done.length > 0

  els.empty.hidden = opened
  els.todo.hidden = todo.length === 0
  els.done.hidden = done.length === 0
  // Пока ничего не открылось, «впереди» показывать нечего: список из
  // одиннадцати замков только пугает. Первый замок появляется после первой домашки.
  els.ahead.hidden = !opened || ahead.length === 0

  els.todoTitle.textContent = todo.length === 1 ? 'Ждёт тебя' : `Ждут тебя: ${todo.length}`
  els.todoList.replaceChildren(...todo.map((h) => homeworkCard(h, { withLesson: true, onChange: render })))
  els.doneList.replaceChildren(...done.map((h) => homeworkCard(h, { withLesson: true, onChange: render })))
  // Впереди — только ближайшие три: остальное далеко, и ребёнку это не помощь.
  els.aheadList.replaceChildren(...ahead.slice(0, 3).map(teaser))
}

render()
onHomeworkChange(render)

// Пришли с карты или с праздника за конкретной домашкой — к ней и прокрутим, и прочитаем.
if (wanted) {
  const target = document.querySelector<HTMLElement>(`.hw-card[data-lesson="${CSS.escape(wanted)}"]`)
  const item = allHomework().find((h) => h.lesson.id === wanted)
  if (target && item) {
    target.scrollIntoView({ block: 'start', behavior: 'smooth' })
    target.classList.add('pop-in')
    speak(homeworkSpeech(item), { force: true })
  }
}

// ─── подсказка ───────────────────────────────────────────────────────────────

const HELP = [
  { target: '.hw-card .hw-say', text: 'Это твоя домашка. Нажми на картинку — я прочитаю, что сделать.', mood: 'happy' as const },
  { target: '.hw-card .part-tile', text: 'Это деталь, которую надо распечатать. Нажми — покажу её в 3D.', mood: 'think' as const },
  { target: '.hw-card .hw-done', text: 'Сделал дома — жми зелёную. Я запомню.', mood: 'cheer' as const },
  { target: '#empty-go', text: 'Домашка появляется после урока. Иди на карту и пройди урок до конца.', mood: 'idle' as const },
]
if (!(els.empty.hidden && els.todo.hidden && els.done.hidden)) void coachOnce('homework.page', HELP)
els.help.addEventListener('click', () => {
  sfx('tap')
  void import('./ui/coach').then(({ coach }) => coach(HELP))
})
