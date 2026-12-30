/**
 * Сколько деталей брать на шаге — и как деталь называется.
 *
 * Почему это не приходит из урока. В .rcx на деталь приходится ровно одна
 * картинка без числа: у шага с двумя пластинами 2x16 запись одна. Названия
 * («2x16») там тоже нет — ни в таблице ассетов, ни в текстовом файле. Значит,
 * оригинальное приложение берёт и количество, и название из своей базы
 * деталей, которой у нас нет.
 *
 * Вытащить количество из картинки тоже не вышло. Пробовали три способа:
 * связные компоненты (детали в изометрии перекрываются с моделью и сливаются
 * в одно пятно), отношение площадей к картинке из выноски (она нарисована в
 * своём масштабе, отношения выходят дробными: 2.23, 1.47, 0.59), и подсчёт
 * стрелок (их рисуют по числу шипов крепления, а не по числу деталей).
 *
 * Поэтому числа проставлены руками — пересчитаны по разнесённым картинкам
 * шагов. Ключ — имя файла детали без расширения; оно берётся из номера ассета
 * в .rcx и не меняется при повторном импорте того же урока.
 *
 * Детали без записи здесь показываются без числа: пустая выноска честнее
 * выдуманного количества, по которому ребёнок соберёт не то.
 */

export interface PartInfo {
  /** Сколько таких деталей нужно на этом шаге. */
  readonly qty?: number
  /** Название детали, как в оригинале: «2x16», «2x4». Только там, где уверены. */
  readonly name?: string
}

/** Шахтная железная дорога: 43 детали, пересчитано по картинкам шагов. */
const MINE_RAILWAY: Record<string, PartInfo> = {
  'create-part-010': { qty: 1 },
  'create-part-011': { qty: 2, name: '2x6' },
  'create-part-016': { qty: 2, name: '2x16' },
  'create-part-021': { qty: 2 },
  'create-part-026': { qty: 2, name: '2x4' },
  'create-part-027': { qty: 1, name: '2x2' },
  'create-part-032': { qty: 1 },
  'create-part-033': { qty: 1 },
  'create-part-038': { qty: 1 },
  'create-part-041': { qty: 2, name: '2x6' },
  'create-part-044': { qty: 2 },
  'create-part-047': { qty: 2 },
  'create-part-052': { qty: 1 },
  'create-part-053': { qty: 1 },
  'create-part-054': { qty: 1 },
  'create-part-055': { qty: 2 },
  'create-part-058': { qty: 1 },
  'create-part-061': { qty: 1 },
  'create-part-065': { qty: 1 },
  'create-part-070': { qty: 2 },
  'create-part-075': { qty: 2 },
  'create-part-080': { qty: 1 },
  'create-part-083': { qty: 1 },
  'create-part-088': { qty: 1 },
  'create-part-089': { qty: 1 },
  'create-part-092': { qty: 1 },
  'create-part-107': { qty: 1 },
  'create-part-108': { qty: 1 },
  'create-part-109': { qty: 1 },
  'create-part-112': { qty: 1 },
  'create-part-113': { qty: 1 },
  'create-part-116': { qty: 1 },
  'create-part-123': { qty: 1 },
  'create-part-128': { qty: 1 },
  'create-part-131': { qty: 4 },
  'create-part-143': { qty: 2 },
  'create-part-144': { qty: 2 },
  'create-part-149': { qty: 2 },
  'create-part-152': { qty: 4 },
  'create-part-155': { qty: 2 },
  'create-part-160': { qty: 2 },
  'create-part-165': { qty: 4 },
  'create-part-168': { qty: 4 },
}

const PARTS: Record<string, Record<string, PartInfo>> = {
  'mine-railway': MINE_RAILWAY,
}

/** `src` — имя файла из манифеста, например create-part-016.png. */
export function partInfo(lessonId: string, src: string): PartInfo | null {
  const key = src.replace(/\.[a-z0-9]+$/i, '')
  return PARTS[lessonId]?.[key] ?? null
}
