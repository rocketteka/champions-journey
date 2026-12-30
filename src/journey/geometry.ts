import {
  BoxGeometry, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight, DoubleSide, Euler, ExtrudeGeometry,
  Float32BufferAttribute, FrontSide, Group, HemisphereLight, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial,
  Object3D, PlaneGeometry, Quaternion, Scene, Shape, SphereGeometry, SRGBColorSpace, TorusGeometry, Vector3,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

/**
 * Геометрия острова и динозавров — дословный перенос `JourneyGeometry.swift`
 * из iPad-приложения на three.js.
 *
 * Всё процедурное: шары, трубки, вытянутые контуры. Никаких загружаемых
 * моделей — карта пути открывается мгновенно и в офлайне. Единицы — те же,
 * что в SceneKit (один урок ≈ 4.8 единицы по Z), поэтому координаты из
 * iOS-кода переносятся без пересчёта. Отличия платформ спрятаны здесь:
 *
 * - тор в SceneKit лежит в плоскости XZ, в three — в XY: `torus()` кладёт
 *   его как в SceneKit, и повороты из iOS-кода остаются как есть;
 * - контур (`SCNShape`) в SceneKit выдавливается симметрично от нуля, в
 *   three — от нуля вглубь: `extruded()` сдвигает на половину;
 * - в SceneKit каждая фигура — свой узел, и iOS склеивает их
 *   `flattenedClone()`; здесь то же делает `flatten()`: сетки одного цвета
 *   сливаются в одну, иначе сцена из пары тысяч шаров не потянет
 *   на планшете.
 */

export type Vec = readonly [number, number, number]

export const v = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z)

/** Чуть темнее, как `UIColor.darker` в iOS: рельеф чешуек, ресницы, ласты. */
export function darker(hex: number): number {
  const r = Math.round(((hex >> 16) & 255) * 0.75)
  const g = Math.round(((hex >> 8) & 255) * 0.78)
  const b = Math.round((hex & 255) * 0.8)
  return (r << 16) | (g << 8) | b
}

// ─── материалы ──────────────────────────────────────────────────────────────

interface Look {
  readonly opacity?: number
  readonly double?: boolean
  readonly vertexColors?: boolean
}

const materials = new Map<string, MeshStandardMaterial>()

const lookKey = (hex: number, look: Look): string =>
  `${hex}|${look.opacity ?? 1}|${look.double ? 2 : 1}|${look.vertexColors ? 'v' : ''}`

/** Один материал на цвет: так сетки одного цвета можно слить в одну. */
export function material(hex: number, look: Look = {}): MeshStandardMaterial {
  const key = lookKey(hex, look)
  let m = materials.get(key)
  if (!m) {
    m = new MeshStandardMaterial({
      color: new Color(hex),
      roughness: 0.72,
      metalness: 0,
      side: look.double ? DoubleSide : FrontSide,
      vertexColors: Boolean(look.vertexColors),
    })
    if (look.opacity !== undefined && look.opacity < 1) {
      m.transparent = true
      m.opacity = look.opacity
    }
    m.userData.key = key
    m.userData.hex = hex
    m.userData.look = look
    materials.set(key, m)
  }
  return m
}

/**
 * Запертый динозавр: тот же рельеф, но серый в синеву. В iOS это шейдер
 * по яркости диффуза; здесь тот же расчёт, но заранее, в цвете материала.
 */
const lockedMaterials = new Map<string, MeshStandardMaterial>()
export function lockedMaterial(base: MeshStandardMaterial): MeshStandardMaterial {
  const key = base.userData.key as string
  let m = lockedMaterials.get(key)
  if (!m) {
    const c = base.color
    const shade = c.r * 0.2126 + c.g * 0.7152 + c.b * 0.0722
    m = base.clone()
    m.color.setRGB(0.40 + shade * 0.34, 0.43 + shade * 0.34, 0.45 + shade * 0.34)
    m.userData = { ...base.userData, locked: true }
    lockedMaterials.set(key, m)
  }
  return m
}

// ─── фигуры ─────────────────────────────────────────────────────────────────

