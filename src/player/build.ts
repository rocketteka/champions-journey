import { assetUrl, uiIconUrl } from '../lesson/catalog'
import { partInfo } from '../lesson/parts'
import type { Lesson, LessonImage, LessonStep, LessonTab } from '../lesson/types'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { mountAssist, type AssistHandle } from '../assist'
import { createBuildModule, type BuildButton } from '../assist/modules/build'

/**
 * Вторая часть урока — сборка по шагам.
 *
 * Ребёнок держит планшет в руках, рядом гора деталей, и всё, что ему тут
 * нужно, — это «дальше» и «назад». Поэтому картинка занимает весь экран, а
 * внизу две кнопки размером с ладонь. Всё остальное — выноска с деталями,
 * переключатель ракурса, сетка шагов — работает так же, как в оригинальном
 * приложении LEGO: дети, у которых оно было, не переучиваются.
 */

export interface BuildStage {
  /** Пересчитать вид: вызывается при возврате на эту часть урока. */
  render(): void
  /** Уйти со сборки: сбрасываем зум, чтобы вернуться в нормальный вид. */
  leave(): void
}

export interface BuildStageOptions {
  readonly lesson: Lesson
  readonly tab: LessonTab
  /** С какого шага продолжить. */
  readonly startAt: number
  /** Шаг сменился — снаружи это сохраняется в прогресс. */
  readonly onStep: (index: number) => void
  /** Дошли до последнего шага и нажали «дальше». */
  readonly onDone: () => void
  /**
   * Живая модель урока (`public/models`), если она есть и размечена по этим
   * же страницам (`modelStep`). Тогда на шагах без картинки «уже на месте»
   * зелёная кнопка показывает модель (`peek3d.ts`).
   */
  readonly model?: string
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

export function createBuildStage(options: BuildStageOptions): BuildStage {
  const { lesson, tab } = options

  const els = {
    stage: $('build-stage'),
    callout: $('callout'),
    img: $<HTMLImageElement>('step-img'),
    btnParts: $<HTMLButtonElement>('btn-parts'),
    btnRotate: $<HTMLButtonElement>('btn-rotate'),
    icoParts: $<HTMLImageElement>('ico-parts'),
    icoRotate: $<HTMLImageElement>('ico-rotate'),
    grid: $('grid'),
    thumbs: $('thumbs'),
    prev: $<HTMLButtonElement>('prev'),
    next: $<HTMLButtonElement>('next'),
    allSteps: $<HTMLButtonElement>('all-steps'),
    sayStep: $<HTMLButtonElement>('say-step'),
    bar: $('build-bar'),
    count: $('build-count'),
  }

  let index = Math.min(Math.max(options.startAt, 0), tab.steps.length - 1)
  /** Показывать ли шаг уже собранным. По умолчанию нет: сначала видно, что брать. */
  let attached = false
  /** Показывать ли второй ракурс шага, если он у шага есть. */
  let rotated = false
  let thumbsBuilt = false
  /** Какой шаг уже озвучен: `render` зовут и без смены шага. */
  let spokenStep = 0

  const imageStatus = document.createElement('div')
  imageStatus.className = 'build-image-status'
  imageStatus.setAttribute('role', 'status')
  const statusText = document.createElement('span')
  const retry = document.createElement('button')
  retry.textContent = 'Повторить'
  retry.className = 'btn'
  retry.hidden = true
  imageStatus.append(statusText, retry)
  els.stage.append(imageStatus)
  let shownUrl = ''
  const imageReady = (): void => {
    imageStatus.hidden = true
    els.img.style.visibility = ''
  }
  els.img.addEventListener('load', imageReady)
  els.img.addEventListener('error', () => {
    imageStatus.hidden = false
    statusText.textContent = 'Не удалось загрузить картинку. Проверь интернет.'
    retry.hidden = false
  })
  retry.addEventListener('click', (e) => {
    e.stopPropagation()
    shownUrl = ''
    render()
  })

  els.prev.innerHTML = Icon.prev
  els.next.innerHTML = Icon.next
  els.allSteps.innerHTML = Icon.grid
  els.sayStep.innerHTML = Icon.speaker
  els.icoParts.src = uiIconUrl(lesson.id, 'parts-bin')
  els.icoRotate.src = uiIconUrl(lesson.id, 'rotate')

  const srcset = (image: LessonImage): string =>
    `${assetUrl(lesson.id, image.src)} 1x, ${assetUrl(lesson.id, image.src2x)} 2x`

  const step = (): LessonStep | undefined => tab.steps[index]

  function render(): void {
    const current = step()
    if (!current) return

    // Ракурс выбираем первым: у второго ракурса свои две картинки, и кнопка
    // «врозь / вместе» дальше работает уже внутри выбранного ракурса.
    const view = rotated && current.alt ? current.alt : current
    const shown = attached && view.assembled ? view.assembled : view.image

    const url = assetUrl(lesson.id, shown.src)
    if (shownUrl !== url) {
      shownUrl = url
      imageStatus.hidden = false
      statusText.textContent = 'Загружаем шаг…'
      retry.hidden = true
      els.img.style.visibility = 'hidden'
      els.img.srcset = srcset(shown)
      els.img.src = url
      if (els.img.complete && els.img.naturalWidth > 0) imageReady()
    }
    els.img.width = shown.w
    els.img.height = shown.h
    els.img.alt = `Шаг ${current.n} из ${tab.steps.length}`

    renderCallout(current)
    // Подсказка страницы («проверь, что…») — вслух, как только страница
    // открылась: на экране её нет, а тому, кто не читает, она и нужна вслух.
    if (current.n !== spokenStep) {
      spokenStep = current.n
      if (current.hint) speak(current.hint)
    }

    els.count.innerHTML = `${current.n} / ${tab.steps.length}<small>шаг</small>`
    const fill = els.bar.querySelector('i')
    if (fill) fill.setAttribute('style', `width:${((index + 1) / tab.steps.length) * 100}%`)
    els.prev.disabled = index === 0

    // Второй ракурс есть не у каждого шага. Там, где его нет, кнопку убираем
    // совсем, а не гасим: в оригинале на таких шагах она просто не нарисована.
    els.btnRotate.hidden = !current.alt
    els.btnRotate.setAttribute('aria-pressed', String(rotated && Boolean(current.alt)))

    // Два чемоданчика — «детали ещё врозь», один — «уже на месте».
    // Нет картинки «на месте», но есть модель — та же кнопка откроет модель.
    const showingAssembled = attached && Boolean(view.assembled)
    const canPeek = !view.assembled && Boolean(options.model) && current.modelStep !== undefined
    els.btnParts.hidden = !view.assembled && !canPeek
    els.btnParts.disabled = els.btnParts.hidden
    els.btnParts.setAttribute('aria-pressed', String(showingAssembled))
    els.icoParts.src = uiIconUrl(lesson.id, showingAssembled ? 'part-box' : 'parts-bin')
    els.btnParts.title = showingAssembled ? 'Показать, что добавить' : 'Показать, как встанет'

    for (const [i, t] of [...els.thumbs.children].entries()) t.classList.toggle('active', i === index)

    options.onStep(index)
  }

  /** Выноска показывает детали, которые добавляются именно на этом шаге. */
  function renderCallout(current: LessonStep): void {
    if (current.parts.length === 0) {
      // У страниц из книжки деталей в выноске нет, зато бывает подсказка.
      els.callout.hidden = !current.hint
      els.callout.textContent = current.hint ?? ''
      return
    }
    els.callout.hidden = false
    els.callout.replaceChildren(
      ...current.parts.map((part) => {
        const box = document.createElement('div')
        box.className = 'item'
        const img = document.createElement('img')
        img.src = assetUrl(lesson.id, part.src)
        img.srcset = srcset(part)
        img.loading = 'lazy'
        box.append(img)

        // Количество и название знаем не про каждую деталь, см. lesson/parts.ts.
        const info = partInfo(lesson.id, part.src)
        img.alt = info?.name ? `деталь ${info.name}` : 'деталь для этого шага'
        if (info?.qty) {
          const qty = document.createElement('span')
          qty.className = 'qty'
          qty.textContent = `${info.qty}x`
          box.append(qty)
        }
        if (info?.name) {
          const name = document.createElement('span')
          name.className = 'pname'
          name.textContent = info.name
          box.append(name)
        }
        return box
      }),
    )
  }

  function buildThumbs(): void {
    els.thumbs.replaceChildren(
      ...tab.steps.map((s, i) => {
        const b = document.createElement('button')
        b.className = i === index ? 'thumb active' : 'thumb'
        const img = document.createElement('img')
        img.loading = 'lazy'
        img.decoding = 'async'
        img.src = assetUrl(lesson.id, s.image.src)
        img.alt = `Шаг ${s.n}`
        const n = document.createElement('span')
        n.className = 'n'
        n.textContent = String(s.n)
        b.append(img, n)
        // Точка отмечает шаги, где надо взять новые детали.
        if (s.parts.length > 0) {
          const dot = document.createElement('span')
          dot.className = 'has-parts'
          b.append(dot)
        }
        b.addEventListener('click', () => {
          index = i
          els.grid.hidden = true
          reset()
        })
        return b
      }),
    )
  }

  const reset = (): void => {
    rotated = false
    attached = false
    els.stage.classList.remove('zoom')
    render()
  }

  function go(delta: number): void {
    const next = index + delta
    if (next < 0) return
    // «Дальше» на последнем шаге — это не тупик, а конец части урока.
    if (next >= tab.steps.length) {
      options.onDone()
      return
    }
    index = next
    sfx('step')
    reset()
  }

  els.prev.addEventListener('click', () => go(-1))
  els.next.addEventListener('click', () => go(1))
  els.btnParts.addEventListener('click', () => {
    const current = step()
    const view = rotated && current?.alt ? current.alt : current
    if (current && !view?.assembled && options.model && current.modelStep !== undefined) {
      sfx('tap')
      void import('./peek3d').then(({ openPeek }) => openPeek({
        host: els.stage,
        model: options.model!,
        step: current.modelStep!,
        partStates: current.partStates,
        say: 'Вот как встанут детали. Жёлтые — новые. Покрути модель пальцем.',
      }))
      return
    }
    attached = !attached
    sfx('tap')
    render()
  })
  els.btnRotate.addEventListener('click', () => { rotated = !rotated; sfx('tap'); render() })
  /**
   * Читаем вслух то, что на экране и так нарисовано: номер шага и сколько
   * деталей взять. Для ребёнка, который ещё не читает, это единственный способ
   * узнать «2x» иначе, чем спросив взрослого.
   */
  els.sayStep.addEventListener('click', () => {
    const current = step()
    if (!current) return
    const parts = current.parts
      .map((part) => {
        const info = partInfo(lesson.id, part.src)
        if (!info?.qty) return null
        return info.name ? `${info.qty} детали ${info.name}` : `${info.qty} детали`
      })
      .filter(Boolean)
    const what = parts.length > 0 ? ` Возьми ${parts.join(' и ')}.` : ''
    speak(`Шаг ${current.n} из ${tab.steps.length}.${what}`, { force: true })
  })

  els.allSteps.addEventListener('click', () => {
    if (!thumbsBuilt) { buildThumbs(); thumbsBuilt = true }
    els.grid.hidden = !els.grid.hidden
    sfx('tap')
  })

  els.stage.addEventListener('click', (e) => {
    // Клик мимо кнопок приближает картинку: детали мелкие, а пальцы у детей тоже.
    if ((e.target as HTMLElement).closest('#tools, #grid, #callout, .assist-fab, .assist-panel')) return
    els.stage.classList.toggle('zoom')
  })

  els.bar.addEventListener('click', (e) => {
    const rect = els.bar.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    index = Math.min(tab.steps.length - 1, Math.max(0, Math.round(ratio * (tab.steps.length - 1))))
    reset()
  })

  // Свайп по сцене — основной способ листать на планшете.
  let swipeX: number | null = null
  const onBeep = (e: Event): boolean => Boolean((e.target as HTMLElement).closest('.assist-fab, .assist-panel'))
  els.stage.addEventListener('pointerdown', (e) => { swipeX = onBeep(e) ? null : e.clientX })
  els.stage.addEventListener('pointerup', (e) => {
    if (swipeX === null || els.stage.classList.contains('zoom') || onBeep(e)) { swipeX = null; return }
    const dx = e.clientX - swipeX
    swipeX = null
    if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1)
  })

