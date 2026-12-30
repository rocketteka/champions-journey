import {
  AmbientLight, Box3, BoxGeometry, CapsuleGeometry, CircleGeometry, Color, ConeGeometry, CylinderGeometry,
  DirectionalLight, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, PerspectiveCamera,
  PlaneGeometry, Scene, SphereGeometry, Vector3, WebGLRenderer,
} from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { loadModel, showStep, type LoadedModel } from '../player/model'
import type { Tilt } from './sim'

/**
 * Живой динозавр: та же модель LDraw, что ребёнок собирал в уроке, только
 * теперь она слушается программы.
 *
 * Ног и крыльев в моделях нет как отдельных частей — это одна сборка из
 * кирпичиков, — поэтому «идёт» показывается всем телом: динозавр
 * покачивается в такт мотору, а стол под ним едет назад, как дорожка. Что
 * именно работает, видно по деталям: мотор светится оранжевым, пока крутится,
 * датчик в голове — голубым, когда что-то видит, и от него идёт луч туда,
 * куда он смотрит. Ладонь (или рыба) встаёт перед носом ровно в этом луче.
 *
 * Мир (`sim.ts`) ничего про сцену не знает: сцена каждый кадр читает его
 * состояние через `world()` и рисует. Единицы мира — длины динозавра, единицы
 * сцены — LDraw; пересчёт по длине модели `L`.
 *
 * Где у модели перёд, узнаём по электронике: датчик расстояния стоит в
 * голове, мотор — сзади. Модель поворачивается так, что перёд — всегда +X.
 */

export interface StageWorld {
  readonly power: number
  readonly hand: boolean
  readonly tilt: Tilt
  readonly distance: number
  readonly goal: number | null
}

export interface StageSetup {
  readonly probe: 'hand' | 'fish' | null
  readonly goal: { readonly at: number; readonly thing: 'palm' | 'bone' } | null
}

export interface Stage {
  setModel(id: string, setup: StageSetup): Promise<void>
  /** Толчок: динозавр упёрся. */
  bump(): void
  /** Цель достигнута: подпрыгнуть. */
  cheer(): void
  resetCamera(): void
  /** Что нашлось в модели — для проверки в консоли. */
  debug(): { L: number; H: number; motor: number; eye: number; eyeAt: number[]; cam: number[]; target: number[]; children: number; ndc: Record<string, number[]> }
  dispose(): void
}

const clay = (color: string): MeshStandardMaterial => new MeshStandardMaterial({ color: new Color(color), roughness: 0.9, metalness: 0 })

const TABLE = '#f3e2bf'
const TABLE_DARK = '#d8c197'
const SKIN = '#f6c9a0'
const FISH = '#5aa9e6'
const FISH_BELLY = '#cfe8ff'
const LEAF = '#4fb783'
const TRUNK = '#b8865b'
const BONE = '#fff1d6'
const INK = '#1d2b3a'

const MOTOR_GLOW = new Color('#ff8a1f')
const EYE_GLOW = new Color('#2ea3c9')

/** Электроника в модели, по номерам деталей LDraw. */
const MOTOR_PART = '21980'
const EYE_PART = '20844'

function partsNamed(root: Object3D, prefix: string): Object3D[] {
  const out: Object3D[] = []
  root.traverse((o) => {
    if (o.name.toLowerCase().startsWith(prefix)) out.push(o)
  })
  return out
}

/** Свечение детали: свой материал на каждую сетку, чтобы вернуть родной дословно. */
function glow(parts: readonly Object3D[], color: Color, intensity: number): void {
  for (const part of parts) {
    part.traverse((o) => {
      if (!(o instanceof Mesh)) return
      const material = o.material
      if (Array.isArray(material) || !(material instanceof MeshStandardMaterial)) return
      if (intensity <= 0) {
        if (o.userData.ownMaterial) {
          material.dispose()
          o.material = o.userData.ownMaterial as MeshStandardMaterial
          delete o.userData.ownMaterial
        }
        return
      }
      let mine = material
      if (!o.userData.ownMaterial) {
        o.userData.ownMaterial = material
        mine = material.clone()
        o.material = mine
      }
      mine.emissive.copy(color)
      mine.emissiveIntensity = intensity
    })
  }
}

