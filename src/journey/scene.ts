import {
  Color, CylinderGeometry, Fog, Group, Mesh, MeshBasicMaterial, Object3D, PCFShadowMap, PerspectiveCamera,
  Raycaster, Scene, Sprite, SpriteMaterial, Vector2, Vector3, WebGLRenderer, NoToneMapping, type Texture,
} from 'three'
import {
  contactShadow, dinosaur, flatten, lightScene, position, setLocked, shape, signTexture, torus, type Dino,
} from './geometry'
import { buildWorld, finale, rock } from './world'

/**
 * Живая карта пути — перенос `JourneySceneView` с iPad.
 *
 * Камера смотрит на остров под одним и тем же углом и только едет вдоль
 * маршрута: наклон и поворот ребёнку не даём, иначе карта «теряется».
 * Палец (или колёсико) двигает камеру, после отпускания она чуть катится по
 * инерции и всегда остаётся в границах острова. Нажатие на номер или на
 * динозавра выбирает урок; перетаскивание — нет.
 *
 * Сцена ничего не знает про прогресс: ей сообщают, какой урок текущий,
 * какие открыты, какой выбран (`configure`), и она красит замки, диски и
 * кольцо. Динозавры дышат, крутят головой и хвостом; запертые стоят серые и
 * неподвижные. Системное «уменьшение движения» гасит петли и инерцию.
 */

export interface StopView {
  readonly id: number
  readonly title: string
  readonly isBoss: boolean
  readonly isCreative: boolean
  readonly creatureKind: number
}

export interface JourneyState {
  readonly selected: number
  readonly current: number
  readonly available: ReadonlySet<number>
  readonly completed: ReadonlySet<number>
  /** Сколько экрана справа занято карточкой: остров сдвигается влево. */
  readonly trailingInset: number
  readonly reduced: boolean
  readonly active: boolean
  readonly night: boolean
}

export interface Journey {
  configure(state: JourneyState): void
  /** Вернуть камеру к уроку `n` (по умолчанию к текущему). */
  focus(n?: number): void
  zoom(): number
  setZoom(value: number): void
  /** Где на экране номер урока — для подсказок и проверки. */
  screenPoint(n: number): { x: number; y: number } | null
  /**
   * Подхватить жест, начатый не на холсте — на карточке урока поверх него.
   * Дальше палец ведёт карту как обычно; короткое нажатие без сдвига
   * ничего не выбирает: под карточкой мог стоять чужой динозавр.
   */
  grab(e: PointerEvent): void
  /** Один кадр руками: для проверки в скрытой вкладке, где RAF не идёт. */
  step(seconds?: number): void
  debug(): Record<string, unknown>
  dispose(): void
}

export interface JourneyHooks {
  onSelect(n: number): void
  onZoom(zoom: number): void
  onReady(): void
  /**
   * Ребёнок сам двигает карту (тянет, щиплет, крутит колёсико, стрелки) —
   * `true` с первого сдвига, `false`, когда камера остановилась и пальцев на
   * экране нет. Перелёт к уроку по нажатию сюда не попадает: там ребёнок
   * ждёт карточку, а не разглядывает остров.
   */
  onRoam?(roaming: boolean): void
}

const DIRECTION = new Vector3(-0.12, 0.68, 0.72)
const ZOOM_MIN = 0.5
const ZOOM_MAX = 1.6
const DAY_BG = 0x85c9c8
const DAY_FOG = 0xbcdcd2
const NIGHT_BG = 0x1e3352
const NIGHT_FOG = 0x2a4468

interface StopNodes {
  readonly node: Group
  readonly ring: Mesh
  readonly sign: Sprite
  readonly dino: Dino
  readonly proxy: Mesh
  readonly signAt: Vector3
  locked: boolean | null
}

