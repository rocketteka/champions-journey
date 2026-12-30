import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import type { CurriculumLesson } from '../curriculum/types'
import type { Button, Scene } from '../../shared/assist-lesson/local.ts'

/**
 * Первая часть урока — ролик. Ребёнок сначала видит, что получится, и только
 * потом берёт детали: без этого сборка превращается в перекладывание кубиков
 * по картинкам, а зачем — непонятно.
 *
 * Роликов пока нет. Плеер это не скрывает: играет заглушка той же длины,
 * с честной подписью «черновик» и с тем, что мы уже знаем про урок — как
 * называется модель и что она будет делать. Половина смысла ролика в этих двух
 * фразах, и она работает уже сейчас.
 *
 * Когда ролики появятся, поменяется одно поле в описании урока — `video.src`,
 * и плеер начнёт показывать настоящее видео вместо заглушки.
 */

/** Заглушка идёт 14 секунд независимо от честной длины ролика: дольше ребёнок
 *  просто ждёт, а показать ему всё равно нечего. */
const MOCK_SECONDS = 14

export interface VideoStage {
  /** Показать экран заново — например, когда вернулись на первую часть. */
  reset(): void
  /** Остановить воспроизведение: ребёнок ушёл на другую часть урока. */
  stop(): void
  /** Что на экране — для Бипа. */
  scene(): Scene
  element(name: Button): Element | null
}

export interface VideoStageOptions {
  readonly host: HTMLElement
  readonly actions: HTMLElement
  readonly lesson: CurriculumLesson
  readonly poster?: string
  /** Ролик досмотрели (или пропустили) — засчитываем часть урока. */
  readonly onWatched: () => void
  /** Переход к сборке. */
  readonly onNext: () => void
  /** Уже смотрели раньше. */
  readonly watched: boolean
}

/** Пластилиновая обложка урока из общего набора `public/art`. */
const lessonArt = (lesson: CurriculumLesson): string => `/art/lesson-${lesson.id}.png`

export function createVideoStage(options: VideoStageOptions): VideoStage {
  const { host, actions, lesson } = options
  let timer = 0
  let playing = false
  let done = options.watched

  const paintActions = (): void => {
    actions.replaceChildren()
    if (done) {
      const next = document.createElement('button')
      next.className = 'btn primary huge'
      next.innerHTML = `${Icon.bricks}<span>Идём собирать!</span>`
      next.addEventListener('click', () => { sfx('tap'); options.onNext() })
      actions.append(next)
    } else {
      const skip = document.createElement('button')
      skip.className = 'btn'
      skip.innerHTML = `${Icon.next}<span>Уже смотрел</span>`
      skip.addEventListener('click', () => { sfx('tap'); finish() })
      actions.append(skip)
    }
  }

  const finish = (): void => {
    stop()
    if (!done) {
      done = true
      sfx('ok')
      options.onWatched()
    }
    paintPoster(true)
    paintActions()
  }

  function stop(): void {
    clearInterval(timer)
    playing = false
    host.querySelector('video')?.pause()
  }

  /**
   * Экран до нажатия «играть»: обложка, кнопка и ничего лишнего.
   *
   * Кадр из ролика (`poster`) есть не у каждого урока. Пока он не загрузился,
   * плеер показывает пластилиновую обложку на светлом небе; загрузился —
   * ставим `has-poster`, и стили сами затемняют кадр и прячут обложку.
   * Раньше класс ставился по одному факту, что адрес передан, и у одиннадцати
   * уроков из двенадцати он висел над сломанной картинкой.
   */
  function paintPoster(finished = false): void {
    const poster = options.poster
      ? `<img class="poster" src="${options.poster}" alt="" draggable="false" />`
      : ''
    host.classList.remove('has-poster')
    host.innerHTML = `
      ${poster}
      <div class="veil"></div>
      <span class="mock-badge pill ${options.lesson.video.src ? 'sky' : 'hold'}">${options.lesson.video.src ? 'Урок ' + lesson.n : 'Черновик ролика'}</span>
      <div class="mock">
        <img class="big-art" src="${lessonArt(lesson)}" alt="" draggable="false" />
        <button class="player-play" id="play" aria-label="Смотреть">${finished ? Icon.replay : Icon.play}</button>
        <h3>${lesson.title}</h3>
        <p>${finished ? 'Посмотрели! Теперь соберём эту модель своими руками.' : lesson.about}</p>
      </div>
      <span class="player-track"><i></i></span>`
    host.querySelector<HTMLImageElement>('img.poster')?.addEventListener('load', () => host.classList.add('has-poster'))
    host.querySelector('#play')?.addEventListener('click', play)
  }

  /** Настоящий ролик, если он есть; иначе заглушка с бегущей полосой. */
  function play(): void {
    if (playing) return
    playing = true
    sfx('tap')

    const src = lesson.video.src
    if (src) {
      host.innerHTML = `<video id="v" src="${src}" playsinline controls autoplay></video>`
      const video = host.querySelector<HTMLVideoElement>('#v')
      video?.addEventListener('ended', finish)
      return
    }

    const play = host.querySelector<HTMLElement>('#play')
    if (play) play.hidden = true
    const fill = host.querySelector<HTMLElement>('.player-track > i')
    const caption = host.querySelector<HTMLElement>('.mock p')

    // Три реплики вместо ролика: что строим, что оно делает, что приготовить.
    const lines = [
      `Сегодня строим: ${lesson.title}`,
      lesson.about,
      'Приготовь набор и хаб — сейчас будем собирать!',
    ]
    speak(lines.join('. '), { force: true })

    const started = performance.now()
    timer = window.setInterval(() => {
      const passed = (performance.now() - started) / 1000
      const ratio = Math.min(1, passed / MOCK_SECONDS)
      if (fill) fill.style.width = `${ratio * 100}%`
      const line = lines[Math.min(lines.length - 1, Math.floor(ratio * lines.length))]
      if (caption && line && caption.textContent !== line) caption.textContent = line
      if (ratio >= 1) finish()
    }, 100)
  }

  paintPoster(done)
  paintActions()

  const lines = (): string[] => [`Сегодня строим: ${lesson.title}`, lesson.about, 'Приготовь набор и хаб — сейчас будем собирать!']

  return {
    reset: () => { paintPoster(done); paintActions() },
    stop,
    scene: (): Scene => {
      const video = host.querySelector('video')
      return {
        part: 'watch',
        screen: 'movie',
        index: 0,
        total: 1,
        title: lesson.title,
        text: lesson.about,
        said: lines().join('. '),
        task: null,
        options: [],
        answer: null,
        solved: done,
        canNext: true,
        canPrev: false,
        video: {
          playing,
          at: video?.currentTime ?? 0,
          duration: video && Number.isFinite(video.duration) ? video.duration : lesson.video.src ? null : MOCK_SECONDS,
          failed: Boolean(video?.error),
          real: Boolean(lesson.video.src),
        },
        status: null,
        hub: null,
        program: null,
      }
    },
    element: (name: Button): Element | null => {
      switch (name) {
        case 'play': return host.querySelector('#play:not([hidden])') ?? host.querySelector('video')
        case 'next': return actions.querySelector('button')
        case 'build': return done ? actions.querySelector('button') : null
        default: return null
      }
    },
  }
}
