import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/player.css'
import './ui/slides.css'
import './ui/homework.css'
import { BRAND_CSS } from './ui/brand'
import { CELEBRATE_CSS, celebrate } from './ui/celebrate'
import { closeCoach, coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS, bipArt } from './ui/mascot'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'
import { avatarSvg, STAGE_NAMES, stageFor } from './curriculum/avatars'
import {
  doneCount, lessonProgress, markStage, progress, rememberStep, stars,
} from './curriculum/progress'
import { DEV_UNLOCK } from './curriculum/dev-unlock'
import { lessonById } from './curriculum/semester-1'
import type { StageId } from './curriculum/types'
import { loadLesson } from './lesson/catalog'
import { loadDeck } from './lesson/deck'
import { homeworkItem } from './lesson/homework'
import { programFor } from './lesson/programs'
import { openHomeworkSheet } from './ui/homework-card'
import type { Lesson, LessonTab } from './lesson/types'
import { createBuildStage, type BuildStage } from './player/build'
import type { CodeHardware, CodeStage } from './player/code'
import { createSlidesStage, type SlidesStage } from './player/slides'
import { createVideoStage, type VideoStage } from './player/video'
import type { WedoPilotStage } from './player/wedo-pilot'
import type { AssistHandle } from './assist'
import type { LessonScreen } from './assist/modules/lesson'
import { NativeBridgeTransport, hasNativeBridge } from './transport/native-bridge'
import { returnToMap } from './native/lesson-bridge'
import { startNativeProgress } from './native/progress-bridge'
import { askLandscape, freeScreen } from './native/screen-bridge'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Урок целиком: смотрим → сборка → программа.
 *
 * Первая часть бывает двух видов. Ролик (`player/video.ts`) — если у урока
 * только он. Колода слайдов (`player/slides.ts`) — если в curriculum.json у
 * урока есть `deck`: картинки, ролик, модель, вопросы, и Бип проговаривает
 * каждый слайд. Для прогресса это одна и та же часть `watch`.
 *
 * Страница знает про три части и про то, в каком порядке их проходят. Сами
 * части живут в `src/player/` и друг про друга не знают — так проще менять
 * любую из них по отдельности, а их будут менять: ролики появятся, сборка
 * приедет из нового .rcx, палитра блоков подрастёт к четвёртому уроку.
 *
 * Порядок частей жёсткий, и это не техническое ограничение, а метод: пока не
 * посмотрел — не понимаешь, что строишь; пока не собрал — нечего оживлять.
 * Назад вернуться можно всегда, вперёд перепрыгнуть — нет.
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
  back: $<HTMLButtonElement>('back'),
  name: $('lesson-name'),
  rail: $('rail'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),
  buildMode: $<HTMLButtonElement>('btn-mode'),
  watch: $('stage-watch'),
  deck: $('stage-deck'),
  player: $('player'),
  watchActions: $('watch-actions'),
  build: $('stage-build'),
  code: $('stage-code'),
  turn: $('turn-phone'),
  turnArt: $('turn-art'),
  turnText: $('turn-text'),
  hubBtn: $<HTMLButtonElement>('connect'),
  homeworkBtn: $<HTMLButtonElement>('homework-btn'),
  error: $('lesson-error'),
}

els.back.innerHTML = Icon.home
els.help.innerHTML = Icon.help
els.themeSlot.append(themeButton())

els.back.addEventListener('click', () => { closeCoach(); void returnToMap() })

/**
 * Внутри приложения выход с урока рисует сама оболочка — крестик поверх
 * страницы (`ios/RoboLab/Views/LessonView.swift`), и карта там нативная.
 *
 * Своя кнопка «домой» в этом случае не просто лишняя. Она садится в тот же
 * угол, что и крестик, — на айфоне они перекрывают друг друга и стоймя, и
 * лёжа, — а ведёт при этом не назад к карте, а на веб-карту внутри того же
 * WKWebView, мимо нативной. Прячем её и освобождаем угол крестику.
 */
if (hasNativeBridge()) document.body.classList.add('in-app')

// ─── голос ───────────────────────────────────────────────────────────────────

function paintVoice(): void {
  els.voice.innerHTML = voiceOn() ? Icon.sound : Icon.mute
  els.voice.classList.toggle('on', voiceOn())
}
if (!speechSupported()) els.voice.hidden = true
paintVoice()
els.voice.addEventListener('click', () => { setVoiceOn(!voiceOn()); paintVoice(); sfx('tap') })

// ─── урок ────────────────────────────────────────────────────────────────────

/**
 * Каким способом собирать: `3d` — живой моделью, `pictures` — картинками.
 *
 * Выбор липкий и лежит в localStorage: на планшете адресной строки нет, руками
 * параметр не подставишь, а сравнивать режимы надо не по одному разу. Задать
 * можно и адресом (`?build=pictures`) — тогда выбор запомнится.
 */
