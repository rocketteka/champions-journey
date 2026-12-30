import {
  AmbientLight, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, DirectionalLight,
  ExtrudeGeometry, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Shape,
  SphereGeometry, TorusGeometry, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import type { ModelSource } from '../lesson/deck'
import { fitCamera, loadModel, showStep } from './model'

/**
 * Модель на слайде: её можно покрутить пальцем, и больше ничего.
 *
 * Это не сборка (`build3d.ts`): ни шагов, ни выноски, ни подсветки деталей.
 * Слайд отвечает на вопрос «как он выглядит», и ребёнок должен получить это
 * одним жестом. Пока он не трогает модель, она медленно крутится сама — так
 * даже без подсказки видно, что она объёмная и живая.
 *
 * Откуда модель — решает `ModelSource`: наша сборка LDraw (та же, что потом
 * на части «собираем») или glTF из внешнего сервиса. glTF ещё может не быть —
 * модели зверей делают отдельно, — и тогда вместо ошибки показывается зверь,
 * слепленный из шаров и капсул прямо здесь. Урок не должен ломаться из-за
 * того, что картинку ещё не сделали.
 *
 * Кадры считаются только пока слайд на экране (`start`/`stop`): на планшете
 * это батарея, и три модели на одной колоде иначе крутились бы разом.
 */

export interface ModelView {
  start(): void
  stop(): void
  /** Вернуть камеру туда, откуда автор показал модель. */
  reset(): void
  dispose(): void
}

/** Пластилиновый материал: матовый, без бликов — как картинки в `public/art`. */
const clay = (color: string): MeshStandardMaterial =>
  new MeshStandardMaterial({ color: new Color(color), roughness: 0.92, metalness: 0 })

const LILAC = '#b9a6ee'
const CREAM = '#fff1d6'
const CORAL = '#ff7a59'
const CORAL_SOFT = '#ffab8f'
const INK = '#1d2b3a'

/**
 * Диметродон из простых форм: капсула-тело, шар-голова, конус-хвост, четыре
 * ножки и парус — полуэллипс, выдавленный со скруглённой кромкой, с гребнями.
 * Похож ровно настолько, чтобы ребёнок узнал парус. Живёт, пока из Meshy не
 * приехала настоящая модель; после этого его можно удалить.
 */
export function clayDimetrodon(): Group {
  const dino = new Group()
  const body = clay(LILAC)
  const belly = clay(CREAM)

  const torso = new Mesh(new CapsuleGeometry(1, 2.6, 8, 24), body)
  torso.rotation.z = Math.PI / 2
  torso.scale.set(1, 0.9, 1)
  dino.add(torso)

  const tummy = new Mesh(new CapsuleGeometry(0.82, 2.4, 8, 24), belly)
  tummy.rotation.z = Math.PI / 2
  tummy.position.y = -0.3
  tummy.scale.set(1, 0.8, 0.95)
  dino.add(tummy)

  const head = new Mesh(new SphereGeometry(0.78, 24, 20), body)
  head.position.set(2.05, 0.35, 0)
  dino.add(head)
  const snout = new Mesh(new CapsuleGeometry(0.44, 0.7, 6, 20), body)
  snout.rotation.z = Math.PI / 2
  snout.position.set(2.75, 0.15, 0)
  dino.add(snout)
  const jaw = new Mesh(new CapsuleGeometry(0.36, 0.7, 6, 20), belly)
  jaw.rotation.z = Math.PI / 2
  jaw.position.set(2.7, -0.12, 0)
  dino.add(jaw)
  // Зубастая пасть: кремовые зубы по краю нижней челюсти.
  for (const z of [-0.22, -0.08, 0.08, 0.22]) {
    const tooth = new Mesh(new ConeGeometry(0.06, 0.16, 8), clay('#ffffff'))
    tooth.position.set(3.05, 0.1, z)
    dino.add(tooth)
  }
  for (const z of [-0.36, 0.36]) {
    const eye = new Mesh(new SphereGeometry(0.15, 16, 12), clay(INK))
    eye.position.set(2.45, 0.7, z)
    dino.add(eye)
    const shine = new Mesh(new SphereGeometry(0.05, 8, 8), new MeshBasicMaterial({ color: '#ffffff' }))
    shine.position.set(2.57, 0.76, z + Math.sign(z) * 0.03)
    dino.add(shine)
  }
  const smile = new Mesh(new TorusGeometry(0.22, 0.035, 8, 20, Math.PI), clay(INK))
  smile.position.set(3.02, 0.02, 0)
  smile.rotation.set(0, Math.PI / 2, Math.PI)
  dino.add(smile)

  const tail = new Group()
  const cone = new Mesh(new ConeGeometry(0.72, 3.4, 20), body)
  cone.rotation.z = Math.PI / 2
  cone.position.x = -1.7
  tail.add(cone)
  const tip = new Mesh(new SphereGeometry(0.16, 12, 10), body)
  tip.position.x = -3.4
  tail.add(tip)
  tail.position.set(-1.35, -0.05, 0)
  tail.rotation.z = 0.12
  tail.name = 'tail'
  dino.add(tail)

  for (const x of [1.15, -1.05]) {
    for (const z of [-0.62, 0.62]) {
      const leg = new Mesh(new CapsuleGeometry(0.3, 0.55, 6, 16), body)
      leg.position.set(x, -0.95, z)
      dino.add(leg)
      const foot = new Mesh(new SphereGeometry(0.34, 16, 12), belly)
      foot.position.set(x + 0.08, -1.32, z)
      foot.scale.set(1.15, 0.55, 1)
      dino.add(foot)
    }
  }

  // Парус: верхняя половина эллипса, вытянутая вдоль спины.
  const cx = -0.35, rx = 2.15, height = 2.35
  const sail = new Shape()
  sail.moveTo(cx - rx, 0)
  const points = 40
  for (let i = 1; i < points; i++) {
    const t = -1 + (2 * i) / points
    sail.lineTo(cx + t * rx, height * Math.sqrt(1 - t * t))
  }
  sail.lineTo(cx + rx, 0)
  sail.closePath()
  const fin = new Mesh(
    new ExtrudeGeometry(sail, { depth: 0.14, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.08, bevelSegments: 4 }),
    clay(CORAL),
  )
  fin.position.set(0, 0.35, -0.07)
  dino.add(fin)
  // Гребни: скруглённые палочки поверх паруса, чуть светлее его.
  for (let x = cx - rx + 0.45; x < cx + rx - 0.3; x += 0.42) {
    const t = (x - cx) / rx
    const h = height * Math.sqrt(Math.max(0, 1 - t * t))
    const spine = new Mesh(new CapsuleGeometry(0.075, Math.max(0.1, h - 0.15), 4, 10), clay(CORAL_SOFT))
    spine.position.set(x, 0.35 + h / 2, 0)
    dino.add(spine)
  }

  // Мягкое пятно под лапами: игрушка стоит на столе, а не висит в воздухе.
  const shadow = new Mesh(new CircleGeometry(3.2, 40), new MeshBasicMaterial({ color: '#0f2540', transparent: true, opacity: 0.1 }))
  shadow.rotation.x = -Math.PI / 2
  shadow.position.y = -1.5
  shadow.scale.set(1.25, 0.7, 1)
  dino.add(shadow)

  dino.name = 'dimetrodon'
  return dino
}

async function loadSource(source: ModelSource): Promise<Group> {
  if ('ldraw' in source) {
    const model = await loadModel(source.ldraw)
    showStep(model, model.steps - 1)
    return model.group
  }
  try {
    const gltf = await new GLTFLoader().loadAsync(source.glb)
    return gltf.scene
  } catch (error) {
    if (!source.fallback) throw error
    console.warn(`[deck3d] ${source.glb} не загрузился, показываю слепленного зверя:`, error)
    return clayDimetrodon()
  }
}

export async function mountModel(host: HTMLElement, source: ModelSource): Promise<ModelView> {
  const scene = new Scene()
  const camera = new PerspectiveCamera(40, 1, 0.1, 20000)
  // Прозрачный фон: модель лежит на подложке карточки, а не в своём чёрном окне.
  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.append(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.autoRotate = true
  controls.autoRotateSpeed = 1.4
  // Первое касание — и модель больше не крутится сама: теперь её крутит ребёнок.
  controls.addEventListener('start', () => { controls.autoRotate = false })

  scene.add(new AmbientLight(0xffffff, 1.5))
  const key = new DirectionalLight(0xffffff, 2)
  key.position.set(-400, 600, 500)
  scene.add(key)
  const fill = new DirectionalLight(0xffffff, 0.7)
  fill.position.set(300, -200, -400)
  scene.add(fill)

  const group = await loadSource(source)
  scene.add(group)
  const tail = group.getObjectByName('tail')

  // Кадрируем плотнее, чем сборку: там камера ждёт, что модель вырастет,
  // здесь она уже целиком, и лишний воздух вокруг делает её игрушечно мелкой.
  const frame = (): void => {
    fitCamera(camera, controls.target, group, 0.9)
    controls.minDistance = camera.position.distanceTo(controls.target) * 0.6
    controls.maxDistance = camera.position.distanceTo(controls.target) * 1.8
    controls.update()
  }

  let frameId = 0
  let framed = false
  const started = performance.now()

  function resize(): void {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
    if (!framed) { frame(); framed = true }
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)

  function loop(): void {
    frameId = requestAnimationFrame(loop)
    const t = (performance.now() - started) / 1000
    // Слепленный зверь чуть дышит и виляет хвостом: неподвижная игрушка
    // выглядит картинкой, а не моделью.
    if (tail) {
      tail.rotation.y = Math.sin(t * 2.6) * 0.1
      group.position.y = Math.sin(t * 1.8) * 0.06
    }
    controls.update()
    renderer.render(scene, camera)
  }

  return {
    start: () => { resize(); if (!frameId) loop() },
    stop: () => { cancelAnimationFrame(frameId); frameId = 0 },
    reset: () => { frame(); controls.autoRotate = true },
    dispose: () => {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
