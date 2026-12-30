import type {
  CoverSlide, Deck, FinishSlide, ImageSlide, ModelSlide, Picture, QuizSlide, Slide, SlideContext, VideoSlide,
} from '../lesson/deck'
import { Icon } from '../ui/icons'
import { bipArt, mascot, type Mood } from '../ui/mascot'
import { sfx } from '../ui/sound'
import { speak, speechSupported, stopSpeaking } from '../ui/speak'
import type { ModelView } from './deck3d'
import type { Button, Scene } from '../../shared/assist-lesson/local.ts'

/**
 * Первая часть урока слайдами: ребёнок листает, Бип рассказывает.
 *
 * Устроено как книжка с картинками, а не как презентация: на слайде одна
 * вещь, под ней Бип с двумя строками, снизу стрелки и полоса «сколько
 * осталось». Листать можно пальцем в любую сторону и стрелками — это те же
 * стрелки, что потом на части «собираем», и стоят они на том же месте.
 *
 * Дорожка — обычный горизонтальный скролл с привязкой к слайдам
 * (`scroll-snap`): свайп на планшете делает браузер, а нам остаётся понять, на
 * каком слайде остановились, и позвать `enter`. Своя механика жестов тут была
 * бы хуже родной — родная умеет инерцию, отскок и не спорит с вращением модели.
 *
 * Голос — главный канал. Каждый слайд проговаривается при открытии, а кнопка
 * с динамиком повторяет. Самый первый слайд молчит до нажатия зелёного
 * круга: до первого касания браузер всё равно не даст звука, и кнопка «начать»
 * заодно объясняет, что здесь будут говорить.
 */

export interface SlidesStage {
  /** Показать заново, когда вернулись на первую часть. */
  reset(): void
  /** Ребёнок ушёл на другую часть: заглушить голос, ролик и модели. */
  stop(): void
  /** Перелистнуть на `delta` слайдов (клавиши со стрелками). */
  go(delta: number): void
  /** Что сейчас на экране — для Бипа (`assist/modules/lesson.ts`). */
  scene?(): Scene
  /** Что урок рассказывает целиком, по порядку. */
  story?(): string[]
  /** Кнопка экрана, на которую Бип показывает кольцом; нет на экране — `null`. */
  element?(name: Button): Element | null
}

export interface SlidesStageOptions {
  readonly host: HTMLElement
  readonly deck: Deck
  readonly lessonId: string
  /** Уже проходили раньше. */
  readonly watched: boolean
  readonly onWatched: () => void
  readonly onNext: () => void
}

const REDUCED = matchMedia('(prefers-reduced-motion: reduce)')

const esc = (text: string): string =>
  text.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c)

/**
 * Картинка слайда: рисунок как есть, фотография — с классом `photo` и
 * запасным рисунком в `data-fallback`. Запасной подхватывает `wireFallbacks`,
 * когда файл фото не отдался.
 */
function picture(p: Picture, cls: string): string {
  if (typeof p === 'string') return `<img class="${cls}" src="${p}" alt="" draggable="false" />`
  const fallback = p.fallback ? ` data-fallback="${p.fallback}"` : ''
  const focus = p.focus ? ` style="object-position:${esc(p.focus)}"` : ''
  return `<img class="${cls} photo" src="${p.photo}"${fallback}${focus} alt="" draggable="false" />`
}

/** Фото не загрузилось — на его место встаёт рисунок. */
function wireFallbacks(root: HTMLElement): void {
  for (const img of root.querySelectorAll<HTMLImageElement>('img[data-fallback]')) {
    img.addEventListener('error', () => {
      img.classList.remove('photo')
      img.removeAttribute('style')
      img.src = img.dataset.fallback ?? ''
      delete img.dataset.fallback
    }, { once: true })
  }
}

