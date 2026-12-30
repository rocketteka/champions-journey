import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { Vector3 } from 'three'
import { mountAssist, type AssistHandle } from '../assist'
import { createBuildModule, type BuildButton } from '../assist/modules/build'
import {
  aimAt, fitCamera, highlightStep, loadModel, pulseHighlights, showStep, stepCenter, type LoadedModel,
} from './model'
import type { BuildStage } from './build'
import { buildTimeline, type BuildFrame } from './build-timeline'
import { applyPartStates } from './model-state'
import { partNameRu } from './part-names'
import { findPart, partThumb } from './part-thumb'

/**
 * Вторая часть урока, вариант для моделей из Studio.
 *
 * Делает ровно то же, что `build.ts`, и теми же кнопками: «дальше», «назад»,
 * выноска с деталями, чтение вслух, полоса прогресса, свайп. Ребёнок, прошедший
 * первый урок на картинках, здесь ничего не переучивает — меняется только то,
 * откуда берётся изображение: не стопка PNG, а живая модель LDraw.
 *
 * Что даёт живая модель по сравнению с картинками:
 *  - ракурс есть у каждого шага, а не у тех четырёх из пятидесяти семи,
 *    для которых художник когда-то нарисовал второй вид;
 *  - количества деталей считаются из самой модели, их не надо проставлять
 *    руками (почему руками — см. шапку `src/lesson/parts.ts`);
 *  - урок весит полмегабайта вместо восемнадцати.
 *
 * Модель крутится пальцем сразу, без всякой кнопки. Сначала было наоборот —
 * камера заперта, вращение по кнопке, — и на живом айпаде это оказалось
 * ошибкой: палец на модели ждёт вращения, а получал перелистывание шага.
 * Жест на модели теперь означает ровно одно, и это вращение.
 *
 * Заблудиться при этом всё ещё легко, поэтому кнопка «другой ракурс» никуда
 * не делась — она возвращает камеру в ракурс автора. Один тап, и ты снова
 * видишь то же, что нарисовано в инструкции.
 *
 * Новая деталь может встать с той стороны, куда ребёнок сейчас не смотрит:
 * он крутил голову робота, а балка добавилась под брюхом. Поэтому на каждом
 * шаге модель сама делает две вещи. Камера плавно перелетает на ту сторону,
 * где деталь, а сама деталь мигает жёлтым, пока шаг не перелистнут. Дальше
 * модель медленно крутится сама — как на витрине, — чтобы деталь рано или
 * поздно проехала перед глазами, даже если ребёнок глядит на планшет краем
 * глаза, собирая руками. Тронул пальцем — вращение останавливается и
 * возвращается, когда палец давно убран.
 */

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

export interface Build3dStageOptions {
  /** Имя упакованной модели в `public/models` без расширения. */
  readonly model: string
  /** Урок — Бипу-помощнику: где мы и что собираем. */
  readonly lessonId?: string
  readonly title?: string
  readonly startAt: number
  readonly timeline?: readonly BuildFrame[]
  readonly onStep: (index: number) => void
  readonly onDone: () => void
}