const BUILD_MODE_KEY = 'robolab.buildMode'
/**
 * На какой части открыться после перезагрузки.
 *
 * Переключатель режима перезагружает страницу, а обычный выбор части — «первая
 * незаконченная» — после этого уводил на «программируем»: сборка-то уже
 * зачтена. Ребёнок (и тестировщик) жал кнопку рядом со сборкой и оказывался в
 * редакторе. Поэтому перед перезагрузкой запоминаем, где стояли.
 */
const OPEN_STAGE_KEY = 'robolab.openStage'
type BuildMode = '3d' | 'pictures'

/**
 * На каком шаге ребёнок стоит — отдельно для каждого режима.
 *
 * У модели двадцать восемь шагов, у картинок пятьдесят семь: это разная
 * разбивка одной и той же сборки, и общий номер шага для них бессмысленный.
 * Переключился на картинки, ушёл вперёд, вернулся к модели — и оказался бы не
 * там, где остановился. Поэтому у каждого режима своя закладка.
 *
 * Общий `progress.step` при этом продолжаем писать: он уезжает в облако и
 * отвечает на вопрос «далеко ли ребёнок вообще ушёл», а не «какой кадр».
 */
const stepKey = (mode: BuildMode): string => `robolab.step.${lessonItem.id}.${mode}`

function startStep(mode: BuildMode): number {
  if (lessonItem.synchronizedBuild) return lessonProgress(lessonItem.id).step ?? 0
  const saved = localStorage.getItem(stepKey(mode))
  if (saved !== null && Number.isFinite(Number(saved))) return Math.max(0, Number(saved))
  return lessonProgress(lessonItem.id).step ?? 0
}

function keepStep(mode: BuildMode, index: number): void {
  if (!lessonItem.synchronizedBuild) localStorage.setItem(stepKey(mode), String(index))
  rememberStep(lessonItem.id, index)
}

function buildMode(): BuildMode {
  const fromUrl = new URLSearchParams(location.search).get('build')
  if (fromUrl === 'pictures' || fromUrl === '3d') {
    localStorage.setItem(BUILD_MODE_KEY, fromUrl)
    return fromUrl
  }
  return localStorage.getItem(BUILD_MODE_KEY) === 'pictures' ? 'pictures' : '3d'
}

const wanted = new URLSearchParams(location.search).get('lesson')
const item = wanted ? lessonById(wanted) : undefined

if (!item) {
  void returnToMap()
  throw new Error('урок не выбран')
}

const lessonItem = item
els.name.textContent = `${lessonItem.n}. ${lessonItem.title}`
document.title = `CJ — ${lessonItem.title}`

// ─── домашка ─────────────────────────────────────────────────────────────────

/**
 * Домашка живёт в шапке на части «программируем» — кнопкой с домиком, которую
 * видно с первой минуты, а не после всех галочек. Нажал — лист с заданием.
 * Точка на кнопке горит, пока задание ждёт; отметил «Сделал!» — гаснет.
 */
const homework = () => homeworkItem(lessonItem.id)

function paintHomeworkBtn(): void {
  const item = homework()
  els.homeworkBtn.hidden = !item || at !== 'code'
  if (!item) return
  els.homeworkBtn.innerHTML = `${Icon.homework}${item.state === 'todo' ? '<i class="dot"></i>' : ''}`
  els.homeworkBtn.classList.toggle('waits', item.state === 'todo')
}
els.homeworkBtn.addEventListener('click', () => {
  const item = homework()
  if (!item) return
  sfx('tap')
  openHomeworkSheet(item, { onChange: paintHomeworkBtn })
})

/** Части урока в том порядке, в каком их проходят. */
const ALL_PARTS: ReadonlyArray<{ id: StageId; label: string; icon: string }> = [
  { id: 'watch', label: 'Смотрим', icon: Icon.film },
  { id: 'build', label: 'Собираем', icon: Icon.bricks },
  { id: 'code', label: 'Программируем', icon: Icon.puzzle },
]
const PARTS = ALL_PARTS.filter((part) => !lessonItem.stages || lessonItem.stages.includes(part.id))

let at: StageId = 'watch'
let video: VideoStage | null = null
let slides: SlidesStage | null = null
let build: BuildStage | null = null
let code: CodeStage | null = null
/** Программа пилота «Оживим Диму» — у неё Бип урока, а не Бип кубиков. */
let pilot: WedoPilotStage | null = null
let lessonData: Lesson | null = null
let buildTab: LessonTab | null = null

const isDone = (stage: StageId): boolean => Boolean(lessonProgress(lessonItem.id)[stage])

