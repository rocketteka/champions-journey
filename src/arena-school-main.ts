import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/arena.css'
import './ui/school.css'
import { CELEBRATE_CSS, celebrate } from './ui/celebrate'
import { closeCoach, coach, markCoachSeen } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS, bipArt, mascot, type Mood } from './ui/mascot'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'

import {
  debrief, disciplineById, race, simulate, statOfFrame, validateBrain,
  type Brain, type Challenge, type Debrief, type Skin, type Stat, type Trace,
} from '../shared/arena/index'
import type { BrainEditor, BrainEditorOptions } from './arena/brain-editor'
import { showDebrief } from './arena/coach'
import { seconds } from './arena/format'
import { createPlayer, type Player } from './arena/player'
import { createArenaView, type ArenaView } from './arena/render/view'
import {
  LESSONS, challengeOf, isAsk, isCard, isRun, isSay, lessonById,
  type Canvas, type DoneStep, type Lesson, type Spot,
} from './arena/school/lessons'
import { doneLessons, isDoneLesson, markDoneLesson, nextLesson, resetSchool } from './arena/school/progress'
import { openSheet } from './arena/sheet'
import { loadName, loadSkin } from './arena/skin'
import { statIcon, statOf, statValue } from './arena/stat'
import { toast } from './arena/toast'
import type { AssistHandle } from './assist'
import type { ArenaAssistModule } from './assist/modules/arena'
import { ringAt, ringOff } from './assist/ring'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Автошкола: Бип учит собирать мозг, гонять и читать разбор.
 *
 * Страница — та же арена (тот же редактор Blockly, та же сцена, тот же
 * разбор), только вместо трасс и лиги над мозгом лежит карточка задания, а
 * сценарий занятия (`arena/school/lessons.ts`) ведёт ребёнка шаг за шагом:
 * объясняет затемнением с дыркой, просит кольцом вокруг нужного блока и
 * сам замечает, когда блок положен. Ничего из этого не делается за ребёнка
 * без его просьбы: кнопка «Покажи» есть, но жмёт её он.
 *
 * Сценарий исполняется как автомат: `enter(i)` ставит шаг, а события —
 * закрытие пузыря, правка холста, конец заезда — двигают дальше. Смена
 * занятия поднимает `epoch`, и отклики старого сценария, пришедшие с
 * опозданием, ничего не делают.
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

  editor: $('editor'),
  go: $<HTMLButtonElement>('go'),
  debrief: $('debrief'),

  task: $('task'),
  taskNo: $('task-no'),
  taskBar: $('task-bar'),
  taskTitle: $('task-title'),
  taskFace: $('task-face'),
  taskText: $('task-text'),
  taskShow: $<HTMLButtonElement>('task-show'),
  taskSay: $<HTMLButtonElement>('task-say'),

  score: $('score'),
  scoreDot: $('score-dot'),
  scoreName: $('score-name'),
  scoreTime: $('score-time'),
  scoreStars: $('score-stars'),
  scorePoints: $('score-points'),
  stage: $('stage'),

  rewind: $<HTMLButtonElement>('pb-rewind'),
  play: $<HTMLButtonElement>('pb-play'),
  speed: $<HTMLButtonElement>('pb-speed'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.back.innerHTML = Icon.prev
els.lessons.innerHTML = Icon.grid
els.help.innerHTML = Icon.help
els.go.innerHTML = `${Icon.play}<span>Поехали</span>`
els.rewind.innerHTML = Icon.replay
els.play.innerHTML = Icon.play
els.taskSay.innerHTML = Icon.speaker
els.taskShow.innerHTML = `${Icon.hint}<span>Покажи</span>`
els.scoreTime.insertAdjacentHTML('afterbegin', Icon.clock)
els.scorePoints.insertAdjacentHTML('afterbegin', Icon.spark)
els.themeSlot.append(themeButton())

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
let challenge: Challenge = challengeOf(lesson)

const skin: Skin = loadSkin()
const name = loadName()

let view: ArenaView | null = null
let player: Player | null = null
let speed: 1 | 2 = 1
let lastRun: Debrief | null = null
/** Бип-помощник — тот же, что на арене; сколько раз подряд гоняли этот же мозг. */
let assist: AssistHandle | null = null
let assistModule: ArenaAssistModule | null = null
let runsSinceEdit = 0

/** Где сценарий: номер шага, чего ждёт, и «эпоха» занятия для запоздалых откликов. */
let at = 0
let waiting: 'ask' | 'run' | null = null
let epoch = 0
/** Что сейчас написано в задании — для «?» и динамика. */
let current = ''
let showFn: (() => void) | null = null
let ringOn: Element | null = null

// ─── мозг ────────────────────────────────────────────────────────────────────

/** Пока Blockly едет, редактор — заглушка: мозг помнит, показать ничего не может. */
function placeholderEditor(): BrainEditor {
  let brain: Brain = lesson.start
  return {
    getBrain: () => brain,
    problems: () => [],
    setBrain(b) {
      brain = b
    },
    highlight() {},
    markUsed() {},
    setBlocks() {},
    hats: () => [],
    locate: () => null,
    destroy() {},
  }
}

const editorOpts: BrainEditorOptions = {
  blocks: challenge.blocks,
  maxRules: challenge.limits.maxRules,
  onChange() {
    // Мозг поменялся — прошлый заезд про другой мозг.
    player?.pause()
    editor.highlight(null)
    hideCard()
    lastRun = null
    runsSinceEdit = 0
    assistModule?.settle()
    stale()
    onCanvasChange()
  },
}

let editor: BrainEditor = placeholderEditor()

async function loadEditor(): Promise<boolean> {
  try {
    const mod = await import('./arena/blockly-brain')
    const brain = editor.getBrain()
    editor.destroy()
    editor = mod.createBlocklyBrainEditor(els.editor, {
      ...editorOpts,
      blocks: challenge.blocks,
      maxRules: challenge.limits.maxRules,
    })
    editor.setBrain(brain)
    return true
  } catch (err) {
    console.warn('блоки не загрузились', err)
    els.editor.innerHTML = '<p class="editor-wait">Блоки не загрузились. Проверь интернет и обнови страницу</p>'
    setTask('Блоки не загрузились — это не из-за тебя. Обнови страницу, и продолжим', 'oops', null, false)
    toast('Блоки не загрузились — обнови страницу')
    return false
  }
}

// ─── сцена и счёт ────────────────────────────────────────────────────────────

function rebuildView(): void {
  view?.destroy()
  view = createArenaView(els.stage, challenge.map, [{ skin, ghost: false }])
}

const discipline = () => disciplineById(challenge.discipline) ?? race

function paintScore(tick: number, stat: Stat, points: string): void {
  els.scoreTime.querySelector('b')!.textContent = seconds(tick)
  els.scoreStars.innerHTML = `${statIcon(stat.kind)}<b></b>`
  els.scoreStars.querySelector('b')!.textContent = statValue(stat)
  els.scoreStars.title = stat.label
  els.scoreStars.className = `score-cell ${stat.kind}`
  els.scorePoints.querySelector('b')!.textContent = points
}

/** Заезда нет или он устарел: робот на старте, нули на табло. */
function stale(): void {
  player?.seek(0)
  paintScore(0, statOf(challenge, null), '—')
  paintPlay()
}

function paintPlay(): void {
  const on = player?.playing ?? false
  els.play.innerHTML = on ? Icon.pause : Icon.play
  els.play.title = on ? 'Пауза' : 'Смотреть'
  els.play.setAttribute('aria-label', els.play.title)
  els.speed.textContent = `×${speed}`
  els.speed.classList.toggle('on', speed === 2)
}

els.scoreName.textContent = name
els.scoreDot.style.background = skin.body

// ─── заезд ───────────────────────────────────────────────────────────────────

function readyBrain(): Brain | null {
  const brain = editor.getBrain()
  if (brain.rules.length === 0) {
    sfx('nope')
    const msg = editor.problems()[0] ?? 'Мозг пустой. Положи на холст шапку и действие под неё — тогда поедем'
    speak(msg)
    toast(msg)
    return null
  }
  const firstError = validateBrain(brain, challenge)[0]
  if (firstError) {
    sfx('nope')
    speak(firstError)
    toast(firstError)
    return null
  }
  return brain
}

function run(): void {
  const brain = readyBrain()
  if (!brain) return
  if (!view) rebuildView()

  let t: Trace
  try {
    t = simulate(challenge, [brain])
  } catch (err) {
    sfx('nope')
    const msg = err instanceof Error ? err.message : 'Заезд не посчитался'
    speak(msg)
    toast(msg)
    return
  }

  player?.destroy()
  hideCard()
  editor.markUsed(null)
  runsSinceEdit++
  assistModule?.settle()

  const step = lesson.steps[at]
  const scripted = waiting === 'run' && step !== undefined && isRun(step)
  if (scripted) {
    ringOff()
    ringOn = null
    if (step.watch) setTask(step.watch, 'happy', null, false)
  }

  const v = view!
  player = createPlayer({
    trace: t,
    view: v,
    brains: [brain],
    onTick(tick, rule) {
      editor.highlight(rule >= 0 ? rule : null)
      const frame = t.frames[tick]
      const stat = frame ? statOfFrame(discipline(), frame, 0, challenge.map) : statOf(challenge, null)
      paintScore(tick, stat, els.scorePoints.querySelector('b')!.textContent ?? '—')
    },
    onEnd() {
      const d = debrief({ brain, trace: t, robot: 0, challenge })
      lastRun = d
      editor.highlight(null)
      editor.markUsed(d.used)
      paintScore(d.ticks, d.stat, String(d.score))
      paintPlay()
      afterRun(d)
    },
  })
  player.setSpeed(speed)
  sfx('unlock')
  speak(scripted && step.watch ? step.watch : 'Поехали!')
  player.play()
  paintPlay()
}

els.go.addEventListener('click', run)

function needRun(): boolean {
  if (player) return false
  sfx('nope')
  const msg = 'Сначала нажми «Поехали»'
  speak(msg)
  toast(msg)
  return true
}

els.play.addEventListener('click', () => {
  if (needRun()) return
  sfx('tap')
  player!.toggle()
  paintPlay()
})
els.rewind.addEventListener('click', () => {
  if (needRun()) return
  sfx('tap')
  player!.pause()
  player!.seek(0)
  hideCard()
  paintPlay()
})
els.speed.addEventListener('click', () => {
  sfx('tap')
  speed = speed === 1 ? 2 : 1
  player?.setSpeed(speed)
  speak(speed === 2 ? 'Вдвое быстрее' : 'Обычная скорость')
  paintPlay()
})

// ─── разбор ──────────────────────────────────────────────────────────────────

/** Карточка разбора — та же, что на арене, с тем же «Добавить правило». */
function showCard(): void {
  const d = lastRun
  if (!d) return
  showDebrief(els.debrief, d, {
    onAddRule(rule) {
      const cur = editor.getBrain()
      if (cur.rules.length >= challenge.limits.maxRules) {
        sfx('nope')
        const msg = 'Мест для правил больше нет — убери одно'
        speak(msg)
        toast(msg)
        return
      }
      editor.setBrain({ v: 3, rules: [rule, ...cur.rules] })
      hideCard()
      lastRun = null
      stale()
      speak('Правило добавлено первым')
      onCanvasChange()
    },
    onReplay() {
      hideCard()
      player?.seek(0)
      player?.play()
      paintPlay()
    },
    onEdit() {
      hideCard()
    },
    onAsk: assist
      ? () => {
          hideCard()
          assist?.open()
        }
      : undefined,
  })
}

function hideCard(): void {
  const was = !els.debrief.hidden
  els.debrief.hidden = true
  // Карточка ушла — то, на что она легла, снова видно, и кольцо возвращается.
  if (was) repoint()
}

// ─── сценарий ────────────────────────────────────────────────────────────────

function canvas(): Canvas {
  return { brain: editor.getBrain(), hats: editor.hats() }
}

/** Место на странице — по имени; блок в редакторе — у редактора. */
function spotEl(spot: Spot | ((c: Canvas) => Spot) | undefined): Element | null {
  if (!spot) return null
  const s = typeof spot === 'function' ? spot(canvas()) : spot
  if (typeof s !== 'string') return editor.locate(s)
  switch (s) {
    case 'go':
      return els.go
    case 'stage':
      return els.stage
    case 'score':
      return els.score
    case 'points':
      return els.scorePoints
    case 'editor':
      return els.editor
    case 'debrief':
      return els.debrief
    case 'stats':
      return els.debrief.querySelector('.debrief-stats')
    case 'hint':
      return els.debrief.querySelector('.debrief-hint')
    case 'add':
      return els.debrief.querySelector('.debrief-hint .btn')
    case 'play':
      return els.play
  }
}

/**
 * Кольцо на цель; прокручиваем к ней только когда цель новая, а не на каждую
 * правку холста.
 *
 * Карточка разбора лежит на всей колонке мозга, и всё, что под ней — палитра,
 * холст, «Поехали», — ребёнку не видно. Кольцо вокруг закрытого показывает в
 * пустое место карточки, поэтому пока разбор открыт, показываем только то, что
 * лежит в нём самом («Добавить правило»). Остальное вернётся, когда карточка
 * закроется (`hideCard`).
 */
function point(spot: Spot | ((c: Canvas) => Spot)): void {
  const el = spotEl(spot)
  if (!els.debrief.hidden && !(el && els.debrief.contains(el))) {
    ringOff()
    ringOn = null
    return
  }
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
  else if (waiting === 'run') point('go')
}

function setTask(text: string, mood: Mood, show: (() => void) | null, hot: boolean): void {
  current = text
  els.taskText.textContent = text
  els.taskFace.innerHTML = mascot(mood)
  showFn = show
  els.taskShow.hidden = !show
  els.task.classList.toggle('hot', hot)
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

  if (isSay(step) || isCard(step)) {
    if (isCard(step)) showCard()
    const text = isSay(step) ? step.say : step.card
    const mood = step.mood ?? 'think'
    setTask(text, mood, null, false)
    const target = spotEl(step.at)
    void coach([{
      target: (target as HTMLElement | null) ?? undefined,
      text,
      mood,
      ok: isSay(step) && step.ok ? step.ok : 'Дальше',
    }]).then(() => then(i + 1))
    return
  }

  if (isAsk(step)) {
    if (step.check(canvas())) {
      enter(i + 1)
      return
    }
    const show = step.show
    setTask(step.ask, step.mood ?? 'idle', show
      ? () => {
          sfx('ok')
          editor.setBrain(show)
          hideCard()
          lastRun = null
          stale()
          speak('Вот так')
          onCanvasChange()
        }
      : null, true)
    waiting = 'ask'
    point(step.at)
    speak(step.ask)
    return
  }

  if (isRun(step)) {
    setTask(step.run, 'happy', null, true)
    waiting = 'run'
    point('go')
    speak(step.run)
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
function onCanvasChange(): void {
  if (waiting !== 'ask') return
  const step = lesson.steps[at]
  if (!step || !isAsk(step)) return
  if (step.check(canvas())) {
    sfx('ok')
    enter(at + 1)
    return
  }
  point(step.at)
}

function afterRun(d: Debrief): void {
  const step = lesson.steps[at]
  if (waiting === 'run' && step && isRun(step)) {
    const to = step.route(d)
    if (to) {
      jump(to)
      return
    }
    // Не вышло: разбор (если ребёнок его уже знает), фраза и снова «Поехали».
    if (lesson.debrief) showCard()
    setTask(step.stay, 'oops', null, true)
    speak(step.stay)
    repoint()
    return
  }
  // Заезд не по сценарию — ребёнок нажал сам. Показываем, как на арене, и возвращаем кольцо.
  if (lesson.debrief) showCard()
  repoint()
}

// ─── Бип-помощник ────────────────────────────────────────────────────────────

/**
 * Тот же Бип, что на арене (`assist/modules/arena`): видит задание занятия,
 * мозг и заезд, отвечает на «почему не доехал» и «как удалить блок». Сценарий
 * занятия ведёт по шагам, а помощник отвечает на вопросы — это разные вещи,
 * и раньше в автошколе была только первая. Грузится после блоков, отдельно:
 * страница без него работает целиком.
 */
async function loadAssist(): Promise<void> {
  // Новое занятие — новое задание и своя лестница помощи: помощник ставится заново.
  assist?.destroy()
  assist = null
  assistModule = null
  try {
    const [{ mountAssist }, { createArenaModule }] = await Promise.all([
      import('./assist'),
      import('./assist/modules/arena'),
    ])
    assistModule = createArenaModule({
      challenge: () => challenge,
      brain: () => editor.getBrain(),
      setBrain(b) {
        editor.setBrain(b)
        hideCard()
        lastRun = null
        runsSinceEdit = 0
        stale()
        onCanvasChange()
      },
      watched: () => lastRun !== null,
      problems: () => [...editor.problems(), ...validateBrain(editor.getBrain(), challenge)],
      highlight: (rule) => editor.highlight(rule),
      locate: (spot) => editor.locate(spot),
      button: (name) => (name === 'go' ? els.go : null),
      runsSinceEdit: () => runsSinceEdit,
      league: () => null,
      leagueId: null,
    })
    assist = mountAssist(assistModule, {
      host: $('arena'),
      greeting: 'Робот не доехал? Спроси меня — подскажу, куда смотреть.',
    })
  } catch (err) {
    console.warn('Бип не загрузился', err)
  }
}

// ─── занятия ─────────────────────────────────────────────────────────────────

function paintProgress(): void {
  const n = LESSONS.indexOf(lesson) + 1
  els.taskNo.textContent = `Занятие ${n} из ${LESSONS.length}`
  els.taskTitle.textContent = lesson.title
  const done = doneLessons().filter((id) => LESSONS.some((l) => l.id === id)).length
  els.taskBar.querySelector('i')!.style.width = `${Math.round((done / LESSONS.length) * 100)}%`
}

function loadLesson(l: Lesson): void {
  epoch++
  closeCoach()
  ringOff()
  ringOn = null
  waiting = null
  lesson = l
  challenge = challengeOf(l)
  player?.destroy()
  player = null
  hideCard()
  lastRun = null
  runsSinceEdit = 0
  editor.setBlocks(challenge.blocks, challenge.limits.maxRules)
  editor.setBrain(l.start)
  rebuildView()
  stale()
  paintProgress()
  history.replaceState(null, '', `?${new URLSearchParams({ lesson: l.id })}`)
  enter(0)
  if (loaded) void loadAssist()
}

function celebrateLesson(step: DoneStep): void {
  const next = LESSONS[LESSONS.indexOf(lesson) + 1] ?? null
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
        onClick: () => (next ? loadLesson(next) : graduate()),
      },
      { label: 'Ещё раз', icon: Icon.replay, onClick: () => loadLesson(lesson) },
    ],
  })
}