// ─── ладонь, рыба, пальма, косточка ──────────────────────────────────────────

function hand(size: number): Group {
  const L = size * 0.72
  const g = new Group()
  const skin = clay(SKIN)
  const palm = new Mesh(new BoxGeometry(0.06 * L, 0.34 * L, 0.3 * L), skin)
  palm.position.y = 0.17 * L
  g.add(palm)
  for (const [i, z] of [-0.1, -0.033, 0.033, 0.1].entries()) {
    const h = (i === 1 || i === 2 ? 0.26 : 0.21) * L
    const finger = new Mesh(new CapsuleGeometry(0.032 * L, h, 4, 10), skin)
    finger.position.set(0, 0.34 * L + h / 2, z * L)
    g.add(finger)
  }
  const thumb = new Mesh(new CapsuleGeometry(0.034 * L, 0.16 * L, 4, 10), skin)
  thumb.rotation.x = -0.9
  thumb.position.set(0, 0.16 * L, 0.2 * L)
  g.add(thumb)
  return g
}

function fish(L: number): Group {
  const g = new Group()
  const body = new Mesh(new SphereGeometry(0.16 * L, 20, 14), clay(FISH))
  body.scale.set(0.7, 0.8, 1.35)
  g.add(body)
  const belly = new Mesh(new SphereGeometry(0.12 * L, 16, 12), clay(FISH_BELLY))
  belly.scale.set(0.6, 0.55, 1.1)
  belly.position.y = -0.06 * L
  g.add(belly)
  const tail = new Mesh(new ConeGeometry(0.11 * L, 0.2 * L, 4), clay(FISH))
  tail.rotation.x = -Math.PI / 2
  tail.position.z = 0.3 * L
  g.add(tail)
  const eye = new Mesh(new SphereGeometry(0.03 * L, 10, 8), clay(INK))
  eye.position.set(-0.09 * L, 0.04 * L, -0.12 * L)
  g.add(eye)
  g.position.y = 0.05 * L
  return g
}

function palm(L: number): Group {
  const g = new Group()
  const trunk = new Mesh(new CylinderGeometry(0.05 * L, 0.07 * L, 0.95 * L, 10), clay(TRUNK))
  trunk.position.y = 0.475 * L
  g.add(trunk)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2
    const leaf = new Mesh(new CapsuleGeometry(0.06 * L, 0.36 * L, 4, 10), clay(LEAF))
    leaf.position.set(Math.cos(a) * 0.2 * L, 0.98 * L, Math.sin(a) * 0.2 * L)
    leaf.rotation.set(Math.sin(a) * 1.2, 0, -Math.cos(a) * 1.2)
    g.add(leaf)
  }
  const top = new Mesh(new SphereGeometry(0.1 * L, 12, 10), clay(LEAF))
  top.position.y = 0.98 * L
  g.add(top)
  return g
}

function bone(L: number): Group {
  const g = new Group()
  const mat = clay(BONE)
  const shaft = new Mesh(new CapsuleGeometry(0.05 * L, 0.5 * L, 4, 10), mat)
  shaft.position.y = 0.36 * L
  g.add(shaft)
  for (const y of [0.09, 0.63]) {
    for (const z of [-0.06, 0.06]) {
      const knob = new Mesh(new SphereGeometry(0.075 * L, 12, 10), mat)
      knob.position.set(0, y * L, z * L)
      g.add(knob)
    }
  }
  g.rotation.x = 0.35
  return g
}

// ─── сцена ───────────────────────────────────────────────────────────────────

