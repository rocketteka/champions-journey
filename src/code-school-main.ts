import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/school.css'
import './ui/code-school.css'
import { CELEBRATE_CSS, celebrate } from './ui/celebrate'
import { closeCoach, coach } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS, bipArt, mascot, type Mood } from './ui/mascot'
import { sfx, tone } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { openSheet } from './arena/sheet'
import { toast } from './arena/toast'
import { mountAssist, type AssistHandle } from './assist'
import { createBlocksModule, type BlocksButton } from './assist/modules/blocks'
import type { SimSummary } from '../shared/assist-blocks/local.ts'
import { ringAt, ringOff } from './assist/ring'
import { blockTile } from './player/tile'
import type { Editor } from './code-school/editor'
import type { Stage } from './code-school/stage'
import {
  LESSONS, isAsk, isRun, isSay, lessonById, linesOf,
  type DoneStep, type Lesson, type Spot,
} from './code-school/lessons'
import { doneLessons, isDoneLesson, markDoneLesson, nextLesson, resetSchool } from './code-school/progress'
import { World, realClock, runProgram, type Cue, type Report, type Tilt } from './code-school/sim'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Школа кода: Бип учит собирать программу из кубиков на живом динозавре.
 *
 * Слева — та же карточка задания, что в автошколе арены, тот же холст с
 * кубиками, что в уроке, и «Пуск». Справа — динозавр из «Мира динозавров»
 * (three.js), который исполняет программу без хаба: мотор крутится — идёт,
 * ладонь перед носом — датчик видит, кнопка наклона — хаб чувствует. Сценарий
 * занятия (`code-school/lessons.ts`) ведёт ребёнка шаг за шагом: объясняет
 * затемнением с дыркой, просит кольцом вокруг кубика и сам замечает, когда
 * кубик положен. За ребёнка ничего не делается без его просьбы: «Покажи»
 * есть, но жмёт её он.
 *
 * Сценарий — автомат: `enter(i)` ставит шаг, а события — закрытие пузыря,
 * правка холста, конец прогона — двигают дальше. Смена занятия поднимает
 * `epoch`, и отклики старого сценария, пришедшие с опозданием, молчат.
 *
 * Все реплики Бипа записаны в файлы (`public/voice/code-school`,
 * `scripts/gen-voice.mjs --set=code-school`); синтез — запасной.
 */

const style = document.createElement('style')
style.textContent = MASCOT_CSS + CELEBRATE_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  back: $<HTMLAnchorElement>('back'),
  lessons: $<HTMLButtonElement>('lessons'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),

  task: $('task'),
  taskNo: $('task-no'),
  taskBar: $('task-bar'),
  taskTitle: $('task-title'),
  taskFace: $('task-face'),
  taskText: $('task-text'),
  taskShow: $<HTMLButtonElement>('task-show'),
  taskSay: $<HTMLButtonElement>('task-say'),
  taskTile: $('task-tile'),

  editor: $('editor'),
  run: $<HTMLButtonElement>('run'),
  stop: $<HTMLButtonElement>('stop'),

  stage: $('stage'),
  stageWait: $('stage-wait'),
  gMotor: $('g-motor'),
  gMotorBar: $('g-motor').querySelector('.bar > i') as HTMLElement,
  gMotorDir: $('g-motor-dir'),
  gEye: $('g-eye'),
  gEyeIco: $('g-eye-ico'),
  gEyeText: $('g-eye-text'),
  gTilt: $('g-tilt'),
  gTiltText: $('g-tilt-text'),
  hub: $('hub'),
  notes: $('hub').querySelector('.notes') as HTMLElement,
  led: $('led'),

  controls: $('controls'),
  ctlHand: $('ctl-hand'),
  hand: $<HTMLButtonElement>('hand'),
  ctlTilt: $('ctl-tilt'),
  tiltForward: $<HTMLButtonElement>('tilt-forward'),
  tiltNone: $<HTMLButtonElement>('tilt-none'),
  tiltBack: $<HTMLButtonElement>('tilt-back'),
}

// ─── шапка и иконки ──────────────────────────────────────────────────────────

