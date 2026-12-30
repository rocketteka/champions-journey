#!/usr/bin/env node
/**
 * Одноразовая заглушка для каталога, чтобы вьюер было на чём проверить.
 * Обычная планка с отверстиями: геометрия родовая, ничьих моделей не копирует.
 * Когда приедут настоящие детали — файл и скрипт можно удалить.
 */
import { writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { ExtrudeGeometry, Mesh, MeshBasicMaterial, Path, Shape } from 'three'
import { STLExporter } from 'three/examples/jsm/exporters/STLExporter.js'

const HOLES = 7
const PITCH = 8      // шаг между отверстиями, мм
const WIDTH = 8      // ширина планки, мм
const THICK = 8      // толщина, мм
const HOLE = 4.8     // диаметр отверстия, мм

const length = (HOLES - 1) * PITCH + WIDTH
const half = WIDTH / 2

// Контур: прямоугольник со скруглёнными торцами.
const shape = new Shape()
shape.absarc(0, 0, half, Math.PI / 2, Math.PI * 1.5, false)
shape.lineTo(length - WIDTH, -half)
shape.absarc(length - WIDTH, 0, half, -Math.PI / 2, Math.PI / 2, false)
shape.lineTo(0, half)

for (let i = 0; i < HOLES; i += 1) {
  const hole = new Path()
  hole.absarc(i * PITCH, 0, HOLE / 2, 0, Math.PI * 2, true)
  shape.holes.push(hole)
}

const geometry = new ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false, curveSegments: 24 })
const mesh = new Mesh(geometry, new MeshBasicMaterial())

const stl = new STLExporter().parse(mesh, { binary: true })
const out = join(import.meta.dirname, '..', 'public', 'parts', 'test-beam.stl')
await writeFile(out, Buffer.from(stl.buffer ?? stl))

console.log(`заглушка записана: ${out}`)
console.log(`планка ${length}×${WIDTH}×${THICK} мм, ${HOLES} отверстий, ${geometry.attributes.position.count / 3} треугольников`)