/** Часть открыта, если все предыдущие пройдены. Пройденные открыты всегда. */
function reachable(stage: StageId): boolean {
  if (DEV_UNLOCK) return true
  const i = PARTS.findIndex((p) => p.id === stage)
  if (i <= 0) return true
  if (isDone(stage) && !(stage === 'build' && PARTS.at(-1)?.id === 'build')) return true
  return PARTS.slice(0, i).every((p) => isDone(p.id))
}

function renderRail(): void {
  els.rail.replaceChildren()
  for (const [i, part] of PARTS.entries()) {
    if (i > 0) {
      const link = document.createElement('span')
      link.className = `rail-link${isDone(PARTS[i - 1]!.id) ? ' done' : ''}`
      els.rail.append(link)
    }
    const button = document.createElement('button')
    const state = at === part.id ? ' on' : isDone(part.id) ? ' done' : ''
    button.className = `rail-step${state}`
    button.id = `rail-${part.id}`
    button.setAttribute('aria-label', part.label)
    // Недоступную часть не гасим: погашенная кнопка выглядит сломанной.
    // Она остаётся серой и живой, а на нажатие мотает головой и объясняет
    // голосом (в `goTo`), что сначала надо закончить предыдущую.
    const open = reachable(part.id)
    button.setAttribute('aria-disabled', String(!open))
    button.innerHTML = `${isDone(part.id) && at !== part.id ? Icon.check : part.icon}<span class="label">${part.label}</span>`
    button.addEventListener('click', () => {
      if (open) sfx('tap')
      else {
        button.classList.add('shake')
        setTimeout(() => button.classList.remove('shake'), 340)
      }
      void goTo(part.id)
    })
    els.rail.append(button)
  }
}

// ─── переключение частей ─────────────────────────────────────────────────────

async function goTo(stage: StageId): Promise<void> {
  if (!reachable(stage)) {
    sfx('nope')
    speak('Сначала закончи то, что до этого.', { force: true })
    return
  }
  video?.stop()
  slides?.stop()
  build?.leave()
  code?.leave()

  // Блокам нужна ширина, ролику и сборке — нет. Просим повернуть телефон
  // только там, где это правда меняет дело, и сразу отпускаем на выходе.
  if (stage === 'code' && lessonItem.id !== 'dimetrodon') askLandscape()
  else freeScreen()

  at = stage
  const hasDeck = Boolean(lessonItem.deck)
  els.watch.hidden = stage !== 'watch' || hasDeck
  els.deck.hidden = stage !== 'watch' || !hasDeck
  els.build.hidden = stage !== 'build'
  els.code.hidden = stage !== 'code'
  paintHomeworkBtn()
  renderRail()

  if (stage === 'watch') await showWatch()
  if (stage === 'build') await showBuild()
  if (stage === 'code') await showCode()
  // Кружок хаба живёт в общей шапке, а нужен только на части «программируем».
  // Показываем после showCode: до неё code.ts ещё не нарисовал в нём иконку.
  els.hubBtn.hidden = stage !== 'code' || lessonItem.id === 'dimetrodon'
  paintTurn()
  void paintAssist()
}

// ─── часть 1 ─────────────────────────────────────────────────────────────────

async function showWatch(): Promise<void> {
  if (lessonItem.deck) { await showSlides(lessonItem.deck); return }
  if (!video) {
    video = createVideoStage({
      host: els.player,
      actions: els.watchActions,
      lesson: lessonItem,
      poster: `/lessons/${lessonItem.id}/thumb.jpg`,
      watched: isDone('watch'),
      onWatched: () => finishStage('watch'),
      onNext: () => void goTo('build'),
    })
  } else {
    video.reset()
  }
  void tour('watch')
}

/**
 * Слайды вместо ролика. Колода приезжает динамическим импортом: у слайдов
 * с кодом могут быть свои зависимости, а карте пути они ни к чему.
 */
async function showSlides(name: string): Promise<void> {
  if (slides) { slides.reset(); return }
  if (name === 'dimetrodon-pilot') {
    const { createPilotIntro } = await import('./player/pilot-intro')
    const { loadPilotMedia } = await import('./lesson/pilot-media')
    slides = createPilotIntro({ host: els.deck, assets: await loadPilotMedia(), lessonId: lessonItem.id, watched: isDone('watch'), onWatched: () => finishStage('watch'), onNext: () => void goTo('build') })
    void tour('pilot')
    return
  }
  try {
    const deck = await loadDeck(name)
    slides = createSlidesStage({
      host: els.deck,
      deck,
      lessonId: lessonItem.id,
      watched: isDone('watch'),
      onWatched: () => finishStage('watch'),
      onNext: () => void goTo('build'),
    })
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error))
    return
  }
  void tour('slides')
}

// ─── часть 2 ─────────────────────────────────────────────────────────────────

