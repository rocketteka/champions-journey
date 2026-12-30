import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/home.css'
import './ui/journey.css'
import { BRAND_CSS, GROWN_ICON, LOGO } from './ui/brand'
import { coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS } from './ui/mascot'
import { mountNav, NAV_AGAIN } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { isDark, themeButton } from './ui/theme'
import { CHAMPIONS, avatarSvg, champion, STAGE_NAMES, toNextStage } from './curriculum/avatars'
import {
  PROGRESS_EVENT, championChosen, championStage, currentLessonN, doneCount, lessonDone,
  markChampionChosen, progress, setChampion, stars, totalStars, unlocked,
} from './curriculum/progress'
import { DINOSAUR_WORLD, SEMESTERS } from './curriculum/semester-1'
import type { CurriculumLesson } from './curriculum/types'
import { homeworkItem } from './lesson/homework'
import type { Journey, JourneyState } from './journey/scene'
import { CHAPTERS, journeyStops, type JourneyStop } from './journey/stops'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Карта пути — первый экран приложения.
 *
 * Одна задача: ребёнок открывает приложение и без единого слова понимает, куда
 * нажать. Для «Мира динозавров» это остров, как на iPad: двенадцать полян с
 * живыми динозаврами, тропа между ними, камера едет вдоль маршрута пальцем.
 * Поверх — карточка выбранного урока с живой моделью робота и одна большая
 * зелёная кнопка, которая ведёт туда же. Остров рисует `journey/scene.ts`,
 * прогресс он не знает — ему сообщают, что открыто и где ребёнок стоит.
 *
 * Второй курс идёт прежним подъёмом снизу вверх на небе; он же — запасной
 * вид, если WebGL в браузере не завёлся.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS + MASCOT_CSS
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
  grown: $('grown'),
  semester: $('semester-name'),
  hero: $('hero'),
  heroChip: $<HTMLButtonElement>('hero-chip'),
  trailCol: $('trail-col'),
  trail: $('trail'),
  mountain: $('trail-mountain') as unknown as SVGSVGElement,
  line: $('trail-line') as unknown as SVGSVGElement,
  nodes: $('nodes'),
  continueTrail: $<HTMLButtonElement>('continue-trail'),
  journey: $('journey'),
  scene: $('jr-scene'),
  landing: $('jr-landing'),
  progress: $('jr-progress'),
  chapter: $('jr-chapter'),
  card: $('jr-card'),
  home: $<HTMLButtonElement>('jr-home'),
  school: $<HTMLAnchorElement>('jr-school'),
  legend: $('jr-legend'),
  zoomOut: $<HTMLButtonElement>('jr-zoom-out'),
  zoomReset: $<HTMLButtonElement>('jr-zoom-reset'),
  zoomIn: $<HTMLButtonElement>('jr-zoom-in'),
  a11y: $('jr-a11y'),
}

els.logo.innerHTML = LOGO
els.help.innerHTML = Icon.help
els.grown.innerHTML = GROWN_ICON
const COURSE_KEY = 'robolab.course'
let semester = SEMESTERS.find((course) => course.id === localStorage.getItem(COURSE_KEY)) ?? DINOSAUR_WORLD
els.semester.textContent = semester.title

function renderCourses(): void {
  for (const host of document.querySelectorAll<HTMLElement>('.courses')) {
    host.replaceChildren(...SEMESTERS.map((course) => {
      const button = document.createElement('button')
      button.className = 'course-button'
      button.textContent = course.title
      button.setAttribute('aria-pressed', String(course.id === semester.id))
      button.onclick = () => {
        if (course.id === semester.id) return
        sfx('tap')
        semester = course
        localStorage.setItem(COURSE_KEY, course.id)
        els.semester.textContent = course.title
        renderAll()
      }
      return button
    }))
  }
}
els.themeSlot.append(themeButton())
mountNav('path')

/** Обложка урока: картинка из набора, по id урока. */
const lessonArt = (lesson: CurriculumLesson): string => `/art/lesson-${lesson.id}.png`

// ─── звук подсказок ──────────────────────────────────────────────────────────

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

// ─── герой ───────────────────────────────────────────────────────────────────