/** Все занятия пройдены: тур по арене больше не нужен — она вся уже была здесь. */
function graduate(): void {
  markCoachSeen('arena')
  celebrate({
    title: 'Автошкола пройдена!',
    text: 'Ты умеешь собирать мозг, гонять и читать разбор. На арене ждут трассы, случайные карты и турниры лиги',
    stars: 3,
    art: bipArt('happy'),
    actions: [
      {
        label: 'На арену',
        icon: Icon.flag,
        primary: true,
        onClick: () => {
          location.href = '/arena.html'
        },
      },
      {
        label: 'Пройти заново',
        icon: Icon.replay,
        onClick: () => {
          resetSchool()
          loadLesson(LESSONS[0] as Lesson)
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
          loadLesson(l)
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
  if (current) speak(current, { force: true })
  repoint()
}
els.help.addEventListener('click', () => {
  sfx('tap')
  repeat()
})
els.taskSay.addEventListener('click', () => {
  sfx('tap')
  repeat()
})
els.taskShow.addEventListener('click', () => showFn?.())

// ─── старт ───────────────────────────────────────────────────────────────────

paintProgress()
setTask('Секунду, раскладываю блоки…', 'think', null, false)
rebuildView()
stale()

/** Блоки приехали: с этого момента помощник ставится на каждое занятие. */
let loaded = false
void loadEditor().then((ok) => {
  if (!ok) return
  loaded = true
  loadLesson(lesson)
})
