import { AmbientLight, Color, DirectionalLight, PerspectiveCamera, Scene, WebGLRenderer } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { Icon } from '../ui/icons'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import type { BuildPartState } from './build-timeline'
import { aimAt, fitCamera, highlightStep, loadModel, pulseHighlights, showStep, stepCenter, type LoadedModel } from './model'
import { applyPartStates } from './model-state'

/**
 * «Как встанет» для урока на картинках.
 *
 * У уроков из .rcx («Вентилятор») на каждый шаг есть вторая картинка — детали
 * уже на месте, — и зелёная кнопка с чемоданчиком её показывает. У уроков из
 * книжки WeDo (динозавры) такой картинки нет: страница одна, со стрелками.
 * Зато у них есть живая модель, и она размечена по тем же страницам
 * (`modelStep`). Поэтому та же зелёная кнопка открывает поверх картинки
 * модель на этом шаге: новые детали мигают жёлтым, модель медленно крутится,
 * пальцем её можно повернуть. Одна большая кнопка закрывает.
 *
 * three и модель приезжают только по нажатию — уроку на картинках они иначе
 * не нужны. Загруженная модель живёт до ухода со страницы: второй раз кнопка
 * открывается мгновенно.
 */

export interface PeekOptions {
  readonly host: HTMLElement
  readonly model: string
  readonly step: number
  readonly partStates?: readonly BuildPartState[]
  /** Что сказать, когда модель показалась. */
  readonly say?: string
}

let cached: { name: string; model: Promise<LoadedModel> } | null = null

function modelFor(name: string): Promise<LoadedModel> {
  if (!cached || cached.name !== name) cached = { name, model: loadModel(name) }
  return cached.model
}

export async function openPeek(options: PeekOptions): Promise<void> {
  const sheet = document.createElement('div')
  sheet.className = 'model-peek'
  sheet.innerHTML = `
    <div class="model-peek-view"></div>
    <div class="model-peek-status" role="status">Загружаем модель…</div>
    <button class="icon-btn big primary model-peek-close" title="Понятно" aria-label="Закрыть">${Icon.check}</button>`
  options.host.append(sheet)
  const view = sheet.querySelector<HTMLElement>('.model-peek-view')!
  const status = sheet.querySelector<HTMLElement>('.model-peek-status')!
  const close = sheet.querySelector<HTMLButtonElement>('.model-peek-close')!

  let frameId = 0
  let renderer: WebGLRenderer | null = null
  const stop = (): void => {
    cancelAnimationFrame(frameId)
    frameId = 0
    renderer?.dispose()
    sheet.remove()
  }
  close.addEventListener('click', (e) => { e.stopPropagation(); sfx('tap'); stop() })
  // Клик по сцене не должен доходить до картинки под ней: там он включает зум.
  sheet.addEventListener('click', (e) => e.stopPropagation())
  sheet.addEventListener('pointerdown', (e) => e.stopPropagation())
  sheet.addEventListener('pointerup', (e) => e.stopPropagation())

  let model: LoadedModel
  try {
    model = await modelFor(options.model)
  } catch (error) {
    console.warn('[peek] модель не открылась:', error)
    status.textContent = 'Модель пока не показывается. Это не из-за тебя.'
    return
  }
  if (!sheet.isConnected) return
  status.hidden = true

  const scene = new Scene()
  const ground = getComputedStyle(document.documentElement).getPropertyValue('--bg-soft').trim() || '#e2edf7'
  scene.background = new Color(ground)
  const camera = new PerspectiveCamera(45, 1, 1, 20000)
  renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  view.append(renderer.domElement)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.autoRotate = true
  controls.autoRotateSpeed = 2.4
  let touchedAt = 0
  controls.addEventListener('start', () => { controls.autoRotate = false; touchedAt = performance.now() })
  controls.addEventListener('end', () => { touchedAt = performance.now() })

  scene.add(new AmbientLight(0xffffff, 1.4))
  const key = new DirectionalLight(0xffffff, 2.2)
  key.position.set(-400, 600, 500)
  scene.add(key)
  const fill = new DirectionalLight(0xffffff, 0.8)
  fill.position.set(300, -200, -400)
  scene.add(fill)
  scene.add(model.group)

  showStep(model, options.step)
  applyPartStates(model.group, options.partStates)
  highlightStep(model, options.step, true)

  const resize = (): void => {
    const { clientWidth: w, clientHeight: h } = view
    if (!w || !h || !renderer) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
  }
  resize()
  new ResizeObserver(resize).observe(view)

  // Чуть ближе, чем в режиме модели: здесь один кадр, сравнивать с
  // соседним шагом не с чем, а деталь хочется разглядеть.
  fitCamera(camera, controls.target, model.group, 0.82)
  const focus = stepCenter(model, options.step)
  if (focus) camera.position.copy(aimAt(camera, model.group, focus, 0.82))
  controls.update()

  const loop = (now: number): void => {
    frameId = requestAnimationFrame(loop)
    if (!controls.autoRotate && touchedAt && now - touchedAt > 7000) controls.autoRotate = true
    pulseHighlights(now / 1000)
    controls.update()
    renderer?.render(scene, camera)
  }
  frameId = requestAnimationFrame(loop)

  if (options.say) speak(options.say)

  // Уходим со сборки вместе с моделью: снимаем подсветку, чтобы в следующий
  // раз на этой же модели не мигали детали двух шагов сразу.
  const observer = new MutationObserver(() => {
    if (sheet.isConnected) return
    highlightStep(model, options.step, false)
    scene.remove(model.group)
    observer.disconnect()
  })
  observer.observe(options.host, { childList: true })
}