export function createStage(host: HTMLElement, world: () => StageWorld): Stage {
  const scene = new Scene()
  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  scene.background = new Color(token('--bg-soft') || '#e2edf7')

  const camera = new PerspectiveCamera(42, 1, 1, 30000)
  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  host.append(renderer.domElement)

  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enableDamping = true
  controls.dampingFactor = 0.08
  controls.enablePan = false
  controls.maxPolarAngle = Math.PI / 2 - 0.06

  scene.add(new AmbientLight(0xffffff, 1.5))
  const key = new DirectionalLight(0xffffff, 2.1)
  key.position.set(-400, 700, 500)
  scene.add(key)
  const fill = new DirectionalLight(0xffffff, 0.8)
  fill.position.set(400, -100, -500)
  scene.add(fill)

  /** Всё, что двигается вместе с динозавром: покачивание, наклон, толчок. */
  const rig = new Group()
  scene.add(rig)
  /** Поворот и сдвиг модели: перёд в +X, низ на полу, середина в нуле. */
  const holder = new Group()
  rig.add(holder)

  const props = new Group()
  scene.add(props)

  const cache = new Map<string, Promise<LoadedModel>>()
  const modelFor = (id: string): Promise<LoadedModel> => {
    let p = cache.get(id)
    if (!p) {
      p = loadModel(id)
      cache.set(id, p)
    }
    return p
  }

  let current: LoadedModel | null = null
  let L = 300
  let H = 150
  let eyeAt = new Vector3(150, 80, 0)
  let motorParts: Object3D[] = []
  let eyeParts: Object3D[] = []
  let probe: Group | null = null
  let beam: Mesh | null = null
  let goalObj: Group | null = null
  let goalAt = 0
  let pebbles: { mesh: Mesh; u: number }[] = []
  let wide = false
  let withProbe = false

  let phase = 0
  let bumpUntil = 0
  let cheerUntil = 0
  let motorOn = 0
  let eyeOn = 0
  let handK = 0
  let lastModelToken = 0

  function clearProps(): void {
    props.clear()
    probe = null
    beam = null
    goalObj = null
    pebbles = []
  }

  function buildGround(): void {
    const g = new Mesh(new PlaneGeometry(14 * L, 9 * L), new MeshStandardMaterial({ color: TABLE, roughness: 1 }))
    g.rotation.x = -Math.PI / 2
    g.position.set(1.5 * L, -0.5, 0)
    props.add(g)
    const dark = new MeshStandardMaterial({ color: TABLE_DARK, roughness: 1 })
    pebbles = []
    for (let i = 0; i < 44; i++) {
      const side = i % 2 === 0 ? 1 : -1
      const z = side * (0.55 + ((i * 0.37) % 1) * 1.8) * L
      const w = (0.05 + ((i * 0.61) % 1) * 0.08) * L
      const mesh = new Mesh(new BoxGeometry(w, 0.02 * L, w * 0.6), dark)
      mesh.rotation.y = i * 0.7
      mesh.position.set(0, 0.01 * L, z)
      props.add(mesh)
      pebbles.push({ mesh, u: ((i * 0.73) % 1) * 12 - 5 })
    }
    // Мягкая тень под лапами: игрушка стоит на столе, а не висит.
    const shadow = new Mesh(new CircleGeometry(0.55 * L, 32), new MeshBasicMaterial({ color: INK, transparent: true, opacity: 0.08 }))
    shadow.rotation.x = -Math.PI / 2
    shadow.position.y = 0.3
    shadow.scale.set(1.25, 0.7, 1)
    rig.add(shadow)
    shadow.name = 'shadow'
  }

  function placeCamera(): void {
    // Без цели и ладони — три четверти спереди, видно морду. С целью или
    // ладонью — из-за плеча: то, что впереди, оказывается в середине кадра,
    // а не за его правым краем.
    const behind = wide || withProbe
    const target = new Vector3(wide ? 0.65 * L : withProbe ? 0.45 * L : 0.25 * L, 0.3 * H, 0)
    const dist = (wide ? 3.1 : withProbe ? 2.4 : 2.0) * L
    const dir = behind ? new Vector3(-0.45, 0.55, 1.15) : new Vector3(0.75, 0.6, 1.4)
    camera.position.copy(target).addScaledVector(dir.normalize(), dist)
    controls.target.copy(target)
    controls.minDistance = dist * 0.5
    controls.maxDistance = dist * 2.2
    camera.near = Math.max(1, dist * 0.05)
    camera.far = dist * 40
    camera.updateProjectionMatrix()
    controls.update()
  }

  async function setModel(id: string, setup: StageSetup): Promise<void> {
    const token = ++lastModelToken
    const model = await modelFor(id)
    if (token !== lastModelToken) return

    if (current) {
      glow(motorParts, MOTOR_GLOW, 0)
      glow(eyeParts, EYE_GLOW, 0)
      holder.remove(current.group)
    }
    rig.getObjectByName('shadow')?.removeFromParent()
    clearProps()
    current = model
    showStep(model, model.steps - 1)
    holder.rotation.set(0, 0, 0)
    holder.position.set(0, 0, 0)
    rig.position.set(0, 0, 0)
    rig.rotation.set(0, 0, 0)
    holder.add(model.group)
    scene.updateMatrixWorld(true)

    const box = new Box3().setFromObject(model.group)
    const center = box.getCenter(new Vector3())
    motorParts = partsNamed(model.group, MOTOR_PART)
    eyeParts = partsNamed(model.group, EYE_PART)
    const at = (parts: Object3D[]): Vector3 | null => {
      if (parts.length === 0) return null
      const p = new Vector3()
      for (const part of parts) p.add(new Box3().setFromObject(part).getCenter(new Vector3()))
      return p.divideScalar(parts.length)
    }
    const eye = at(eyeParts)
    const motor = at(motorParts)
    let forward = new Vector3(1, 0, 0)
    if (eye) forward = eye.clone().sub(center)
    else if (motor) forward = center.clone().sub(motor)
    forward.y = 0
    if (forward.lengthSq() < 1e-6) forward.set(1, 0, 0)
    forward.normalize()
    const yaw = Math.atan2(forward.z, forward.x)
    holder.rotation.y = yaw
    // Середину модели — в ноль по X и Z, низ — на пол.
    const shift = center.clone().applyAxisAngle(new Vector3(0, 1, 0), yaw)
    holder.position.set(-shift.x, -box.min.y, -shift.z)
    scene.updateMatrixWorld(true)

    const placed = new Box3().setFromObject(model.group)
    const size = placed.getSize(new Vector3())
    L = Math.max(size.x, 120)
    H = Math.max(size.y, 60)
    eyeAt = eye
      ? eye.clone().sub(center).applyAxisAngle(new Vector3(0, 1, 0), yaw).add(new Vector3(0, center.y - box.min.y, 0))
      : new Vector3(placed.max.x, 0.6 * H, 0)
    eyeAt.z = 0

    buildGround()

    if (setup.probe) {
      probe = setup.probe === 'fish' ? fish(L) : hand(L)
      // Ладонь — сантиметров пять перед носом, серединой на высоте датчика.
      const gap = Math.min(0.3 * L, 140)
      const y = setup.probe === 'fish' ? Math.max(0.15 * L, eyeAt.y - 0.05 * L) : Math.max(0, eyeAt.y - 0.22 * L)
      probe.position.set(placed.max.x + gap, y, 0)
      probe.visible = false
      props.add(probe)
      const len = 1.1 * L
      beam = new Mesh(
        new CylinderGeometry(0.02 * L, 0.06 * L, len, 12, 1, true),
        new MeshBasicMaterial({ color: EYE_GLOW, transparent: true, opacity: 0.22, depthWrite: false }),
      )
      beam.rotation.z = -Math.PI / 2
      props.add(beam)
    }

    if (setup.goal) {
      goalObj = setup.goal.thing === 'palm' ? palm(L) : bone(L)
      goalAt = setup.goal.at
      // На дальней от камеры обочине: дальше от камеры — ближе к середине кадра.
      goalObj.position.set(0.5 * L + goalAt * L, 0, -0.75 * L)
      props.add(goalObj)
    }
    wide = Boolean(setup.goal)
    withProbe = Boolean(setup.probe)
    handK = 0
    phase = 0
    placeCamera()
  }

  function resize(): void {
    const { clientWidth: w, clientHeight: h } = host
    if (!w || !h) return
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setSize(w, h)
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  const lerp = (a: number, b: number, k: number): number => a + (b - a) * k

  let last = performance.now()
  let frameId = 0

  function frame(now: number): void {
    frameId = requestAnimationFrame(frame)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    const w = world()
    const t = now / 1000

    // Мотор: покачивание в такт и дорожка назад.
    const k = Math.abs(w.power) / 100
    if (k > 0) phase += dt * k * 9
    const walk = k > 0 ? 1 : 0
    const hop = Math.abs(Math.sin(phase)) * 0.03 * L * walk
    const sway = Math.sin(phase) * 0.035 * walk
    const pitch = -Math.sin(phase * 2) * 0.012 * walk

    // Наклон — как в руках: приподнят и наклонён.
    const tiltPitch = w.tilt === 'вперёд' ? -0.34 : w.tilt === 'назад' ? 0.34 : 0
    const tiltRoll = w.tilt === 'влево' ? 0.3 : w.tilt === 'вправо' ? -0.3 : 0
    const lift = w.tilt === 'ровно' ? 0 : 0.14 * L

    const shake = now < bumpUntil ? Math.sin(now / 16) * 0.025 * L : 0
    const jump = now < cheerUntil ? Math.abs(Math.sin(((cheerUntil - now) / 600) * Math.PI * 2)) * 0.12 * L : 0

    rig.position.y = lerp(rig.position.y, hop + lift + jump, Math.min(1, dt * 14))
    rig.position.z = lerp(rig.position.z, shake, Math.min(1, dt * 30))
    rig.rotation.x = lerp(rig.rotation.x, sway + tiltRoll, Math.min(1, dt * 10))
    rig.rotation.z = lerp(rig.rotation.z, pitch + tiltPitch, Math.min(1, dt * 8))

    for (const p of pebbles) {
      let u = p.u - w.distance
      u = ((((u + 5) % 12) + 12) % 12) - 5
      p.mesh.position.x = u * L
    }

    // Мотор светится, пока крутится; глаз — когда что-то видит.
    motorOn = lerp(motorOn, k > 0 ? 0.55 + 0.45 * (0.5 + 0.5 * Math.sin(t * 14)) : 0, Math.min(1, dt * 12))
    glow(motorParts, MOTOR_GLOW, motorOn > 0.02 ? motorOn * 0.9 : 0)
    eyeOn = lerp(eyeOn, w.hand ? 1 : 0, Math.min(1, dt * 10))
    glow(eyeParts, EYE_GLOW, eyeOn > 0.02 ? eyeOn * 1.4 : 0)

    if (probe) {
      handK = lerp(handK, w.hand ? 1 : 0, Math.min(1, dt * 7))
      probe.visible = handK > 0.02
      const rest = probe.userData.restX ?? (probe.userData.restX = probe.position.x)
      probe.position.x = rest + (1 - handK) * 1.6 * L + (now < bumpUntil ? Math.sin(now / 20) * 0.02 * L : 0)
      probe.rotation.y = Math.sin(t * 1.3) * 0.08
    }
    if (beam) {
      const len = probe && w.hand ? Math.max(0.2 * L, probe.position.x - eyeAt.x - 0.05 * L) : 1.1 * L
      beam.scale.y = len / (1.1 * L)
      beam.position.set(eyeAt.x + len / 2, eyeAt.y, 0)
      const mat = beam.material as MeshBasicMaterial
      mat.opacity = w.hand ? 0.42 : 0.16 + 0.06 * Math.sin(t * 3)
    }
    if (goalObj) {
      const ahead = goalAt - w.distance
      goalObj.position.set(0.5 * L + ahead * L, 0, -0.75 * L)
      const near = ahead <= 0.05
      goalObj.scale.setScalar(near ? 1 + 0.06 * Math.sin(t * 8) : 1)
      goalObj.rotation.y = near ? Math.sin(t * 2) * 0.2 : 0
    }

    controls.update()
    renderer.render(scene, camera)
  }
  frameId = requestAnimationFrame(frame)

  return {
    setModel,
    bump: () => {
      bumpUntil = performance.now() + 450
    },
    cheer: () => {
      cheerUntil = performance.now() + 600
    },
    resetCamera: placeCamera,
    debug: () => {
      camera.updateMatrixWorld(true)
      const ndc = (o: Object3D | Vector3 | null): number[] => {
        if (!o) return []
        const p = o instanceof Vector3 ? o.clone() : o.getWorldPosition(new Vector3())
        return p.project(camera).toArray().map((v) => Math.round(v * 100) / 100)
      }
      return {
        L, H, motor: motorParts.length, eye: eyeParts.length, eyeAt: eyeAt.toArray(),
        cam: camera.position.toArray(), target: controls.target.toArray(), children: scene.children.length,
        ndc: { dino: ndc(new Vector3(0, 0.4 * H, 0)), nose: ndc(eyeAt), probe: ndc(probe), goal: ndc(goalObj) },
      }
    },
    dispose() {
      cancelAnimationFrame(frameId)
      observer.disconnect()
      controls.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
