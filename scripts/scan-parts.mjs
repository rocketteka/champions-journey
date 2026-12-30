#!/usr/bin/env node
/**
 * Пересобирает public/parts/manifest.json по тому, что лежит в папке.
 *
 * Соглашение об именах:
 *   beam-7.stl                    — модель, её показываем во вьюере
 *   beam-7.bambu-a1.gcode.3mf     — та же деталь, нарезанная под этот принтер
 *   beam-7.bambu-a1.gcode         — то же, но простым gcode
 *
 * Bambu запускает печать командой project_file и хочет .gcode.3mf; простой
 * .gcode она отвергает с result:fail. Поэтому 3mf предпочтительнее.
 *
 * Проставленное руками скрипт не затирает: читает старый манифест и переносит
 * name, note и ссылку на MakerWorld для деталей с тем же id.
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const DIR = join(import.meta.dirname, '..', 'public', 'parts')
const MANIFEST = join(DIR, 'manifest.json')

const files = await readdir(DIR).catch(() => {
  console.error(`нет папки ${DIR}`)
  process.exit(1)
})

const previous = new Map()
try {
  const old = JSON.parse(await readFile(MANIFEST, 'utf8'))
  for (const part of old.parts ?? []) previous.set(part.id, part)
} catch {
  // Первого запуска ещё не было — это нормально.
}

const models = files.filter((f) => f.toLowerCase().endsWith('.stl')).sort()
const parts = models.map((model) => {
  const id = model.replace(/\.stl$/i, '')
  const was = previous.get(id)

  // beam-7.bambu-a1.gcode -> { 'bambu-a1': 'beam-7.bambu-a1.gcode' }
  const sliced = {}
  for (const file of files) {
    const match = file.match(new RegExp(`^${escapeRe(id)}\\.([a-z0-9-]+)\\.(?:gcode\\.3mf|3mf|gcode)$`, 'i'))
    if (match) sliced[match[1]] = file
  }

  return {
    id,
    name: was?.name ?? id,
    ...(was?.note ? { note: was.note } : {}),
    model,
    ...(was?.makerworld ? { makerworld: was.makerworld } : {}),
    ...(Object.keys(sliced).length > 0 ? { sliced } : {}),
  }
})

function escapeRe(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

// Ссылка на MakerWorld проверяется здесь, а не в браузере: заметить опечатку
// должен тот, кто её сделал, а не ребёнок, которому кнопка отдаст 404.
const broken = parts.filter((p) => p.makerworld && !looksLikeModelUrl(p.makerworld))

function looksLikeModelUrl(url) {
  try {
    const parsed = new URL(url)
    const host = parsed.hostname
    if (host !== 'makerworld.com' && !host.endsWith('.makerworld.com')) return false
    const id = parsed.pathname.match(/\/models\/(\d+)/)?.[1]
    return id !== undefined && Number(id) > 0
  } catch {
    return false
  }
}

await writeFile(MANIFEST, JSON.stringify({ parts }, null, 2) + '\n')

console.log(`манифест собран: ${parts.length} деталей`)
for (const p of parts) {
  const cut = Object.keys(p.sliced ?? {})
  console.log(`  ${p.id}${cut.length > 0 ? `  нарезано: ${cut.join(', ')}` : '  нарезки нет'}`)
}

if (broken.length > 0) {
  console.error('\nссылки на MakerWorld не похожи на модель, кнопка «в один тап» не появится:')
  for (const p of broken) console.error(`  ${p.id}: ${p.makerworld}`)
  process.exitCode = 1
}
