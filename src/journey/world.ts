import {
  BufferGeometry, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Object3D, PlaneGeometry, Sprite,
  SpriteMaterial, Vector3,
} from 'three'
import {
  ball, bannerTexture, box, contactShadow, cylinder, extruded, link, position, shape, torus, tube, type Vec,
} from './geometry'

/**
 * Остров — перенос `JourneyWorld.swift`: берег, рельеф, тропа, речка с
 * водопадом и прудом, рощи, лагерь, мост, руины, вулкан, бабочки и холмы на
 * горизонте. Координаты те же, что у уроков (`position(n)`), поэтому тропа
 * проходит ровно через двенадцать площадок.
 */

export interface Butterfly {
  readonly node: Group
  readonly left: Mesh
  readonly right: Mesh
  readonly home: Vector3
}

export interface World {
  readonly group: Group
  readonly butterflies: readonly Butterfly[]
}

/** Высота острова по Z: две ступени вверх к финалу, между ними плавно. */
export function height(z: number): number {
  const rise = (start: number): number => {
    const t = Math.min(1, Math.max(0, (-z - start) / 5))
    return t * t * (3 - 2 * t) * 0.7
  }
  return 0.36 + rise(14.2) + rise(33.4)
}

export function buildWorld(root: Group): World {
  const water = shape(new PlaneGeometry(220, 220), 0x65bfc3, [0, -2.4, -25], root)
  water.rotation.x = -Math.PI / 2
  water.castShadow = false
  ;(water.material as MeshStandardMaterial).roughness = 0.35

  terrain(root)

  for (let m = 0; m < 3; m++) {
    const z = -m * 19.2 - 7.2
    for (let j = 0; j < 26; j++) {
      const side = j % 2 === 0 ? -1 : 1
      let x = side * (4.6 + ((j * 7) % 9) * 0.47)
      if (side < 0) x = Math.min(x, -6.5)
      const pz = z - 10.6 + Math.floor(j / 2) * 1.66
      if (side > 0) x = Math.max(x, 6.8 + Math.sin(pz * 0.28) * 0.9)
      const at: Vec = [x, height(pz), pz]
      if (j % 5 === 0) palm(root, at, 0.72 + (j % 4) * 0.16, j * 0.7)
      else if (j % 3 === 0) tree(root, at, 0.7 + (j % 4) * 0.17, j)
      else bush(root, at, 0.5 + (j % 3) * 0.14)
      if (j % 2 === 0) {
        rock(root, [x + 0.7, height(pz + 0.8) + 0.08, pz + 0.8], 0.6 + (j % 3) * 0.2)
        flowers(root, [x - 0.5, height(pz + 0.5) + 0.03, pz + 0.5], j)
      }
    }
  }

  const route: Vec[] = []
  for (let n = 1; n <= 12; n++) {
    const p = position(n)
    route.push([p.x, p.y - 0.03, p.z])
  }
  const smoothRoute = smooth(route)
  ribbon(root, smoothRoute, 1.05, 0xcda96d)
  ribbon(root, smoothRoute.map(([x, y, z]) => [x, y + 0.03, z] as Vec), 0.77, 0xf4dda5)

  const river: Vec[] = []
  for (let i = 0; i <= 88; i++) {
    const z = 5.4 - i * 0.72
    const x = 5.3 + Math.sin(z * 0.28) * 0.9
    river.push([x, height(z) + 0.035, z])
  }
  ribbon(root, river, 0.92, 0xd8cd9c)
  ribbon(root, river.map(([x, y, z]) => [x, y + 0.012, z] as Vec), 0.73, 0x67c5c8)
  ribbon(root, river.map(([x, y, z]) => [x + 0.14, y + 0.019, z] as Vec), 0.24, 0x96ddd5)
  const spring = river[river.length - 1]!
  ball(root, 0xd8cd9c, [spring[0], spring[1] - 0.025, spring[2]], [1.65, 0.08, 1.35])
  ball(root, 0x79cdd0, [spring[0], spring[1] + 0.035, spring[2]], [1.45, 0.055, 1.15])
  for (let j = 0; j < 7; j++) {
    const a = j * 0.85
    rock(root, [spring[0] + Math.cos(a) * 1.65, spring[1] + 0.08, spring[2] + Math.sin(a) * 1.3], 0.25)
  }
  const falls: Vec[] = [[6.20, 0.42, 5.3], [6.2, 0.35, 5.9], [6.2, -0.4, 6.3], [6.2, -1.8, 6.45], [6.2, -2.33, 6.8]]
  ribbon(root, smooth(falls), 0.73, 0x88d7d3)
  for (let j = 0; j < 5; j++) ball(root, 0xd9efe2, [5.7 + j * 0.25, -2.3, 6.8], [0.32, 0.06, 0.2])

  bridge(root, [6.18, height(-16.3) + 0.12, -16.3])
  camp(root, [-6.2, 0.5, -6.5])
  ruins(root, [-6.0, 1.9, -43])
  volcano(root, [-6.3, 1.0, -63], 1.25)

  for (let i = 0; i < 22; i++) {
    const x = i % 2 === 0 ? -13 - (i % 3) * 1.9 : 13 + (i % 3) * 1.7
    const z = 12 - i * 3.5
    const ripple = shape(torus(0.6 + (i % 3) * 0.3, 0.026, 40), 0x9ddcd6, [x, -2.34, z], root, { opacity: 0.7 })
    ripple.scale.set(1.8, 0.4, 0.8)
    ripple.castShadow = false
    if (i % 4 === 0) rock(root, [x, -2.25, z], 1.1)
  }
  for (let m = 0; m < 3; m++) {
    for (let i = 0; i < 7; i++) {
      const z = -m * 19.2 + 1 - i * 2.7
      const x = i % 2 === 0 ? -6.5 - (i % 3) * 0.5 : 7.4 + (i % 3) * 0.4
      if (i % 3 === 0) palm(root, [x, height(z), z], 0.95, i)
      else tree(root, [x, height(z), z], 0.85 + (i % 2) * 0.25, i)
      bush(root, [x + 0.6, height(z), z + 0.6], 0.7)
    }
  }

  // Тихое движение оживляет каждую поляну, не отвлекая от уроков.
  const butterflies: Butterfly[] = []
  for (let i = 0; i < 8; i++) {
    const z = -3 - i * 7
    const node = new Group()
    node.name = 'ambient.butterfly'
    node.position.set(i % 2 === 0 ? -3.4 : 2.9, height(z) + 1.4, z)
    ball(node, 0x866d48, [0, 0, 0], [0.04, 0.07, 0.18])
    const wings: Mesh[] = []
    for (const side of [-1, 1] as const) {
      const wing = ball(node, i % 2 === 0 ? 0xffd68d : 0xf4b7a4, [side * 0.16, 0, 0], [0.20, 0.035, 0.23])
      wings.push(wing)
    }
    root.add(node)
    butterflies.push({ node, left: wings[0]!, right: wings[1]!, home: node.position.clone() })
  }

  // Холмы за границей карты дают горизонт даже у самого края.
  for (let i = 0; i < 9; i++) {
    const x = (i % 2 === 0 ? -1 : 1) * (16 + (i % 3) * 3.1)
    const z = -8 - i * 6.4
    ball(root, 0x7fada0, [x, -2, z], [4.0, 2.9 + (i % 3), 4.8])
    for (let j = 0; j < 3; j++) tree(root, [x + (j - 1) * 1.1, 0.8 + (i % 3) * 0.5, z], 0.95, j)
  }

  return { group: root, butterflies }
}

