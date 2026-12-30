import { requireAccess } from './backend/guard'
import {
  AmbientLight,
  Box3,
  Color,
  DirectionalLight,
  Group,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { LDrawLoader } from 'three/examples/jsm/loaders/LDrawLoader.js'
import { applyPartStates } from './player/model-state'
import type { BuildFrame } from './player/build-timeline'
import { LDrawConditionalLineMaterial } from 'three/examples/jsm/materials/LDrawConditionalLineMaterial.js'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Разведка: сборка по шагам прямо из модели LDraw.
 *
 * Вопрос, ради которого страница написана: заменяет ли живая модель ту стопку
 * картинок, из которой сейчас состоит вкладка сборки в уроке. Проверяем на
 * реальном экспорте из Studio — гоночная тележка с хабом, мотором и датчиком.
 *
 * Шаги сборки в модель кладёт автор мета-командой `0 STEP`, а LDrawLoader сам
 * их считает: каждой группе проставляет `userData.buildingStep`, корню —
 * `userData.numBuildingSteps`. Показать шаг N значит спрятать всё, у чего номер
 * больше. Ничего своего писать не пришлось, это готовое поведение загрузчика.
 *
 * Камера по умолчанию заперта. Семилетка, который может крутить модель как
 * угодно, закручивает её в ракурс, из которого ничего не понятно, и застревает;
 * в оригинальном приложении LEGO камера на каждом шаге зафиксирована именно
 * поэтому. Свободное вращение здесь — отдельная кнопка, а не режим по умолчанию.
 */

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

const els = {
  view: $('view'),
  spinner: $('spinner'),
  step: $('step'),
  count: $('count'),
  prev: $<HTMLButtonElement>('prev'),
  next: $<HTMLButtonElement>('next'),
  all: $<HTMLButtonElement>('all'),
  orbit: $<HTMLButtonElement>('orbit'),
  parts: $('parts'),
  stats: $('stats'),
  hud: $('hud'),
  title: $('title'),
}

const params = new URLSearchParams(location.search)
/**
 * Какую модель показывать: `?model=racer2` берёт `public/models/racer2.mpd`.
 *
 * Моделей в репозитории нет — они появляются, когда методист прогоняет
 * `scripts/pack-ldraw.mjs` над экспортом из Studio. Поэтому имя обязательно:
 * гадать не за чем, а пустая страница без объяснений — худший из исходов.
 */
const id = params.get('model')
/** `?step=7` — сразу открыть седьмой шаг. Нужно съёмке картинок. */
const wantStep = Number(params.get('step'))

const MODEL = `/models/${id}.mpd`
const NAMES = `/models/${id}.parts.json`
const COLORS = '/models/LDConfig.ldr'

const scene = new Scene()
scene.background = new Color(0x14161a)

const camera = new PerspectiveCamera(45, 1, 1, 20000)
const renderer = new WebGLRenderer({ antialias: true })
renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
els.view.append(renderer.domElement)

const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.08
controls.enabled = false

scene.add(new AmbientLight(0xffffff, 1.4))
const key = new DirectionalLight(0xffffff, 2.2)
key.position.set(-400, 600, 500)
scene.add(key)
const fill = new DirectionalLight(0xffffff, 0.8)
fill.position.set(300, -200, -400)
scene.add(fill)

function resize(): void {
  const { clientWidth: w, clientHeight: h } = els.view
  if (!w || !h) return
  camera.aspect = w / h
  camera.updateProjectionMatrix()
  if (model && !controls.enabled) frame()
  // updateStyle оставляем включённым: иначе canvas получает размер в
  // физических пикселях, а CSS-размера у него нет, и на retina страница
  // становится вдвое шире окна.
  renderer.setSize(w, h)
}
new ResizeObserver(resize).observe(els.view)

function tick(): void {
  requestAnimationFrame(tick)
  controls.update()
  renderer.render(scene, camera)
}
tick()

/** Сколько каких деталей добавляет каждый шаг. */
type StepParts = Map<number, Map<string, number>>

/**
 * Считаем детали по шагам.
 *
 * Группа, чьё имя оканчивается на `.dat`, — это вставленная деталь. Внутрь неё
 * спускаться нельзя: у хаба внутри лежат «Hub» и «Battery Box», тоже настоящие
 * детали из parts/, и если считать их отдельно, один хаб превратится в три.
 * Поэтому нашли деталь — засчитали и дальше не идём. Всё, что не `.dat`, —
 * подмодель самой сборки (`back`, `front`, `wheel`), в неё спускаемся.
 */
function countParts(root: Object3D): StepParts {
  const byStep: StepParts = new Map()

  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      const isPart = child.name.toLowerCase().endsWith('.dat')
      if (isPart) {
        const step = (child.userData.buildingStep as number) ?? 0
        const bucket = byStep.get(step) ?? new Map<string, number>()
        bucket.set(child.name, (bucket.get(child.name) ?? 0) + 1)
        byStep.set(step, bucket)
      } else {
        walk(child)
      }
    }
  }
  walk(root)
  return byStep
}

