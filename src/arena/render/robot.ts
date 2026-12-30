/**
 * Робот из кубиков.
 *
 * Художника на каждого ребёнка нет, и не будет: робот собирается кодом из
 * коробок, цилиндров и шариков, как из крупных кирпичей. Три силуэта шасси
 * (вездеход, тягач, краб) должны узнаваться с изометрической камеры за
 * полсекунды, поэтому отличия грубые: высота кабины, размер колёс, круглый
 * корпус на ножках. Тонкие детали с такого расстояния всё равно не видно.
 *
 * Один большой глаз на передней грани — не украшение. Правила ребёнка говорят
 * «вижу звезду», «стена впереди», и без глаза, который смотрит именно туда,
 * это необъяснимо (docs/ARENA-CONCEPT.md, «Как выглядит робот»). Поэтому глаз
 * всегда на грани, обращённой к −Z: локальный «вперёд» робота.
 *
 * Робот вписан в одну клетку карты (клетка = 1 единица), начало координат —
 * центр клетки на полу. Показ ставит группу в клетку и крутит вокруг Y,
 * больше ему знать ничего не надо.
 *
 * Материалы у каждого робота свои и живут в `userData`: перекраска в
 * примерочной меняет цвет на месте, а призрак в гонке — прозрачность, и ни
 * то, ни другое не должно задевать соседей.
 */

import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  OctahedronGeometry,
  SphereGeometry,
  type BufferGeometry,
} from 'three'
import type { ChassisId, DecalId, Skin } from '../../../shared/arena/core/types'

const DARK = '#2b2d3a'
const ROBOT_SCALE = 1.15
const WHITE = '#fff8e6'

/** Материалы одного робота. Живут в `group.userData.parts`. */
interface Parts {
  body: MeshStandardMaterial
  accent: MeshStandardMaterial
  eye: MeshStandardMaterial
  dark: MeshStandardMaterial
  white: MeshStandardMaterial
  /** Два цвета наклейки: основной и второй (у огня — жёлтые языки). */
  decal: MeshStandardMaterial
  decal2: MeshStandardMaterial
}

interface RobotData {
  parts: Parts
  skin: Skin
}

/** Где на крыше стоит наклейка: высота, сдвиг вперёд-назад, длина крыши. */
interface Roof {
  y: number
  z: number
  len: number
}

function mat(color: string): MeshStandardMaterial {
  // Матовый пластик: блики на мелких деталях с такого расстояния — просто шум.
  return new MeshStandardMaterial({ color, roughness: 0.65, metalness: 0 })
}

function part(geometry: BufferGeometry, material: MeshStandardMaterial, x: number, y: number, z: number): Mesh {
  const m = new Mesh(geometry, material)
  m.position.set(x, y, z)
  m.castShadow = true
  return m
}

// ── детали, общие для всех шасси ─────────────────────────────────────────────

/**
 * Глаз: белая шайба, цветная радужка, тёмный зрачок и блик. Всё это тонкие
 * цилиндры, торчащие из передней грани на пару сантиметров — на грани,
 * а не в ней, иначе с ракурса сбоку глаза не видно вовсе.
 */
function addEye(g: Group, p: Parts, y: number, z: number, r: number): void {
  const rim = part(new CylinderGeometry(r, r, 0.05, 24), p.white, 0, y, z - 0.02)
  const iris = part(new CylinderGeometry(r * 0.68, r * 0.68, 0.03, 24), p.eye, 0, y, z - 0.055)
  const pupil = part(new CylinderGeometry(r * 0.34, r * 0.34, 0.02, 16), p.dark, 0, y + r * 0.04, z - 0.08)
  for (const m of [rim, iris, pupil]) m.rotation.x = Math.PI / 2
  const glint = part(new SphereGeometry(r * 0.13, 8, 6), p.white, r * 0.18, y + r * 0.24, z - 0.09)
  glint.castShadow = false
  g.add(rim, iris, pupil, glint)
}

function addAntenna(g: Group, p: Parts, x: number, y: number, z: number, h: number): void {
  const rod = part(new CylinderGeometry(0.02, 0.02, h, 8), p.dark, x, y + h / 2, z)
  const ball = part(new SphereGeometry(0.06, 12, 10), p.accent, x, y + h + 0.04, z)
  g.add(rod, ball)
}

/** Колесо: тёмная шина плюс колпак цвета акцента. Ось вдоль X. */
function addWheel(g: Group, p: Parts, x: number, y: number, z: number, r: number, w: number): void {
  const tire = part(new CylinderGeometry(r, r, w, 18), p.dark, x, y, z)
  const cap = part(new CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 12), p.accent, x, y, z)
  tire.rotation.z = Math.PI / 2
  cap.rotation.z = Math.PI / 2
  g.add(tire, cap)
}

// ── шасси ────────────────────────────────────────────────────────────────────

