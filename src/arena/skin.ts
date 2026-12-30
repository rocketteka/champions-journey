/**
 * Внешность робота: каталоги и хранение.
 *
 * Здесь всё, из чего ребёнок собирает своего робота, и всё, что про него
 * помнит планшет: шасси, два цвета, глаз, наклейка и имя. На результат заезда
 * ничто из этого не влияет (см. `Skin` в `shared/arena/core/types.ts`), поэтому
 * и лежит это в `src/`, а не в ядре: ядру про цвета знать нечего.
 *
 * Каталоги закрытые, и это не лень. Свободного текста в арене нет нигде —
 * имя робота собирается из двух списков, цвет выбирается из восьми — и
 * потому модерировать нечего: чужой робот по ссылке не может называться
 * ничем, чего тут нет.
 *
 * Хранение — localStorage, как и прогресс уроков: робот должен быть на месте
 * без сети и без аккаунта. Ключи с префиксом `cj.arena.`, чтобы их было видно
 * рядом в отладчике и легко снести все разом.
 */

import type { ChassisId, DecalId, Skin } from '../../shared/arena/core/types'
import { NAME_FIRST, NAME_SECOND } from '../../shared/arena/names'

const KEY_SKIN = 'cj.arena.skin'
const KEY_NAME = 'cj.arena.name'

/**
 * Цвета корпуса. Имена — как их назовёт семилетка, без «кораллового» и
 * «индиго»: подпись под фишкой читают вслух, и слово должно быть знакомым.
 */
export const SKIN_COLORS: readonly { id: string; hex: string; name: string }[] = [
  { id: 'red', hex: '#ff4d4d', name: 'красный' },
  { id: 'orange', hex: '#ff8c1a', name: 'оранжевый' },
  { id: 'yellow', hex: '#ffd23f', name: 'жёлтый' },
  { id: 'green', hex: '#3ad06e', name: 'зелёный' },
  { id: 'blue', hex: '#3b82f6', name: 'синий' },
  { id: 'purple', hex: '#9b5cf6', name: 'фиолетовый' },
  { id: 'pink', hex: '#ff6fb5', name: 'розовый' },
  { id: 'white', hex: '#f5f1e8', name: 'белый' },
]

/** Цвета глаза. Светлые: глаз должен светиться на любом корпусе. */
export const EYE_COLORS: readonly { id: string; hex: string; name: string }[] = [
  { id: 'sky', hex: '#38bdf8', name: 'голубой' },
  { id: 'lime', hex: '#4ade80', name: 'зелёный' },
  { id: 'amber', hex: '#fbbf24', name: 'янтарный' },
  { id: 'lilac', hex: '#c084fc', name: 'сиреневый' },
]

export const DECALS: readonly { id: DecalId; name: string }[] = [
  { id: 'none', name: 'без наклейки' },
  { id: 'star', name: 'звезда' },
  { id: 'flame', name: 'огонь' },
  { id: 'bolt', name: 'молния' },
  { id: 'heart', name: 'сердце' },
  { id: 'stripe', name: 'полоса' },
]

/**
 * Шасси. Пока это только силуэт: по замыслу класс открывается уроком и
 * решает в сумо, но в гонке все едут одинаково. Реплика — то, что Бип скажет
 * вслух, когда ребёнок ткнёт в фишку.
 */
export const CHASSIS: readonly { id: ChassisId; name: string; blurb: string }[] = [
  { id: 'rover', name: 'Вездеход', blurb: 'Низкий и быстрый: четыре колеса и спойлер.' },
  { id: 'tractor', name: 'Тягач', blurb: 'Высокая кабина и огромные задние колёса.' },
  { id: 'crab', name: 'Краб', blurb: 'Круглый, на шести ножках, крутится на месте.' },
]

export const DEFAULT_SKIN: Skin = {
  chassis: 'rover',
  body: '#3b82f6',
  accent: '#ffd23f',
  eye: '#38bdf8',
  decal: 'star',
}

const HEX = /^#[0-9a-f]{6}$/i

function isChassis(v: unknown): v is ChassisId {
  return CHASSIS.some((c) => c.id === v)
}

function isDecal(v: unknown): v is DecalId {
  return DECALS.some((d) => d.id === v)
}

function isHex(v: unknown): v is string {
  return typeof v === 'string' && HEX.test(v)
}

/**
 * Прочитать сохранённого робота.
 *
 * Каждое поле проверяется отдельно и подменяется значением по умолчанию само
 * по себе: если завтра наклейку переименуют, ребёнок потеряет наклейку, а не
 * цвет, имя и шасси разом.
 */
export function loadSkin(): Skin {
  let raw: unknown = null
  try {
    const s = localStorage.getItem(KEY_SKIN)
    raw = s ? JSON.parse(s) : null
  } catch {
    raw = null
  }
  const o = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  return {
    chassis: isChassis(o.chassis) ? o.chassis : DEFAULT_SKIN.chassis,
    body: isHex(o.body) ? o.body.toLowerCase() : DEFAULT_SKIN.body,
    accent: isHex(o.accent) ? o.accent.toLowerCase() : DEFAULT_SKIN.accent,
    eye: isHex(o.eye) ? o.eye.toLowerCase() : DEFAULT_SKIN.eye,
    decal: isDecal(o.decal) ? o.decal : DEFAULT_SKIN.decal,
  }
}

export function saveSkin(skin: Skin): void {
  try {
    localStorage.setItem(KEY_SKIN, JSON.stringify(skin))
  } catch {
    // Приватный режим или переполненное хранилище: робот доживёт до
    // закрытия вкладки, и это не повод ронять страницу.
  }
}

/** Списки имён живут в ядре (`shared/arena/names.ts`): их же проверяют правила базы. */
export { NAME_FIRST, NAME_SECOND }

export function randomName(): string {
  const a = NAME_FIRST[Math.floor(Math.random() * NAME_FIRST.length)] ?? 'Быстрый'
  const b = NAME_SECOND[Math.floor(Math.random() * NAME_SECOND.length)] ?? 'Барс'
  return `${a} ${b}`
}

/**
 * Имя робота. Если его ещё нет — придумываем и сразу запоминаем: робот,
 * который при каждом открытии зовётся по-новому, — это не свой робот.
 */
export function loadName(): string {
  let stored: string | null = null
  try {
    stored = localStorage.getItem(KEY_NAME)
  } catch {
    stored = null
  }
  if (stored && stored.trim()) return stored
  const fresh = randomName()
  saveName(fresh)
  return fresh
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(KEY_NAME, name)
  } catch {
    // См. `saveSkin`.
  }
}