function renderHero(): void {
  const p = progress()
  const c = champion(p.champion)
  const stage = championStage()
  const left = toNextStage(doneCount())
  const inStage = left === 0 ? 1 : 1 - left / (left + 1)
  const total = totalStars()

  els.hero.innerHTML = `
    <div class="hero-top">
      <div class="avatar-box">${avatarSvg(c.id, stage)}</div>
      <div class="hero-body">
        <div class="hero-name">${c.name}</div>
        <div class="hero-rank"><span class="pill sky">${STAGE_NAMES[stage]}</span><span class="muted">ступень ${stage} из 5</span></div>
      </div>
    </div>
    <div class="hero-meter">
      <span class="bar"><i style="width:${Math.round(inStage * 100)}%"></i></span>
      <small>${left === 0 ? 'Ты на вершине ступеней!' : `До следующей ступени: ${left} ${plural(left, 'урок', 'урока', 'уроков')}`}</small>
    </div>
    <div class="hero-foot">
      <span class="stars-count">${Icon.star}<span>${total}</span></span>
      <button class="btn" id="swap">${Icon.replay}<span>Сменить героя</span></button>
    </div>`

  els.heroChip.innerHTML = `
    <span class="chip-face">${avatarSvg(c.id, stage)}</span>
    <b>${c.name}</b>
    <span class="stars-count">${Icon.star}<span>${total}</span></span>`

  const swap = (): void => { sfx('tap'); showPicker() }
  els.hero.querySelector('#swap')?.addEventListener('click', swap)
  els.heroChip.onclick = swap
}

function plural(n: number, one: string, few: string, many: string): string {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 10 || m100 >= 20)) return few
  return many
}

// ─── остров ──────────────────────────────────────────────────────────────────

const STOPS = journeyStops()
let journey: Journey | null = null
let journeyFailed = false
let selected = 0
let zoomValue = 1
/** Сколько шагов в сборке каждого урока — из `public/lessons/index.json`. */
let buildSteps: Record<string, number> = {}
let previewKey = ''