/** Ладонь — та же, что в знакомстве с кубиками. */
const HAND_ICON = `<svg viewBox="0 0 64 80" aria-hidden="true">
  <path d="M14 78V44q0-6 6-6t6 6V26q0-6 6-6t6 6V16q0-6 6-6t6 6v14q0-6 6-6t6 6v34q0 14-14 14H28q-10 0-14-6z" fill="#f6c9a0" stroke="currentColor" stroke-width="3" stroke-linejoin="round"/>
</svg>`
const NOTE_ICON = '<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M9 4v18a5 5 0 1 1-3-4.6V4l14-3v18a5 5 0 1 1-3-4.6V6z" fill="currentColor"/></svg>'

els.back.innerHTML = Icon.prev
els.lessons.innerHTML = Icon.grid
els.help.innerHTML = Icon.help
els.run.innerHTML = `${Icon.play}<span>Пуск</span>`
els.stop.innerHTML = `${Icon.stop}<span>Стоп</span>`
els.taskSay.innerHTML = Icon.speaker
els.taskShow.innerHTML = `${Icon.hint}<span>Покажи</span>`
els.gMotorDir.innerHTML = Icon.next
els.gEyeIco.innerHTML = Icon.eye
els.hand.innerHTML = HAND_ICON
els.tiltForward.innerHTML = Icon.hub
els.tiltNone.innerHTML = Icon.hub
els.tiltBack.innerHTML = Icon.hub
els.notes.innerHTML = NOTE_ICON + NOTE_ICON + NOTE_ICON
els.led.innerHTML = Array.from({ length: 25 }, () => '<i></i>').join('')
els.themeSlot.append(themeButton())

// Пришли из урока — «назад» ведёт в урок, а не на карту.
try {
  const from = document.referrer ? new URL(document.referrer) : null
  if (from && from.origin === location.origin && from.pathname.endsWith('/lesson.html')) els.back.href = from.href
} catch {
  /* чужой referrer — остаёмся на карте */
}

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
})

// ─── состояние ───────────────────────────────────────────────────────────────

const params = new URLSearchParams(location.search)

let lesson: Lesson = lessonById(params.get('lesson')) ?? nextLesson()
let editor: Editor | null = null
let stage: Stage | null = null
let world: World = new World()

/** Где сценарий: номер шага, чего ждёт, и «эпоха» занятия для запоздалых откликов. */
let at = 0
let waiting: 'ask' | 'run' | null = null
let epoch = 0
/** Что сейчас написано в задании — для «?» и динамика. */
let current = ''
let currentMood: Mood = 'idle'
let showFn: (() => void) | null = null
let ringOn: Element | null = null
/** Программа идёт: чем её остановить. */
let controller: AbortController | null = null
let limitTimer = 0
/** Бип-помощник: сколько раз жали «Пуск» на этом занятии, чем кончился последний прогон, что было в логе. */
let assist: AssistHandle | null = null
let runs = 0
let lastReport: Report | null = null
const logLines: string[] = []
function note(line: string): void {
  logLines.push(line)
  if (logLines.length > 12) logLines.shift()
}

// ─── голос ───────────────────────────────────────────────────────────────────

/** Записанные реплики: строка → файл. Файла нет — синтез (`speak` сам). */
const voiceFiles = new Map<string, string>()
function indexVoice(): void {
  voiceFiles.clear()
  linesOf(lesson).forEach((line, i) => voiceFiles.set(line, `/voice/code-school/${lesson.id}/${i}.m4a`))
}

let heard = false
function say(text: string, force = false): void {
  if (speak(text, { force, audio: voiceFiles.get(text) })) heard = true
}
// До первого касания браузер молчит: первую фразу скажем, как только ребёнок тронет экран.
addEventListener('pointerdown', () => { if (!heard && current) say(current, true) }, { once: true, capture: true })

// ─── мир и приборы ───────────────────────────────────────────────────────────

function makeWorld(cues: readonly Cue[]): World {
  const w = new World({ goal: lesson.goalAt?.at, cues })
  w.onCue = (cue) => {
    if (cue.say) say(cue.say, true)
    if (cue.point) point(cue.point as Spot)
    paintControls()
  }
  w.onBump = () => {
    stage?.bump()
    sfx('nope')
  }
  w.onReach = () => {
    stage?.cheer()
    sfx('ok')
  }
  w.onBeep = (freq, seconds) => tone(freq, seconds)
  return w
}

const FACES: Readonly<Record<string, readonly string[]>> = {
  HAPPY: ['01010', '01010', '00000', '10001', '01110'],
  SAD: ['01010', '01010', '00000', '01110', '10001'],
  HEART: ['01010', '11111', '11111', '01110', '00100'],
  '1': ['00100', '01100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00110', '01000', '11111'],
  '3': ['11110', '00001', '00110', '00001', '11110'],
}