/**
 * Каменная арена и флаги экспедиции: две последние точки читаются как цель,
 * даже пока их динозавры заперты.
 */
export function finale(parent: Object3D, boss: boolean): void {
  const radius = boss ? 2.85 : 2.45
  for (let i = 0; i < 13; i++) {
    const a = (i * 2 * Math.PI) / 13
    const stone = shape(box(0.66, 0.20, 0.36, 0.08), boss ? 0x9e9584 : 0xaba3b8, [Math.cos(a) * radius * 1.02, 0.23, Math.sin(a) * radius * 0.81], parent)
    stone.rotation.y = -a + Math.PI / 2
  }
  for (const side of [-1, 1] as const) {
    const x = side * (radius + 0.32)
    link([x, 0, -0.6], [x, 2.5, -0.6], 0.055, 0x816b53, parent)
    shape(extruded((s) => {
      s.moveTo(0, 0)
      s.lineTo(0.75, 0)
      s.lineTo(0.75, -0.75)
      s.lineTo(0.38, -0.55)
      s.lineTo(0, -0.75)
      s.closePath()
    }, 0.035), boss ? 0xc78451 : 0x927baa, [x, 2.45, -0.6], parent)
    ball(parent, 0xe8c98a, [x, 2.58, -0.6], [0.10, 0.10, 0.10])
  }
  const sign = new Sprite(new SpriteMaterial({
    map: bannerTexture(boss ? 'БОСС · T. REX' : 'ТВОЙ ДИНО', boss ? '#815735' : '#695777'),
    transparent: true, depthWrite: false,
  }))
  sign.scale.set(boss ? 3.75 : 3.35, 0.65, 1)
  sign.position.set(0, boss ? 5.25 : 5.1, -0.2)
  parent.add(sign)
}