const unitSphere = new SphereGeometry(1, 22, 12)
/** Чешуйки и цветочки — крошечные, им хватает грубого шара: треугольников втрое меньше. */
const tinySphere = new SphereGeometry(1, 10, 6)

export function shape(geometry: BufferGeometry, hex: number, at: Vec = [0, 0, 0], parent: Object3D, look: Look = {}): Mesh {
  const mesh = new Mesh(geometry, material(hex, look))
  mesh.position.set(at[0], at[1], at[2])
  mesh.castShadow = true
  mesh.receiveShadow = true
  parent.add(mesh)
  return mesh
}

export function ball(parent: Object3D, hex: number, at: Vec, scale: Vec, look: Look = {}): Mesh {
  const tiny = Math.max(scale[0], scale[1], scale[2]) < 0.09
  const mesh = shape(tiny ? tinySphere : unitSphere, hex, at, parent, look)
  mesh.scale.set(scale[0], scale[1], scale[2])
  return mesh
}

export function box(w: number, h: number, d: number, chamfer = 0): BufferGeometry {
  return chamfer > 0 ? new RoundedBoxGeometry(w, h, d, 3, chamfer) : new BoxGeometry(w, h, d)
}

export function cylinder(radiusTop: number, radiusBottom: number, height: number, segments = 24): CylinderGeometry {
  return new CylinderGeometry(radiusTop, radiusBottom, height, segments)
}

/** Тор, лежащий в плоскости XZ, как `SCNTorus`. */
export function torus(ring: number, pipe: number, segments = 48): BufferGeometry {
  const g = new TorusGeometry(ring, pipe, 12, segments)
  g.rotateX(Math.PI / 2)
  return g
}

/** Контур в плоскости XY, выдавленный симметрично от нуля, как `SCNShape`. */
export function extruded(draw: (s: Shape) => void, depth: number, bevel = 0): BufferGeometry {
  const s = new Shape()
  draw(s)
  const g = new ExtrudeGeometry(s, {
    depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 16,
  })
  g.translate(0, 0, -depth / 2)
  return g
}

/** Палка от точки до точки: перила, флагштоки, столбы. */
export function link(a: Vec, b: Vec, radius: number, hex: number, parent: Object3D): Mesh {
  const delta = v(b[0] - a[0], b[1] - a[1], b[2] - a[2])
  const mesh = shape(cylinder(radius, radius, delta.length(), 10), hex, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2], parent)
  mesh.quaternion.setFromUnitVectors(v(0, 1, 0), delta.normalize())
  return mesh
}

/**
 * Гладкая трубка переменной толщины по кривой Катмулла-Рома: хвосты, шеи,
 * рога, листья пальмы. Одна рамка переносится вдоль кривой, а не выбирается
 * заново на каждом кольце, — иначе сетку скручивает на вертикальных изгибах.
 */
