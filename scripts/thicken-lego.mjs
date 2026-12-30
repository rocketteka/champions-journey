#!/usr/bin/env node
/**
 * Утолщает шипы и трубу у детали, совместимой с лего.
 *
 * Зачем: FDM печатает мелкие цилиндры тоньше модели — экструдер срезает угол на
 * кривой, и шип диаметром пять миллиметров выходит на десятые доли меньше. Для
 * лего это смертельно: там держит натяг, а натяг живёт в сотых.
 *
 * Правим не всю деталь, а именно те поверхности, которые держат:
 *   - боковины четырёх шипов сверху;
 *   - наружная стенка трубы снизу — в неё упираются шипы соседней детали.
 * Габарит, шаг между шипами и высота остаются нетронутыми: их трогать нельзя,
 * иначе деталь перестанет попадать в сетку 8 мм.
 *
 *   node scripts/thicken-lego.mjs вход.stl выход.stl [шипы] [труба]
 *
 * Числа — прибавка к ДИАМЕТРУ в миллиметрах. По умолчанию +0.2 и +0.2.
 */
import { readFile, writeFile } from 'node:fs/promises'

const [input, output, studArg, tubeArg] = process.argv.slice(2)
if (!input || !output) {
  console.error('нужно: node scripts/thicken-lego.mjs вход.stl выход.stl [шипы] [труба]')
  process.exit(1)
}
const studGrow = Number(studArg ?? 0.2)
const tubeGrow = Number(tubeArg ?? 0.2)

// --- чтение STL, хоть двоичного, хоть текстового ----------------------------

const raw = await readFile(input)

/** Треугольники как список из трёх вершин. */
function parse(buffer) {
  const view = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength)
  // У двоичного STL длина сходится точно: 84 байта заголовка и по 50 на треугольник.
  const declared = buffer.length >= 84 ? view.getUint32(80, true) : 0
  if (buffer.length === 84 + declared * 50) {
    const out = []
    for (let i = 0; i < declared; i++) {
      const at = 84 + i * 50
      const v = []
      for (let k = 0; k < 3; k++) {
        const p = at + 12 + k * 12
        v.push([view.getFloat32(p, true), view.getFloat32(p + 4, true), view.getFloat32(p + 8, true)])
      }
      out.push(v)
    }
    return out
  }

  // Иначе текстовый: собираем подряд идущие vertex по три.
  const numbers = []
  for (const m of buffer.toString('utf8').matchAll(/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g)) {
    numbers.push([Number(m[1]), Number(m[2]), Number(m[3])])
  }
  if (numbers.length === 0 || numbers.length % 3 !== 0) {
    console.error('STL не разобран: ни двоичный, ни текстовый')
    process.exit(1)
  }
  const out = []
  for (let i = 0; i < numbers.length; i += 3) out.push([numbers[i], numbers[i+1], numbers[i+2]])
  return out
}

const tri = parse(raw)
const count = tri.length
const all = tri.flat()
console.log(`прочитано ${count} треугольников (${raw.length === 84 + count * 50 ? 'двоичный' : 'текстовый'} STL)`)

const min = [0, 1, 2].map((a) => Math.min(...all.map((p) => p[a])))
const max = [0, 1, 2].map((a) => Math.max(...all.map((p) => p[a])))
const cx = (min[0] + max[0]) / 2
const cy = (min[1] + max[1]) / 2
const height = max[2] - min[2]

// --- где что находится ------------------------------------------------------

/** Верх тела: самая высокая плоскость, где вершин особенно много. */
const planes = new Map()
for (const p of all) {
  const k = Math.round((p[2] - min[2]) * 20) / 20
  planes.set(k, (planes.get(k) ?? 0) + 1)
}
const bodyTop = Math.max(
  ...[...planes.entries()].filter(([z, n]) => n > 100 && z < height - 0.5).map(([z]) => z),
)

/**
 * Центры шипов: вершины верхней плоскости, разложенные по связности.
 *
 * Наращивать центр по ходу дела нельзя: среднее уползает, и одна окружность
 * разваливается на две. Тогда вершины раздвигаются вокруг неправильных центров
 * и шип из круглого становится яйцом — а на детали, где всё держится на сотых,
 * это хуже, чем не трогать вовсе.
 */