async function showBuild(): Promise<void> {
  if (build) { build.render(); return }

  // Урок с моделью собирается живой моделью LDraw, и тогда ему не нужен ни
  // lesson.json, ни картинки шагов. three весит полмегабайта, поэтому он
  // приезжает динамическим импортом — уроку на картинках он не нужен вовсе.
  if (lessonItem.model && buildMode() === '3d') {
    try {
      const { createBuild3dStage } = await import('./player/build3d')
      if (lessonItem.synchronizedBuild) lessonData = lessonData ?? await loadLesson(lessonItem.id)
      const pages = lessonData?.tabs.find((tab) => tab.kind === 'build')?.steps
      build = await createBuild3dStage({
        model: lessonItem.model,
        lessonId: lessonItem.id,
        title: lessonItem.title,
        timeline: lessonItem.synchronizedBuild ? pages?.map((page) => ({
          n: page.n, modelStep: page.modelStep ?? -1, addsParts: page.addsParts ?? true, hint: page.hint,
          partStates: page.partStates,
        })) : undefined,
        startAt: startStep('3d'),
        onStep: (index) => keepStep('3d', index),
        onDone: () => finishStage('build'),
      })
    } catch (error) {
      fail(error instanceof Error ? error.message : String(error))
      return
    }

    paintModeButton()

    void tour('build3d')
    return
  }

  try {
    lessonData = lessonData ?? (await loadLesson(lessonItem.id))
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error))
    return
  }
  buildTab = lessonData.tabs.find((t) => t.kind === 'build' && t.steps.length > 0) ?? null
  if (!buildTab) {
    fail('В этом уроке пока нет инструкции по сборке.')
    return
  }

  build = createBuildStage({
    lesson: lessonData,
    tab: buildTab,
    startAt: startStep('pictures'),
    onStep: (index) => keepStep('pictures', index),
    onDone: () => finishStage('build'),
    // Модель размечена по тем же страницам — значит, на любой странице можно
    // показать, как детали встанут, живой моделью.
    model: lessonItem.synchronizedBuild ? lessonItem.model : undefined,
  })

  paintModeButton()

  void tour('build')
}

// ─── часть 3 ─────────────────────────────────────────────────────────────────

async function showCode(): Promise<void> {
  if (code) { code.resize(); return }

  if (lessonItem.id === 'dimetrodon') {
    const { createWedoPilot } = await import('./player/wedo-pilot')
    const { loadPilotMedia } = await import('./lesson/pilot-media')
    pilot = createWedoPilot(els.code, () => finishStage('code'), await loadPilotMedia())
    code = pilot
    return
  }

  // Blockly весит больше мегабайта — тянем его только сюда и только один раз.
  const { createCodeStage } = await import('./player/code')
  const program = programFor(lessonItem.id)
  let hardware: CodeHardware
  if (lessonItem.hardware === 'wedo') {
    const [{ SmartHub }, { WEDO_CONNECTION }] = await Promise.all([
      import('./hub/smarthub'), import('./protocol/uuids'),
    ])
    hardware = { hardware: 'wedo', hub: new SmartHub(hasNativeBridge() ? new NativeBridgeTransport(WEDO_CONNECTION) : undefined) }
  } else {
    const { PrimeHub } = await import('./hub/prime-hub')
    hardware = { hardware: 'spike', hub: new PrimeHub(hasNativeBridge() ? new NativeBridgeTransport() : undefined) }
  }
  code = await createCodeStage({
    ...hardware,
    lessonId: lessonItem.id,
    program,
    goal: program?.goal ?? lessonItem.about,
    alreadyDone: isDone('code'),
    onDone: () => finishStage('code'),
  })

  // Дверь в школу кода: те же кубики на живом динозавре, без хаба.
  const school = document.getElementById('code-school')
  if (school) school.innerHTML = `${Icon.school}<span>Школа кода</span>`

  // Тур по редактору — после знакомства с кубиками: сначала «что такое кубик»,
  // потом «где он лежит». Не ждём тут: страница должна дорисоваться сразу.
  const stage = code
  void stage.introDone.then(() => tour('code')).then(() => {
    // Про домашку — отдельным ключом: тур по редактору у старых учеников уже
    // показан, а кнопка в шапке для них новая. Есть не у каждого урока.
    if (homework()) return coachOnce('homework.btn', HOMEWORK_STEP)
    return undefined
  })
}

// ─── Бип урока ───────────────────────────────────────────────────────────────

/**
 * Бип на частях урока, у которых нет своего помощника: «смотрим» (ролик,
 * слайды, история Димы) и программа пилота «Оживим Диму». У сборки и у
 * кубиков Бип свой — он встаёт внутри их сцены (`player/build.ts`,
 * `player/code.ts`), и второе лицо рядом было бы лишним.
 *
 * Панель одна на урок и лежит в `#stage-host`: плеер меняется, а разговор с
 * Бипом — нет. Какой плеер на виду, модуль спрашивает функцией.
 */
let lessonAssist: AssistHandle | null = null
let assistLoading: Promise<AssistHandle | null> | null = null