export function tube(parent: Object3D, hex: number, points: readonly Vec[], radii: readonly number[], sides = 12, look: Look = {}): Mesh {
  const curve = (a: number, b: number, c: number, d: number, t: number): number => {
    const t2 = t * t
    const t3 = t2 * t
    return (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3) * 0.5
  }
  const samples: Vector3[] = []
  const widths: number[] = []
  const last = points.length - 1
  for (let i = 0; i < last; i++) {
    const a = points[Math.max(0, i - 1)]!, b = points[i]!, c = points[i + 1]!, d = points[Math.min(last, i + 2)]!
    const ra = radii[Math.max(0, i - 1)]!, rb = radii[i]!, rc = radii[i + 1]!, rd = radii[Math.min(radii.length - 1, i + 2)]!
    for (let step = 0; step < 8; step++) {
      const t = step / 8
      samples.push(v(curve(a[0], b[0], c[0], d[0], t), curve(a[1], b[1], c[1], d[1], t), curve(a[2], b[2], c[2], d[2], t)))
      widths.push(Math.max(0.001, curve(ra, rb, rc, rd, t)))
    }
  }
  samples.push(v(...points[last]!))
  widths.push(radii[radii.length - 1]!)

  const positions: number[] = []
  const normals: number[] = []
  const indices: number[] = []
  let previous = samples[1]!.clone().sub(samples[0]!).normalize()
  let right = previous.clone().cross(Math.abs(previous.y) > 0.9 ? v(1, 0, 0) : v(0, 1, 0)).normalize()
  const q = new Quaternion()
  for (let i = 0; i < samples.length; i++) {
    const tangent = samples[Math.min(i + 1, samples.length - 1)]!.clone().sub(samples[Math.max(0, i - 1)]!).normalize()
    right.applyQuaternion(q.setFromUnitVectors(previous, tangent))
    right.sub(tangent.clone().multiplyScalar(right.dot(tangent))).normalize()
    const up = right.clone().cross(tangent)
    previous = tangent
    for (let j = 0; j < sides; j++) {
      const angle = (j * 2 * Math.PI) / sides
      const n = right.clone().multiplyScalar(Math.cos(angle)).add(up.clone().multiplyScalar(Math.sin(angle)))
      const p = samples[i]!.clone().add(n.clone().multiplyScalar(widths[i]!))
      positions.push(p.x, p.y, p.z)
      normals.push(n.x, n.y, n.z)
      if (i > 0) {
        const a = (i - 1) * sides + j, b = (i - 1) * sides + ((j + 1) % sides)
        const c = i * sides + j, d = i * sides + ((j + 1) % sides)
        indices.push(a, c, b, b, c, d)
      }
    }
  }
  for (const end of [0, samples.length - 1]) {
    const center = positions.length / 3
    const s = samples[end]!
    positions.push(s.x, s.y, s.z)
    normals.push(0, end === 0 ? -1 : 1, 0)
    for (let j = 0; j < sides; j++) {
      const a = end * sides + j, b = end * sides + ((j + 1) % sides)
      if (end === 0) indices.push(center, b, a)
      else indices.push(center, a, b)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  g.setIndex(indices)
  return shape(g, hex, [0, 0, 0], parent, { ...look, double: true })
}

// ─── мягкая тень ────────────────────────────────────────────────────────────

let contactMap: CanvasTexture | null = null
function contactTexture(): CanvasTexture {
  if (contactMap) return contactMap
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const ctx = c.getContext('2d')!
  const grad = ctx.createRadialGradient(64, 64, 0, 64, 64, 64)
  grad.addColorStop(0, 'rgba(0,0,0,0.25)')
  grad.addColorStop(0.45, 'rgba(0,0,0,0.12)')
  grad.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 128, 128)
  contactMap = new CanvasTexture(c)
  return contactMap
}

const contactMaterial = (): MeshBasicMaterial => new MeshBasicMaterial({ map: contactTexture(), transparent: true, depthWrite: false })

/** Пятно под ногами: игрушка стоит на земле, а не висит. */
export function contactShadow(parent: Object3D, at: Vec, width: number, depth: number): Mesh {
  const mesh = new Mesh(new PlaneGeometry(width, depth), contactMaterial())
  mesh.position.set(at[0], at[1], at[2])
  mesh.rotation.x = -Math.PI / 2
  mesh.renderOrder = 1
  parent.add(mesh)
  return mesh
}

// ─── свет ───────────────────────────────────────────────────────────────────

export interface Lights {
  readonly sky: HemisphereLight
  readonly sun: DirectionalLight
  readonly rim: DirectionalLight
  /** Солнце едет за камерой: тени резкие там, куда смотрит ребёнок. */
  follow(target: Vector3): void
  night(on: boolean): void
}

export function lightScene(scene: Scene): Lights {
  const sky = new HemisphereLight(0xc7e0e4, 0xe8d9b5, 1.5)
  scene.add(sky)
  const sun = new DirectionalLight(0xfff0d2, 2.3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.left = -34
  sun.shadow.camera.right = 34
  sun.shadow.camera.top = 34
  sun.shadow.camera.bottom = -34
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 160
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.03
  sun.shadow.radius = 4
  scene.add(sun, sun.target)
  const rim = new DirectionalLight(0xb7e7ec, 0.7)
  scene.add(rim, rim.target)
  // Направления — те же углы Эйлера, что у SceneKit; свет там светит вдоль −Z узла.
  const sunDir = v(0, 0, -1).applyEuler(new Euler(-0.85, -0.55, -0.3, 'XYZ'))
  const rimDir = v(0, 0, -1).applyEuler(new Euler(-0.35, 2.5, 0, 'XYZ'))
  return {
    sky, sun, rim,
    follow(target) {
      sun.target.position.copy(target)
      sun.position.copy(target).addScaledVector(sunDir, -70)
      rim.target.position.copy(target)
      rim.position.copy(target).addScaledVector(rimDir, -50)
    },
    night(on) {
      sky.color.set(on ? 0x5a78b8 : 0xc7e0e4)
      sky.groundColor.set(on ? 0x23304f : 0xe8d9b5)
      sky.intensity = on ? 0.9 : 1.5
      sun.color.set(on ? 0xb9c8ff : 0xfff0d2)
      sun.intensity = on ? 1.3 : 2.3
      rim.color.set(on ? 0x6f8fd6 : 0xb7e7ec)
      rim.intensity = on ? 0.5 : 0.7
    },
  }
}

// ─── где стоят уроки ────────────────────────────────────────────────────────

const XS = [-2.5, 0.8, -1.7, 1.8, 1.2, -2.4, 0.8, -1.5, -2.6, 0.9, -1.6, 0.8]

export function position(n: number): Vector3 {
  const z = n === 12 ? -57.5 : n === 11 ? -49 : -(n - 1) * 4.8
  return v(XS[n - 1] ?? 0, Math.floor((n - 1) / 4) * 0.7 + 0.5, z)
}

// ─── динозавры ──────────────────────────────────────────────────────────────

export interface Dino {
  readonly root: Group
  /** Всё тело: дышит. */
  readonly breath: Group
  readonly head: Group
  readonly tail: Group
}

const SKIN: Record<number, number> = {
  1: 0x65af79, 2: 0xf1af5e, 3: 0x42b9bd, 4: 0xab8bc3, 5: 0xefa479, 6: 0x67a5c1,
  7: 0x81cbb5, 8: 0xcf8a75, 9: 0x89ad6c, 10: 0x65ab81, 11: 0xbd86c3, 12: 0xe7bb60,
}
const CREAM = 0xfff0c7
const INK = 0x193f43
const WHITE = 0xffffff

const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]

function eyes(parent: Object3D, point: Vec, width: number, size: number): void {
  for (const side of [-1, 1] as const) {
    ball(parent, WHITE, add(point, [0, 0, side * width]), [size, size * 1.1, size * 0.58])
    ball(parent, INK, add(point, [size * 0.3, 0, side * (width + size * 0.47)]), [size * 0.52, size * 0.65, size * 0.24])
    ball(parent, WHITE, add(point, [size * 0.13, size * 0.34, side * (width + size * 0.67)]), [size * 0.2, size * 0.2, size * 0.09])
  }
}

/**
 * Динозавр по номеру вида — тот же силуэт, что на iPad: 1 диметродон с
 * парусом, 2 зауропод, 3 плезиозавр, 4 стегозавр, 5 птеранодон, 6
 * паразауролоф, 7 меганевра, 8 трицератопс, 9 мейолания, 10 T. rex, 11
 * Дино-X, 12 — вопрос из кубиков: «придумай своего».
 */
export function dinosaur(kind: number): Dino {
  const root = new Group()
  const body = new Group()
  body.name = 'breath'
  root.add(body)
  const head = new Group()
  head.name = 'head'
  const tail = new Group()
  tail.name = 'tail'
  const skin = SKIN[kind] ?? SKIN[1]!
  const dark = darker(skin)

  if (kind === 12) {
    // Вопросительный знак из трубки и точки: шрифт сюда не грузим.
    const q: Vec[] = [[-0.62, 2.2, 0], [-0.55, 2.85, 0], [0, 3.25, 0], [0.62, 2.85, 0], [0.55, 2.2, 0], [0.05, 1.8, 0], [0, 1.35, 0]]
    tube(body, 0xac87c6, q, [0.2, 0.22, 0.24, 0.22, 0.2, 0.18, 0.17], 14)
    ball(body, 0xac87c6, [0, 0.82, 0], [0.2, 0.2, 0.2])
    for (let i = 0; i < 3; i++) {
      const brick = new Group()
      brick.position.set((i - 1) * 1.02, 0.24, 0.42 + (i % 2) * 0.3)
      brick.rotation.y = (i - 1) * 0.4
      body.add(brick)
      shape(box(0.78, 0.28, 0.45, 0.045), skin, [0, 0, 0], brick)
      for (const x of [-0.2, 0.2]) shape(cylinder(0.12, 0.12, 0.10, 16), CREAM, [x, 0.18, 0], brick)
    }
    body.add(head, tail)
    return { root, breath: body, head, tail }
  }

  if (kind === 7) {
    // Меганевра: стрекоза с четырьмя крыльями.
    ball(body, skin, [0, 1.15, 0], [0.85, 0.24, 0.25])
    tube(body, skin, [[-0.4, 1.15, 0], [-1, 1.08, 0], [-1.8, 1.1, 0]], [0.2, 0.14, 0.025])
    for (const side of [-1, 1] as const) {
      for (const x of [-0.4, 0.2]) {
        const wing = ball(body, 0xd1f0df, [x, 1.22, side * 0.8], [0.42, 0.035, 1.0], { opacity: 0.87 })
        wing.rotation.y = side * (x + 0.2) * 0.6
      }
    }
    body.add(head, tail)
    ball(head, skin, [0.85, 1.2, 0], [0.38, 0.3, 0.4])
    eyes(head, [0.93, 1.27, 0], 0.35, 0.2)
    for (let i = 0; i < 7; i++) {
      const x = -0.5 - i * 0.16
      ball(body, dark, [x, 1.19, 0], [0.025, 0.15 - i * 0.014, 0.16 - i * 0.015])
    }
    for (const side of [-1, 1] as const) {
      tube(head, INK, [[0.9, 1.42, side * 0.15], [1.12, 1.64, side * 0.27], [1.24, 1.62, side * 0.3]], [0.025, 0.018, 0.007], 6)
      for (const x of [-0.4, 0.2]) {
        tube(body, 0xa3cdbb, [[x, 1.265, side * 0.2], [x, 1.265, side * 0.9], [x - 0.1, 1.265, side * 1.65]], [0.015, 0.013, 0.002], 6)
      }
    }
    root.rotation.y = -0.12 + (kind % 3) * 0.12
    return { root, breath: body, head, tail }
  }

  const flying = kind === 5
  const swimmer = kind === 3
  const rex = kind === 10
  ball(body, skin, [0, 0.92, 0], [rex ? 0.80 : 1.13, rex ? 1.05 : 0.65, 0.60])
  ball(body, CREAM, [0.10, 0.66, 0.33], [0.78, 0.43, 0.31])
  if (swimmer) {
    for (const x of [-0.6, 0.65]) {
      for (const side of [-1, 1] as const) {
        const flipper = ball(body, skin, [x, 0.43, side * 0.71], [0.52, 0.12, 0.69])
        flipper.rotation.y = side * 0.5
        for (let j = 0; j < 3; j++) {
          const t = (j - 1) * 0.12
          tube(body, dark, [[x + t, 0.53, side * 0.72], [x + t - 0.1, 0.51, side * 1.0], [x + t - 0.17, 0.46, side * 1.21]], [0.012, 0.009, 0.002], 6)
        }
      }
    }
  } else if (flying) {
    for (const side of [-1, 1] as const) {
      const wing = shape(extruded((s) => {
        s.moveTo(-0.7, 0)
        s.quadraticCurveTo(-0.8, 1.3, 0.2, 2.0)
        s.lineTo(0.78, 0.05)
        s.closePath()
      }, 0.07), skin, [0, 1.03, 0], body)
      wing.rotation.x = side * Math.PI / 2
      wing.scale.y = side
      tube(body, CREAM, [[0.78, 1.08, 0], [0.4, 1.1, side], [0.2, 1.03, side * 2]], [0.08, 0.055, 0.012])
    }
  } else {
    for (const x of rex ? [-0.28] : [-0.70, 0.69]) {
      for (const side of [-1, 1] as const) {
        ball(body, skin, [x, 0.47, side * 0.45], [0.30, rex ? 0.56 : 0.43, 0.27])
        ball(body, skin, [x + 0.09, 0.15, side * 0.45], [0.39, 0.18, 0.31])
        for (let toe = 0; toe < 3; toe++) {
          ball(body, CREAM, [x + 0.36, 0.17, side * 0.45 + (toe - 1) * 0.13], [0.07, 0.065, 0.055])
        }
      }
    }
    if (rex) {
      for (const side of [-1, 1] as const) {
        tube(body, skin, [[0.48, 1.25, side * 0.4], [0.72, 1.1, side * 0.58], [0.92, 1.22, side * 0.6]], [0.15, 0.10, 0.06])
      }
    }
  }

  body.add(head)
  let face: Vec = [1.02, 1.1, 0]
  if (kind === 2 || kind === 3 || kind === 6) {
    const height = kind === 2 ? 2.55 : kind === 3 ? 1.95 : 2.15
    tube(head, skin, [[0.55, 0.96, 0], [0.86, 1.25, 0], [0.83, 1.75, 0], [0.96, height - 0.2, 0], [1.22, height, 0]], [0.43, 0.32, 0.25, 0.23, 0.26])
    face = [1.28, height, 0]
  } else if (rex) {
    face = [0.66, 2.05, 0]
  }
  const hs = rex ? 0.69 : 0.47
  ball(head, skin, face, [hs, hs * 0.77, hs * 0.85])
  ball(head, skin, add(face, [hs * 0.62, -0.11, 0]), [hs * 0.78, hs * 0.5, hs * 0.79])
  ball(head, CREAM, add(face, [hs * 0.53, -hs * 0.42, 0]), [hs * 0.77, hs * 0.19, hs * 0.74])
  eyes(head, add(face, [0.08, hs * 0.26, 0]), hs * 0.76, rex ? 0.19 : 0.16)
  for (const side of [-1, 1] as const) {
    ball(head, INK, add(face, [hs * 1.16, 0.05, side * hs * 0.36]), [0.035, 0.028, 0.026])
    // Веки, улыбка и чешуйки на щеках: силуэт держится и вблизи.
    tube(head, dark, [add(face, [-0.07, hs * 0.56, side * hs * 0.77]), add(face, [0.08, hs * 0.65, side * hs * 0.83]), add(face, [0.22, hs * 0.51, side * hs * 0.81])], [0.035, 0.045, 0.014], 8)
    tube(head, dark, [add(face, [hs * 1.2, -hs * 0.2, side * hs * 0.49]), add(face, [hs * 0.7, -hs * 0.29, side * hs * 0.75]), add(face, [hs * 0.28, -hs * 0.15, side * hs * 0.82])], [0.015, 0.018, 0.004], 8)
    for (let j = 0; j < 3; j++) {
      ball(head, dark, add(face, [-0.12 + j * 0.085, -0.06 - (j % 2) * 0.05, side * hs * 0.88]), [0.032, 0.028, 0.012])
    }
  }

  body.add(tail)
  tube(tail, skin, [[-0.78, 0.92, 0], [-1.25, 0.77, 0], [-1.75, 0.77, 0.18], [-2.14, 0.98, 0.31], [-2.4, 1.18, 0.34]], [0.38, 0.29, 0.18, 0.09, 0.01])

  if (kind === 1) {
    // Парус диметродона.
    shape(extruded((s) => {
      s.moveTo(-0.94, 1.22)
      s.bezierCurveTo(-1.05, 3.13, 0.57, 2.88, 0.79, 1.28)
      s.closePath()
    }, 0.13, 0.05), 0xeeb969, [0, 0, -0.065], body)
    for (let i = 0; i < 8; i++) {
      const x = i * 0.20 - 0.7
      const top = 2.48 - Math.abs(x + 0.16) * 0.74
      for (const side of [-1, 1] as const) {
        tube(body, 0xd69a57, [[x, 1.32, side * 0.078], [x * 0.94, top - 0.22, side * 0.08], [x * 0.9, top, side * 0.073]], [0.035, 0.024, 0.012], 6)
      }
    }
  }
  if (kind === 4 || kind === 11) {
    for (let i = 0; i < 6; i++) {
      const x = i * 0.30 - 0.88
      const plate = shape(cylinder(0.08, 0.29, 0.6 + 0.25 * Math.cos(x), 5), kind === 4 ? 0xeeb285 : 0x80cec4, [x, 1.65, 0], body)
      plate.scale.z = 0.44
    }
  }
  if (kind === 8) {
    const frill = ball(head, skin, add(face, [-0.31, 0.1, 0]), [0.19, 0.71, 0.71])
    frill.rotation.z = 0.2
    for (const side of [-1, 1] as const) {
      tube(head, CREAM, [add(face, [0.08, 0.3, side * 0.23]), add(face, [0.28, 0.77, side * 0.27]), add(face, [0.62, 0.9, side * 0.27])], [0.14, 0.085, 0.005])
    }
    tube(head, CREAM, [add(face, [0.55, 0.08, 0]), add(face, [0.71, 0.4, 0])], [0.1, 0.003])
  }
  if (kind === 9) {
    ball(body, 0x617c4a, [-0.16, 1.16, 0], [1.0, 0.66, 0.69])
    for (let i = 0; i < 5; i++) {
      const x = (i - 2) * 0.32
      ball(body, 0x8ea66a, [x - 0.16, 1.78 - Math.abs(x) * 0.26, 0], [0.21, 0.075, 0.3])
      for (const side of [-1, 1] as const) {
        ball(body, 0x8ea66a, [x - 0.16, 1.52 - Math.abs(x) * 0.17, side * 0.51], [0.20, 0.11, 0.16])
      }
    }
    for (const side of [-1, 1] as const) {
      tube(head, CREAM, [add(face, [-0.12, 0.14, side * 0.32]), add(face, [-0.32, 0.31, side * 0.64]), add(face, [-0.58, 0.48, side * 0.78])], [0.14, 0.09, 0.005])
    }
  }
  if (kind === 6) {
    tube(head, 0xdda66a, [add(face, [-0.13, 0.25, 0]), add(face, [-0.43, 0.61, 0]), add(face, [-0.86, 0.59, 0])], [0.18, 0.14, 0.03])
  }
  if (kind === 5) {
    tube(head, CREAM, [add(face, [0.24, 0, 0]), add(face, [1.06, -0.18, 0])], [0.25, 0.003])
  }
  if (!flying && kind !== 9) {
    const bodyWidth = rex ? 0.80 : 1.13
    const bodyHeight = rex ? 1.05 : 0.65
    for (const side of [-1, 1] as const) {
      for (let row = 0; row < 3; row++) {
        for (let column = 0; column < 7; column++) {
          const x = (column - 3) * 0.23
          const y = row * 0.16 + 0.09
          const z = Math.sqrt(Math.max(0.01, 1 - (x / bodyWidth) ** 2 - (y / bodyHeight) ** 2)) * 0.60
          const size = 0.038 + ((column + row) % 3) * 0.012
          ball(body, row === 2 ? CREAM : dark, [x, 0.92 + y, side * (z + 0.003)], [size * 1.3, size, 0.014])
        }
      }
    }
    if (swimmer || kind === 2) {
      for (let i = 0; i < 8; i++) {
        const x = -0.82 + i * 0.22
        ball(body, dark, [x, 1.51 - Math.abs(x) * 0.19, 0], [0.12, 0.085, 0.10])
      }
    }
  }
  root.rotation.y = -0.12 + (kind % 3) * 0.12
  return { root, breath: body, head, tail }
}

// ─── склейка ────────────────────────────────────────────────────────────────

/**
 * Слить все сетки под узлом в одну на цвет, как `flattenedClone()` в
 * SceneKit. Поддеревья из `keep` не трогаются: у динозавра голова и хвост
 * живут своей жизнью, остальное тело склеивается.
 */
export function flatten(root: Object3D, keep: readonly Object3D[] = []): void {
  root.updateMatrixWorld(true)
  const inverse = new Matrix4().copy(root.matrixWorld).invert()
  const buckets = new Map<string, { material: MeshStandardMaterial; parts: BufferGeometry[] }>()
  const doomed: Object3D[] = []
  const keepSet = new Set(keep)

  const walk = (node: Object3D): void => {
    for (const child of node.children) {
      if (keepSet.has(child)) continue
      if (child instanceof Mesh && child.material instanceof MeshStandardMaterial && child.material.userData.key) {
        const key = child.material.userData.key as string
        let bucket = buckets.get(key)
        if (!bucket) {
          bucket = { material: child.material, parts: [] }
          buckets.set(key, bucket)
        }
        let g = child.geometry as BufferGeometry
        g = g.index ? g.clone() : mergeVertices(g)
        for (const name of Object.keys(g.attributes)) {
          if (name !== 'position' && name !== 'normal' && name !== 'color') g.deleteAttribute(name)
        }
        g.applyMatrix4(new Matrix4().multiplyMatrices(inverse, child.matrixWorld))
        bucket.parts.push(g)
        doomed.push(child)
      } else {
        walk(child)
      }
    }
  }
  walk(root)
  for (const node of doomed) node.removeFromParent()
  for (const { material, parts } of buckets.values()) {
    const merged = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false)
    if (!merged) continue
    const mesh = new Mesh(merged, material)
    mesh.castShadow = true
    mesh.receiveShadow = true
    root.add(mesh)
  }
}