let ledShown: string | null = ''

function paintHud(): void {
  const p = world.power
  els.gMotorBar.style.width = `${Math.abs(p)}%`
  els.gMotor.classList.toggle('back', p < 0)
  els.gMotor.classList.toggle('on', p !== 0)
  els.gMotorDir.style.opacity = p === 0 ? '0.35' : '1'

  els.gEye.classList.toggle('on', world.hand)
  els.gEyeText.textContent = world.hand ? 'близко' : 'пусто'
  els.gTiltText.textContent = world.tilt

  els.hub.classList.toggle('singing', world.tone !== null)
  if (ledShown !== world.screen) {
    ledShown = world.screen
    const face = world.screen ? FACES[world.screen] : null
    const cells = els.led.children
    for (let i = 0; i < 25; i++) cells[i]?.classList.toggle('on', face?.[Math.floor(i / 5)]?.[i % 5] === '1')
  }
}

function paintControls(): void {
  const hasHand = Boolean(lesson.probe)
  const hasTilt = lesson.controls.includes('tilt')
  els.controls.hidden = !hasHand && !hasTilt
  els.ctlHand.hidden = !hasHand
  els.ctlTilt.hidden = !hasTilt
  els.gEye.hidden = !hasHand
  els.gTilt.hidden = !hasTilt
  els.hand.classList.toggle('on', world.hand)
  els.hand.title = lesson.probe === 'fish' ? 'Рыба перед клювом' : 'Ладонь перед носом'
  els.tiltForward.classList.toggle('on', world.tilt === 'вперёд')
  els.tiltNone.classList.toggle('on', world.tilt === 'ровно')
  els.tiltBack.classList.toggle('on', world.tilt === 'назад')
}

els.hand.addEventListener('click', () => {
  sfx('tap')
  world.setHand(!world.hand)
  paintControls()
  paintHud()
})
const setTilt = (t: Tilt): void => {
  sfx('tap')
  world.tilt = t
  paintControls()
  paintHud()
}
els.tiltForward.addEventListener('click', () => setTilt('вперёд'))
els.tiltNone.addEventListener('click', () => setTilt('ровно'))
els.tiltBack.addEventListener('click', () => setTilt('назад'))

/** Логика мира — на своём таймере: RAF рисует, а считать надо и когда кадров нет. */
let lastTick = performance.now()
setInterval(() => {
  const now = performance.now()
  const dt = Math.min(0.2, (now - lastTick) / 1000)
  lastTick = now
  if (controller) world.advance(dt)
  paintHud()
}, 50)

// ─── прогон ──────────────────────────────────────────────────────────────────

function paintRun(): void {
  const running = controller !== null
  els.run.hidden = running
  els.stop.hidden = !running
}

async function run(): Promise<void> {
  if (controller || !editor) return
  const prog = editor.program()
  if (prog.length === 0) {
    sfx('nope')
    const msg = 'Под «запустить» пусто. Положи кубик — и поедем'
    say(msg, true)
    toast(msg)
    return
  }
  const step = lesson.steps[at]
  const scripted = waiting === 'run' && step !== undefined && isRun(step)
  const cues = scripted ? step.cues ?? [] : []
  const limit = scripted ? step.limit : undefined

  world = makeWorld(cues)
  paintControls()
  const mine = epoch
  controller = new AbortController()
  const signal = controller.signal
  if (limit) limitTimer = window.setTimeout(() => controller?.abort('limit'), limit * 1000)
  if (scripted) {
    ringOff()
    ringOn = null
  }
  paintRun()
  sfx('unlock')
  say(scripted && step.watch ? step.watch : 'Пуск!')
  runs += 1
  note('программа пошла')

  const report = await runProgram(prog, {
    world,
    clock: realClock,
    signal,
    highlight: (id) => editor?.highlight(id),
  })
  clearTimeout(limitTimer)
  controller = null
  paintRun()
  paintHud()
  if (mine !== epoch) return
  lastReport = report
  note(report.outcome === 'ended' ? 'программа закончилась' : report.outcome === 'stopped' ? 'остановлена кнопкой «стоп»' : report.outcome === 'limit' ? 'остановлена по времени' : 'программа споткнулась')
  if (report.outcome === 'error') {
    console.warn('[code-school] прогон упал:', report.error)
    toast('Программа споткнулась — это не из-за тебя. Попробуй ещё раз')
  }
  afterRun(report)
}

