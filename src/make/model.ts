import { BufferGeometry, CylinderGeometry, Mesh } from 'three'
import { STLLoader } from 'three/examples/jsm/loaders/STLLoader.js'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { Edit } from './types'
import { MakeError } from './types'

/**
 * Правки поверх сгенерированной сетки и выгрузка в STL.
 *
 * Правки нарочно те, что ребёнок может объяснить словами: сделать больше или
 * меньше, повернуть, поставить на подставку. Всё это — матрицы и одна
 * приклеенная шайба, никакой булевой геометрии: она в браузере дорогая, а
 * дырок в фигурке ребёнок всё равно не просит.
 *
 * Порядок обязателен и неочевиден: сперва приводим модель к нужной высоте,
 * потом крутим, и только потом подставляем шайбу. Если подставить её раньше,
 * масштаб растянет и её, и толщина подставки поедет вместе с размером фигурки.
 */

const loader = new STLLoader()
const exporter = new STLExporter()

/** Толщина подставки, мм. Тоньше — гнётся, толще — уже похоже на пенёк. */
const BASE_THICKNESS = 3
/** Насколько подставка шире самой фигурки. */
const BASE_MARGIN = 1.18
/**
 * Насколько фигурка утоплена в подставку.
 *
 * Без утопления она стоит на шайбе ровно одной точкой: низ у сгенерированной
 * модели выпуклый, и два тела касаются, но не пересекаются. Слайсер режет их
 * по контуру каждого слоя, и в месте касания получается шов в один периметр —
 * фигурка отламывается от подставки пальцами. Утопленная на миллиметр,
 * она сливается с шайбой в одно тело.
 */
const BASE_SINK = 1.2

export function parseStl(data: ArrayBuffer): BufferGeometry {
  const geometry = loader.parse(data)
  if (geometry.getAttribute('position') === undefined) {
    throw new MakeError('в файле нет геометрии')
  }
  return clean(geometry)
}

/**
 * Оставляем только координаты и нормали.
 *
 * Склейка отказывается работать, если у кусков разный набор атрибутов, а у
 * шайбы есть развёртка, которой у STL не бывает. Для печати ни развёртка, ни
 * цвет не нужны, поэтому проще всего срезать всё лишнее с обеих сторон.
 */
function clean(geometry: BufferGeometry): BufferGeometry {
  const out = geometry.index ? geometry.toNonIndexed() : geometry.clone()
  for (const name of Object.keys(out.attributes)) {
    if (name !== 'position') out.deleteAttribute(name)
  }
  out.computeVertexNormals()
  return out
}

/** Габариты, посчитанные по месту: их спрашивают до и после каждой правки. */
function sizeOf(geometry: BufferGeometry): { x: number; y: number; z: number } {
  geometry.computeBoundingBox()
  const box = geometry.boundingBox
  if (!box) throw new MakeError('не считаются габариты')
  return { x: box.max.x - box.min.x, y: box.max.y - box.min.y, z: box.max.z - box.min.z }
}

/**
 * Применить правки. Исходная сетка не меняется — возвращается новая.
 *
 * Meshy отдаёт модель в своих единицах: она может приехать высотой в единицу,
 * а может в двести. Поэтому высоту не умножаем, а назначаем: ребёнок говорит
 * «шесть сантиметров», и деталь ровно такая, откуда бы она ни пришла.
 */
export function applyEdit(source: BufferGeometry, edit: Edit): BufferGeometry {
  const geometry = source.clone()

  const raw = sizeOf(geometry)
  if (raw.z <= 0) throw new MakeError('у модели нулевая высота')
  const scale = edit.height / raw.z
  geometry.scale(scale, scale, scale)

  if (edit.turn !== 0) geometry.rotateZ((edit.turn * Math.PI) / 180)

  // Низ в ноль и середина над центром стола — то же, что делает просмотрщик,
  // но здесь это нужно ещё и в файле: слайсер кладёт деталь как она лежит.
  geometry.computeBoundingBox()
  const box = geometry.boundingBox!
  geometry.translate(
    -(box.max.x + box.min.x) / 2,
    -(box.max.y + box.min.y) / 2,
    -box.min.z,
  )

  const out = edit.base ? withBase(geometry) : geometry
  // Габариты считаем здесь, а не у того, кто попросит: склейка с подставкой
  // отдаёт свежую сетку без коробки, и первый же замер на ней падает.
  out.computeBoundingBox()
  return out
}

/**
 * Шайба под фигурку.
 *
 * Сгенерированная фигурка почти никогда не стоит: Meshy делает низ выпуклым,
 * и на столе она держится пятном в пару миллиметров — отрывается на десятом
 * слое. Шайба даёт и площадь прилипания, и устойчивость на полке.
 *
 * Соединяем простым сложением треугольников, без вычитания пересечения:
 * слайсеру перекрытие двух замкнутых тел не мешает, он режет по контуру.
 */
function withBase(geometry: BufferGeometry): BufferGeometry {
  const size = sizeOf(geometry)
  const radius = (Math.max(size.x, size.y) / 2) * BASE_MARGIN

  const disc = new CylinderGeometry(radius, radius, BASE_THICKNESS, 64)
  // Цилиндр у three стоит вдоль Y, а у нас вверх — Z, как в слайсере.
  disc.rotateX(Math.PI / 2)
  disc.translate(0, 0, BASE_THICKNESS / 2)

  // Приподнимаем фигурку почти на всю толщину шайбы: остаток — то самое
  // утопление, из-за которого она с шайбой становится одним телом.
  const lifted = geometry.clone()
  lifted.translate(0, 0, BASE_THICKNESS - BASE_SINK)

  const merged = BufferGeometryUtils.mergeGeometries([clean(disc), lifted], false)
  if (!merged) throw new MakeError('не получилось приклеить подставку')
  merged.computeVertexNormals()
  return merged
}

/** Готовая деталь в STL. Ровно то, что уедет в слайсер или на карту. */
export function toStl(geometry: BufferGeometry): Blob {
  const result = exporter.parse(new Mesh(geometry), { binary: true }) as unknown as DataView
  return new Blob([result as unknown as BlobPart], { type: 'model/stl' })
}