/** Перекрасить всё под узлом в «заперто» и обратно. */
export function setLocked(root: Object3D, locked: boolean): void {
  root.traverse((o) => {
    if (!(o instanceof Mesh) || !(o.material instanceof MeshStandardMaterial)) return
    const m = o.material
    if (locked && !m.userData.locked) o.material = lockedMaterial(m)
    else if (!locked && m.userData.locked) o.material = material(m.userData.hex as number, m.userData.look as Look)
  })
}

// ─── подписи ────────────────────────────────────────────────────────────────

const FONT = '"Nunito", ui-rounded, "SF Pro Rounded", system-ui, sans-serif'

/** Номер урока на диске, с замком справа, если урок заперт. 200 px на единицу. */
export function signTexture(n: number, locked: boolean): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 300
  c.height = 220
  const ctx = c.getContext('2d')!
  const cx = 120, cy = 110, r = 96
  ctx.fillStyle = locked ? '#758488' : '#285c4f'
  ctx.beginPath()
  ctx.arc(cx, cy, r, 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffffff'
  ctx.font = `900 ${n >= 10 ? 96 : 104}px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(String(n), cx, cy + 6)
  if (locked) {
    // Замок висит на правом краю диска, как на iPad.
    const lx = cx + 0.53 * 200, ly = cy - 0.07 * 200
    ctx.strokeStyle = '#2a5a4f'
    ctx.lineWidth = 18
    ctx.lineCap = 'round'
    ctx.beginPath()
    ctx.arc(lx, ly - 22, 26, Math.PI, 0)
    ctx.stroke()
    ctx.fillStyle = '#2a5a4f'
    const bw = 64, bh = 50
    ctx.beginPath()
    ctx.roundRect(lx - bw / 2, ly + 12 - bh / 2, bw, bh, 12)
    ctx.fill()
  }
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

/** Табличка финала: «БОСС · T. REX» или «ТВОЙ ДИНО». 200 px на единицу. */
export function bannerTexture(text: string, hex: string): CanvasTexture {
  const c = document.createElement('canvas')
  c.width = 760
  c.height = 140
  const ctx = c.getContext('2d')!
  ctx.fillStyle = hex
  ctx.beginPath()
  ctx.roundRect(5, 5, 750, 130, 44)
  ctx.fill()
  ctx.fillStyle = '#fff5de'
  ctx.font = `900 68px ${FONT}`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, 380, 74)
  const tex = new CanvasTexture(c)
  tex.colorSpace = SRGBColorSpace
  return tex
}