function lessonScreen(): LessonScreen | null {
  if (at === 'watch') {
    const deck = slides
    if (deck?.scene && deck.element) return { scene: () => deck.scene!(), story: () => deck.story?.() ?? [], element: (n) => deck.element!(n) }
    return video
  }
  if (at === 'code') return pilot
  return null
}

const assistHere = (): boolean => (at === 'watch' || (at === 'code' && pilot !== null)) && els.error.hidden === true

function loadAssist(): Promise<AssistHandle | null> {
  assistLoading ??= (async () => {
    try {
      const [{ mountAssist }, { createLessonModule }] = await Promise.all([import('./assist'), import('./assist/modules/lesson')])
      lessonAssist = mountAssist(
        createLessonModule({
          lesson: { id: lessonItem.id, title: lessonItem.title, about: lessonItem.about, hardware: lessonItem.hardware === 'wedo' ? 'wedo' : 'spike' },
          screen: lessonScreen,
          watched: () => isDone(at),
        }),
        { host: $('stage-host'), greeting: 'Что-то непонятно? Спроси меня — про мультик, задание или что делать дальше.' },
      )
      return lessonAssist
    } catch (error) {
      console.warn('[lesson] Бип урока не загрузился:', error)
      return null
    }
  })()
  return assistLoading
}

async function paintAssist(): Promise<void> {
  if (!assistHere()) { lessonAssist?.hide(); return }
  const handle = await loadAssist()
  if (assistHere()) handle?.show()
  else handle?.hide()
}

// ─── знакомство ──────────────────────────────────────────────────────────────

/**
 * Туры по частям урока. Кнопки у всех двенадцати уроков одни и те же, поэтому
 * тур показывается один раз на все уроки, а не в каждом заново: раньше ключ
 * был с id урока, и ребёнок слушал про зелёную стрелку в каждом уроке.
 * Повторить — «?» в шапке, он зовёт тот же тур для текущей части.
 */
type TourId = 'watch' | 'slides' | 'pilot' | 'build3d' | 'build' | 'code' | 'pilot-code'

const HOMEWORK_STEP: CoachStep[] = [
  { target: '#homework-btn', text: 'А это домашка — что сделать дома после урока. Я напомню о ней, когда закончишь.', mood: 'happy' },
]

function tourSteps(id: TourId): CoachStep[] {
  switch (id) {
    case 'watch':
      return [{ target: '#play', text: 'Сначала посмотрим, что мы сегодня построим. Жми на зелёный кружок!', mood: 'happy' }]
    case 'slides':
      return [
        { target: '#deck-start', text: 'Жми на зелёный кружок — я расскажу, кого мы сегодня построим.', mood: 'happy' },
        { target: '#deck-next', text: 'Дальше листай пальцем или жми зелёную стрелку. На каждой картинке я что-нибудь расскажу.', mood: 'think' },
      ]
    case 'pilot':
      return [
        { target: '.dima-play:not([hidden])', text: 'Жми на зелёный кружок — начнётся мультик про Диму.', mood: 'happy' },
        { target: '.dima-seek', text: 'Дима спрятался! Нажми туда, где видно его оранжевый парус.', mood: 'think' },
        { target: '.dima-piece:not([hidden])', text: 'Нажми на кусочек скелета, а потом на пустое место в картинке.', mood: 'think' },
        { target: '.dima-repeat', text: 'Не расслышал? Эта кнопка повторит.', mood: 'idle' },
        { target: '.dima-next:not([disabled])', text: 'Готово — жми зелёную стрелку, идём дальше.', mood: 'happy' },
        { target: '.dima-build', text: 'Всё посмотрели! Жми — будем собирать Диму.', mood: 'cheer' },
      ]
    case 'pilot-code':
      return [
        { target: '.dima-connection', text: 'Включи хаб и нажми «Подключить». Хаба нет — жми «На экране».', mood: 'think' },
        { target: '.dima-manual:not([hidden]) .dima-hold', text: 'Держи зелёную кнопку — робот идёт. Отпусти — стоп.', mood: 'happy' },
        { target: '.dima-program:not([hidden]) .dima-palette', text: 'Поставь команды по порядку: мотор, ждём, стоп.', mood: 'think' },
        { target: '.dima-program:not([hidden]) .dima-durations', text: 'Точки — сколько секунд ждать. Потом жми «Пуск».', mood: 'idle' },
      ]
    case 'build3d':
      return [
        { target: '#next', text: 'Собрал шаг — жми зелёную стрелку. Ошибся — жми серую назад.', mood: 'think' },
        { target: '#callout', text: 'Вот сколько деталей нужно прямо сейчас. Найди их в коробке.', mood: 'idle' },
        { target: '#model-view', text: 'Новые детали мигают жёлтым — вот куда их ставить. Модель крутится сама, а пальцем её можно повернуть.', mood: 'happy' },
        { target: '#btn-parts', text: 'Эта кнопка выключает жёлтое мигание, если хочешь разглядеть настоящий цвет.', mood: 'idle' },
        { target: '#btn-rotate', text: 'Закрутил и не поймёшь, где что? Жми сюда — станет как в инструкции.', mood: 'think' },
      ]
    case 'build':
      return [
        { target: '#next', text: 'Собрал шаг — жми зелёную стрелку. Ошибся — жми серую назад.', mood: 'think' },
        { target: '#callout', text: 'Вот детали, которые нужны прямо сейчас. Найди их в коробке.', mood: 'idle' },
        { target: '#btn-parts', text: 'А эта кнопка показывает, как деталь должна встать на место.', mood: 'happy' },
      ]
    case 'code': {
      const program = programFor(lessonItem.id)
      return [
        { target: '.blocklyFlyout', text: 'Здесь лежат кубики. Тащи их вправо и складывай друг под друга.', mood: 'think' },
        { target: '#code-school', text: 'Первый раз с кубиками? Жми сюда — я научу на живом динозавре, без хаба.', mood: 'happy' },
        // Лесенка есть не у каждого урока: шаг без цели coach выбросит сам.
        ...(program?.guide?.length
          ? [{ target: '#guide', text: 'А это лесенка: собирай по одному блоку сверху вниз. Нажми на ступеньку — покажу, где лежит блок.', mood: 'happy' as const }]
          : []),
        { target: '#connect', text: 'Включи хаб на модели и нажми сюда — они познакомятся.', mood: 'idle' },
        { target: '#run', text: 'Готово? Жми большую зелёную кнопку — модель оживёт.', mood: 'happy' },
        { target: '#checks', text: 'Проверь по списку, что всё работает, и отметь галочки. За это дадут звезду!', mood: 'cheer' },
      ]
    }
  }
}