/** Вездеход: низкий, четыре колеса, голова-кабина спереди, спойлер сзади. */
function buildRover(g: Group, p: Parts): Roof {
  g.add(part(new BoxGeometry(0.62, 0.24, 0.8), p.body, 0, 0.24, 0))
  // Голова стоит ближе к носу: глаз тогда над передними колёсами, а не над серединой.
  g.add(part(new BoxGeometry(0.5, 0.32, 0.44), p.body, 0, 0.52, -0.08))
  addEye(g, p, 0.53, -0.3, 0.12)
  // Бампер и задний фонарь — акцентом, чтобы и зад робота был цветным.
  g.add(part(new BoxGeometry(0.58, 0.08, 0.06), p.accent, 0, 0.16, -0.42))
  g.add(part(new BoxGeometry(0.2, 0.06, 0.04), p.accent, 0, 0.3, 0.41))
  // Спойлер: пластина на двух стойках.
  g.add(part(new BoxGeometry(0.66, 0.05, 0.16), p.accent, 0, 0.5, 0.34))
  g.add(part(new BoxGeometry(0.05, 0.16, 0.05), p.dark, -0.24, 0.42, 0.34))
  g.add(part(new BoxGeometry(0.05, 0.16, 0.05), p.dark, 0.24, 0.42, 0.34))
  for (const x of [-0.33, 0.33]) {
    addWheel(g, p, x, 0.14, -0.26, 0.14, 0.1)
    addWheel(g, p, x, 0.14, 0.26, 0.14, 0.1)
  }
  addAntenna(g, p, 0.16, 0.68, 0.02, 0.18)
  return { y: 0.68, z: -0.08, len: 0.4 }
}

/** Тягач: капот спереди, высокая кабина сзади, огромные задние колёса. */
function buildTractor(g: Group, p: Parts): Roof {
  g.add(part(new BoxGeometry(0.54, 0.26, 0.38), p.body, 0, 0.32, -0.24))
  g.add(part(new BoxGeometry(0.6, 0.48, 0.42), p.body, 0, 0.5, 0.12))
  // Глаз на лобовом стекле кабины, а не на капоте: так это лицо, а не фара.
  addEye(g, p, 0.58, -0.09, 0.14)
  // Решётка радиатора и бампер.
  g.add(part(new BoxGeometry(0.44, 0.14, 0.04), p.dark, 0, 0.32, -0.43))
  g.add(part(new BoxGeometry(0.64, 0.1, 0.08), p.accent, 0, 0.16, -0.44))
  // Выхлопная труба у кабины.
  g.add(part(new CylinderGeometry(0.035, 0.035, 0.3, 10), p.dark, 0.26, 0.82, 0.02))
  g.add(part(new BoxGeometry(0.06, 0.06, 0.06), p.accent, -0.26, 0.4, 0.34))
  for (const x of [-0.33, 0.33]) {
    addWheel(g, p, x, 0.22, 0.18, 0.22, 0.12)
    addWheel(g, p, x, 0.13, -0.26, 0.13, 0.1)
  }
  addAntenna(g, p, -0.18, 0.74, 0.16, 0.16)
  return { y: 0.74, z: 0.12, len: 0.38 }
}

/** Краб: круглый купол на шести ножках, две клешни спереди. */
function buildCrab(g: Group, p: Parts): Roof {
  const dome = part(new SphereGeometry(0.36, 20, 14), p.body, 0, 0.34, 0)
  dome.scale.set(1, 0.78, 1)
  g.add(dome)
  // Нижняя тарелка, чтобы купол не висел на ножках в воздухе.
  g.add(part(new CylinderGeometry(0.34, 0.3, 0.1, 20), p.dark, 0, 0.16, 0))
  addEye(g, p, 0.4, -0.29, 0.14)
  for (const side of [-1, 1]) {
    for (const z of [-0.2, 0, 0.2]) {
      const leg = part(new CylinderGeometry(0.035, 0.05, 0.26, 8), p.accent, side * 0.36, 0.14, z)
      leg.rotation.z = side * 0.55
      g.add(leg)
      const foot = part(new SphereGeometry(0.06, 10, 8), p.dark, side * 0.43, 0.04, z)
      g.add(foot)
    }
    // Клешня: коробка вперёд и шарик на конце.
    g.add(part(new BoxGeometry(0.08, 0.08, 0.2), p.accent, side * 0.28, 0.28, -0.36))
    g.add(part(new SphereGeometry(0.07, 10, 8), p.accent, side * 0.28, 0.28, -0.46))
  }
  addAntenna(g, p, 0.12, 0.6, 0.06, 0.16)
  return { y: 0.6, z: 0.02, len: 0.3 }
}

const BUILDERS: Record<ChassisId, (g: Group, p: Parts) => Roof> = {
  rover: buildRover,
  tractor: buildTractor,
  crab: buildCrab,
}

// ── наклейки ─────────────────────────────────────────────────────────────────

/** Цвета наклейки. Полоса — контрастная к корпусу: белая на тёмном, тёмная на светлом. */
function decalColors(skin: Skin): [string, string] {
  switch (skin.decal) {
    case 'flame':
      return ['#ff7a1a', '#ffd23f']
    case 'star':
      return ['#ffd23f', '#ffd23f']
    case 'bolt':
      return ['#ffe14d', '#ffe14d']
    case 'heart':
      return ['#ff4f81', '#ff4f81']
    case 'stripe': {
      const c = light(skin.body) ? DARK : WHITE
      return [c, c]
    }
    default:
      return [WHITE, WHITE]
  }
}