els.run.addEventListener('click', () => void run())
els.stop.addEventListener('click', () => {
  sfx('tap')
  controller?.abort('stop')
})

// ─── сценарий ────────────────────────────────────────────────────────────────

/** Место на странице — по имени; кубик в палитре или на холсте — у редактора. */
function spotEl(spot: Spot | undefined): Element | null {
  if (!spot) return null
  if (typeof spot !== 'string') return editor?.locate(spot) ?? null
  switch (spot) {
    case 'run':
      return els.run.hidden ? els.stop : els.run
    case 'stop':
      return els.stop.hidden ? els.run : els.stop
    case 'stage':
      return els.stage
    case 'hand':
      return els.hand
    case 'tilt':
      return els.ctlTilt
    case 'hub':
      return els.hub
    case 'editor':
      return els.editor
    case 'motor':
      return els.gMotor
    case 'eye':
      return els.gEye
  }
}

/** Кольцо на цель; прокручиваем к ней только когда цель новая. */
function point(spot: Spot): void {
  const el = spotEl(spot)
  if (el === ringOn && el?.isConnected) return
  ringOn = el
  el?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
  ringAt(el)
}

/** Вернуть кольцо туда, куда просит текущий шаг. */
function repoint(): void {
  const step = lesson.steps[at]
  ringOn = null
  if (waiting === 'ask' && step && isAsk(step)) point(step.at)
  else if (waiting === 'run') point('run')
  else {
    ringOff()
  }
}

function setTask(text: string, mood: Mood, show: (() => void) | null, hot: boolean, tile?: Parameters<typeof blockTile>[0]): void {
  current = text
  currentMood = mood
  els.taskText.textContent = text
  els.taskFace.innerHTML = mascot(mood)
  showFn = show
  els.taskShow.hidden = !show
  els.task.classList.toggle('hot', hot)
  els.taskTile.hidden = !tile
  els.taskTile.innerHTML = tile ? blockTile(tile) : ''
}

function enter(i: number): void {
  at = i
  waiting = null
  ringOff()
  ringOn = null
  const step = lesson.steps[i]
  if (!step) return
  const mine = epoch
  const then = (j: number): void => {
    if (mine === epoch && at === i) enter(j)
  }

  if (isSay(step)) {
    const mood = step.mood ?? 'think'
    setTask(step.say, mood, null, false)
    const target = spotEl(step.at)
    void coach([{
      target: (target as HTMLElement | null) ?? undefined,
      text: step.say,
      mood,
      ok: step.ok ?? 'Дальше',
      audio: voiceFiles.get(step.say),
    }]).then(() => then(i + 1))
    return
  }

  if (isAsk(step)) {
    if (editor && step.check(editor.program())) {
      enter(i + 1)
      return
    }
    const show = step.show
    setTask(step.ask, step.mood ?? 'idle', show
      ? () => {
          sfx('ok')
          editor?.load(show)
          say('Вот так', true)
        }
      : null, true, step.tile)
    waiting = 'ask'
    point(step.at)
    say(step.ask)
    return
  }

  if (isRun(step)) {
    setTask(step.run, 'happy', null, true)
    waiting = 'run'
    point('run')
    say(step.run)
    return
  }

  markDoneLesson(lesson.id)
  paintProgress()
  celebrateLesson(step)
}

function jump(id: string): void {
  const i = lesson.steps.findIndex((s) => s.id === id)
  enter(i >= 0 ? i : at + 1)
}

/** Холст поменялся: сделано ли то, чего ждём; если нет — цель могла переехать. */
function onProgramChange(): void {
  if (waiting !== 'ask' || !editor) return
  const step = lesson.steps[at]
  if (!step || !isAsk(step)) return
  if (step.check(editor.program())) {
    sfx('ok')
    enter(at + 1)
    return
  }
  point(step.at)
}

function afterRun(r: Report): void {
  const step = lesson.steps[at]
  if (waiting === 'run' && step && isRun(step)) {
    const to = step.route(r)
    if (to) {
      jump(to)
      return
    }
    setTask(step.stay, 'oops', null, true)
    say(step.stay)
    repoint()
    return
  }
  // Прогон не по сценарию — ребёнок нажал сам. Кольцо возвращается на своё.
  repoint()
}

// ─── занятия ─────────────────────────────────────────────────────────────────