function webglOk(): boolean {
  try {
    const c = document.createElement('canvas')
    return Boolean(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/** Остров показываем только «Миру динозавров» и только если WebGL живой. */
const islandMode = (): boolean => semester.id === DINOSAUR_WORLD.id && !journeyFailed && webglOk()

const tablet = (): boolean => matchMedia('(min-width: 900px) and (orientation: landscape) and (min-height: 600px)').matches
const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches
const touch = (): boolean => matchMedia('(pointer: coarse)').matches

const stopOpen = (stop: JourneyStop): boolean =>
  Boolean(stop.lesson && stop.lesson.ready && unlocked(stop.lesson.n, DINOSAUR_WORLD))
const stopDone = (stop: JourneyStop): boolean => Boolean(stop.lesson && lessonDone(stop.lesson.id))
const currentStop = (): number => currentLessonN(DINOSAUR_WORLD)

function journeyState(): JourneyState {
  return {
    selected,
    current: currentStop(),
    available: new Set(STOPS.filter(stopOpen).map((s) => s.id)),
    completed: new Set(STOPS.filter(stopDone).map((s) => s.id)),
    trailingInset: tablet() ? 360 : 0,
    reduced: reducedMotion(),
    active: !document.hidden,
    night: isDark(),
  }
}

/**
 * Пока ребёнок двигает карту, интерфейс уходит с экрана (`body.roam`,
 * journey.css): шапка, карточка, кнопки и полоса мест закрывают половину
 * острова на телефоне, а разглядывать он хочет именно остров. Прячем сразу,
 * возвращаем не сразу: между двумя рывками пальца карточка не должна мигать.
 */
let roamBack = 0
function roam(on: boolean): void {
  clearTimeout(roamBack)
  if (on) {
    document.body.classList.add('roam')
    return
  }
  roamBack = window.setTimeout(() => document.body.classList.remove('roam'), 650)
}

async function ensureJourney(): Promise<Journey | null> {
  if (journey) return journey
  try {
    const { createJourney } = await import('./journey/scene')
    journey = createJourney(els.scene, STOPS, {
      onSelect: (n) => select(n),
      onZoom: (z) => {
        zoomValue = z
        paintZoom()
      },
      onReady: () => {
        els.landing.classList.add('gone')
        setTimeout(() => { els.landing.hidden = true }, 300)
      },
      onRoam: (on) => roam(on),
    })
    ;(window as unknown as { __journey?: Journey }).__journey = journey
    return journey
  } catch (error) {
    console.warn('Остров не открылся, показываю подъём списком:', error)
    journeyFailed = true
    return null
  }
}

function select(n: number): void {
  if (n === selected) return
  selected = n
  sfx('tap')
  journey?.configure(journeyState())
  renderCard()
  renderChapter()
}

function renderJourney(): void {
  if (!selected) selected = currentStop()
  void ensureJourney().then((j) => {
    if (!j) {
      renderAll()
      return
    }
    j.configure(journeyState())
  })
  renderProgress()
  renderChapter()
  renderCard()
  renderTools()
  renderA11y()
}

function renderProgress(): void {
  const done = STOPS.filter(stopDone).length
  els.progress.innerHTML = `
    <b>${Icon.flag}<span class="short">${done}/12</span><span class="long">${done} из 12 открытий</span></b>
    <span class="jr-ticks">${STOPS.map((s) => `<i class="${stopDone(s) ? 'on' : ''}"></i>`).join('')}</span>`
}

function renderChapter(): void {
  const stop = STOPS[selected - 1] ?? STOPS[0]!
  els.chapter.innerHTML = `${stop.month === 3 ? Icon.flag : Icon.map}<span><small>МЕСЯЦ ${stop.month}</small><b>${CHAPTERS[stop.month - 1]}</b></span>`
}

function renderTools(): void {
  els.home.innerHTML = `${Icon.map}<span>Мой урок · ${currentStop()}</span>`
  els.school.innerHTML = `${Icon.school}<span>Школа кода</span>`
  els.legend.innerHTML = `
    <div class="jr-legend-row"><span class="ok">${Icon.check}Открыто</span><span class="no">${Icon.lock}Ждёт открытия</span></div>
    <small>${touch() ? 'Двигай карту · Приближай двумя пальцами' : 'Двигай карту мышкой · Колёсико листает'}</small>`
  els.zoomOut.innerHTML = MINUS
  els.zoomIn.innerHTML = PLUS
  paintZoom()
}

const MINUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h14" /></svg>'
const PLUS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M5 12h14M12 5v14" /></svg>'

function paintZoom(): void {
  els.zoomReset.textContent = `${Math.round(zoomValue * 100)}%`
  els.zoomOut.disabled = zoomValue <= 0.5
  els.zoomIn.disabled = zoomValue >= 1.6
}

/** Карточка выбранного урока: модель, название, что откроешь, кнопка. */
function renderCard(): void {
  const stop = STOPS[selected - 1] ?? STOPS[0]!
  const open = stopOpen(stop)
  const done = stopDone(stop)
  const current = selected === currentStop()
  const soon = Boolean(stop.lesson && !stop.lesson.ready)
  const kicker = stop.isBoss ? 'БОСС' : stop.isCreative ? 'ТВОЙ ПРОЕКТ' : current ? 'ТВОЙ ХОД' : done ? 'ПРОЙДЕНО' : 'ВПЕРЕДИ'
  const kickerIcon = stop.isBoss ? Icon.trophy : stop.isCreative ? Icon.spark : open ? (done ? Icon.check : Icon.map) : Icon.lock
  const steps = stop.lesson ? buildSteps[stop.lesson.id] : undefined
  const meta = steps ? `WeDo 2.0 · Шагов сборки: ${steps}` : stop.isCreative ? 'WeDo 2.0 · Свободное творчество' : 'WeDo 2.0'

  let preview = els.card.querySelector<HTMLElement>('.jr-preview')
  if (!preview) {
    preview = document.createElement('div')
    preview.className = 'jr-preview'
  }
  const key = stop.lesson?.model ? `${stop.lesson.model}:${open ? 0 : 1}` : `none:${stop.id}`
  if (key !== previewKey) {
    previewKey = key
    preview.replaceChildren()
    preview.dataset.state = stop.lesson?.model ? 'loading' : 'none'
    if (stop.lesson?.model) {
      const frame = document.createElement('iframe')
      frame.title = 'Модель робота. Проведи пальцем, чтобы повернуть.'
      frame.src = `/robot-preview.html?model=${encodeURIComponent(stop.lesson.model)}&locked=${open ? 0 : 1}`
      preview.append(frame)
      const spin = document.createElement('span')
      spin.className = 'jr-preview-spin'
      preview.append(spin)
      const retry = document.createElement('button')
      retry.className = 'btn jr-preview-retry'
      retry.type = 'button'
      retry.innerHTML = `${Icon.replay}<span>Показать модель</span>`
      retry.onclick = () => {
        preview!.dataset.state = 'loading'
        frame.src = frame.src
      }
      preview.append(retry)
    } else {
      const q = document.createElement('span')
      q.className = 'jr-preview-q'
      q.textContent = '?'
      q.setAttribute('aria-label', 'Твой будущий динозавр')
      preview.append(q)
    }
    const tag = document.createElement('span')
    tag.className = 'jr-preview-tag'
    preview.append(tag)
    const hint = document.createElement('span')
    hint.className = 'jr-preview-hint'
    hint.textContent = 'Поверни пальцем'
    preview.append(hint)
  }
  const tag = preview.querySelector('.jr-preview-tag')!
  tag.innerHTML = `<span>${stop.isCreative ? 'ТВОЯ ИДЕЯ' : stop.isBoss ? 'БОСС · T. REX' : open ? 'ТВОЙ РОБОТ' : 'ЖДЁТ ОТКРЫТИЯ'}</span>${stop.isCreative ? Icon.spark : stop.isBoss ? Icon.trophy : open ? Icon.cube : Icon.lock}`

  const text = document.createElement('div')
  text.className = 'jr-text'
  text.innerHTML = `
    <span class="jr-kicker${open ? ' open' : ''}">${kickerIcon}<span>УРОК ${String(selected).padStart(2, '0')} · ${kicker}</span></span>
    <h2 class="jr-title">${stop.title}</h2>
    <span class="jr-meta">${meta}</span>`
  const row = document.createElement('div')
  row.className = 'jr-card-row'
  row.append(preview, text)

  const discovery = document.createElement('p')
  discovery.className = 'jr-discovery'
  discovery.textContent = stop.discovery
  const stages = document.createElement('div')
  stages.className = 'jr-stages'
  stages.innerHTML = `
    <span>${stop.isCreative ? Icon.bulb : Icon.film}${stop.isCreative ? 'Придумай' : 'Смотри'}</span><i></i>
    <span>${Icon.bricks}Собирай</span><i></i>
    <span>${Icon.spark}Оживляй</span>`

  // Урок пройден, а домашка ждёт: напоминание на карточке, дверью на вкладку.
  const hw = stop.lesson ? homeworkItem(stop.lesson.id) : null
  const reminder = hw?.state === 'todo' ? document.createElement('a') : null
  if (reminder && hw) {
    reminder.className = 'jr-homework'
    reminder.href = `/homework.html?lesson=${encodeURIComponent(hw.lesson.id)}`
    reminder.innerHTML = `${Icon.homework}<span><b>Домашка ждёт</b><i></i></span>${Icon.next}`
    reminder.querySelector('i')!.textContent = hw.homework.title
    reminder.setAttribute('aria-label', `Домашка ждёт: ${hw.homework.title}`)
  }

  let action: HTMLElement
  if (open && stop.lesson) {
    const lesson = stop.lesson
    const started = stars(lesson.id) > 0
    const button = document.createElement('button')
    button.className = 'btn primary huge'
    button.id = 'continue'
    button.innerHTML = `${Icon.play}<span>${done ? 'Собрать ещё раз' : stop.isBoss ? 'К испытанию!' : started ? 'Продолжить урок' : 'Начать урок'}</span><span class="spacer"></span>${Icon.next}`
    button.onclick = () => {
      sfx('ok')
      location.href = `/lesson.html?lesson=${encodeURIComponent(lesson.id)}`
    }
    action = button
  } else {
    action = document.createElement('div')
    action.className = 'jr-locked'
    action.id = 'continue'
    const why = soon
      ? 'Этот урок мы ещё готовим. Скоро откроется!'
      : stop.isCreative
        ? (lessonDone('t-rex') ? 'Творческое задание готовится.' : 'Сначала пройди испытание T. rex.')
        : stop.isBoss
          ? 'Пройди первые 10 уроков. T. rex уже ждёт тебя!'
          : `Заверши урок ${selected - 1}, чтобы открыть этого героя.`
    action.innerHTML = `${soon ? Icon.clock : Icon.lock}<span>${why}</span>`
  }
  els.card.replaceChildren(row, discovery, stages, ...(reminder ? [reminder] : []), action)
}

function renderA11y(): void {
  const current = currentStop()
  els.a11y.replaceChildren(...STOPS.map((stop) => {
    const b = document.createElement('button')
    b.type = 'button'
    const state = stop.id === current ? 'текущий' : stopDone(stop) ? 'пройден' : stopOpen(stop) ? 'открыт' : 'закрыт'
    b.textContent = `Урок ${stop.id}, ${stop.title}, ${state}`
    b.setAttribute('aria-pressed', String(stop.id === selected))
    b.onclick = () => {
      select(stop.id)
      journey?.focus(stop.id)
    }
    return b
  }))
}

/*
 * На телефоне карточка урока закрывает половину острова, и палец, который
 * хочет подвинуть карту, ложится на неё. Жест с карточки — мимо кнопок,
 * ссылок и модели «поверни пальцем» — отдаём острову. Только телефон: на
 * планшете карточка прокручивается сама (`touch-action: pan-y`).
 */
els.card.addEventListener('pointerdown', (e) => {
  if (!matchMedia('(max-width: 600px)').matches) return
  if ((e.target as Element).closest('button, a, input, .jr-preview')) return
  journey?.grab(e)
})

els.home.addEventListener('click', () => {
  sfx('tap')
  goHome()
})
// Снова «Путь» в навигации: остров едет к текущему уроку, как кнопка «домой».
addEventListener(NAV_AGAIN, () => goHome())

function goHome(): void {
  selected = currentStop()
  journey?.setZoom(1)
  journey?.configure(journeyState())
  journey?.focus()
  renderCard()
  renderChapter()
}
els.zoomOut.addEventListener('click', () => { sfx('tap'); journey?.setZoom(zoomValue - 0.25) })
els.zoomIn.addEventListener('click', () => { sfx('tap'); journey?.setZoom(zoomValue + 0.25) })
els.zoomReset.addEventListener('click', () => { sfx('tap'); journey?.setZoom(1) })

addEventListener('message', (event: MessageEvent) => {
  if (event.origin !== location.origin) return
  const preview = els.card.querySelector<HTMLElement>('.jr-preview')
  const frame = preview?.querySelector('iframe')
  if (!frame || event.source !== frame.contentWindow) return
  const data = event.data as { journeyPreview?: string; model?: string } | null
  if (data?.journeyPreview !== 'ready' && data?.journeyPreview !== 'error') return
  if (data.model !== new URL(frame.src).searchParams.get('model')) return
  if (preview && preview.dataset.state !== 'none') preview.dataset.state = data.journeyPreview
})

void fetch('/lessons/index.json')
  .then((r) => (r.ok ? r.json() : null))
  .then((index: { lessons?: { id: string; steps?: number }[] } | null) => {
    if (!index?.lessons) return
    buildSteps = Object.fromEntries(index.lessons.filter((l) => l.steps).map((l) => [l.id, l.steps!]))
    if (islandMode()) renderCard()
  })
  .catch(() => {})

// Тема и «уменьшение движения» меняются без перезагрузки — остров это слышит.
new MutationObserver(() => journey?.configure(journeyState())).observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => journey?.configure(journeyState()))
matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => journey?.configure(journeyState()))
document.addEventListener('visibilitychange', () => journey?.configure(journeyState()))

// ─── подъём списком ──────────────────────────────────────────────────────────

/** Змейка: уроки идут не колонкой, а серпантином — так это читается подъёмом. */
const LANES = [0.3, 0.52, 0.72, 0.5]

function nodeState(lesson: CurriculumLesson): 'done' | 'current' | 'open' | 'soon' | 'locked' {
  if (lessonDone(lesson.id)) return 'done'
  if (!unlocked(lesson.n, semester)) return 'locked'
  if (!lesson.ready) return 'soon'
  return lesson.n === currentLessonN(semester) ? 'current' : 'open'
}

function renderTrail(): void {
  const current = currentLessonN(semester)
  els.nodes.replaceChildren()

  // Снизу вверх: первый урок внизу экрана, двенадцатый — на вершине.
  const climbing = [...semester.lessons].reverse()

  const summit = document.createElement('div')
  summit.className = 'summit'
  summit.innerHTML = `<img src="/art/summit.png" alt="" draggable="false" /><span class="pill gold">${Icon.flag}<span>Вершина курса</span></span>`
  els.nodes.append(summit)

  for (const lesson of climbing) {
    const row = document.createElement('div')
    row.className = 'node-row'

    const state = nodeState(lesson)
    const lane = LANES[(lesson.n - 1) % LANES.length] ?? 0.5
    const button = document.createElement('button')
    button.className = `node ${state}${lane > 0.6 ? ' lane-left' : ''}`
    button.style.left = `${lane * 100}%`
    button.dataset.n = String(lesson.n)
    button.setAttribute('aria-label', `Урок ${lesson.n}. ${lesson.title}`)

    const got = stars(lesson.id)
    // Герой стоит там, где ребёнок остановился, — даже если урок ещё готовится.
    const here = lesson.n === current && state !== 'done'
    const mark = state === 'locked' ? Icon.lock : state === 'soon' ? Icon.clock : state === 'done' ? Icon.check : ''
    button.innerHTML = `
      <span class="node-tile">
        <img class="node-art" src="${lessonArt(lesson)}" alt="" draggable="false" />
        <span class="node-num">${lesson.n}</span>
        ${mark ? `<span class="node-mark">${mark}</span>` : ''}
        ${here ? `<span class="node-me">${avatarSvg(progress().champion, championStage())}</span>` : ''}
      </span>
      <span class="stars">${Array.from({ length: lesson.stages?.length ?? 3 }, (_, i) => i + 1).map((i) => `<span class="${i <= got ? 'on' : ''}">${Icon.star}</span>`).join('')}</span>
      <span class="node-caption">${lesson.title}</span>`

    // Звёзды красим классом на самой svg — иначе цвет не доедет до иконки.
    button.querySelectorAll('.stars span').forEach((wrap, i) => {
      if (i < got) wrap.querySelector('svg')?.classList.add('on')
    })

    button.addEventListener('click', () => openLesson(lesson, state, button))
    row.append(button)
    els.nodes.append(row)
  }

  requestAnimationFrame(() => {
    drawTrail(current)
    scrollToCurrent()
  })
}

/** Тропа между узлами: пройденная часть зелёная, остальная серая. */
function drawTrail(current: number): void {
  if (els.trailCol.hidden) return
  const box = els.trail.getBoundingClientRect()
  const points = new Map<number, { x: number; y: number }>()
  for (const node of els.nodes.querySelectorAll<HTMLElement>('.node')) {
    const r = node.querySelector('.node-tile')!.getBoundingClientRect()
    points.set(Number(node.dataset.n), { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 })
  }
  const ordered = [...points.entries()].sort((a, b) => a[0] - b[0]).map(([, p]) => p)
  els.line.replaceChildren()
  drawMountain(box.width, box.height)
  if (ordered.length < 2) return

  // Плавная тропа: между плитками — дуга, а не ломаная.
  const curve = (pts: { x: number; y: number }[]): string =>
    pts.map((p, i) => {
      if (i === 0) return `M${p.x.toFixed(1)} ${p.y.toFixed(1)}`
      const a = pts[i - 1]!
      const my = ((a.y + p.y) / 2).toFixed(1)
      return `C${a.x.toFixed(1)} ${my} ${p.x.toFixed(1)} ${my} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`
    }).join(' ')

  els.line.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`)
  els.line.innerHTML = `<path class="path-bg" d="${curve(ordered)}" /><path class="path-done" d="${curve(ordered.slice(0, Math.max(1, current)))}" />`

  drawMountain(box.width, box.height)
}

/**
 * Гора за тропой: два склона и облака. Вершина стоит там же, где вершина
 * семестра, склоны уходят вниз к первому уроку, и подъём читается подъёмом.
 * Полупрозрачно — плитки уроков лежат поверх и должны читаться первыми.
 */
function drawMountain(w: number, h: number): void {
  els.mountain.setAttribute('viewBox', `0 0 ${w} ${h}`)
  els.mountain.setAttribute('preserveAspectRatio', 'none')
  const x = (k: number) => (w * k).toFixed(1)
  const y = (k: number) => (h * k).toFixed(1)
  const cloud = (cx: number, cy: number, s: number): string =>
    `<g fill="var(--panel)" opacity="0.75">
       <ellipse cx="${x(cx)}" cy="${y(cy)}" rx="${s * 1.6}" ry="${s}" />
       <ellipse cx="${(w * cx - s * 1.1).toFixed(1)}" cy="${(h * cy + s * 0.3).toFixed(1)}" rx="${s * 1.1}" ry="${s * 0.8}" />
       <ellipse cx="${(w * cx + s * 1.2).toFixed(1)}" cy="${(h * cy + s * 0.35).toFixed(1)}" rx="${s * 1.2}" ry="${s * 0.75}" />
     </g>`
  els.mountain.innerHTML = `
    <defs>
      <linearGradient id="far" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--place-path)" stop-opacity="0.2" />
        <stop offset="100%" stop-color="var(--place-path)" stop-opacity="0" />
      </linearGradient>
      <linearGradient id="near" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="var(--act)" stop-opacity="0.22" />
        <stop offset="100%" stop-color="var(--act)" stop-opacity="0.04" />
      </linearGradient>
    </defs>
    <path d="M${x(-0.2)} ${y(1)} L${x(0.12)} ${y(0.3)} L${x(0.26)} ${y(0.5)} L${x(0.5)} ${y(0.06)} L${x(0.74)} ${y(0.48)} L${x(0.9)} ${y(0.28)} L${x(1.2)} ${y(1)} Z" fill="url(#far)" />
    <path d="M${x(-0.1)} ${y(1)} L${x(0.2)} ${y(0.62)} L${x(0.36)} ${y(0.74)} L${x(0.5)} ${y(0.34)} L${x(0.66)} ${y(0.7)} L${x(0.82)} ${y(0.58)} L${x(1.1)} ${y(1)} Z" fill="url(#near)" />
    ${cloud(0.14, 0.12, 22)}
    ${cloud(0.86, 0.2, 18)}
    ${cloud(0.22, 0.46, 16)}
    ${cloud(0.8, 0.62, 20)}`
}

function scrollToCurrent(): void {
  const node = els.nodes.querySelector<HTMLElement>('.node.current, .node.soon, .node.open')
  node?.scrollIntoView({ block: 'center', behavior: 'instant' as ScrollBehavior })
}

// ─── переходы ────────────────────────────────────────────────────────────────

function openLesson(lesson: CurriculumLesson, state: ReturnType<typeof nodeState>, node?: HTMLElement): void {
  if (state === 'locked' || state === 'soon') {
    sfx('nope')
    node?.classList.add('shake')
    setTimeout(() => node?.classList.remove('shake'), 340)
    const text = state === 'locked'
      ? 'Сначала пройди урок, который ниже.'
      : 'Этот урок мы ещё готовим. Скоро откроется!'
    speak(text, { force: true })
    void coach([{ target: node, text, mood: state === 'locked' ? 'think' : 'oops', ok: 'Ладно' }])
    return
  }
  sfx('ok')
  location.href = `/lesson.html?lesson=${encodeURIComponent(lesson.id)}`
}

function renderContinueTrail(): void {
  const n = currentLessonN(semester)
  const lesson = semester.lessons.find((l) => l.n === n) ?? semester.lessons[0]
  if (!lesson) return
  const started = stars(lesson.id) > 0
  els.continueTrail.innerHTML = `${Icon.play}<span class="cont-text"><span>${started ? 'Продолжить' : 'Начать'}</span><small>${lesson.title}</small></span><img class="cont-art" src="${lessonArt(lesson)}" alt="" draggable="false" />`
  els.continueTrail.onclick = () => openLesson(lesson, nodeState(lesson))
}

// ─── выбор героя ─────────────────────────────────────────────────────────────

function showPicker(): void {
  const back = document.createElement('div')
  back.id = 'pick'
  back.innerHTML = `
    <div class="pick-card">
      <h2>Выбери героя</h2>
      <p class="sub">Он пойдёт с тобой наверх и будет расти вместе с тобой</p>
      <div class="pick-grid">
        ${CHAMPIONS.map((c) => `
          <button class="pick-one" data-id="${c.id}">
            ${avatarSvg(c.id, 1)}
            <span>${c.name}</span>
          </button>`).join('')}
        <button class="pick-one soon" disabled><img src="/art/empty-shelf.png" alt="" /><span>скоро</span></button>
      </div>
      <button class="btn primary huge" id="pick-ok">${Icon.check}<span>Вперёд!</span></button>
    </div>`
  document.body.append(back)

  let chosen = progress().champion
  const paint = (): void => {
    for (const b of back.querySelectorAll<HTMLElement>('.pick-one[data-id]')) {
      b.classList.toggle('on', b.dataset.id === chosen)
    }
  }
  paint()
  speak('Выбери героя. Он пойдёт с тобой наверх.', { force: true })

  for (const b of back.querySelectorAll<HTMLButtonElement>('.pick-one[data-id]')) {
    b.addEventListener('click', () => {
      chosen = b.dataset.id ?? chosen
      sfx('tap')
      paint()
    })
  }
  back.querySelector('#pick-ok')?.addEventListener('click', () => {
    setChampion(chosen)
    markChampionChosen()
    sfx('unlock')
    back.remove()
    void tour()
  })
}

// ─── знакомство ──────────────────────────────────────────────────────────────

function tour(force = false): Promise<void> {
  const island = islandMode()
  const steps: CoachStep[] = island
    ? [
        { target: '#jr-card', text: 'Вот твой урок. Динозавр уже ждёт тебя на острове.', mood: 'happy' },
        { target: '#continue', text: 'Жми большую зелёную кнопку. Она всегда ведёт туда, где ты остановился.', mood: 'think' },
        { text: touch() ? 'Двигай остров пальцем — и увидишь всех динозавров. Нажми на любого, чтобы узнать о нём.' : 'Двигай остров мышкой или колёсиком — и увидишь всех динозавров. Нажми на любого, чтобы узнать о нём.', mood: 'cheer' },
        { target: '#hero-chip', text: 'Это твой герой. Проходишь уроки — он растёт и получает снаряжение.', mood: 'cheer' },
        { target: '.nav', text: 'А тут другие места: мастерская, игры и арена. Загляни, когда захочешь.', mood: 'idle' },
        { target: '#voice', text: 'Если что-то непонятно — жми на динамик, и я прочитаю вслух.', mood: 'idle' },
      ]
    : [
        { target: '.node.current, .node.open', text: 'Вот твой урок. Он светится — значит, тебе сюда.', mood: 'happy' },
        { target: '#continue-trail', text: 'Или просто жми большую зелёную кнопку. Она всегда ведёт туда, где ты остановился.', mood: 'think' },
        { target: '#hero-chip', text: 'Это твой герой. Проходишь уроки — он растёт и получает снаряжение.', mood: 'cheer' },
        { target: '.nav', text: 'А тут другие места: мастерская, игры и арена. Загляни, когда захочешь.', mood: 'idle' },
        { target: '#voice', text: 'Если что-то непонятно — жми на динамик, и я прочитаю вслух.', mood: 'idle' },
      ]
  return force ? coach(steps) : coachOnce(island ? 'home-island' : 'home', steps)
}

// ─── старт ───────────────────────────────────────────────────────────────────

function renderAll(): void {
  renderHero()
  renderCourses()
  const island = islandMode()
  document.body.classList.toggle('journey', island)
  els.journey.hidden = !island
  els.trailCol.hidden = island
  if (island) {
    renderJourney()
  } else {
    renderTrail()
    renderContinueTrail()
  }
}

addEventListener(PROGRESS_EVENT, () => {
  // Прогресс изменился — ребёнок стоит на новом уроке: остров едет к нему.
  selected = currentStop()
  renderAll()
  journey?.focus()
})
addEventListener('resize', () => {
  if (islandMode()) journey?.configure(journeyState())
  else drawTrail(currentLessonN(semester))
})
els.help.addEventListener('click', () => void tour(true))

renderAll()

if (!championChosen()) showPicker()
else void tour()