export function createSlidesStage(options: SlidesStageOptions): SlidesStage {
  const { host, deck } = options
  host.dataset.deck = deck.id
  const slides = deck.slides
  const slideKey = `robolab.slide.${options.lessonId}`

  host.innerHTML = `
    <div class="deck-track" id="deck-track" aria-live="polite"></div>
    <div class="deck-nav">
      <button class="icon-btn big" id="deck-prev" title="Назад" aria-label="Предыдущий слайд">${Icon.prev}</button>
      <span class="bar" id="deck-bar"><i></i></span>
      <span class="deck-count tnum" id="deck-count"></span>
      <button class="icon-btn" id="deck-say" title="Повторить" aria-label="Повторить вслух">${Icon.speaker}</button>
      <button class="icon-btn big primary" id="deck-next" title="Дальше" aria-label="Следующий слайд">${Icon.next}</button>
    </div>`

  const track = host.querySelector<HTMLElement>('#deck-track')!
  const prev = host.querySelector<HTMLButtonElement>('#deck-prev')!
  const next = host.querySelector<HTMLButtonElement>('#deck-next')!
  const sayBtn = host.querySelector<HTMLButtonElement>('#deck-say')!
  const bar = host.querySelector<HTMLElement>('#deck-bar > i')!
  const count = host.querySelector<HTMLElement>('#deck-count')!
  if (!speechSupported()) sayBtn.hidden = true

  let index = 0
  let done = options.watched
  /** Ребёнок нажал «начать» — с этого момента слайды говорят сами. */
  let started = options.watched
  let narration: HTMLAudioElement | null = null

  // ─── голос ─────────────────────────────────────────────────────────────────

  /**
   * Проговорить слайд: записью, если она есть, иначе синтезом. Предыдущая
   * реплика обрывается — ребёнок листает быстрее, чем робот читает.
   */
  function say(slide: Slide, force = false): void {
    hush()
    if (slide.audio) {
      narration = new Audio(slide.audio)
      narration.play().catch(() => speak(slide.say, { force }))
      return
    }
    speak(slide.say, { force })
  }

  function hush(): void {
    stopSpeaking()
    narration?.pause()
    narration = null
  }

  // ─── слайды ────────────────────────────────────────────────────────────────

  interface Mounted {
    readonly el: HTMLElement
    readonly face: HTMLElement
    /** Слайд открылся. Первый раз — ещё и подгрузить тяжёлое (модель). */
    enter?: () => void
    /** Слайд ушёл с экрана: остановить ролик, кадры модели. */
    leave?: () => void
    dispose?: () => void
    /** Задание слайда выполнено (вопрос отвечен). */
    solved?: boolean
    video?: HTMLVideoElement | null
    videoFailed?: boolean
  }

  const mounted: Mounted[] = slides.map((slide, i) => build(slide, i))
  track.replaceChildren(...mounted.map((m) => m.el))

  function setMood(m: Mounted, mood: Mood): void {
    m.face.innerHTML = mascot(mood)
  }

  function context(m: Mounted): SlideContext {
    return {
      speak: (text) => { hush(); speak(text, { force: true }) },
      sfx,
      mood: (mood) => setMood(m, mood),
    }
  }

  function build(slide: Slide, i: number): Mounted {
    const el = document.createElement('article')
    el.className = `slide kind-${slide.kind}`
    el.dataset.i = String(i)
    el.innerHTML = `
      <div class="slide-card">
        <div class="slide-media"></div>
        <div class="slide-text">
          <div class="slide-face">${mascot(slide.mood ?? 'think')}</div>
          <div class="slide-words">
            <h2></h2>
            ${slide.text ? '<p></p>' : ''}
          </div>
        </div>
      </div>`
    el.querySelector('h2')!.textContent = slide.title
    const p = el.querySelector('p')
    if (p) p.textContent = slide.text ?? ''

    const media = el.querySelector<HTMLElement>('.slide-media')!
    const face = el.querySelector<HTMLElement>('.slide-face')!
    const m: Mounted = { el, face }

    switch (slide.kind) {
      case 'cover': mountCover(media, slide); break
      case 'image': mountImage(media, slide); break
      case 'video': mountVideo(m, media, slide); break
      case 'model': mountModelSlide(m, media, slide); break
      case 'quiz': mountQuiz(m, media, slide); break
      case 'custom': {
        media.classList.add('custom')
        const cleanup = slide.mount(media, context(m))
        if (cleanup) m.dispose = cleanup
        break
      }
      case 'finish': mountFinish(m, media, slide); break
    }
    wireFallbacks(el)
    return m
  }

  /** Обложка: картинка и большой зелёный круг. Нажал — Бип заговорил. */
  function mountCover(media: HTMLElement, slide: CoverSlide): void {
    media.innerHTML = `
      ${picture(slide.art, 'slide-art float')}
      <button class="player-play" id="deck-start" aria-label="Начать">${Icon.play}</button>`
    media.querySelector('#deck-start')!.addEventListener('click', () => {
      started = true
      sfx('tap')
      say(slide, true)
      next.classList.add('pulse')
    })
  }

  function mountImage(media: HTMLElement, slide: ImageSlide): void {
    if (typeof slide.art === 'string' || 'photo' in slide.art) {
      media.innerHTML = picture(slide.art, 'slide-art')
      return
    }
    const pics = slide.art
    media.innerHTML = `<div class="slide-pics">${pics
      .map((pic) => `<figure>${picture(pic.src, '')}<figcaption></figcaption></figure>`)
      .join('')}</div>`
    media.querySelectorAll('figcaption').forEach((cap, i) => { cap.textContent = pics[i]?.label ?? '' })
  }

  /**
   * Ролик — тот же плеер, что был первой частью: зелёный круг поверх обложки,
   * настоящий `<video>` по нажатию. Нет файла — честная заглушка «черновик».
   */
  function mountVideo(m: Mounted, media: HTMLElement, slide: VideoSlide): void {
    media.classList.add('video')
    // Ролик из Firestore/Storage узнаётся при открытии слайда; пока не узнали —
    // кнопка ждёт, а не показывает заглушку, которая тут же сменится видео.
    const pending = slide.film ? import('../backend/films').then(({ filmFor }) => filmFor(slide.film!)) : Promise.resolve(null)
    const src = slide.src
    media.innerHTML = `
      ${src ? `<video playsinline preload="metadata" ${slide.poster ? `poster="${slide.poster}"` : ''} src="${src}"></video>` : ''}
      <div class="slide-video-cover">
        ${slide.art ? `<img class="slide-art float" src="${slide.art}" alt="" draggable="false" />` : ''}
        ${src || slide.film ? '' : '<span class="pill hold">Черновик ролика</span>'}
        <button class="player-play" aria-label="Смотреть">${Icon.play}</button>
      </div>`
    let video = media.querySelector('video')
    m.video = video
    const cover = media.querySelector<HTMLElement>('.slide-video-cover')!
    const play = media.querySelector<HTMLButtonElement>('.player-play')!
    let alive = true

    const wire = (v: HTMLVideoElement): void => {
      v.addEventListener('ended', () => {
        sfx('ok')
        cover.hidden = false
        v.controls = false
        play.innerHTML = Icon.replay
      })
      v.addEventListener('error', () => {
        // Файл обещан, но не отдался: не чёрный квадрат, а та же заглушка.
        m.videoFailed = true
        m.video = null
        v.remove()
        video = null
        cover.hidden = false
        cover.insertAdjacentHTML('afterbegin', '<span class="pill hold">Черновик ролика</span>')
      })
    }
    if (video) wire(video)
    if (slide.film) {
      void pending.then((film) => {
        if (!alive) return
        if (!film) {
          cover.insertAdjacentHTML('afterbegin', '<span class="pill hold">Черновик ролика</span>')
          return
        }
        const v = document.createElement('video')
        v.playsInline = true
        v.preload = 'metadata'
        if (film.poster) v.poster = film.poster
        v.src = film.url
        media.prepend(v)
        video = v
        m.video = v
        wire(v)
      })
    }

    play.addEventListener('click', () => {
      sfx('tap')
      hush()
      if (!video) {
        // Ролика нет — Бип рассказывает сам то, что в нём было бы.
        speak(slide.say, { force: true })
        return
      }
      cover.hidden = true
      video.controls = true
      void video.play()
    })
    m.leave = () => { alive = false; video?.pause() }
  }

  /**
   * Модель: three.js приезжает динамическим импортом, и только когда до
   * слайда долистали. Полмегабайта ради картинки, которую могут не открыть,
   * тянуть заранее незачем.
   */
  function mountModelSlide(m: Mounted, media: HTMLElement, slide: ModelSlide): void {
    media.classList.add('model')
    media.innerHTML = `
      <div class="slide-3d" id="slide-3d-${m.el.dataset.i}"></div>
      <span class="pill sky slide-hint">${Icon.replay}<span>Покрути пальцем</span></span>
      <div class="slide-3d-wait">${Icon.cube}</div>
      <button class="icon-btn slide-3d-reset" title="Как было" aria-label="Вернуть как было" hidden>${Icon.replay}</button>`
    const box = media.querySelector<HTMLElement>('.slide-3d')!
    const wait = media.querySelector<HTMLElement>('.slide-3d-wait')!
    const reset = media.querySelector<HTMLButtonElement>('.slide-3d-reset')!

    let view: ModelView | null = null
    let loading: Promise<void> | null = null

    const load = (): Promise<void> => {
      loading ??= import('./deck3d')
        .then(({ mountModel }) => mountModel(box, slide.model))
        .then((v) => { view = v; wait.hidden = true; reset.hidden = false; v.start() })
        .catch((error) => {
          console.warn('[slides] модель не открылась:', error)
          wait.innerHTML = bipArt('oops')
        })
      return loading
    }

    reset.addEventListener('click', () => { sfx('tap'); view?.reset() })
    m.enter = () => { if (view) view.start(); else void load() }
    m.leave = () => view?.stop()
    m.dispose = () => view?.dispose()
  }

  /**
   * Вопрос: картинки-ответы плитками. Верный — зелёный и «дзынь», неверный —
   * трясётся и Бип просит ещё. Ничего не запирает: слайд можно пролистать,
   * не ответив, — это разговор, а не экзамен.
   */
  function mountQuiz(m: Mounted, media: HTMLElement, slide: QuizSlide): void {
    media.classList.add('quiz-media')
    media.innerHTML = `<div class="quiz">${slide.options
      .map((o, i) => `<button class="quiz-opt" type="button" data-i="${i}">${picture(o.art, '')}<span></span></button>`)
      .join('')}</div>`
    const buttons = [...media.querySelectorAll<HTMLButtonElement>('.quiz-opt')]
    buttons.forEach((b, i) => { b.querySelector('span')!.textContent = slide.options[i]?.label ?? '' })

    let solved = false
    let calm = 0
    for (const button of buttons) {
      button.addEventListener('click', () => {
        if (solved) return
        const option = slide.options[Number(button.dataset.i)]
        if (!option) return
        hush()
        clearTimeout(calm)
        if (option.right) {
          solved = true
          m.solved = true
          button.classList.add('right')
          for (const other of buttons) if (other !== button) other.classList.add('dim')
          setMood(m, 'cheer')
          sfx('ok')
          speak(slide.right, { force: true })
          next.classList.add('pulse')
        } else {
          button.classList.remove('wrong')
          void button.offsetWidth
          button.classList.add('wrong')
          setMood(m, 'oops')
          sfx('nope')
          speak(slide.wrong, { force: true })
          calm = window.setTimeout(() => setMood(m, 'think'), 1600)
        }
      })
    }
  }

  /** Последний слайд: Бип крупно и одна зелёная кнопка дальше. */
  function mountFinish(m: Mounted, media: HTMLElement, slide: FinishSlide): void {
    media.innerHTML = `<div class="slide-bip">${bipArt('happy')}</div>`
    const words = m.el.querySelector<HTMLElement>('.slide-words')!
    const button = document.createElement('button')
    button.className = 'btn primary huge'
    button.id = 'deck-finish'
    button.innerHTML = `${Icon.bricks}<span>${slide.button ?? 'Собираем!'}</span>`
    button.addEventListener('click', () => {
      sfx('tap')
      hush()
      if (!done) {
        done = true
        options.onWatched()
      } else {
        options.onNext()
      }
    })
    words.append(button)
  }

  // ─── листание ──────────────────────────────────────────────────────────────

  const width = (): number => track.clientWidth || 1

  function scrollTo(i: number, smooth: boolean): void {
    track.scrollTo({ left: i * width(), behavior: smooth && !REDUCED.matches ? 'smooth' : 'auto' })
  }

  function paintNav(): void {
    prev.disabled = index === 0
    // На последнем слайде «дальше» некуда: там своя зелёная кнопка.
    next.hidden = index === slides.length - 1
    next.classList.remove('pulse')
    bar.style.width = `${((index + 1) / slides.length) * 100}%`
    count.innerHTML = `${index + 1} / ${slides.length}<small>слайд</small>`
  }

  function enter(i: number): void {
    const from = mounted[index]
    if (index !== i) from?.leave?.()
    index = i
    localStorage.setItem(slideKey, String(i))
    paintNav()
    const to = mounted[i]
    to?.enter?.()
    const slide = slides[i]
    // Обложка ждёт зелёного круга; остальные говорят сами, раз ребёнок листает.
    if (slide && (started || i > 0)) say(slide)
  }

  /**
   * Куда докрутили: слайд, ближе всего к левому краю дорожки.
   *
   * Пока едет плавный скролл по нашей же кнопке, промежуточные положения
   * не считаются: иначе на полпути дорожка «возвращалась» бы на прежний слайд,
   * Бип начинал бы его заново и тут же обрывал. `goal` — куда едем; доехали —
   * снова слушаем скролл ради свайпов пальцем.
   */
  let goal: number | null = null
  // Считаем прямо в обработчике: одно деление, а сам `scroll` браузер и так
  // шлёт не чаще кадра. Откладывать на requestAnimationFrame незачем.
  track.addEventListener('scroll', () => {
    const i = Math.min(slides.length - 1, Math.max(0, Math.round(track.scrollLeft / width())))
    if (goal !== null) {
      if (i === goal) goal = null
      return
    }
    if (i !== index) enter(i)
  }, { passive: true })
  // Оборвать плавный скролл может только палец или колесо: с этого момента
  // дорожке снова верим, где бы она ни остановилась.
  for (const type of ['pointerdown', 'touchstart', 'wheel'] as const) {
    track.addEventListener(type, () => { goal = null }, { passive: true })
  }

  function go(delta: number): void {
    const to = index + delta
    if (to < 0 || to >= slides.length) return
    sfx('step')
    goal = to
    scrollTo(to, true)
    // Не ждём, пока скролл доедет: голос и счётчик должны отозваться на нажатие сразу.
    enter(to)
  }

  prev.addEventListener('click', () => go(-1))
  next.addEventListener('click', () => go(1))
  sayBtn.addEventListener('click', () => {
    const slide = slides[index]
    if (!slide) return
    started = true
    sfx('tap')
    say(slide, true)
  })

  // Повернули планшет — слайды стали другой ширины, докручиваем до текущего.
  new ResizeObserver(() => scrollTo(index, false)).observe(track)

  // ─── старт ─────────────────────────────────────────────────────────────────

  const saved = Number(localStorage.getItem(slideKey))
  const startAt = Number.isFinite(saved) && saved > 0 && saved < slides.length ? saved : 0
  requestAnimationFrame(() => {
    scrollTo(startAt, false)
    enter(startAt)
  })

  // ─── для Бипа ──────────────────────────────────────────────────────────────

  /** Что на экране: слайд, его слова, задание и ролик. Читает `assist/modules/lesson.ts`. */
  function scene(): Scene {
    const slide = slides[index]!
    const m = mounted[index]
    const video = m?.video ?? null
    const quiz = slide.kind === 'quiz' ? slide : null
    return {
      part: 'watch',
      screen: slide.kind,
      index,
      total: slides.length,
      title: slide.title,
      text: slide.text ?? null,
      said: slide.say,
      task: quiz ? quiz.title : slide.kind === 'custom' ? slide.text ?? slide.title : null,
      options: quiz ? quiz.options.map((o) => o.label) : [],
      answer: quiz?.options.find((o) => o.right)?.label ?? null,
      solved: quiz ? Boolean(m?.solved) : false,
      canNext: index < slides.length - 1,
      canPrev: index > 0,
      video: slide.kind === 'video'
        ? { playing: Boolean(video && !video.paused && !video.ended), at: video?.currentTime ?? 0, duration: video && Number.isFinite(video.duration) ? video.duration : null, failed: Boolean(m?.videoFailed), real: Boolean(slide.src || slide.film) && !m?.videoFailed }
        : null,
      status: null,
      hub: null,
      program: null,
    }
  }

  function element(name: Button): Element | null {
    const el = mounted[index]?.el
    switch (name) {
      case 'next': return next.hidden ? null : next
      case 'prev': return prev.disabled ? null : prev
      case 'repeat': return sayBtn.hidden ? null : sayBtn
      case 'bar': return bar.parentElement
      case 'play': return el?.querySelector('.slide-video-cover .player-play') ?? null
      case 'start': return el?.querySelector('#deck-start') ?? null
      case 'choices': return el?.querySelector('.quiz') ?? null
      case 'build': return el?.querySelector('#deck-finish') ?? null
      case 'model': return el?.querySelector('.slide-3d') ?? null
      case 'sun': return el?.querySelector('.warm-sun, .slide-media.custom button') ?? null
      default: return null
    }
  }

  return {
    scene,
    story: () => slides.map((sl) => `${sl.title}: ${sl.say}`),
    element,
    reset: () => {
      scrollTo(index, false)
      paintNav()
      mounted[index]?.enter?.()
    },
    stop: () => {
      hush()
      mounted[index]?.leave?.()
    },
    go,
  }
}