function paintProgress(): void {
  const n = LESSONS.findIndex((l) => l.id === lesson.id) + 1
  els.taskNo.textContent = `Занятие ${n} из ${LESSONS.length}`
  els.taskTitle.textContent = lesson.title
  const done = doneLessons().filter((id) => LESSONS.some((l) => l.id === id)).length
  els.taskBar.querySelector('i')!.style.width = `${Math.round((done / LESSONS.length) * 100)}%`
}

// ─── Бип-помощник ────────────────────────────────────────────────────────────

/** Отчёт прогона — в снимок для Бипа: то, что видно на динозавре, числами. */
function simSummary(): SimSummary | null {
  const r = lastReport
  if (!r) return null
  return {
    outcome: r.outcome,
    seconds: Math.round(r.seconds * 10) / 10,
    distance: Math.round(r.distance * 10) / 10,
    reached: lesson.goalAt ? r.reached : null,
    bumps: r.bumps,
    stopsAtHand: r.stopsAtHand,
    resumes: r.resumes,
    sounds: r.sounds,
    faces: r.faces,
    maxPower: r.maxPower,
  }
}

/** Кнопки страницы, на которые Бип показывает кольцом. */
function assistButton(name: BlocksButton): Element | null {
  switch (name) {
    case 'run':
      return els.run.hidden ? els.stop : els.run
    case 'stop':
      return els.stop.hidden ? els.run : els.stop
    case 'show':
      return els.taskShow.hidden ? els.task : els.taskShow
    case 'help':
      return els.help
    case 'hand':
      return els.ctlHand.hidden ? null : els.hand
    case 'tilt':
      return els.ctlTilt.hidden ? null : els.ctlTilt
    default:
      return null
  }
}

/**
 * Помощник тот же, что в уроке (`assist/modules/blocks`), только хаба нет:
 * вместо него в снимок едет отчёт динозавра. Ставится заново на каждое
 * занятие — у каждого своя палитра, своё задание и своя лестница помощи.
 * Сценарий занятия при этом ни при чём: Бип-помощник отвечает на вопросы,
 * а ведёт по шагам карточка задания.
 */
function mountBeep(): void {
  assist?.destroy()
  assist = null
  const ed = editor
  if (!ed) return
  try {
    assist = mountAssist(
      createBlocksModule({
        workspace: () => ed.workspace(),
        hub: null,
        hardware: 'spike',
        place: 'school',
        lessonId: lesson.id,
        program: { goal: lesson.goal, steps: [], check: [], workspace: {}, palette: lesson.palette },
        goal: `${lesson.goal} Сейчас задание: ${current}`,
        log: () => logLines,
        runs: () => runs,
        sim: simSummary,
        button: assistButton,
      }),
      { host: els.editor.parentElement ?? els.editor, greeting: 'Динозавр делает не то? Спроси меня.' },
    )
  } catch (err) {
    console.warn('[code-school] Бип не загрузился', err)
  }
}

async function loadLesson(l: Lesson): Promise<void> {
  epoch++
  const mine = epoch
  closeCoach()
  ringOff()
  ringOn = null
  waiting = null
  controller?.abort('stop')
  lesson = l
  runs = 0
  lastReport = null
  logLines.length = 0
  indexVoice()
  world = makeWorld([])
  editor?.setPalette(l.palette)
  editor?.load(l.start)
  editor?.highlight(null)
  mountBeep()
  paintControls()
  paintHud()
  paintProgress()
  history.replaceState(null, '', `?${new URLSearchParams({ lesson: l.id })}`)
  setTask('Зову динозавра…', 'think', null, false)

  els.stageWait.hidden = false
  els.stageWait.textContent = 'Зову динозавра…'
  try {
    await stage?.setModel(l.model, { probe: l.probe ?? null, goal: l.goalAt ?? null })
    if (mine !== epoch) return
    els.stageWait.hidden = true
  } catch (error) {
    console.warn('[code-school] модель не открылась:', error)
    if (mine !== epoch) return
    els.stageWait.textContent = 'Динозавр не пришёл — это не из-за тебя. Обнови страницу'
  }
  enter(0)
}

function celebrateLesson(step: DoneStep): void {
  const next = LESSONS[LESSONS.findIndex((l) => l.id === lesson.id) + 1] ?? null
  celebrate({
    title: step.done,
    text: step.text,
    stars: 3,
    mood: 'cheer',
    actions: [
      {
        label: next ? 'Дальше' : 'Выпускной',
        icon: Icon.next,
        primary: true,
        onClick: () => (next ? void loadLesson(next) : graduate()),
      },
      { label: 'Ещё раз', icon: Icon.replay, onClick: () => void loadLesson(lesson) },
    ],
  })
}