export function createJourney(host: HTMLElement, stops: readonly StopView[], hooks: JourneyHooks): Journey {
  const scene = new Scene()
  scene.background = new Color(DAY_BG)
  scene.fog = new Fog(DAY_FOG, 45, 95)

  const renderer = new WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  renderer.toneMapping = NoToneMapping
  renderer.domElement.className = 'jr-canvas'
  renderer.domElement.setAttribute('aria-hidden', 'true')
  host.append(renderer.domElement)

  const camera = new PerspectiveCamera(43, 1, 0.1, 180)
  const lights = lightScene(scene)
  const world = new Group()
  scene.add(world)
  const { butterflies } = buildWorld(world)
  // Бабочки живут отдельно: всё остальное на острове склеивается по цвету.
  for (const b of butterflies) b.node.removeFromParent()
  flatten(world)
  for (const b of butterflies) world.add(b.node)

  const nodes = new Map<number, StopNodes>()
  const signs = new Map<string, Texture>()
  const signMap = (n: number, locked: boolean): Texture => {
    const key = `${n}:${locked}`
    let t = signs.get(key)
    if (!t) {
      t = signTexture(n, locked)
      signs.set(key, t)
    }
    return t
  }

  for (const stop of stops) {
    const at = position(stop.id)
    const node = new Group()
    node.name = `lesson:${stop.id}`
    node.position.copy(at)
    scene.add(node)
    const fin = stop.isBoss || stop.isCreative
    const radius = stop.isBoss ? 2.85 : stop.isCreative ? 2.45 : 1.87
    const clearing = shape(
      new CylinderGeometry(radius, radius, fin ? 0.24 : 0.06, 48),
      stop.isBoss ? 0xceb994 : stop.isCreative ? 0xcec5db : stop.id === 3 ? 0x8cd1cb : 0xe2d59c,
      [0, fin ? 0.09 : 0.01, 0], node,
    )
    clearing.scale.set(1.08, 1, 0.83)
    if (fin) finale(node, stop.isBoss)
    if (stop.id === 3) {
      for (let j = 0; j < 7; j++) {
        const a = j * 0.85
        rock(node, [Math.cos(a) * 1.95, 0.04, Math.sin(a) * 1.48], 0.22 + (j % 3) * 0.06)
      }
    }
    const ring = shape(torus(radius + 0.13, 0.055, 64), 0xfff3c0, [0, fin ? 0.24 : 0.10, 0], node)
    ring.visible = false
    contactShadow(node, [0, fin ? 0.23 : 0.055, -0.12], fin ? 5.4 : 3.7, fin ? 3.2 : 2.1)
    // Поляна склеивается, а динозавр — после неё, своими частями.
    flatten(node, [ring])
    const dino = dinosaur(stop.creatureKind)
    dino.root.position.set(stop.isBoss ? 0.45 : 0, stop.id === 3 ? -0.23 : fin ? 0.26 : 0.12, -0.18)
    const scale = stop.isBoss ? 1.70 : 1.02
    dino.root.scale.setScalar(scale)
    node.add(dino.root)
    flatten(dino.breath, [dino.head, dino.tail])
    flatten(dino.head)
    flatten(dino.tail)

    const signAt = new Vector3(stop.isCreative ? 1.05 : -0.10, 0.78, fin ? 2.5 : 1.9)
    const sign = new Sprite(new SpriteMaterial({ map: signMap(stop.id, false), transparent: true, depthWrite: false }))
    sign.scale.set(1.5, 1.1, 1)
    sign.position.copy(signAt)
    sign.center.set(0.4, 0.5)
    node.add(sign)

    // Невидимая «шайба» для попадания пальцем: динозавр целиком, а не его чешуйка.
    const proxy = new Mesh(new CylinderGeometry(radius + 0.2, radius + 0.2, 3.2, 12), new MeshBasicMaterial())
    proxy.position.y = 1.4
    proxy.visible = false
    node.add(proxy)
    nodes.set(stop.id, { node, ring, sign, dino, proxy, signAt, locked: null })
  }

  // ─── камера ───────────────────────────────────────────────────────────────

  let cameraCenter = new Vector2(0, -9.6)
  let destination = new Vector2(0, -9.6)
  let velocity = new Vector2(0, 0)
  let roaming = false
  const roam = (on: boolean): void => {
    if (roaming === on) return
    roaming = on
    hooks.onRoam?.(on)
  }
  let zoom = 1
  let targetZoom = 1
  let trailingInset = 0
  let reduced = false
  let active = true
  let selected = 0
  let current = 1
  let focused = false
  let needsRender = true
  let ready = false
  let width = 1
  let height_ = 1

  const bounded = (p: Vector2): Vector2 => new Vector2(Math.min(3.2, Math.max(-3.2, p.x)), Math.min(2, Math.max(-52, p.y)))

  function updateCamera(): void {
    const aspect = width / Math.max(1, height_)
    // Финальная терраса выше и просторнее: кадр чуть отъезжает и поднимается.
    const fin = Math.min(1, Math.max(0, (-cameraCenter.y - 39) / 12))
    const distance = Math.max(20, 20 / Math.max(0.62, aspect)) * (1 + fin * 0.18) / zoom
    const offset = (trailingInset / Math.max(1, width)) * distance * 0.48
    const target = new Vector3(cameraCenter.x + offset, fin * 1.5, cameraCenter.y)
    camera.position.copy(target).addScaledVector(DIRECTION, distance)
    camera.lookAt(target)
    camera.aspect = aspect
    camera.updateProjectionMatrix()
    const fog = scene.fog as Fog
    fog.near = distance * 1.8
    fog.far = distance * 4.4
    lights.follow(target)
    needsRender = true
  }

  function resize(): void {
    const w = host.clientWidth, h = host.clientHeight
    if (!w || !h) return
    width = w
    height_ = h
    renderer.setSize(w, h, false)
    updateCamera()
  }
  const observer = new ResizeObserver(resize)
  observer.observe(host)
  resize()

  const unitsPerPoint = (): number => 11 / Math.max(1, Math.min(width, height_)) / zoom

  function panOffset(dx: number, dy: number): Vector2 {
    const upp = unitsPerPoint()
    if (Math.abs(dx) < Math.abs(dy) * 0.4) return new Vector2(0, -dy * upp / 0.68)
    const horizontal = -dx * upp
    const vertical = dy * upp / 0.68
    return new Vector2(horizontal * 0.986 + vertical * 0.164, horizontal * 0.164 - vertical * 0.986)
  }

  // ─── жесты ────────────────────────────────────────────────────────────────

  const canvas = renderer.domElement
  const pointers = new Map<number, { x: number; y: number }>()
  let dragging = false
  let moved = false
  let viaUi = false
  let start = { x: 0, y: 0 }
  let panStart = new Vector2()
  let pinchStart = 1
  let pinchDist = 0
  let pinching = false
  let trail: { t: number; x: number; y: number }[] = []

  const screenOf = (world: Vector3): { x: number; y: number; z: number } => {
    const p = world.clone().project(camera)
    return { x: (p.x + 1) / 2 * width, y: (1 - p.y) / 2 * height_, z: p.z }
  }

  const signScreen = (n: number): { x: number; y: number; z: number } | null => {
    const s = nodes.get(n)
    if (!s) return null
    return screenOf(s.node.localToWorld(s.signAt.clone()))
  }

  const raycaster = new Raycaster()
  function hit(x: number, y: number): number | null {
    // Номера — маленькие, но с гарантированной зоной: они важнее соседнего
    // крупного динозавра. Мимо номера — попадание в самого динозавра.
    let best: { n: number; d: number } | null = null
    for (const n of nodes.keys()) {
      const p = signScreen(n)
      if (!p || p.z < -1 || p.z > 1) continue
      const d = Math.hypot(p.x - x, p.y - y)
      if (d < 32 && (!best || d < best.d)) best = { n, d }
    }
    if (best) return best.n
    raycaster.setFromCamera(new Vector2((x / width) * 2 - 1, -(y / height_) * 2 + 1), camera)
    const proxies = [...nodes.values()].map((s) => s.proxy)
    const found = raycaster.intersectObjects(proxies, false)[0]
    if (!found) return null
    let node: Object3D | null = found.object
    while (node) {
      if (node.name.startsWith('lesson:')) return Number(node.name.slice(7))
      node = node.parent
    }
    return null
  }

  function onDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return
    canvas.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (pointers.size === 1) {
      dragging = true
      moved = false
      viaUi = false
      start = { x: e.clientX, y: e.clientY }
      panStart = cameraCenter.clone()
      destination = cameraCenter.clone()
      velocity.set(0, 0)
      trail = [{ t: performance.now(), x: e.clientX, y: e.clientY }]
    } else if (pointers.size === 2) {
      const [a, b] = [...pointers.values()]
      pinching = true
      pinchStart = zoom
      pinchDist = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1
      dragging = false
      velocity.set(0, 0)
      destination = cameraCenter.clone()
    }
  }

  function onMove(e: PointerEvent): void {
    const p = pointers.get(e.pointerId)
    if (!p) {
      canvas.style.cursor = hit(e.clientX - canvas.getBoundingClientRect().left, e.clientY - canvas.getBoundingClientRect().top) !== null ? 'pointer' : 'grab'
      return
    }
    p.x = e.clientX
    p.y = e.clientY
    if (pinching && pointers.size >= 2) {
      const [a, b] = [...pointers.values()]
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y) || 1
      setZoomNow(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, pinchStart * d / pinchDist)))
      roam(true)
      return
    }
    if (!dragging) return
    const dx = e.clientX - start.x, dy = e.clientY - start.y
    if (!moved && Math.hypot(dx, dy) > 6) {
      moved = true
      canvas.style.cursor = 'grabbing'
      roam(true)
    }
    if (!moved) return
    destination = bounded(panStart.clone().add(panOffset(dx, dy)))
    if (reduced) {
      cameraCenter = destination.clone()
      updateCamera()
    }
    trail.push({ t: performance.now(), x: e.clientX, y: e.clientY })
    if (trail.length > 6) trail.shift()
  }

  function onUp(e: PointerEvent): void {
    const had = pointers.has(e.pointerId)
    pointers.delete(e.pointerId)
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId)
    if (!had) return
    if (pinching) {
      if (pointers.size < 2) pinching = false
      if (pointers.size === 0) canvas.style.cursor = 'grab'
      return
    }
    if (!dragging) return
    dragging = false
    canvas.style.cursor = 'grab'
    if (!moved) {
      if (viaUi) return
      const r = canvas.getBoundingClientRect()
      const n = hit(e.clientX - r.left, e.clientY - r.top)
      if (n !== null) hooks.onSelect(n)
      return
    }
    // Инерция: скорость по последним точкам, не больше 18 единиц в секунду.
    const first = trail[0], last = trail[trail.length - 1]
    if (!reduced && first && last && last.t > first.t) {
      const dt = (last.t - first.t) / 1000
      const vpx = (last.x - first.x) / dt, vpy = (last.y - first.y) / dt
      velocity = panOffset(vpx, vpy)
      const speed = velocity.length()
      if (speed > 18) velocity.multiplyScalar(18 / speed)
    } else {
      velocity.set(0, 0)
    }
  }

  function onWheel(e: WheelEvent): void {
    e.preventDefault()
    roam(true)
    if (e.ctrlKey || e.metaKey) {
      // Щипок на трекпаде приходит колёсиком с ctrl.
      setZoom(Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, targetZoom * Math.exp(-e.deltaY * 0.01))))
      return
    }
    const k = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? height_ : 1
    velocity.set(0, 0)
    destination = bounded(destination.clone().add(panOffset(-e.deltaX * k, -e.deltaY * k)))
    if (reduced) {
      cameraCenter = destination.clone()
      updateCamera()
    }
  }

  function onKey(e: KeyboardEvent): void {
    const step = 3
    const map: Record<string, [number, number]> = { ArrowUp: [0, -step], ArrowDown: [0, step], ArrowLeft: [-step, 0], ArrowRight: [step, 0] }
    const d = map[e.key]
    if (d) {
      e.preventDefault()
      roam(true)
      velocity.set(0, 0)
      destination = bounded(destination.clone().add(new Vector2(d[0], d[1])))
    } else if (e.key === '+' || e.key === '=') setZoom(Math.min(ZOOM_MAX, targetZoom + 0.25))
    else if (e.key === '-') setZoom(Math.max(ZOOM_MIN, targetZoom - 0.25))
  }

  function grab(e: PointerEvent): void {
    // Захват указателя можно попросить и не с цели события: дальше move/up
    // приходят холсту, и жест ничем не отличается от начатого на нём.
    onDown(e)
    viaUi = true
  }

  canvas.style.cursor = 'grab'
  canvas.style.touchAction = 'none'
  canvas.tabIndex = -1
  canvas.addEventListener('pointerdown', onDown)
  canvas.addEventListener('pointermove', onMove)
  canvas.addEventListener('pointerup', onUp)
  canvas.addEventListener('pointercancel', onUp)
  canvas.addEventListener('wheel', onWheel, { passive: false })
  host.addEventListener('keydown', onKey)

  function setZoomNow(value: number): void {
    zoom = value
    targetZoom = value
    updateCamera()
    hooks.onZoom(zoom)
  }

  function setZoom(value: number): void {
    targetZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, value))
    if (reduced) {
      zoom = targetZoom
      updateCamera()
    }
    hooks.onZoom(targetZoom)
  }

  // ─── состояние ────────────────────────────────────────────────────────────

  function configure(state: JourneyState): void {
    current = state.current
    trailingInset = state.trailingInset
    if (selected !== state.selected) {
      selected = state.selected
      for (const [n, s] of nodes) s.ring.visible = n === selected
      needsRender = true
    }
    if (reduced !== state.reduced) {
      reduced = state.reduced
      velocity.set(0, 0)
      // Без движения все позы — в покое.
      for (const s of nodes.values()) {
        s.dino.breath.scale.setScalar(1)
        s.dino.head.rotation.set(0, 0, 0)
        s.dino.tail.rotation.set(0, 0, 0)
      }
      for (const b of butterflies) {
        b.node.position.copy(b.home)
        b.left.rotation.z = 0
        b.right.rotation.z = 0
      }
      needsRender = true
    }
    if (!focused) {
      focused = true
      focus(current)
      cameraCenter = destination.clone()
    }
    for (const [n, s] of nodes) {
      const locked = !state.available.has(n)
      if (s.locked !== locked) {
        s.locked = locked
        setLocked(s.dino.root, locked)
        ;(s.sign.material as SpriteMaterial).map = signMap(n, locked)
        ;(s.sign.material as SpriteMaterial).needsUpdate = true
        if (locked) {
          s.dino.breath.scale.setScalar(1)
          s.dino.head.rotation.set(0, 0, 0)
          s.dino.tail.rotation.set(0, 0, 0)
        }
        needsRender = true
      }
    }
    setNight(state.night)
    active = state.active
    if (active) startClock()
    updateCamera()
  }

  let night: boolean | null = null
  function setNight(on: boolean): void {
    if (night === on) return
    night = on
    ;(scene.background as Color).set(on ? NIGHT_BG : DAY_BG)
    ;(scene.fog as Fog).color.set(on ? NIGHT_FOG : DAY_FOG)
    lights.night(on)
    needsRender = true
  }

  function focus(n: number = current): void {
    const p = position(n)
    destination = new Vector2(0, p.z)
    velocity.set(0, 0)
    if (reduced) cameraCenter = destination.clone()
    updateCamera()
  }

  // ─── часы ─────────────────────────────────────────────────────────────────

  let frame = 0
  let last = 0
  let elapsed = 0

  const ease = (u: number): number => u * u * (3 - 2 * u)
  /** Петля «туда — обратно» с плавным ходом, как две SCNAction подряд. */
  const swing = (t: number, duration: number, delay: number): number => {
    const u = ((((t - delay) % (2 * duration)) + 2 * duration) % (2 * duration)) / duration
    return t < delay ? 0 : ease(u < 1 ? u : 2 - u)
  }

  function animate(t: number): void {
    for (const [n, s] of nodes) {
      if (s.locked) continue
      const duration = 1.6 + (n % 4) * 0.23
      const delay = n * 0.19
      s.dino.breath.scale.setScalar(1 + 0.025 * swing(t, duration, delay))
      const k = swing(t, duration, delay) * 2 - 1
      s.dino.head.rotation.set(0, k > 0 ? 0.08 * k : 0.07 * k, k > 0 ? 0.025 * k : 0.02 * k)
      s.dino.tail.rotation.set(0, 0.12 * (swing(t, duration * 0.85, delay) * 2 - 1), 0)
    }
    for (const [i, b] of butterflies.entries()) {
      const flap = (swing(t, 0.18, 0) * 2 - 1) * 0.8
      b.left.rotation.z = -flap
      b.right.rotation.z = flap
      const d = swing(t, 2.4, i * 0.3)
      b.node.position.set(b.home.x + 0.45 * d, b.home.y + 0.3 * d, b.home.z - 0.25 * d)
    }
    needsRender = true
  }

  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    const dt = last === 0 ? 1 / 60 : Math.min(0.05, (now - last) / 1000)
    last = now
    elapsed += dt
    if (Math.abs(zoom - targetZoom) > 0.001) {
      zoom += (targetZoom - zoom) * (reduced ? 1 : 1 - Math.exp(-13 * dt))
      if (Math.abs(zoom - targetZoom) < 0.001) zoom = targetZoom
      updateCamera()
    }
    if (!dragging && velocity.length() > 0.02) {
      destination = bounded(destination.clone().addScaledVector(velocity, dt))
      velocity.multiplyScalar(Math.exp(-5.5 * dt))
    }
    if (cameraCenter.distanceTo(destination) > 0.001) {
      cameraCenter.add(destination.clone().sub(cameraCenter).multiplyScalar(reduced ? 1 : 1 - Math.exp(-13 * dt)))
      updateCamera()
    } else if (!cameraCenter.equals(destination)) {
      cameraCenter = destination.clone()
      updateCamera()
    }
    // Карта встала и пальцев нет — интерфейс можно возвращать. Смотрим на
    // камеру, а не на скорость: у края острова цель упирается в границу, и
    // карта стоит, пока инерция ещё дотлевает.
    if (roaming && !dragging && !pinching
      && cameraCenter.distanceTo(destination) <= 0.001 && Math.abs(zoom - targetZoom) <= 0.001) roam(false)
    if (!reduced) animate(elapsed)
    if (needsRender) {
      needsRender = false
      renderer.render(scene, camera)
      if (!ready) {
        ready = true
        hooks.onReady()
      }
    }
  }

  function startClock(): void {
    if (frame) return
    last = 0
    frame = requestAnimationFrame(tick)
  }
  function stopClock(): void {
    if (frame) cancelAnimationFrame(frame)
    frame = 0
  }
  const onVisibility = (): void => {
    if (document.hidden || !active) stopClock()
    else startClock()
  }
  document.addEventListener('visibilitychange', onVisibility)
  startClock()

  return {
    configure,
    focus,
    grab,
    zoom: () => targetZoom,
    setZoom,
    step(seconds = 1 / 60) {
      stopClock()
      last = performance.now() - seconds * 1000
      tick(performance.now())
      stopClock()
      if (active && !document.hidden) startClock()
    },
    screenPoint(n) {
      const p = signScreen(n)
      if (!p || p.z < -1 || p.z > 1) return null
      const r = canvas.getBoundingClientRect()
      return { x: r.left + p.x, y: r.top + p.y }
    },
    debug() {
      const signsAt: Record<number, number[]> = {}
      for (const n of nodes.keys()) {
        const p = signScreen(n)
        if (p) signsAt[n] = [Math.round(p.x), Math.round(p.y), Math.round(p.z * 100) / 100]
      }
      return {
        camera: [cameraCenter.x, cameraCenter.y], destination: [destination.x, destination.y], zoom, selected, current,
        ready, reduced, size: [width, height_], objects: renderer.info.render.calls, triangles: renderer.info.render.triangles,
        signs: signsAt,
      }
    },
    dispose() {
      stopClock()
      observer.disconnect()
      document.removeEventListener('visibilitychange', onVisibility)
      host.removeEventListener('keydown', onKey)
      renderer.dispose()
      canvas.remove()
    },
  }
}