function light(hex: string): boolean {
  const n = parseInt(hex.slice(1), 16)
  const r = (n >> 16) & 255
  const gr = (n >> 8) & 255
  const b = n & 255
  return 0.299 * r + 0.587 * gr + 0.114 * b > 170
}

function buildDecal(id: DecalId, p: Parts, roof: Roof): Group {
  const d = new Group()
  d.name = 'decal'
  d.position.set(0, roof.y, roof.z)
  switch (id) {
    case 'flame': {
      // Три языка разной высоты: средний выше и оранжевый, крайние жёлтые.
      for (const [x, h, m] of [
        [-0.1, 0.16, p.decal2],
        [0, 0.26, p.decal],
        [0.1, 0.18, p.decal2],
      ] as const) {
        d.add(part(new ConeGeometry(0.06, h, 8), m, x, h / 2, 0))
      }
      break
    }
    case 'star': {
      const s = part(new OctahedronGeometry(0.17), p.decal, 0, 0.06, 0)
      s.scale.set(1, 0.4, 1)
      s.rotation.y = Math.PI / 4
      d.add(s)
      break
    }
    case 'bolt': {
      // Зигзаг из трёх тонких пластин, каждая повёрнута в свою сторону.
      const seg = new BoxGeometry(0.07, 0.03, 0.15)
      for (const [z, a] of [
        [-0.1, 0.6],
        [0, -0.6],
        [0.1, 0.6],
      ] as const) {
        const m = part(seg, p.decal, 0, 0.02, z)
        m.rotation.y = a
        d.add(m)
      }
      break
    }
    case 'heart': {
      // Кубик углом вперёд плюс два шарика на задних вершинах — сердце остриём к носу.
      const cube = part(new BoxGeometry(0.15, 0.06, 0.15), p.decal, 0, 0.03, 0)
      cube.rotation.y = Math.PI / 4
      d.add(cube)
      for (const x of [-0.06, 0.06]) {
        const lobe = part(new SphereGeometry(0.065, 10, 8), p.decal, x, 0.03, 0.07)
        lobe.scale.y = 0.6
        d.add(lobe)
      }
      break
    }
    case 'stripe': {
      d.add(part(new BoxGeometry(0.14, 0.025, roof.len + 0.04), p.decal, 0, 0.01, 0))
      break
    }
    case 'none':
      break
  }
  return d
}

// ── сборка ───────────────────────────────────────────────────────────────────

function disposeChildren(g: Group): void {
  // Материалы общие на робота и переживают пересборку; геометрия — нет.
  g.traverse((o) => {
    if (o instanceof Mesh) o.geometry.dispose()
  })
  g.clear()
}

function assemble(g: Group, data: RobotData): void {
  disposeChildren(g)
  const build = BUILDERS[data.skin.chassis]
  const roof = build(g, data.parts)
  g.add(buildDecal(data.skin.decal, data.parts, roof))
}

/**
 * Собрать робота по внешности. Смотрит вдоль −Z, стоит в начале координат на
 * полу, вписан в клетку размером 1.
 */
export function buildRobot(skin: Skin): Group {
  const [d1, d2] = decalColors(skin)
  const parts: Parts = {
    body: mat(skin.body),
    accent: mat(skin.accent),
    eye: mat(skin.eye),
    dark: mat(DARK),
    white: mat(WHITE),
    decal: mat(d1),
    decal2: mat(d2),
  }
  // Глаз чуть светится сам: без этого тёмная радужка в тени кабины пропадает.
  parts.eye.emissive.set(skin.eye)
  parts.eye.emissiveIntensity = 0.35

  const g = new Group()
  g.name = 'robot'
  // Детали нарисованы под клетку с запасом; робот же должен её почти
  // заполнять — на карте из сорока клеток он и так с ноготь.
  g.scale.setScalar(ROBOT_SCALE)
  const data: RobotData = { parts, skin }
  g.userData = data
  assemble(g, data)
  return g
}

/**
 * Перекрасить робота на месте.
 *
 * Цвета меняются в материалах, и робот остаётся тем же объектом: показ,
 * который держит на него ссылку и выставил ему прозрачность призрака,
 * ничего не замечает. Смена шасси или наклейки пересобирает геометрию —
 * это дешевле, чем помнить, какая деталь к чему относится.
 */
export function repaintRobot(robot: Group, skin: Skin): void {
  const data = robot.userData as Partial<RobotData>
  if (!data.parts) return
  const p = data.parts
  const prev = data.skin
  p.body.color.set(skin.body)
  p.accent.color.set(skin.accent)
  p.eye.color.set(skin.eye)
  p.eye.emissive.set(skin.eye)
  const [d1, d2] = decalColors(skin)
  p.decal.color.set(d1)
  p.decal2.color.set(d2)
  data.skin = skin
  if (!prev || prev.chassis !== skin.chassis || prev.decal !== skin.decal) {
    assemble(robot, { parts: p, skin })
  }
}