/** Один цветной рельеф с берегом — без швов между месяцами. */
function terrain(parent: Object3D): void {
  const vertices: number[] = [], normals: number[] = [], colors: number[] = [], indices: number[] = []
  const rows = 100, columns = 24
  const edges: Vec[][] = [[], []]
  for (let row = 0; row <= rows; row++) {
    const z = 9 - row * 0.77
    const taper = Math.min(1, Math.sqrt(Math.max(0.002, Math.min((9 - z) / 9, (z + 68) / 9))))
    const width = (10.1 + 0.55 * Math.sin(z * 0.29) + 0.35 * Math.cos(z * 0.57)) * taper
    for (let column = 0; column <= columns; column++) {
      const x = ((column / columns) * 2 - 1) * width
      const y = height(z)
      vertices.push(x, y, z)
      normals.push(0, 1, 0)
      const variation = (Math.sin(x * 0.65 + z * 0.31) * Math.cos(z * 0.48) + 1) * 0.025
      const warm = Math.min(1, Math.max(0, (-z - 16) / 14)) * (1 - Math.min(1, Math.max(0, (-z - 35) / 14)))
      colors.push(0.49 + variation + warm * 0.10, 0.69 + variation + warm * 0.03, 0.39 + variation + Math.max(0, -z - 38) * 0.002)
      if (row > 0 && column > 0) {
        const a = (row - 1) * (columns + 1) + column - 1, b = a + 1, c = row * (columns + 1) + column - 1, d = c + 1
        indices.push(a, b, c, b, d, c)
      }
    }
    edges[0]!.push([-width, height(z), z])
    edges[1]!.push([width, height(z), z])
  }
  const mesh = new BufferGeometry()
  mesh.setAttribute('position', new Float32BufferAttribute(vertices, 3))
  mesh.setAttribute('normal', new Float32BufferAttribute(normals, 3))
  mesh.setAttribute('color', new Float32BufferAttribute(colors, 3))
  mesh.setIndex(indices)
  shape(mesh, 0xffffff, [0, 0, 0], parent, { vertexColors: true })

  const border = [...edges[0]!, ...edges[1]!.reverse()]
  for (let band = 0; band < 2; band++) {
    const vs: number[] = [], idx: number[] = []
    for (const p of border) {
      const side = p[0] < 0 ? -1 : 1
      const inner: Vec = [p[0] + (band === 0 ? 0 : side * 0.7), p[1] - (band === 0 ? 0.02 : 0.33), p[2]]
      const outer: Vec = [p[0] + side * (band === 0 ? 0.7 : 0.85), band === 0 ? p[1] - 0.33 : -2.35, p[2]]
      vs.push(...inner, ...outer)
    }
    for (let i = 0; i < border.length; i++) {
      const a = i * 2, b = ((i + 1) % border.length) * 2
      idx.push(a, b, a + 1, a + 1, b, b + 1)
    }
    const edge = new BufferGeometry()
    edge.setAttribute('position', new Float32BufferAttribute(vs, 3))
    edge.setIndex(idx)
    edge.computeVertexNormals()
    shape(edge, band === 0 ? 0xe8cb92 : 0xbca078, [0, 0, 0], parent, { double: true })
  }
  // Кустики у самой тропы: маршрут вложен в лес, а не проложен по газону.
  for (let i = 0; i < 24; i++) {
    const z = 3 - i * 2.6
    const side = i % 2 === 0 ? -1 : 1
    const x = side * (side < 0 ? 6.0 : 3.9) + side * (i % 3) * 0.25
    if (i % 4 === 0) tree(parent, [x, height(z), z], 0.65, i)
    else bush(parent, [x, height(z), z], 0.45)
    flowers(parent, [x + 0.4, height(z) + 0.02, z + 0.35], i)
  }
}

