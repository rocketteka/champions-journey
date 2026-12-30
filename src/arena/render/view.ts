/**
 * Показ арены: карта и роботы в изометрии.
 *
 * Показ читает кадры трассы и не знает ни про правила, ни про мозг: ему
 * отдают позицию на тике, позицию на следующем и долю пути между ними, а он
 * рисует робота посередине. Клетчатости не видно, целые числа ядра целы
 * (docs/ARENA-RACE-TECH.md §6).
 *
 * Камера ортографическая и смотрит с юго-востока сверху: север карты уходит
 * вверх по экрану, как в текстовой карте, а видимыми у робота остаются
 * восточная и южная грани — трассы в основном едут на восток, и глаз робота
 * почти всё время в кадре.
 *
 * Палитра своя и всегда светлая: это отдельный мир, а не страница, и тёмная
 * тема сайта до него не дотягивается.
 *
 * Про размер. На большом экране в кадре вся карта и камера стоит. На телефоне
 * та же карта — это клетки по десять пикселей, робота не разглядеть, поэтому
 * там камера подъезжает и едет за роботом, а в кадре штук восемь клеток.
 * Граница между двумя режимами — не ширина экрана, а размер клетки в пикселях:
 * если вся карта влезает с клеткой хотя бы `MIN_CELL_PX`, показываем всю.
 */

