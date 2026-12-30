import type { BufferGeometry } from 'three'
import type { PrinterProfile } from './types'

/** Плотность PLA, г/см³. Другие пластики в школе пока не держим. */
const PLA_DENSITY = 1.24

/** Замеры детали в миллиметрах. */
export interface Measurements {
  readonly size: { x: number; y: number; z: number }
  readonly triangles: number
  /** Объём сплошного тела, мм³. */
  readonly volume: number
  /** Площадь поверхности, мм². Нужна для оценки стенок. */
  readonly area: number
}

export interface Estimate {
  /** Сколько пластика реально уйдёт, мм³. */
  readonly usedVolume: number
  /** Длина прутка, мм. */
  readonly length: number
  /** Масса, г. */
  readonly grams: number
}

export type Fit =
  | { fits: true }
  | { fits: false; axis: 'x' | 'y' | 'z'; over: number }

/**
 * Объём и площадь одним проходом по треугольникам.
 * Объём — знаковая сумма тетраэдров от начала координат: для замкнутой
 * поверхности внешние и внутренние вклады схлопываются в настоящий объём.
 * Модель с дырой в сетке даст мусор, поэтому объём отдаём по модулю.
 */
export function measure(geometry: BufferGeometry): Measurements {
  const pos = geometry.getAttribute('position')
  const box = geometry.boundingBox
  if (!box) throw new Error('у геометрии не посчитан boundingBox')

  let volume = 0
  let area = 0

  for (let i = 0; i < pos.count; i += 3) {
    const ax = pos.getX(i), ay = pos.getY(i), az = pos.getZ(i)
    const bx = pos.getX(i + 1), by = pos.getY(i + 1), bz = pos.getZ(i + 1)
    const cx = pos.getX(i + 2), cy = pos.getY(i + 2), cz = pos.getZ(i + 2)

    // cross(b - a, c - a)
    const ux = bx - ax, uy = by - ay, uz = bz - az
    const vx = cx - ax, vy = cy - ay, vz = cz - az
    const nx = uy * vz - uz * vy
    const ny = uz * vx - ux * vz
    const nz = ux * vy - uy * vx

    area += Math.sqrt(nx * nx + ny * ny + nz * nz) / 2
    volume += (ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx)) / 6
  }

  return {
    size: { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z },
    triangles: pos.count / 3,
    volume: Math.abs(volume),
    area,
  }
}

/**
 * Прикидка расхода. Это оценка, а не результат слайсера: считаем, что деталь —
 * это оболочка толщиной в два периметра плюс заполнение внутри.
 * На реальной нарезке расходится процентов на пятнадцать, для выбора детали хватает.
 */
export function estimate(m: Measurements, printer: PrinterProfile, infill = 0.15): Estimate {
  const wall = printer.nozzle * 2
  const shell = Math.min(m.volume, m.area * wall)
  const usedVolume = shell + (m.volume - shell) * infill

  const section = Math.PI * (printer.filament / 2) ** 2
  return {
    usedVolume,
    length: usedVolume / section,
    grams: (usedVolume / 1000) * PLA_DENSITY,
  }
}

/** Влезает ли деталь на стол. Ориентацию не подбираем, показываем как есть. */
export function fit(m: Measurements, printer: PrinterProfile): Fit {
  const axes = [
    { axis: 'x' as const, size: m.size.x, limit: printer.bed.x },
    { axis: 'y' as const, size: m.size.y, limit: printer.bed.y },
    { axis: 'z' as const, size: m.size.z, limit: printer.bed.z },
  ]
  for (const a of axes) {
    if (a.size > a.limit) return { fits: false, axis: a.axis, over: a.size - a.limit }
  }
  return { fits: true }
}