/** Все занятия пройдены: в уроке кубики уже знакомые. */
function graduate(): void {
  celebrate({
    title: 'Школа кода пройдена!',
    text: 'Ты умеешь запускать мотор, повторять, следить датчиком и слушать наклон. В уроках эти же кубики оживят настоящего робота',
    stars: 3,
    art: bipArt('happy'),
    actions: [
      {
        label: 'К урокам',
        icon: Icon.map,
        primary: true,
        onClick: () => {
          location.href = '/index.html'
        },
      },
      {
        label: 'Пройти заново',
        icon: Icon.replay,
        onClick: () => {
          resetSchool()
          void loadLesson(LESSONS[0] as Lesson)
        },
      },
    ],
  })
}

function pickLesson(): void {
  openSheet({
    title: 'Занятия',
    speech: 'Выбери занятие',
    build(body, close) {
      const list = document.createElement('div')
      list.className = 'lesson-list'
      LESSONS.forEach((l, i) => {
        const done = isDoneLesson(l.id)
        const row = document.createElement('button')
        row.type = 'button'
        row.className = `lesson-row${done ? ' done' : ''}${l === lesson ? ' on' : ''}`
        row.innerHTML = `<span class="lesson-no">${done ? Icon.check : i + 1}</span><span class="lesson-text"><b></b><i></i></span>`
        row.querySelector('b')!.textContent = l.title
        row.querySelector('i')!.textContent = l.goal
        row.addEventListener('click', () => {
          sfx('ok')
          close()
          void loadLesson(l)
        })
        list.append(row)
      })
      body.append(list)
    },
  })
}

els.lessons.addEventListener('click', () => {
  sfx('tap')
  pickLesson()
})

/** «?» и динамик — одно и то же: повторить, что делать сейчас, и снова показать, где. */
function repeat(): void {
  if (current) say(current, true)
  repoint()
}
/**
 * «?» — задание пузырём Бипа с подсветкой того, куда жать. Раньше «?» только
 * проговаривал задание: с выключенным голосом (или пока браузер молчит) по
 * нажатию не происходило ничего видимого, а кольцо уже и так стояло на месте.
 */
els.help.addEventListener('click', () => {
  sfx('tap')
  // Пузырь уже открыт (реплика Бипа) — второй закрыл бы его и проскочил шаг.
  if (!current || document.querySelector('.coach-root')) return
  const step = lesson.steps[at]
  const spot = waiting === 'ask' && step && isAsk(step) ? step.at : waiting === 'run' ? 'run' : undefined
  const target = (spotEl(spot) as HTMLElement | null) ?? els.task
  ringOff()
  ringOn = null
  const mine = epoch
  const place = at
  void coach([{
    target,
    text: current,
    mood: currentMood,
    ok: 'Понятно',
    audio: voiceFiles.get(current),
  }]).then(() => {
    if (mine === epoch && place === at) repoint()
  })
})
els.taskSay.addEventListener('click', () => {
  sfx('tap')
  repeat()
})
els.taskShow.addEventListener('click', () => showFn?.())

// ─── старт ───────────────────────────────────────────────────────────────────

paintProgress()
paintControls()
setTask('Секунду, раскладываю кубики…', 'think', null, false)
paintRun()

void (async () => {
  try {
    const [ed, st] = await Promise.all([import('./code-school/editor'), import('./code-school/stage')])
    editor = ed.createEditor(els.editor, { palette: lesson.palette, onChange: onProgramChange })
    stage = st.createStage(els.stage, () => world)
  } catch (error) {
    console.warn('[code-school] не загрузилось:', error)
    els.editor.innerHTML = '<p class="editor-wait">Кубики не загрузились. Проверь интернет и обнови страницу</p>'
    setTask('Кубики не загрузились — это не из-за тебя. Обнови страницу, и продолжим', 'oops', null, false)
    return
  }
  await loadLesson(lesson)
})()

if (import.meta.env.DEV) {
  Object.assign(window, {
    __cs: {
      get world() { return world },
      get editor() { return editor },
      get stage() { return stage },
      get at() { return at },
      get lesson() { return lesson },
      run,
      stop: () => controller?.abort('stop'),
      enter,
      load: loadLesson,
    },
  })
}