import {
  AdditiveBlending,
  AmbientLight,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OctahedronGeometry,
  OrthographicCamera,
  PCFShadowMap,
  Scene,
  SphereGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { ArenaEvent, Dir, Frame, MapData, Skin } from '../../../shared/arena/core/types'
import { buildRobot, repaintRobot } from './robot'

export interface ViewRobot {
  skin: Skin
  ghost: boolean
}

export interface ArenaView {
  show(frame: Frame, next: Frame | null, t: number): void
  bubble(robot: number, text: string | null): void
  fx(event: ArenaEvent): void
  follow(robot: number | null): void
  setSkin(robot: number, skin: Skin): void
  setRobots(robots: ViewRobot[]): void
  resize(): void
  destroy(): void
}

// ── палитра мира ─────────────────────────────────────────────────────────────

const SKY = '#d7ecff'
const FLOOR_A = '#f4ecd8'
const FLOOR_B = '#e9dfc6'
const WALL = '#7b8db3'
const WALL_TOP = '#a9b8d6'
const SPIKE_PAD = '#e0d2b8'
const SPIKE = '#ff5a3c'
const STAR = '#ffd23f'
const START = '#3ad06e'
const LINE = '#3a3d52'
const PARK = '#e6edf7'
const PARK_MARK = '#ffffff'
const BLUE = '#3b82f6'
const CUBE = '#e0332f'
const FLAG_DARK = '#2b2d3a'
const FLAG_LIGHT = '#fffaf0'
const CONFETTI = ['#ff4d4d', '#ffd23f', '#3ad06e', '#3b82f6', '#ff6fb5', '#9b5cf6']

const GHOST_OPACITY = 0.45
/** Клетка мельче этого на экране не читается; тогда камера подъезжает. */
const MIN_CELL_PX = 40
/** А когда подъехала — клетка такого размера: видно и робота, и дорогу впереди. */
const FOLLOW_CELL_PX = 56
/** Ширина клетки на экране в единицах мира при таком повороте камеры. */
const CELL_W = 0.9
/**
 * Стены ниже клетки. Стена в полную клетку с такого подъёма закрывает ряд
 * позади себя, и финиш у южной стены виден только по флажку.
 */
const WALL_H = 0.7
/** Отступ от карты до краёв кадра при показе целиком. */
const FIT_MARGIN = 0.9
/**
 * Направление на камеру: с юго-востока сверху, но ближе к югу, чем к
 * востоку. Ровные 45° кладут широкую трассу по диагонали экрана, и на
 * широком экране половина кадра пустует; при 30° длинная ось карты идёт
 * почти горизонтально, и клетки выходят крупнее.
 */
const VIEW_DIR = new Vector3(0.6, 1.7, 1).normalize()
const CAM_DIST = 60
const STAR_Y = 0.6
/** Кубик лежит на полу; в руке — над крышей робота. */
const CUBE_Y = 0.21
const CARRY_Y = 1.02

let cssInjected = false

/** Стили облачка и красной вспышки — один раз на страницу. */
function injectCss(): void {
  if (cssInjected || typeof document === 'undefined') return
  cssInjected = true
  const style = document.createElement('style')
  style.id = 'arena-view-style'
  style.textContent = `
.arena-view{position:relative;overflow:hidden}
.arena-view>canvas{display:block;width:100%;height:100%}
.arena-bubble{position:absolute;left:0;top:0;transform:translate(-50%,-100%);
 background:#fff;color:#1d2233;font:700 18px/1.25 system-ui,-apple-system,"Segoe UI",sans-serif;
 padding:8px 12px;border-radius:14px;max-width:220px;text-align:center;pointer-events:none;
 box-shadow:0 2px 10px rgba(0,0,0,.18);z-index:2;will-change:transform}
.arena-bubble::after{content:"";position:absolute;left:50%;bottom:-8px;margin-left:-8px;
 border:8px solid transparent;border-top-color:#fff;border-bottom:0}
.arena-flash{position:absolute;inset:0;background:#ff3b30;pointer-events:none;opacity:0;
 animation:arena-flash .45s ease-out;z-index:1}
@keyframes arena-flash{from{opacity:.55}to{opacity:0}}
`
  document.head.append(style)
}

/** Поворот вокруг Y по стороне света: робот смотрит вдоль −Z, это север. */
function yawOf(d: Dir): number {
  return -d * (Math.PI / 2)
}

/** Кратчайшая дуга между двумя углами. */
function arc(from: number, to: number): number {
  let d = (to - from) % (Math.PI * 2)
  if (d > Math.PI) d -= Math.PI * 2
  if (d < -Math.PI) d += Math.PI * 2
  return d
}

interface Particle {
  mesh: Mesh
  vel: Vector3
  spin: Vector3
  life: number
  ttl: number
  /** Тает ли частица (масштабом), или гаснет прозрачностью. */
  fade: boolean
}

interface RobotObj {
  group: Group
  ghost: boolean
  skin: Skin
  stunned: boolean
  yaw: number
}

interface Tile {
  x: number
  y: number
  c: string
}

/**
 * Поднять показ в узле. Узел получает `position: relative`, холст и облачка
 * живут внутри него.
 */
export function createArenaView(host: HTMLElement, map: MapData, robots: ViewRobot[]): ArenaView {
  injectCss()
  host.classList.add('arena-view')

  // Карту читаем сами, а не через ядро: показу нужны только буквы клеток,
  // а ошибки формы карты — не его дело.
  const h = map.length
  const w = Math.max(0, ...map.map((r) => r.length))
  const cell = (x: number, y: number): string => map[y]?.[x] ?? '#'
  const tiles: Tile[] = []
  for (let y = 0; y < h; y += 1) for (let x = 0; x < w; x += 1) tiles.push({ x, y, c: cell(x, y) })
  const centre = new Vector3(w / 2, 0.3, h / 2)

  // ── сцена ──────────────────────────────────────────────────────────────────

  const scene = new Scene()
  scene.background = new Color(SKY)

  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, CAM_DIST * 3)
  camera.position.copy(centre).addScaledVector(VIEW_DIR, CAM_DIST)
  camera.lookAt(centre)
  camera.updateMatrixWorld()
  const camRight = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0)
  const camUp = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1)

  scene.add(new AmbientLight(0xffffff, 0.9))
  scene.add(new HemisphereLight(0xdfefff, 0xc9b58f, 0.9))
  const sun = new DirectionalLight(0xffffff, 2.1)
  sun.position.copy(centre).add(new Vector3(-4, 10, 5).multiplyScalar(Math.max(1, Math.max(w, h) / 10)))
  sun.target.position.copy(centre)
  sun.castShadow = true
  // Тени дешёвые: одна карта на весь мир, размер под карту, без каскадов.
  const span = Math.max(w, h) * 0.75 + 1
  sun.shadow.camera.left = -span
  sun.shadow.camera.right = span
  sun.shadow.camera.top = span
  sun.shadow.camera.bottom = -span
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 200
  sun.shadow.mapSize.set(1024, 1024)
  sun.shadow.bias = -0.0015
  scene.add(sun, sun.target)

  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = PCFShadowMap
  host.append(renderer.domElement)

  // ── карта ──────────────────────────────────────────────────────────────────

  const floorGeo = new BoxGeometry(1, 0.12, 1)
  const floorA = new MeshStandardMaterial({ color: FLOOR_A, roughness: 1 })
  const floorB = new MeshStandardMaterial({ color: FLOOR_B, roughness: 1 })
  const padMat = new MeshStandardMaterial({ color: SPIKE_PAD, roughness: 1 })
  const wallGeo = new BoxGeometry(1, WALL_H, 1)
  const wallMat = new MeshStandardMaterial({ color: WALL, roughness: 0.9 })
  const wallTopGeo = new BoxGeometry(1, 0.08, 1)
  const wallTopMat = new MeshStandardMaterial({ color: WALL_TOP, roughness: 0.9 })
  const spikeGeo = new ConeGeometry(0.11, 0.3, 8)
  const spikeMat = new MeshStandardMaterial({ color: SPIKE, roughness: 0.6 })
  const starGeo = new OctahedronGeometry(0.3)
  const starMat = new MeshStandardMaterial({
    color: STAR,
    roughness: 0.4,
    emissive: STAR,
    emissiveIntensity: 0.35,
  })
  const startMat = new MeshStandardMaterial({ color: START, roughness: 0.8 })
  const lineMat = new MeshStandardMaterial({ color: LINE, roughness: 1 })
  const parkMat = new MeshStandardMaterial({ color: PARK, roughness: 1 })
  const parkMarkMat = new MeshStandardMaterial({ color: PARK_MARK, roughness: 1 })
  const blueMat = new MeshStandardMaterial({ color: BLUE, roughness: 0.8 })
  const cubeGeo = new BoxGeometry(0.42, 0.42, 0.42)
  const cubeMat = new MeshStandardMaterial({ color: CUBE, roughness: 0.55, emissive: CUBE, emissiveIntensity: 0.12 })
  const flagDark = new MeshStandardMaterial({ color: FLAG_DARK, roughness: 1 })
  const flagLight = new MeshStandardMaterial({ color: FLAG_LIGHT, roughness: 1 })

  const world = new Group()
  scene.add(world)

  // Большая плита под всем миром: земля вокруг карты, чтобы стены не парили в небе.
  const ground = new Mesh(
    new BoxGeometry(w + 40, 0.5, h + 40),
    new MeshStandardMaterial({ color: '#bfd9a5', roughness: 1 }),
  )
  ground.position.set(w / 2, -0.37, h / 2)
  ground.receiveShadow = true
  world.add(ground)

  /** Звёзды по индексу клетки `y * w + x`: показ прячет их по `frame.taken[0]`. */
  const stars = new Map<number, Mesh>()
  /**
   * Кубики миссии — в том же порядке, что клетки `R` на карте: так их
   * нумерует ядро, и `frame.objects[0][k]` говорит, где лежит k-й кубик
   * главного робота. Кубики призраков не рисуем, как и их звёзды.
   */
  const cubes: Mesh[] = []

  function floorTile(t: Tile, material: MeshStandardMaterial): void {
    const f = new Mesh(floorGeo, material)
    f.position.set(t.x + 0.5, -0.06, t.y + 0.5)
    f.receiveShadow = true
    world.add(f)
  }

  /** Линия тянется сквозь старт, финиш и станции миссии: дорога не обрывается перед ними. */
  function isLine(x: number, y: number): boolean {
    return '-SFPRB'.includes(cell(x, y))
  }

  for (const t of tiles) {
    const cx = t.x + 0.5
    const cz = t.y + 0.5
    if (t.c === '#') {
      const wall = new Mesh(wallGeo, wallMat)
      wall.position.set(cx, WALL_H / 2, cz)
      wall.castShadow = true
      wall.receiveShadow = true
      const cap = new Mesh(wallTopGeo, wallTopMat)
      cap.position.set(cx, WALL_H + 0.04, cz)
      world.add(wall, cap)
      continue
    }
    floorTile(t, t.c === '^' ? padMat : (t.x + t.y) % 2 === 0 ? floorA : floorB)
    switch (t.c) {
      case 'S': {
        const pad = new Mesh(new BoxGeometry(0.88, 0.06, 0.88), startMat)
        pad.position.set(cx, 0.03, cz)
        pad.receiveShadow = true
        world.add(pad)
        break
      }
      case 'F': {
        // Клетчатый флаг: четыре на четыре плитки и флажок на шесте в углу.
        for (let i = 0; i < 4; i += 1) {
          for (let j = 0; j < 4; j += 1) {
            const sq = new Mesh(new BoxGeometry(0.23, 0.05, 0.23), (i + j) % 2 === 0 ? flagDark : flagLight)
            sq.position.set(t.x + 0.14 + i * 0.24, 0.025, t.y + 0.14 + j * 0.24)
            sq.receiveShadow = true
            world.add(sq)
          }
        }
        const pole = new Mesh(new CylinderGeometry(0.025, 0.025, 0.9, 8), flagDark)
        pole.position.set(t.x + 0.12, 0.45, t.y + 0.88)
        pole.castShadow = true
        world.add(pole)
        for (let i = 0; i < 2; i += 1) {
          for (let j = 0; j < 2; j += 1) {
            const sq = new Mesh(new BoxGeometry(0.14, 0.14, 0.02), (i + j) % 2 === 0 ? flagDark : flagLight)
            sq.position.set(t.x + 0.12 + 0.07 + i * 0.14, 0.83 - j * 0.14, t.y + 0.88)
            world.add(sq)
          }
        }
        break
      }
      case '*': {
        const star = new Mesh(starGeo, starMat)
        star.position.set(cx, STAR_Y, cz)
        star.castShadow = true
        world.add(star)
        stars.set(t.y * w + t.x, star)
        break
      }
      case '^': {
        for (const [dx, dz] of [
          [-0.22, -0.22],
          [0.22, -0.22],
          [-0.22, 0.22],
          [0.22, 0.22],
        ] as const) {
          const s = new Mesh(spikeGeo, spikeMat)
          s.position.set(cx + dx, 0.15, cz + dz)
          s.castShadow = true
          world.add(s)
        }
        break
      }
      case '-': {
        // Полоса тянется к соседним клеткам линии: так она читается как дорога,
        // а одинокая клетка без соседей — просто поперечная планка.
        const parts: [number, number, number, number][] = [[cx, cz, 0.3, 0.3]]
        if (isLine(t.x - 1, t.y)) parts.push([t.x + 0.25, cz, 0.5, 0.3])
        if (isLine(t.x + 1, t.y)) parts.push([t.x + 0.75, cz, 0.5, 0.3])
        if (isLine(t.x, t.y - 1)) parts.push([cx, t.y + 0.25, 0.3, 0.5])
        if (isLine(t.x, t.y + 1)) parts.push([cx, t.y + 0.75, 0.3, 0.5])
        if (parts.length === 1) parts.push([cx, cz, 1, 0.3])
        for (const [px, pz, sx, sz] of parts) {
          const strip = new Mesh(new BoxGeometry(sx, 0.03, sz), lineMat)
          strip.position.set(px, 0.015, pz)
          strip.receiveShadow = true
          world.add(strip)
        }
        break
      }
      case 'P': {
        // Парковочный карман: светлая плита с белой рамкой, как разметка на асфальте.
        const pad = new Mesh(new BoxGeometry(0.9, 0.05, 0.9), parkMat)
        pad.position.set(cx, 0.025, cz)
        pad.receiveShadow = true
        world.add(pad)
        for (const [px, pz, sx, sz] of [
          [cx, t.y + 0.12, 0.76, 0.06],
          [cx, t.y + 0.88, 0.76, 0.06],
          [t.x + 0.12, cz, 0.06, 0.76],
          [t.x + 0.88, cz, 0.06, 0.76],
        ] as const) {
          const mark = new Mesh(new BoxGeometry(sx, 0.02, sz), parkMarkMat)
          mark.position.set(px, 0.06, pz)
          world.add(mark)
        }
        break
      }
      case 'B': {
        const pad = new Mesh(new BoxGeometry(0.88, 0.06, 0.88), blueMat)
        pad.position.set(cx, 0.03, cz)
        pad.receiveShadow = true
        world.add(pad)
        break
      }
      case 'R': {
        const cube = new Mesh(cubeGeo, cubeMat)
        cube.position.set(cx, CUBE_Y, cz)
        cube.castShadow = true
        cube.receiveShadow = true
        world.add(cube)
        cubes.push(cube)
        break
      }
      default:
        break
    }
  }

  // ── роботы ─────────────────────────────────────────────────────────────────

  const robotLayer = new Group()
  scene.add(robotLayer)
  let objs: RobotObj[] = []
  /** Сколько звёзд у каждого призрака на прошлом кадре — чтобы заметить новую. */
  const ghostTaken: (number | undefined)[] = []

  function applyGhost(o: RobotObj): void {
    // Призрак — полупрозрачный и без тени: тень от призрака выглядит как
    // ещё один робот, а их и так несколько.
    o.group.traverse((obj) => {
      if (!(obj instanceof Mesh)) return
      const m = obj.material as MeshStandardMaterial
      m.transparent = o.ghost
      m.opacity = o.ghost ? GHOST_OPACITY : 1
      m.depthWrite = !o.ghost
      obj.castShadow = !o.ghost
    })
  }

  function buildRobots(list: ViewRobot[]): void {
    for (const o of objs) {
      robotLayer.remove(o.group)
      o.group.traverse((obj) => {
        if (obj instanceof Mesh) obj.geometry.dispose()
      })
      const data = o.group.userData as { parts?: Record<string, MeshStandardMaterial> }
      for (const m of Object.values(data.parts ?? {})) m.dispose()
    }
    objs = list.map((r) => {
      const group = buildRobot(r.skin)
      group.position.set(0.5, 0, 0.5)
      robotLayer.add(group)
      const o: RobotObj = { group, ghost: r.ghost, skin: r.skin, stunned: false, yaw: 0 }
      applyGhost(o)
      return o
    })
    ghostTaken.length = 0
    // Главный робот рисуется последним, чтобы среди призраков сверху был он.
    const first = objs[0]
    if (first) {
      robotLayer.remove(first.group)
      robotLayer.add(first.group)
    }
  }

  buildRobots(robots)

  // Стартовая клетка, чтобы до первого `show()` роботы стояли не в углу.
  const startTile = tiles.find((t) => t.c === 'S')
  if (startTile) for (const o of objs) o.group.position.set(startTile.x + 0.5, 0, startTile.y + 0.5)

  // ── частицы ────────────────────────────────────────────────────────────────

  const fxLayer = new Group()
  scene.add(fxLayer)
  const particles: Particle[] = []
  const sparkGeo = new OctahedronGeometry(0.06)
  const confettiGeo = new BoxGeometry(0.1, 0.02, 0.07)
  const sparkMat = new MeshBasicMaterial({ color: STAR })
  const confettiMats = CONFETTI.map((c) => new MeshBasicMaterial({ color: c }))

  function emit(mesh: Mesh, vel: Vector3, ttl: number, fade: boolean): void {
    fxLayer.add(mesh)
    particles.push({
      mesh,
      vel,
      spin: new Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6),
      life: 0,
      ttl,
      fade,
    })
  }

  /** Искры вверх из точки: звезда снята. */
  function sparkles(at: Vector3, n: number): void {
    for (let i = 0; i < n; i += 1) {
      const m = new Mesh(sparkGeo, sparkMat)
      m.position.copy(at)
      const a = Math.random() * Math.PI * 2
      const r = 0.6 + Math.random() * 1.2
      emit(m, new Vector3(Math.cos(a) * r, 2.2 + Math.random() * 2, Math.sin(a) * r), 0.7 + Math.random() * 0.3, false)
    }
  }

  /** Вспышка: светящийся шар, который раздувается и тает. */
  function flash(at: Vector3): void {
    const m = new Mesh(
      new SphereGeometry(0.5, 12, 10),
      new MeshBasicMaterial({ color: '#fff3b0', transparent: true, opacity: 0.9, blending: AdditiveBlending, depthWrite: false }),
    )
    m.position.copy(at)
    m.scale.setScalar(0.3)
    emit(m, new Vector3(0, 0, 0), 0.35, true)
  }

  function confetti(at: Vector3, n: number): void {
    for (let i = 0; i < n; i += 1) {
      const m = new Mesh(confettiGeo, confettiMats[i % confettiMats.length] ?? sparkMat)
      m.position.copy(at)
      const a = Math.random() * Math.PI * 2
      const r = 0.8 + Math.random() * 2
      emit(m, new Vector3(Math.cos(a) * r, 3.5 + Math.random() * 3, Math.sin(a) * r), 1.5 + Math.random() * 0.6, false)
    }
  }

  function stepParticles(dt: number): void {
    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const p = particles[i]
      if (!p) continue
      p.life += dt
      const k = p.life / p.ttl
      if (k >= 1) {
        fxLayer.remove(p.mesh)
        if (p.fade) {
          // Вспышка одна на событие, у неё свои геометрия и материал.
          p.mesh.geometry.dispose()
          ;(p.mesh.material as MeshBasicMaterial).dispose()
        }
        particles.splice(i, 1)
        continue
      }
      if (p.fade) {
        p.mesh.scale.setScalar(0.3 + k * 2.2)
        ;(p.mesh.material as MeshBasicMaterial).opacity = 0.9 * (1 - k)
        continue
      }
      p.vel.y -= 9 * dt
      p.mesh.position.addScaledVector(p.vel, dt)
      if (p.mesh.position.y < 0.03) {
        p.mesh.position.y = 0.03
        p.vel.set(p.vel.x * 0.5, 0, p.vel.z * 0.5)
      }
      p.mesh.rotation.x += p.spin.x * dt
      p.mesh.rotation.y += p.spin.y * dt
      p.mesh.rotation.z += p.spin.z * dt
      // Тает под конец жизни, а не гаснет: материал общий, прозрачность нельзя.
      const s = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1
      p.mesh.scale.setScalar(Math.max(0.01, s))
    }
  }

  // ── облачка и вспышка ──────────────────────────────────────────────────────

  const bubbles = new Map<number, HTMLDivElement>()
  const headPos = new Vector3()

  function placeBubbles(width: number, height: number): void {
    for (const [i, el] of bubbles) {
      const o = objs[i]
      if (!o) {
        el.hidden = true
        continue
      }
      headPos.copy(o.group.position)
      headPos.y += 1.0
      headPos.project(camera)
      const sx = ((headPos.x + 1) / 2) * width
      const sy = ((1 - headPos.y) / 2) * height
      el.style.transform = `translate(${sx.toFixed(1)}px, ${(sy - 6).toFixed(1)}px) translate(-50%, -100%)`
    }
  }

  function redFlash(): void {
    const el = document.createElement('div')
    el.className = 'arena-flash'
    el.addEventListener('animationend', () => el.remove(), { once: true })
    host.append(el)
  }

  // ── камера ─────────────────────────────────────────────────────────────────

  let width = 1
  let height = 1
  /** Масштаб «вся карта»: пикселей на единицу мира. */
  let fitZoom = 50
  /** Точка, на которую смотрит камера при показе всей карты. */
  const fitFocus = new Vector3().copy(centre)
  const focus = new Vector3().copy(centre)
  let zoom = fitZoom
  let following: number | null = 0
  let shake = 0
  /** Наезд на финише: множитель масштаба и сколько ему ещё держаться. */
  let boost = 1
  let boostHold = 0
  const shakeOffset = new Vector3()
  const desired = new Vector3()
  const tmp = new Vector3()
  const fxAt = new Vector3()
  /** Первый кадр камера не подъезжает, а сразу стоит где надо. */
  let snap = true

  /**
   * Подобрать масштаб, при котором вся карта в кадре.
   *
   * Восемь углов коробки над картой проецируются на плоскость камеры; по их
   * разбросу и считается, во сколько пикселей на единицу это влезает. Центр
   * разброса — не центр карты (изометрия несимметрична), поэтому точку
   * взгляда тоже берём отсюда.
   */
  function computeFit(): void {
    let minX = Infinity
    let maxX = -Infinity
    let minY = Infinity
    let maxY = -Infinity
    for (const x of [0, w]) {
      for (const y of [-0.3, WALL_H + 0.4]) {
        for (const z of [0, h]) {
          tmp.set(x, y, z).sub(centre)
          const px = tmp.dot(camRight)
          const py = tmp.dot(camUp)
          minX = Math.min(minX, px)
          maxX = Math.max(maxX, px)
          minY = Math.min(minY, py)
          maxY = Math.max(maxY, py)
        }
      }
    }
    fitZoom = Math.min(width / (maxX - minX), height / (maxY - minY)) * FIT_MARGIN
    fitFocus
      .copy(centre)
      .addScaledVector(camRight, (minX + maxX) / 2)
      .addScaledVector(camUp, (minY + maxY) / 2)
  }

  /** Влезает ли вся карта так, чтобы клетки читались. */
  function wholeMapFits(): boolean {
    return fitZoom * CELL_W >= MIN_CELL_PX
  }

  function resize(): void {
    width = host.clientWidth || 1
    height = host.clientHeight || 1
    renderer.setSize(width, height, false)
    camera.left = -width / 2
    camera.right = width / 2
    camera.top = height / 2
    camera.bottom = -height / 2
    computeFit()
    camera.zoom = zoom
    camera.updateProjectionMatrix()
  }

  const resizer = new ResizeObserver(() => resize())
  resizer.observe(host)
  resize()
  // До первого кадра камера уже на месте, без наезда с нуля.
  zoom = fitZoom
  focus.copy(fitFocus)

  function focusRobot(): number {
    return following ?? 0
  }

  function stepCamera(dt: number, now: number): void {
    const o = following === null ? undefined : objs[following]
    let targetZoom = fitZoom
    if (o && !wholeMapFits()) {
      // На телефоне это около семи клеток по ширине.
      targetZoom = Math.max(fitZoom, FOLLOW_CELL_PX / CELL_W)
      desired.copy(o.group.position)
      desired.y = 0.3
      desired.x = Math.min(w - 0.5, Math.max(0.5, desired.x))
      desired.z = Math.min(h - 0.5, Math.max(0.5, desired.z))
    } else {
      desired.copy(fitFocus)
    }
    const k = snap ? 1 : Math.min(1, dt * 5)
    snap = false
    focus.lerp(desired, k)
    zoom += (targetZoom * boost - zoom) * k

    if (boostHold > 0) {
      boostHold -= dt
      if (boostHold <= 0) boost = 1
    }

    if (shake > 0) {
      shake = Math.max(0, shake - dt * 1.6)
      shakeOffset.set(Math.sin(now * 0.09) * shake, Math.cos(now * 0.11) * shake * 0.6, 0)
    } else {
      shakeOffset.set(0, 0, 0)
    }

    camera.position.copy(focus).addScaledVector(VIEW_DIR, CAM_DIST)
    camera.position.addScaledVector(camRight, shakeOffset.x).addScaledVector(camUp, shakeOffset.y)
    camera.zoom = zoom
    camera.updateProjectionMatrix()
  }

  // ── кадр ───────────────────────────────────────────────────────────────────

  let raf = 0
  let last = performance.now()

  function loop(now: number): void {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    for (const [idx, star] of stars) {
      star.rotation.y += dt * 2
      star.position.y = STAR_Y + Math.sin(now / 400 + idx) * 0.06
    }

    for (const [k, o] of objs.entries()) {
      // Оглушённый робот трясётся из стороны в сторону: по одному наклону
      // видно, что он не «стоит», а «не может ехать».
      o.group.rotation.z = o.stunned ? Math.sin(now * 0.03 + k) * 0.14 : 0
      o.group.rotation.y = o.yaw + (o.stunned ? Math.sin(now * 0.02) * 0.08 : 0)
    }

    stepParticles(dt)
    stepCamera(dt, now)
    placeBubbles(width, height)
    renderer.render(scene, camera)
  }

  raf = requestAnimationFrame(loop)

  // ── наружу ─────────────────────────────────────────────────────────────────

  return {
    show(frame, next, t) {
      for (const [i, o] of objs.entries()) {
        const a = frame.robots[i]
        if (!a) continue
        const b = next?.robots[i] ?? a
        const x = a.x + (b.x - a.x) * t + 0.5
        const z = a.y + (b.y - a.y) * t + 0.5
        const ya = yawOf(a.dir)
        o.yaw = ya + arc(ya, yawOf(b.dir)) * t
        o.group.position.set(x, 0, z)
        o.group.rotation.y = o.yaw
        o.stunned = a.stun
      }

      // Звёзды пропадают только за главным роботом: остальные — призраки, и
      // снятая ими звезда на карте остаётся. Призраку достаются искры.
      const mine = new Set(frame.taken[0] ?? [])
      for (const [idx, star] of stars) star.visible = !mine.has(idx)

      // Кубики главного робота: лежит — на своей клетке, в руке — над крышей и крутится вместе с ним.
      const where = frame.objects[0] ?? []
      const me = objs[0]
      cubes.forEach((cube, k) => {
        const idx = where[k]
        if (idx === undefined) return
        if (idx >= 0 || !me) {
          const at = idx >= 0 ? idx : -1
          if (at >= 0) cube.position.set((at % w) + 0.5, CUBE_Y, Math.floor(at / w) + 0.5)
          cube.rotation.y = 0
          return
        }
        cube.position.set(me.group.position.x, CARRY_Y, me.group.position.z)
        cube.rotation.y = me.yaw
      })

      for (let i = 1; i < objs.length; i += 1) {
        const list = frame.taken[i] ?? []
        const prev = ghostTaken[i]
        if (prev !== undefined && list.length > prev) {
          for (const idx of list.slice(prev)) {
            const star = stars.get(idx)
            if (star) sparkles(star.position, 8)
          }
        }
        ghostTaken[i] = list.length
      }
    },

    bubble(robot, text) {
      let el = bubbles.get(robot)
      if (text === null) {
        if (el) el.hidden = true
        return
      }
      if (!el) {
        el = document.createElement('div')
        el.className = 'arena-bubble'
        host.append(el)
        bubbles.set(robot, el)
      }
      el.textContent = text
      el.hidden = false
      placeBubbles(width, height)
    },

    /**
     * Сочность по событию. Тряска, красная вспышка и наезд — только для
     * робота, за которым едет камера: чужой врез, трясущий экран, сбивает
     * с толку. Искры и конфетти — над тем, с кем случилось.
     */
    fx(event) {
      const o = objs[event.robot]
      if (!o) return
      const at = fxAt.copy(o.group.position)
      at.y += 0.5
      const main = event.robot === focusRobot()
      switch (event.kind) {
        case 'star':
          if (main) flash(at)
          sparkles(at, main ? 16 : 8)
          break
        case 'crash':
          if (main) {
            shake = 0.35
            redFlash()
          }
          break
        case 'bump':
          if (main) shake = 0.12
          break
        case 'finish':
          confetti(at, main ? 60 : 24)
          if (main) {
            boost = 1.15
            boostHold = 1.8
          }
          break
        case 'off':
          if (main) shake = 0.1
          break
        case 'park':
        case 'deliver':
          if (main) flash(at)
          sparkles(at, main ? 14 : 6)
          break
        case 'grab':
          sparkles(at, 6)
          break
        case 'drop':
        case 'stop':
        case 'timeout':
        case 'stall':
          break
      }
    },

    follow(robot) {
      following = robot
    },

    setSkin(robot, skin) {
      const o = objs[robot]
      if (!o) return
      o.skin = skin
      repaintRobot(o.group, skin)
      // Пересборка геометрии сбрасывает тени и прозрачность призрака.
      applyGhost(o)
    },

    setRobots(list) {
      const positions = objs.map((o) => o.group.position.clone())
      buildRobots(list)
      for (const [i, o] of objs.entries()) {
        const p = positions[i] ?? positions[0]
        if (p) o.group.position.copy(p)
      }
      for (const [i, el] of bubbles) if (!objs[i]) el.hidden = true
    },

    resize,

    destroy() {
      cancelAnimationFrame(raf)
      resizer.disconnect()
      for (const el of bubbles.values()) el.remove()
      bubbles.clear()
      for (const el of host.querySelectorAll('.arena-flash')) el.remove()
      const materials = new Set<{ dispose(): void }>()
      scene.traverse((obj) => {
        if (!(obj instanceof Mesh)) return
        obj.geometry.dispose()
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m)
      })
      for (const m of materials) m.dispose()
      renderer.dispose()
      renderer.domElement.remove()
      host.classList.remove('arena-view')
    },
  }
}