let model: Group | null = null
let steps = 0
let index = 0
let stepParts: StepParts = new Map()
let names: Record<string, string> = {}
let buildFrames: BuildFrame[] = []

function showStep(n: number): void {
  if (!model) return
  model.traverse((c) => {
    if (c instanceof Group && typeof c.userData.buildingStep === 'number') {
      c.visible = c.userData.buildingStep <= n
    }
  })
  const state = [...buildFrames].reverse().find(frame => frame.modelStep <= n)
  applyPartStates(model, state?.partStates)
}

function renderPanel(): void {
  els.step.textContent = index >= steps ? 'готово' : `шаг ${index + 1}`
  els.count.textContent = `из ${steps}`
  els.prev.disabled = index === 0
  els.next.disabled = index >= steps

  const added = stepParts.get(index)
  if (!added || added.size === 0) {
    els.parts.innerHTML = '<div class="empty">на этом шаге деталей не добавляется</div>'
    return
  }

  els.parts.innerHTML = ''
  for (const [file, qty] of [...added.entries()].sort((a, b) => b[1] - a[1])) {
    const row = document.createElement('div')
    row.className = 'part'
    const name = names[file] ?? file
    row.innerHTML = `<span class="qty">${qty}×</span><span class="name"></span>`
    row.querySelector('.name')!.textContent = name
    els.parts.append(row)
  }
}

/**
 * Ставит камеру так, чтобы модель целиком влезла в кадр.
 *
 * Кадрируем всегда по всей модели, а не по тому, что видно на текущем шаге.
 * Иначе камера прыгала бы после каждой детали: на первом шаге одна балка на
 * весь экран, на пятом отъезд. Ребёнку от такого дурно, да и сравнить шаг с
 * предыдущим невозможно. Пусть лучше в начале будет пусто, зато масштаб один
 * и тот же от первого шага до последнего.
 *
 * Расстояние считаем по описанной сфере и по меньшему из двух углов обзора:
 * по вертикали это fov камеры, по горизонтали он же, пересчитанный через
 * пропорции окна. На узком экране ограничение даёт горизонталь, и если про неё
 * забыть, модель вылезет за края.
 */
function frame(): void {
  if (!model) return
  const box = new Box3().setFromObject(model)
  const size = box.getSize(new Vector3())
  const center = box.getCenter(new Vector3())
  const radius = size.length() / 2

  const vFov = (camera.fov * Math.PI) / 180
  const hFov = 2 * Math.atan(Math.tan(vFov / 2) * camera.aspect)
  const distance = radius / Math.sin(Math.min(vFov, hFov) / 2)

  const dir = new Vector3(0.55, 0.42, 1).normalize()
  controls.target.copy(center)
  camera.position.copy(center).addScaledVector(dir, distance * 1.08)
  camera.near = Math.max(1, distance - radius * 2)
  camera.far = distance + radius * 4
  camera.updateProjectionMatrix()
  camera.lookAt(center)
  controls.update()
}

/** Пусто и понятно почему: что запустить и что получится. */
function explain(message: string): void {
  // Полоса шагов и панели без модели показывают прочерки и «загружаю…» —
  // убираем их, чтобы на экране осталось только объяснение.
  document.getElementById('stepbar')?.setAttribute('hidden', '')
  document.getElementById('side')?.setAttribute('hidden', '')
  els.spinner.innerHTML = ''
  const box = document.createElement('div')
  box.style.cssText = 'max-width:520px;line-height:1.6;text-align:left'
  box.append(message)
  const pre = document.createElement('pre')
  pre.style.cssText =
    'margin-top:12px;padding:10px 12px;background:#1c1f26;border:1px solid #2b303a;' +
    'border-radius:8px;overflow-x:auto;color:#e6e9ef'
  pre.textContent = 'node scripts/pack-ldraw.mjs "<модель.ldr>" --id <имя>'
  box.append(pre)
  els.spinner.append(box)
  els.spinner.hidden = false
}