/** Старые отметки были `build.<урок>`: кто видел тур хоть в одном уроке, тот его видел. */
const LEGACY_TOUR: Record<TourId, string> = { watch: 'watch.', slides: 'slides.', pilot: 'pilot.', build3d: 'build.', build: 'build.', code: 'code.', 'pilot-code': 'pilot-code.' }

function tour(id: TourId, force = false): Promise<void> {
  if (force) return coach(tourSteps(id))
  const key = `lesson.${id}`
  // Переносим старые отметки в общую на устройство — дальше её, как и все
  // остальные, заберёт себе первый ребёнок (`coachSeen` в ui/coach.ts).
  try {
    const legacy = `robolab.coach.${LEGACY_TOUR[id]}`
    for (let i = 0; i < localStorage.length; i++) {
      if (localStorage.key(i)?.startsWith(legacy)) {
        localStorage.setItem(`robolab.coach.${key}`, '1')
        break
      }
    }
  } catch { /* нет хранилища — просто покажем */ }
  // После тура части — один раз на ребёнка: где живёт Бип. Фраза одна на все
  // части, поэтому и отметка одна: услышал на ролике — на сборке не повторяем.
  return coachOnce(key, tourSteps(id)).then(async () => {
    await new Promise((r) => setTimeout(r, 400))
    if (onScreen(BEEP_STEP)) await coachOnce('lesson.beep', [BEEP_STEP])
  })
}

/** Какой тур у части урока, которая сейчас на экране. */
function currentTour(): TourId {
  if (at === 'watch') return lessonItem.deck === 'dimetrodon-pilot' ? 'pilot' : lessonItem.deck ? 'slides' : 'watch'
  if (at === 'build') return lessonItem.model && buildMode() === '3d' ? 'build3d' : 'build'
  return pilot ? 'pilot-code' : 'code'
}

/** Шаг тура виден на экране: цель есть в разметке и не спрятана. */
function onScreen(step: CoachStep): boolean {
  if (!step.target) return true
  const el = typeof step.target === 'string' ? document.querySelector<HTMLElement>(step.target) : step.target
  return Boolean(el && el.getClientRects().length > 0)
}

/** Последний шаг любого тура: где живёт Бип, если спросить хочется словами. */
const BEEP_STEP: CoachStep = { target: '#stage-host > .assist-fab:not([hidden]), .build-stage > .assist-fab:not([hidden]), .code-main .assist-fab:not([hidden])', text: 'А если что-то непонятно — нажми на меня и спроси. Я подскажу.', mood: 'happy' }

// ─── награда ─────────────────────────────────────────────────────────────────

/**
 * Часть урока закончена. Звезда, хлопок и одна кнопка дальше — ребёнок не
 * должен решать, что делать после победы, он должен её праздновать.
 */
/**
 * Раньше пройденная часть молчала: нажал «дальше» на последнем шаге во второй
 * раз — и ничего. Для ребёнка это «кнопка сломалась». Теперь праздник
 * показывается каждый раз; звезда при этом даётся только один раз —
 * `markStage` повторно ничего не пишет.
 */
