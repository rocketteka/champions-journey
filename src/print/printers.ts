import type { PrinterProfile } from './types'

/**
 * Характеристики сверены с bambulab.com/en/a1/tech-specs 28.08.2026.
 * A1 печатает простой .gcode с карты — это и есть наш путь на сегодня.
 */
export const BAMBU_A1: PrinterProfile = {
  id: 'bambu-a1',
  name: 'Bambu Lab A1',
  bed: { x: 256, y: 256, z: 256 },
  nozzle: 0.4,
  filament: 1.75,
  plainGcode: true,
}

export const BAMBU_A1_MINI: PrinterProfile = {
  id: 'bambu-a1-mini',
  name: 'Bambu Lab A1 mini',
  bed: { x: 180, y: 180, z: 180 },
  nozzle: 0.4,
  filament: 1.75,
  plainGcode: true,
}

/**
 * Не-Bambu принтеры добавлены, чтобы проверить, что каталог от марки не зависит.
 * Для них MakerWorld сам пропадает из панели: Bambu Handy шлёт только на своё
 * железо. Остальные способы работают как есть.
 *
 * Новый принтер — это шесть строк здесь и файл вида
 * <деталь>.<id принтера>.gcode рядом с моделью. Больше ничего трогать не надо.
 */
export const ENDER_3_V3: PrinterProfile = {
  id: 'ender-3-v3',
  name: 'Creality Ender-3 V3',
  bed: { x: 220, y: 220, z: 250 },
  nozzle: 0.4,
  filament: 1.75,
  plainGcode: true,
}

export const PRUSA_MK4: PrinterProfile = {
  id: 'prusa-mk4',
  name: 'Prusa MK4',
  bed: { x: 250, y: 210, z: 220 },
  nozzle: 0.4,
  filament: 1.75,
  plainGcode: true,
}

export const PRINTERS: readonly PrinterProfile[] = [
  BAMBU_A1,
  BAMBU_A1_MINI,
  ENDER_3_V3,
  PRUSA_MK4,
]

export function printerById(id: string): PrinterProfile {
  return PRINTERS.find((p) => p.id === id) ?? BAMBU_A1
}