export function tree(parent: Object3D, p: Vec, scale: number, seed: number): void {
  contactShadow(parent, [p[0], p[1] + 0.012, p[2]], scale * 2.7, scale * 2.1)
  const t = new Group()
  t.position.set(p[0], p[1], p[2])
  t.scale.setScalar(scale)
  tube(t, 0xa67b4f, [[0, 0, 0], [0.08, 0.8, 0], [-0.12, 1.65, 0]], [0.19, 0.15, 0.09], 8)
  for (let j = 0; j < 4; j++) {
    const a = j * 2.1 + seed
    ball(t, j % 2 === 0 ? 0x4b8e62 : 0x70a763, [Math.cos(a) * 0.4, 1.4 + j * 0.27, Math.sin(a) * 0.4], [0.77, 0.74, 0.71])
  }
  parent.add(t)
}

export function palm(parent: Object3D, p: Vec, scale: number, angle: number): void {
  contactShadow(parent, [p[0], p[1] + 0.013, p[2]], scale * 2.3, scale * 1.7)
  const g = new Group()
  g.position.set(p[0], p[1], p[2])
  g.scale.setScalar(scale)
  g.rotation.y = angle
  tube(g, 0xba9460, [[0, 0, 0], [0.12, 1.1, 0], [0.43, 2.2, 0], [0.65, 2.65, 0]], [0.22, 0.17, 0.13, 0.09], 9)
  for (let j = 0; j < 7; j++) {
    const a = (j * 2 * Math.PI) / 7
    const leaf = new Group()
    leaf.position.set(0.65, 2.6, 0)
    leaf.rotation.y = a
    tube(leaf, j % 2 === 0 ? 0x418d65 : 0x64a86c, [[0, 0, 0], [0.55, 0.34, 0], [1.2, 0.28, 0], [1.72, -0.3, 0]], [0.10, 0.29, 0.23, 0.006], 8)
    leaf.scale.z = 0.33
    g.add(leaf)
  }
  for (let j = 0; j < 3; j++) ball(g, 0x8d6846, [0.53 + j * 0.16, 2.4, 0.15], [0.16, 0.20, 0.17])
  parent.add(g)
}

export function bush(parent: Object3D, p: Vec, scale: number): void {
  for (let j = 0; j < 4; j++) {
    const leaf = ball(parent, j % 2 === 0 ? 0x4b926c : 0x85b975, [p[0] + (j - 2) * 0.24 * scale, p[1] + 0.36 * scale, p[2]], [0.24 * scale, 0.69 * scale, 0.20 * scale])
    leaf.rotation.z = (j - 2) * 0.5
  }
}

export function rock(parent: Object3D, p: Vec, scale: number): void {
  const r = ball(parent, 0xaac0ac, p, [scale, scale * 0.65, scale * 0.76])
  r.rotation.set(0.2, scale, 0.1)
}

export function flowers(parent: Object3D, p: Vec, seed: number): void {
  for (let j = 0; j < 3; j++) {
    const at: Vec = [p[0] + j * 0.24, p[1] + 0.09, p[2] + (j % 2) * 0.27]
    ball(parent, seed % 3 === 0 ? 0xedc36a : 0xe9b09c, at, [0.13, 0.12, 0.13])
    ball(parent, 0xfff0c4, [at[0], at[1] + 0.10, at[2]], [0.065, 0.04, 0.065])
  }
}

function bridge(parent: Object3D, p: Vec): void {
  const g = new Group()
  g.position.set(p[0], p[1], p[2])
  for (let j = 0; j < 10; j++) {
    shape(box(0.32, 0.14, 1.4, 0.06), j % 2 === 0 ? 0xc89a60 : 0xdcb37a, [j * 0.34 - 1.5, 0.08 + Math.sin(j * 0.35) * 0.24, 0], g)
  }
  for (const x of [-1.6, 1.6]) for (const z of [-0.67, 0.67]) link([x, -0.1, z], [x, 0.88, z], 0.075, 0x987143, g)
  for (const z of [-0.67, 0.67]) tube(g, 0xc0a475, [[-1.6, 0.85, z], [0, 0.68, z], [1.6, 0.85, z]], [0.045, 0.045, 0.045], 6)
  parent.add(g)
}