function finishStage(stage: StageId): void {
  const before = stageFor(doneCount())
  markStage(lessonItem.id, stage)
  renderRail()

  const got = stars(lessonItem.id)
  const grew = stageFor(doneCount()) > before

  if (stage === 'watch') {
    celebrate({
      title: 'Посмотрели!',
      text: 'Теперь соберём эту модель своими руками.',
      stars: got,
      mood: 'happy',
      auto: 6,
      actions: [{ label: 'Собираем!', icon: Icon.bricks, primary: true, onClick: () => void goTo('build') }],
    })
    return
  }

  if (stage === 'build' && PARTS.at(-1)?.id === 'build') {
    celebrate({
      title: 'Модель готова!', text: 'Ты собрал модель. Можно рассмотреть её со всех сторон.',
      stars: got, mood: 'cheer',
      actions: [{ label: 'На карту пути', icon: Icon.home, primary: true, onClick: () => { void returnToMap() } }],
    })
    return
  }

  if (stage === 'build') {
    celebrate({
      title: 'Модель готова!',
      text: 'Осталось самое интересное — научить её двигаться.',
      stars: got,
      mood: 'cheer',
      auto: 6,
      actions: [{ label: 'Программируем!', icon: Icon.puzzle, primary: true, onClick: () => void goTo('code') }],
    })
    return
  }

  // Третья звезда — урок пройден целиком.
  const stage5 = stageFor(doneCount())
  const grewText = grew ? `Твой герой вырос: теперь он ${STAGE_NAMES[stage5].toLowerCase()}!` : 'Три звезды из трёх. Так держать!'
  // Домашка напоминает о себе прямо на празднике: после «на карту» о ней
  // забывают. Первая кнопка открывает задание листом, карта — вторая.
  const item = homework()
  paintHomeworkBtn()
  celebrate({
    title: 'Урок пройден!',
    text: item ? `${grewText} А дома тебя ждёт задание: «${item.homework.title}».` : grewText,
    stars: 3,
    art: grew ? avatarSvg(progress().champion, stage5) : undefined,
    mood: 'cheer',
    actions: item
      ? [
        { label: 'Что сделать дома', icon: Icon.homework, primary: true, onClick: () => { openHomeworkSheet(item, { onChange: paintHomeworkBtn }) } },
        { label: 'На карту пути', icon: Icon.home, onClick: () => { void returnToMap() } },
      ]
      : [
        { label: 'На карту пути', icon: Icon.home, primary: true, onClick: () => { void returnToMap() } },
        { label: 'Остаться здесь', icon: Icon.puzzle, onClick: () => undefined },
      ],
  })
}

// ─── ошибки ──────────────────────────────────────────────────────────────────

/**
 * Урок не открылся. Причина уходит в консоль разработчика, а не на экран:
 * ребёнку она не поможет, а прочитать её он всё равно не сможет. На экране —
 * Бип, две фразы («не из-за тебя», «скоро починится») и дорога на карту.
 */
function fail(message: string): void {
  console.warn('[lesson] урок не открылся:', message)
  els.error.hidden = false
  els.error.innerHTML = `
    <div class="error-face">${bipArt('oops')}</div>
    <h2>Урок пока не открывается</h2>
    <p>Это не из-за тебя. Мы уже чиним — загляни чуть позже.</p>
    <button class="btn primary huge" id="error-home">${Icon.home}<span>На карту пути</span></button>`
  els.error.querySelector('#error-home')?.addEventListener('click', () => { closeCoach(); void returnToMap() })
  speak('Урок пока не открывается. Это не из-за тебя, мы уже чиним.', { force: true })
}

// ─── старт ───────────────────────────────────────────────────────────────────

/**
 * Переключатель «модель / картинки».
 *
 * Живёт в углу сцены, рядом с кнопками вида, потому что меняет ровно то же —
 * как показана сборка. На кнопке нарисован тот режим, в который она переключит:
 * жмёшь картинку — получаешь картинки. Показываем её только там, где есть оба
 * варианта, то есть у уроков с моделью.
 *
 * Перезагружаем страницу целиком: сборка держит сцену three и полсотни
 * объектов, и снести её вместе со страницей честнее, чем разбирать руками.
 * Место в сборке при этом не теряется — у каждого режима своя закладка.
 */
function paintModeButton(): void {
  if (!lessonItem.model) return
  els.buildMode.hidden = false
  const on3d = buildMode() === '3d'
  els.buildMode.innerHTML = `${on3d ? Icon.photo : Icon.cube}<span>${on3d ? '2D' : '3D'}</span>`
  const label = on3d ? 'Показать 2D инструкцию' : 'Показать 3D модель'
  els.buildMode.title = label
  els.buildMode.setAttribute('aria-label', label)
}