const top = all.filter((p) => p[2] - min[2] > height - 0.02)
const seen = new Array(top.length).fill(false)
const studs = []
for (let i = 0; i < top.length; i++) {
  if (seen[i]) continue
  const group = [top[i]]
  seen[i] = true
  const queue = [top[i]]
  while (queue.length) {
    const c = queue.pop()
    for (let j = 0; j < top.length; j++) {
      if (seen[j]) continue
      if (Math.hypot(top[j][0] - c[0], top[j][1] - c[1]) <= 1.0) {
        seen[j] = true
        group.push(top[j])
        queue.push(top[j])
      }
    }
  }
  if (group.length <= 6) continue
  studs.push({
    x: group.reduce((s, p) => s + p[0], 0) / group.length,
    y: group.reduce((s, p) => s + p[1], 0) / group.length,
    n: group.length,
  })
}

/** Наружный радиус трубы: самая населённая окружность у оси в нижней части. */
const lower = all.filter((p) => p[2] - min[2] < bodyTop - 0.5)
const radii = new Map()
for (const p of lower) {
  const r = Math.hypot(p[0] - cx, p[1] - cy)
  if (r < 1.5 || r > 4.5) continue
  const k = Math.round(r * 50) / 50
  radii.set(k, (radii.get(k) ?? 0) + 1)
}
const tubeOuter = Math.max(...[...radii.entries()].filter(([, n]) => n > 40).map(([r]) => r))

console.log(`деталь ${(max[0]-min[0]).toFixed(2)} x ${(max[1]-min[1]).toFixed(2)} x ${height.toFixed(2)} мм`)
console.log(`верх тела ${bodyTop.toFixed(2)} мм, шипов ${studs.length}, труба Ø ${(tubeOuter*2).toFixed(2)} мм`)

// --- раздвигаем -------------------------------------------------------------

let movedStud = 0
let movedTube = 0

for (const v of all) {
  const z = v[2] - min[2]

  // Шипы: всё, что выше верха тела, включая кольцо в его основании.
  if (z > bodyTop - 0.01) {
    const c = studs
      .map((s) => ({ s, d: Math.hypot(v[0] - s.x, v[1] - s.y) }))
      .sort((a, b) => a.d - b.d)[0]
    // 1.0 отсекает центр верхней грани, 3.2 — соседние шипы и края тела.
    if (c && c.d > 1.0 && c.d < 3.2) {
      const k = (c.d + studGrow / 2) / c.d
      v[0] = c.s.x + (v[0] - c.s.x) * k
      v[1] = c.s.y + (v[1] - c.s.y) * k
      movedStud++
    }
    continue
  }

  // Труба: двигаем только наружную стенку — именно в неё упирается чужой шип.
  const r = Math.hypot(v[0] - cx, v[1] - cy)
  if (Math.abs(r - tubeOuter) < 0.12 && r > 0.01) {
    const k = (r + tubeGrow / 2) / r
    v[0] = cx + (v[0] - cx) * k
    v[1] = cy + (v[1] - cy) * k
    movedTube++
  }
}

console.log(`сдвинуто вершин: шипы ${movedStud}, труба ${movedTube}`)
console.log(`шип Ø +${studGrow}, труба Ø +${tubeGrow}`)

// --- запись -----------------------------------------------------------------

const out = Buffer.alloc(84 + count * 50)
out.write('robolab lego thicken', 0)
out.writeUInt32LE(count, 80)
for (let i = 0; i < count; i++) {
  const at = 84 + i * 50
  const v = tri[i]
  // Нормаль пересчитываем: после сдвига старая врёт, а слайсеры на неё смотрят.
  const ux = v[1][0]-v[0][0], uy = v[1][1]-v[0][1], uz = v[1][2]-v[0][2]
  const wx = v[2][0]-v[0][0], wy = v[2][1]-v[0][1], wz = v[2][2]-v[0][2]
  let nx = uy*wz - uz*wy, ny = uz*wx - ux*wz, nz = ux*wy - uy*wx
  const len = Math.hypot(nx, ny, nz) || 1
  nx /= len; ny /= len; nz /= len
  out.writeFloatLE(nx, at); out.writeFloatLE(ny, at + 4); out.writeFloatLE(nz, at + 8)
  for (let k = 0; k < 3; k++) {
    const p = at + 12 + k * 12
    out.writeFloatLE(v[k][0], p); out.writeFloatLE(v[k][1], p + 4); out.writeFloatLE(v[k][2], p + 8)
  }
}
await writeFile(output, out)
console.log(`записано: ${output}`)