function camp(parent: Object3D, p: Vec): void {
  const g = new Group()
  g.position.set(p[0], p[1], p[2])
  g.rotation.y = 0.28
  const roof = shape(cylinder(0, 1.2, 1.8, 4), 0xf1d8a5, [0, 0.95, 0], g)
  roof.scale.set(1, 1, 0.9)
  roof.rotation.y = Math.PI / 4
  shape(box(0.65, 0.85, 0.1, 0.05), 0x5c7659, [0, 0.5, 0.8], g)
  link([1.45, 0, 0], [1.45, 2.5, 0], 0.06, 0x8d704b, g)
  const flag = shape(box(0.72, 0.44, 0.07, 0.03), 0xe7a85b, [1.79, 2.23, 0], g)
  flag.rotation.y = 0.2
  for (let j = 0; j < 3; j++) shape(box(0.5, 0.46, 0.5, 0.05), 0xbb925e, [-1.1, 0.25, j * 0.48], g)
  parent.add(g)
}

function ruins(parent: Object3D, p: Vec): void {
  const g = new Group()
  g.position.set(p[0], p[1], p[2])
  for (const x of [-1.1, 1.1]) for (let j = 0; j < 4; j++) shape(box(0.64, 0.56, 0.72, 0.1), 0xb9bba1, [x, j * 0.55 + 0.2, 0], g)
  shape(box(3, 0.64, 0.9, 0.16), 0xb2b59a, [0, 2.27, 0], g)
  bush(g, [-1.4, 2.5, 0], 0.8)
  parent.add(g)
}

function volcano(parent: Object3D, p: Vec, scale: number): void {
  const g = new Group()
  g.position.set(p[0], p[1], p[2])
  g.scale.setScalar(scale)
  shape(cylinder(0.85, 3.3, 4.2, 9), 0x708d78, [0, 1.7, 0], g)
  shape(torus(0.83, 0.18, 32), 0x9da68a, [0, 3.83, 0], g)
  shape(cylinder(0.70, 0.70, 0.03, 24), 0xe4a66b, [0, 3.75, 0], g)
  for (let i = 0; i < 4; i++) {
    const puff = ball(g, 0xdce7d9, [i * 0.2, 4.6 + i * 0.6, 0], [0.43 + i * 0.15, 0.52, 0.45], { opacity: 0.8 })
    puff.castShadow = false
  }
  parent.add(g)
}

/** Кривая Катмулла-Рома по опорным точкам, 14 отрезков между соседними. */
function smooth(points: readonly Vec[]): Vec[] {
  const out: Vec[] = []
  const coordinate = (a: number, b: number, c: number, d: number, t: number): number =>
    (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a + d - 3 * c) * t * t * t) * 0.5
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[Math.max(0, i - 1)]!, b = points[i]!, c = points[i + 1]!, d = points[Math.min(points.length - 1, i + 2)]!
    for (let j = 0; j < 14; j++) {
      const t = j / 14
      out.push([coordinate(a[0], b[0], c[0], d[0], t), coordinate(a[1], b[1], c[1], d[1], t), coordinate(a[2], b[2], c[2], d[2], t)])
    }
  }
  out.push(points[points.length - 1]!)
  return out
}

/** Лента заданной ширины вдоль кривой: тропа, речка, водопад. */
function ribbon(parent: Object3D, points: readonly Vec[], width: number, hex: number): void {
  const vs: number[] = [], ns: number[] = [], idx: number[] = []
  for (let i = 0; i < points.length; i++) {
    const p = points[i]!
    const n = points[Math.min(i + 1, points.length - 1)]!, m = points[Math.max(0, i - 1)]!
    const dx = n[0] - m[0], dz = n[2] - m[2]
    const len = Math.hypot(dx, dz) || 1
    const rx = (-dz / len) * width, rz = (dx / len) * width
    vs.push(p[0] - rx, p[1], p[2] - rz, p[0] + rx, p[1], p[2] + rz)
    ns.push(0, 1, 0, 0, 1, 0)
    if (i > 0) {
      const a = (i - 1) * 2
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
    }
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(vs, 3))
  g.setAttribute('normal', new Float32BufferAttribute(ns, 3))
  g.setIndex(idx)
  const mesh = shape(g, hex, [0, 0, 0], parent, { double: true })
  mesh.castShadow = false
}