  // ─── Бип ───────────────────────────────────────────────────────────────────

  /**
   * Помощник живёт в левом нижнем углу картинки — справа кнопки вида. Он
   * знает шаг, его детали с числами (где они проставлены, см. `lesson/parts.ts`)
   * и какие кнопки есть на этом шаге; картинку он не видит и не притворяется.
   * Устройство — docs/ASSIST-MODULE.md.
   */
  const assist: AssistHandle = mountAssist(
    createBuildModule({
      lessonId: lesson.id,
      title: lesson.title,
      mode: 'pictures',
      step: () => {
        const current = step()
        if (!current) return { n: 0, total: tab.steps.length, hint: null, parts: [], partsKnown: false, canShowPlaced: false, hasAlt: false, showingPlaced: false }
        const view = rotated && current.alt ? current.alt : current
        const infos = current.parts.map((part) => partInfo(lesson.id, part.src))
        return {
          n: current.n,
          total: tab.steps.length,
          hint: current.hint ?? null,
          parts: infos.map((info) => ({ ...(info?.name ? { name: info.name } : {}), ...(info?.qty ? { qty: info.qty } : {}) })),
          partsKnown: infos.length > 0 && infos.every((info) => Boolean(info?.qty)),
          canShowPlaced: Boolean(view.assembled) || (Boolean(options.model) && current.modelStep !== undefined),
          hasAlt: Boolean(current.alt),
          showingPlaced: attached && Boolean(view.assembled),
        }
      },
      button: (name: BuildButton): Element | null => {
        switch (name) {
          case 'next': return els.next
          case 'prev': return els.prev.disabled ? null : els.prev
          case 'parts': return els.btnParts.hidden ? null : els.btnParts
          case 'rotate': return els.btnRotate.hidden ? null : els.btnRotate
          case 'callout': return els.callout.hidden ? null : els.callout
          case 'grid': return els.allSteps
          case 'say': return els.sayStep
          case 'bar': return els.bar
          default: return null
        }
      },
    }),
    { host: els.stage, greeting: 'Не сходится? Спроси меня — подскажу, что взять и куда.' },
  )

  render()

  return {
    render: () => {
      assist.show()
      render()
    },
    leave: () => {
      els.grid.hidden = true
      els.stage.classList.remove('zoom')
      assist.hide()
    },
  }
}