async function main(): Promise<void> {
  if (!id) {
    explain('Укажите модель в адресе: ?model=<имя>. Модели лежат в public/models и появляются так:')
    return
  }
  els.title.textContent = `${id} — экспорт LDraw`
  const started = performance.now()
  const loader = new LDrawLoader()
  // Материал условных линий загрузчик больше не заводит сам: он зависит от
  // рендерера. У нас WebGL, поэтому обычный, не node-вариант.
  loader.setConditionalLineMaterial(LDrawConditionalLineMaterial)
  loader.smoothNormals = true
  await loader.preloadMaterials(COLORS)

  const [group, nameMap, lesson] = await Promise.all([
    loader.loadAsync(MODEL) as Promise<Group>,
    fetch(NAMES).then((r) => r.json() as Promise<Record<string, string>>),
    fetch(`/lessons/${id}/lesson.json`).then(r => r.ok ? r.json() : undefined).catch(() => undefined),
  ])

  buildFrames = lesson?.tabs?.find((tab: { kind: string }) => tab.kind === 'build')?.steps ?? []
  names = nameMap
  model = group
  // LDraw смотрит вниз по Y — в отличие от three, где вверх это +Y.
  model.rotation.x = Math.PI
  scene.add(model)

  steps = (model.userData.numBuildingSteps as number) ?? 1
  stepParts = countParts(model)

  const ready = Math.round(performance.now() - started)
  /** Сколько реально проехало по сети — сервер отдаёт файл сжатым. */
  const wire = performance
    .getEntriesByType('resource')
    .filter((e): e is PerformanceResourceTiming => e.name.includes('/models/'))
    .reduce((sum, e) => sum + (e.encodedBodySize || 0), 0)

  const total = [...stepParts.values()].reduce(
    (sum, m) => sum + [...m.values()].reduce((a, b) => a + b, 0),
    0,
  )
  const kinds = new Set([...stepParts.values()].flatMap((m) => [...m.keys()])).size

  els.stats.innerHTML = `
    <table>
      <tr><td>шагов</td><td>${steps}</td></tr>
      <tr><td>деталей</td><td>${total}</td></tr>
      <tr><td>наименований</td><td>${kinds}</td></tr>
      <tr><td>по сети</td><td>${wire ? `${Math.round(wire / 1024)} КБ` : '—'}</td></tr>
      <tr><td>готово за</td><td>${ready} мс</td></tr>
    </table>`

  resize()
  frame()
  index = Number.isFinite(wantStep) && wantStep > 0 ? Math.min(wantStep - 1, steps) : 0
  showStep(index)
  renderPanel()
  els.spinner.hidden = true
}

els.prev.addEventListener('click', () => {
  index = Math.max(0, index - 1)
  showStep(index)
  renderPanel()
})
els.next.addEventListener('click', () => {
  index = Math.min(steps, index + 1)
  showStep(index)
  renderPanel()
})
els.all.addEventListener('click', () => {
  index = steps
  showStep(index)
  renderPanel()
})
els.orbit.addEventListener('click', () => {
  controls.enabled = !controls.enabled
  els.orbit.setAttribute('aria-pressed', String(controls.enabled))
  els.orbit.textContent = controls.enabled ? 'Запереть камеру' : 'Свободно вращать'
  els.hud.hidden = !controls.enabled
  if (!controls.enabled) frame()
})

main().catch((err: unknown) => {
  explain(`Не смог прочитать модель «${id}»: ${String(err)}. Если её ещё не паковали:`)
})


/** Render an actual LDraw view for lesson artwork, with a transparent backdrop. */
document.getElementById('export-png')?.addEventListener('click', () => {
  if (!model || !id) return
  const output = new WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true })
  output.setSize(1024, 1024)
  const shot = camera.clone()
  shot.aspect = 1
  // Removed supports must not shrink the finished artwork's framing.
  model.updateMatrixWorld(true)
  const box = new Box3()
  model.traverseVisible(node => {
    if (!(node instanceof Mesh)) return
    node.geometry.computeBoundingBox()
    if (node.geometry.boundingBox) box.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld))
  })
  const center = box.getCenter(new Vector3())
  const radius = box.getSize(new Vector3()).length() / 2
  const direction = new Vector3(-1.25, 0.75, -1.5).normalize()
  const right = new Vector3().crossVectors(new Vector3(0, 1, 0), direction).normalize()
  const up = new Vector3().crossVectors(direction, right)
  const tangent = Math.tan(shot.fov * Math.PI / 360)
  let distance = 1
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
    const offset = new Vector3(x, y, z).sub(center)
    distance = Math.max(distance, Math.max(Math.abs(offset.dot(right)), Math.abs(offset.dot(up))) / tangent + offset.dot(direction))
  }
  distance *= 1.06
  shot.position.copy(center).addScaledVector(direction, distance)
  shot.near = 1; shot.far = distance + radius * 4
  shot.lookAt(center); shot.updateProjectionMatrix()
  const background = scene.background
  scene.background = null
  output.render(scene, shot)
  scene.background = background
  const link = document.createElement('a')
  link.download = `${id}.png`
  link.href = output.domElement.toDataURL('image/png')
  const dialog = document.createElement('dialog')
  dialog.style.cssText = 'border:0;border-radius:16px;padding:16px;background:#fff;text-align:center'
  const rendered = document.createElement('img')
  rendered.src = link.href; rendered.alt = `${id} — PNG`
  rendered.style.cssText = 'display:block;width:min(70vw,512px);height:auto'
  const close = document.createElement('button')
  close.textContent = 'Закрыть'
  close.onclick = () => dialog.remove()
  link.textContent = 'Скачать PNG'; link.style.marginRight = '20px'
  dialog.append(rendered, link, close)
  document.body.append(dialog); dialog.showModal()
  output.dispose()
})