if (lessonItem.model) {
  els.buildMode.addEventListener('click', () => {
    const nextMode = buildMode() === '3d' ? 'pictures' : '3d'
    localStorage.setItem(BUILD_MODE_KEY, nextMode)
    sessionStorage.setItem(OPEN_STAGE_KEY, at)
    sfx('tap')
    const url = new URL(location.href)
    url.searchParams.set('build', nextMode)
    location.replace(url)
  })
}

/**
 * «?» — что где на этом экране, и в конце — где Бип.
 *
 * Раньше «?» звал тур по кнопкам, которых на экране могло не быть: у истории
 * Димы нет ни `#deck-start`, ни `#deck-next`, тур выбрасывал все шаги, и
 * кнопка молчала. Теперь берём только видимые шаги; не осталось ни одного —
 * «?» открывает Бипа: спросить словами всегда можно.
 */
els.help.addEventListener('click', () => {
  closeCoach()
  sfx('tap')
  // На программе «?» — сначала знакомство с кубиками, потом тур по редактору:
  // для нечитающего это и есть справка.
  if (at === 'code' && code && !pilot) { void code.showIntro().then(() => tour('code', true)); return }
  const steps = tourSteps(currentTour()).filter(onScreen)
  if (onScreen(BEEP_STEP)) steps.push(BEEP_STEP)
  if (steps.length === 0 || (steps.length === 1 && steps[0] === BEEP_STEP)) {
    if (lessonAssist && assistHere()) { lessonAssist.open(); return }
    speak('Слушай меня и жми на зелёное — я подскажу, что делать.', { force: true })
    return
  }
  void coach(steps)
})

/**
 * «Поверни телефон» вместо редактора, пока телефон стоит стоймя.
 *
 * Внутри приложения экран поворачивается сам и этот экран мелькает разве что
 * на миг. В браузере повернуть его нельзя ничем: `screen.orientation.lock` в
 * Safari на iOS не реализован. Поэтому просьба нужна в любом случае — иначе
 * ребёнок в браузере упирался бы в холст шириной в половину блока.
 *
 * Порог тот же, что у раскладки в `player.css`: где кончается телефон стоймя,
 * там начинается пригодная для блоков ширина.
 */
const TIGHT = matchMedia('(orientation: portrait) and (max-width: 700px)')

let asked = false

function paintTurn(): void {
  const show = at === 'code' && lessonItem.id !== 'dimetrodon' && TIGHT.matches
  els.turn.hidden = !show
  els.code.classList.toggle('behind-turn', show)

  if (show) {
    if (!els.turnArt.childElementCount) els.turnArt.innerHTML = bipArt('think')
    // Тому, кто ещё не читает, картинки телефона мало: просьбу надо сказать.
    // Один раз за заход, иначе она повторяется на каждом дрожании размера.
    if (!asked) { asked = true; speak(els.turnText.textContent ?? '', { force: true }) }
    return
  }

  asked = false
  // Пересчитать холст после того, как он снова стал видимым: пока он лежал
  // под просьбой, Blockly мерил себя по спрятанному элементу.
  if (at === 'code') code?.resize()
}

TIGHT.addEventListener('change', paintTurn)

addEventListener('resize', () => { if (at === 'code') code?.resize() })

addEventListener('keydown', (e) => {
  if (e.key === 'Escape') { closeCoach(); return }
  if (at === 'watch' && slides) {
    if (e.key === 'ArrowRight') { slides.go(1); e.preventDefault() }
    if (e.key === 'ArrowLeft') { slides.go(-1); e.preventDefault() }
    return
  }
  if (at !== 'build') return
  if (e.key === 'ArrowRight' || e.key === ' ') { document.getElementById('next')?.click(); e.preventDefault() }
  if (e.key === 'ArrowLeft') { document.getElementById('prev')?.click(); e.preventDefault() }
})

/**
 * Открываем ту часть, на которой ребёнок остановился, а не всегда первую.
 *
 * Внутри приложения на iOS прогресс приходит из нативной части, и спросить его
 * надо до того, как выбрана часть: иначе ребёнку откроется «Смотрим» по уже
 * просмотренному ролику, а через миг экран сам перескочит на сборку.
 * В браузере мост отсутствует и вызов заканчивается сразу.
 */
void (async () => {
  await startNativeProgress()
  const requested = new URLSearchParams(location.search).get('stage')
  const asked = (requested ?? sessionStorage.getItem(OPEN_STAGE_KEY)) as StageId | null
  sessionStorage.removeItem(OPEN_STAGE_KEY)
  const start: StageId = asked && PARTS.some((p) => p.id === asked) && reachable(asked)
    ? asked
    : (PARTS.find((part) => !isDone(part.id)) ?? PARTS.at(-1)!).id
  await goTo(start)
})()