export async function createBuild3dStage(options: Build3dStageOptions): Promise<BuildStage> {
  const els = {
    stage: $('build-stage'),
    view: $('model-view'),
    img: $<HTMLImageElement>('step-img'),
    callout: $('callout'),
    btnParts: $<HTMLButtonElement>('btn-parts'),
    btnRotate: $<HTMLButtonElement>('btn-rotate'),
    grid: $('grid'),
    prev: $<HTMLButtonElement>('prev'),
    next: $<HTMLButtonElement>('next'),
    allSteps: $<HTMLButtonElement>('all-steps'),
    sayStep: $<HTMLButtonElement>('say-step'),
    bar: $('build-bar'),
    count: $('build-count'),
  }

  els.prev.innerHTML = Icon.prev
  els.next.innerHTML = Icon.next
  els.sayStep.innerHTML = Icon.speaker
  // Значки кнопок в уроке на картинках приходят из самого урока
  // (`/lessons/<id>/ui/*.png`). У модели такой папки нет, поэтому берём общий
  // набор иконок — заодно они векторные и не мылятся на retina.
  els.btnRotate.innerHTML = Icon.replay
  els.btnParts.innerHTML = Icon.spark
  // Сетка всех шагов живёт на превьюшках картинок, а их у модели нет.
  // Рисовать двадцать девять кадров на лету дороже, чем пользы от сетки.
  els.allSteps.hidden = true
  els.grid.hidden = true
  els.img.hidden = true
  els.view.hidden = false

  const scene = new Scene()
  // Фон сцены — из темы: днём светлое небо, ночью тёмно-синее. Чёрная сцена
  // на детском экране читалась как «что-то сломалось», а модель из ярких
  // кирпичиков одинаково хорошо видна и на светлом.
  const ground = getComputedStyle(document.documentElement).getPropertyValue('--bg-soft').trim() || '#e2edf7'
  scene.background = new Color(ground)
  const camera = new PerspectiveCamera(45, 1, 1, 20000)
  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  els.view.append(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  // Один оборот примерно за 25 секунд: быстрее — укачивает, медленнее —
  // деталь с дальней стороны не дождёшься.
  controls.autoRotateSpeed = 2.4
  controls.autoRotate = true

  scene.add(new AmbientLight(0xffffff, 1.4))
  const key = new DirectionalLight(0xffffff, 2.2)
  key.position.set(-400, 600, 500)
  scene.add(key)
  const fill = new DirectionalLight(0xffffff, 0.8)
  fill.position.set(300, -200, -400)
  scene.add(fill)

  const model: LoadedModel = await loadModel(options.model)
  scene.add(model.group)

  const timeline = buildTimeline(model.steps, options.timeline)
  let index = Math.min(Math.max(options.startAt, 0), timeline.length - 1)
  const frame = (): BuildFrame => timeline[index]!
  const stepParts = () => frame().addsParts ? model.parts[frame().modelStep] ?? [] : []
  /**
   * Мигать ли деталями этого шага жёлтым. По умолчанию да: это и есть ответ
   * на «куда ставить». Кнопка выключает мигание тому, кто хочет разглядеть
   * настоящий цвет спокойно; на следующем шаге оно включается снова.
   */
  let marking = true
  /**
   * Какой шаг сейчас покрашен. Снимать краску надо именно с него, а не с
   * текущего: к моменту перелистывания `index` уже уехал вперёд, и деталь
   * предыдущего шага так и осталась бы красной на всю оставшуюся сборку.
   */
  let painted: number | null = null
  let frameId = 0

  /**
   * Перелёт камеры к новой детали: откуда, куда, когда начали. Летим по дуге
   * на одном расстоянии от центра — иначе камера прошла бы сквозь модель.
   */
  let flight: { from: Vector3; to: Vector3; center: Vector3; radius: number; started: number } | null = null
  const FLIGHT_MS = 700
  /** Когда ребёнок последний раз крутил модель сам; после паузы крутим снова. */
  let touchedAt = 0
  const IDLE_MS = 7000
  controls.addEventListener('start', () => {
    touchedAt = performance.now()
    controls.autoRotate = false
    flight = null
  })
  controls.addEventListener('end', () => { touchedAt = performance.now() })

  function resize(): void {
    const { clientWidth: w, clientHeight: h } = els.view
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    controls.update()
  }
  new ResizeObserver(resize).observe(els.view)

  /** Крутим кадры только пока сборка на экране: на планшете это батарея. */
  function loop(now: number = performance.now()): void {
    frameId = requestAnimationFrame(loop)
    if (flight) {
      const t = Math.min(1, (now - flight.started) / FLIGHT_MS)
      const ease = 1 - (1 - t) * (1 - t) * (1 - t)
      camera.position.copy(flight.from).lerp(flight.to, ease)
        .sub(flight.center).setLength(flight.radius).add(flight.center)
      if (t >= 1) flight = null
    }
    if (!controls.autoRotate && touchedAt && now - touchedAt > IDLE_MS) controls.autoRotate = true
    pulseHighlights(now / 1000)
    controls.update()
    renderer.render(scene, camera)
  }
  const start = (): void => { if (!frameId) loop() }
  const stop = (): void => { cancelAnimationFrame(frameId); frameId = 0 }

  function paintButtons(): void {
    els.btnRotate.hidden = false
    els.btnRotate.title = 'Вернуть ракурс как в инструкции'
    els.btnParts.hidden = !frame().addsParts
    els.btnParts.disabled = false
    els.btnParts.setAttribute('aria-pressed', String(marking))
    els.btnParts.title = marking ? 'Показать настоящий цвет деталей' : 'Подсветить новые детали жёлтым'
  }

  /**
   * Камера летит на ту сторону, где новые детали, и модель снова крутится
   * сама. Первый кадр ставим по автору без перелёта — ему неоткуда лететь.
   */
  function turnToStep(): void {
    const focus = frame().addsParts ? stepCenter(model, frame().modelStep) : null
    if (!focus) return
    const to = aimAt(camera, model.group, focus)
    flight = {
      from: camera.position.clone(),
      to,
      center: controls.target.clone(),
      radius: to.distanceTo(controls.target),
      started: performance.now(),
    }
    touchedAt = 0
    controls.autoRotate = true
  }

  /**
   * Выноска «что взять»: картинка детали из самой модели, сколько штук и
   * детское русское название. Английский заголовок LDraw ребёнку не нужен.
   */
  function renderCallout(): void {
    const parts = stepParts()
    if (parts.length === 0) {
      els.callout.hidden = !frame().hint
      els.callout.textContent = frame().hint ?? ''
      return
    }
    els.callout.hidden = false
    const step = frame().modelStep
    els.callout.replaceChildren(
      ...parts.map((part) => {
        const box = document.createElement('div')
        box.className = 'item part'
        const sample = findPart(model.group, part.file, step)
        const url = sample ? partThumb(sample, part.file) : null
        if (url) {
          const img = document.createElement('img')
          img.src = url
          img.alt = ''
          img.draggable = false
          box.append(img)
        }
        const qty = document.createElement('span')
        qty.className = 'qty'
        qty.textContent = `${part.qty}×`
        const name = document.createElement('span')
        name.className = 'pname'
        name.textContent = partNameRu(part.name)
        box.append(qty, name)
        return box
      }),
    )
  }

  /** Первый кадр: ставим камеру по автору. Дальше её двигает ребёнок. */
  let framed = false

  function render(): void {
    if (painted !== null) {
      highlightStep(model, painted, false)
      painted = null
    }
    showStep(model, frame().modelStep)
    applyPartStates(model.group, frame().partStates)
    if (marking && frame().addsParts) {
      highlightStep(model, frame().modelStep, true)
      painted = frame().modelStep
    }

    renderCallout()
    paintButtons()

    els.count.innerHTML = `${frame().n} / ${timeline.length}<small>шаг</small>`
    const fillBar = els.bar.querySelector('i')
    if (fillBar) fillBar.setAttribute('style', `width:${((index + 1) / timeline.length) * 100}%`)
    els.prev.disabled = index === 0

    resize()
    if (!framed) {
      fitCamera(camera, controls.target, model.group)
      controls.update()
      framed = true
    }
    start()
    options.onStep(index)
  }

  /** Шаг сменился: камера к новой детали, подсказка шага — вслух. */
  function arrive(): void {
    marking = true
    render()
    turnToStep()
    const hint = frame().hint
    if (hint) speak(hint)
  }

  function go(delta: number): void {
    const next = index + delta
    if (next < 0) return
    // «Дальше» на последнем шаге — это не тупик, а конец части урока.
    if (next >= timeline.length) {
      options.onDone()
      return
    }
    index = next
    sfx('step')
    arrive()
  }

  els.prev.addEventListener('click', () => go(-1))
  els.next.addEventListener('click', () => go(1))

  els.btnParts.addEventListener('click', () => {
    marking = !marking
    sfx('tap')
    render()
  })

  els.btnRotate.addEventListener('click', () => {
    flight = null
    fitCamera(camera, controls.target, model.group)
    controls.update()
    // Ракурс автора — это «покажи как в книжке»: замираем, пока не тронут.
    controls.autoRotate = false
    touchedAt = performance.now()
    sfx('tap')
  })

  /**
   * Кнопка-динамик: читает вслух номер шага и что взять.
   *
   * Названия — детские русские (`part-names.ts`), не английские из LDraw:
   * их синтезатор читает нормально, и ребёнок, ещё не умеющий читать, слышит
   * ровно то, что написано в выноске.
   */
  const pieces = (n: number): string =>
    `${n} ${n % 10 === 1 && n % 100 !== 11 ? 'штука' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'штуки' : 'штук'}`
  els.sayStep.addEventListener('click', () => {
    const parts = stepParts()
    const what = parts.length > 0
      ? ` Возьми: ${parts.map((p) => `${partNameRu(p.name).toLowerCase()}${p.qty > 1 ? `, ${pieces(p.qty)}` : ''}`).join('; ')}.`
      : ''
    speak(`Шаг ${frame().n} из ${timeline.length}.${what} ${frame().hint ?? ''}`, { force: true })
  })

  els.bar.addEventListener('click', (e) => {
    const rect = els.bar.getBoundingClientRect()
    const ratio = (e.clientX - rect.left) / rect.width
    index = Math.min(timeline.length - 1, Math.max(0, Math.round(ratio * (timeline.length - 1))))
    arrive()
  })

  // ─── Бип ───────────────────────────────────────────────────────────────────

  /**
   * Тот же помощник, что у сборки картинками (`assist/modules/build`), только
   * детали шага считаются из модели, а «куда ставить» — это жёлтое мигание
   * и сама модель под пальцем.
   */
  const assist: AssistHandle = mountAssist(
    createBuildModule({
      lessonId: options.lessonId ?? options.model,
      title: options.title ?? options.model,
      mode: 'model',
      step: () => {
        const parts = stepParts()
        return {
          n: frame().n,
          total: timeline.length,
          hint: frame().hint ?? null,
          // Имена — детские русские, те же, что в выноске (`part-names.ts`).
          parts: parts.map((p) => ({ qty: p.qty, name: partNameRu(p.name).toLowerCase() })),
          partsKnown: parts.length > 0,
          canShowPlaced: frame().addsParts,
          hasAlt: true,
          showingPlaced: marking && frame().addsParts,
        }
      },
      button: (name: BuildButton): Element | null => {
        switch (name) {
          case 'next': return els.next
          case 'prev': return els.prev.disabled ? null : els.prev
          case 'parts': return els.btnParts.hidden ? null : els.btnParts
          case 'rotate': return els.btnRotate
          case 'callout': return els.callout.hidden ? null : els.callout
          case 'say': return els.sayStep
          case 'bar': return els.bar
          case 'model': return els.view
          default: return null
        }
      },
    }),
    { host: els.stage, greeting: 'Не сходится? Спроси меня — подскажу, что взять и куда.' },
  )

  render()
  turnToStep()

  return {
    render: () => {
      els.view.hidden = false
      assist.show()
      render()
    },
    leave: () => {
      stop()
      els.grid.hidden = true
      assist.hide()
    },
  }
}
