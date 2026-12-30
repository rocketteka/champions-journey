import type {
  BlockId, Brain, Challenge, ChallengeParams, MapMode, Measures, MeasureId, Scoring, Skin,
} from './core/types.ts'
import { CHASSIS_IDS, DECAL_IDS, MAX_TICKS, MEASURE_IDS, PARAMS, PARAM_KEYS } from './core/types.ts'
import { parseMap } from './core/grid.ts'
import { simulate } from './core/simulate.ts'
import { traceHash } from './core/trace.ts'
import { BLOCKS } from './blocks/index.ts'
import { disciplineById } from './disciplines/index.ts'
import { score } from './scoring.ts'
import { normalizeBrain, validateBrain } from './brain.ts'
import { challengeFor, GEN, randomFinishes } from './gen.ts'
import { isRobotName } from './names.ts'
import { CORE_VERSION } from './version.ts'

/**
 * Лига: задание как документ, попытка как документ, судья как пересчёт.
 *
 * Здесь контракт между четырьмя местами, которые читают одни и те же
 * документы Firestore: страница ребёнка (отправка), лобби (очередь, таблица,
 * повторы), админка (черновик, проверка эталоном, публикация) и облачная
 * функция (судья, закрытие недели). Никто из них не разбирает документ сам:
 * все зовут `parseChallengeDoc` / `parseEntryDoc`, и поэтому «странный»
 * документ везде выглядит одинаково — как отсутствующий, с одним и тем же
 * списком причин.
 *
 * Чистый TypeScript без часов: «сейчас» приходит снаружи миллисекундами,
 * метки времени принимаются и числом, и объектом Firestore (`toMillis`).
 * Схема — в docs/FIREBASE.md, раздел «Арена».
 */

export type ChallengeStatus = 'draft' | 'scheduled' | 'open' | 'closed' | 'judging' | 'done'
export const CHALLENGE_STATUSES: readonly ChallengeStatus[] = ['draft', 'scheduled', 'open', 'closed', 'judging', 'done']

export type EntryStatus = 'queued' | 'judging' | 'done' | 'failed'
export const ENTRY_STATUSES: readonly EntryStatus[] = ['queued', 'judging', 'done', 'failed']

/** Границы, которые проверяют и клиент, и правила базы, и функция. */
export const LEAGUE = {
  /** Больше правил в мозге не бывает ни в одном задании: правила базы разворачивают проверку по индексу. */
  maxRulesHard: 8,
  mapMinW: 4,
  mapMinH: 3,
  mapMaxW: 40,
  mapMaxH: 24,
  titleMax: 60,
  blurbMax: 200,
  /** Сколько раз ребёнок может переотправить за неделю. Не наказание — защита от «жму, пока не выиграю». */
  maxAttempts: 30,
  weightMax: 1000,
  /** Судья, взявший запись и молчащий дольше, считается пропавшим: запись вернётся в очередь. */
  judgeStuckMs: 3 * 60_000,
  /** Столько раз запись пробуют судить, прежде чем честно сказать «не вышло». */
  judgeTriesMax: 3,
  /** Сколько ребёнку ждать вердикта, прежде чем экран скажет «судья задерживается». */
  verdictWaitMs: 90_000,
  /** Сколько строк в итогах и в эфире. */
  topSize: 8,
} as const

export interface Reference {
  readonly brain: Brain
  readonly score: number
  readonly ticks: number
  readonly finished: boolean
  readonly stars: number
  readonly core: string
}

export interface ResultRow {
  readonly id: string
  readonly name: string
  readonly skin: Skin
  readonly score: number
  readonly ticks: number
  readonly stars: number
  readonly finished: boolean
  readonly rank: number
  /** Все меры судьи: по ним лобби показывает главную меру недели, а не только звёзды. */
  readonly measures: Measures | null
}

export interface Results {
  readonly top: readonly ResultRow[]
  readonly total: number
  readonly judgedAt: number
}

export interface LeagueChallenge extends Challenge {
  readonly status: ChallengeStatus
  /** Порядковый номер недели: по нему лобби показывает «неделя 4». */
  readonly week: number
  /** Одна фраза Бипа о неделе. Пусто — Бип скажет заголовок. */
  readonly blurb: string
  readonly opensAt: number | null
  readonly closesAt: number | null
  readonly reference: Reference | null
  readonly results: Results | null
}

export interface Entry {
  readonly id: string
  readonly uid: string
  readonly childId: string
  readonly name: string
  readonly skin: Skin
  readonly brain: Brain
  readonly status: EntryStatus
  readonly attempt: number
  readonly submittedAt: number | null
  /** Ниже — только от судьи. */
  readonly score: number | null
  readonly measures: Measures | null
  readonly traceHash: string | null
  readonly core: string | null
  readonly judgedAt: number | null
  readonly judgeTries: number
  readonly error: string | null
  readonly rank: number | null
}

export interface Verdict {
  readonly score: number
  readonly measures: Measures
  readonly traceHash: string
  readonly ticks: number
  readonly finished: boolean
  readonly stars: number
  readonly core: string
}

// ─────────────────────────────────────────────────────────────── чтение

type Dict = Record<string, unknown>

const isDict = (v: unknown): v is Dict => typeof v === 'object' && v !== null && !Array.isArray(v)
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v)
const HEX = /^#[0-9a-f]{6}$/

/** Метка времени в миллисекундах: число, объект Firestore или ничего. */
export function millis(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v
  if (isDict(v)) {
    const fn = v['toMillis']
    if (typeof fn === 'function') {
      const n: unknown = (fn as () => unknown).call(v)
      return typeof n === 'number' ? n : null
    }
    const s = v['seconds']
    if (typeof s === 'number') return s * 1000 + (typeof v['nanoseconds'] === 'number' ? Math.floor(v['nanoseconds'] / 1e6) : 0)
  }
  return null
}

export function parseSkin(v: unknown): Skin | null {
  if (!isDict(v)) return null
  const { chassis, body, accent, eye, decal } = v
  if (!(CHASSIS_IDS as readonly unknown[]).includes(chassis)) return null
  if (!(DECAL_IDS as readonly unknown[]).includes(decal)) return null
  for (const c of [body, accent, eye]) if (typeof c !== 'string' || !HEX.test(c)) return null
  return { chassis, body, accent, eye, decal } as Skin
}

/**
 * Мозг по форме, без задания: блоки известны, аргументы допустимы. Строгая
 * проверка — `validateBrain`. Мозги первой версии (одно действие) читаются
 * и поднимаются до второй: попытки прошлых недель открываются как есть.
 */
export function parseBrain(v: unknown): Brain | null {
  return normalizeBrain(v)
}

function parseScoring(v: unknown, errors: string[]): Scoring {
  if (!isDict(v)) {
    errors.push('Нет весов очков')
    return {}
  }
  const out: Partial<Record<MeasureId, number>> = {}
  for (const [k, w] of Object.entries(v)) {
    if (!(MEASURE_IDS as readonly string[]).includes(k)) {
      errors.push(`Неизвестная мера в очках: «${k}»`)
      continue
    }
    if (!isInt(w) || Math.abs(w) > LEAGUE.weightMax) {
      errors.push(`Вес «${k}» должен быть целым числом до ±${LEAGUE.weightMax}`)
      continue
    }
    out[k as MeasureId] = w
  }
  return out
}

/**
 * Меры судьи. Меры, которых не было в старом ядре (съезды, парковка,
 * доставка), у прошлых попыток отсутствуют — читаются нулём, а не ломают
 * документ: таблица прошлых недель должна открываться как раньше.
 */
function parseMeasures(v: unknown): Measures | null {
  if (!isDict(v)) return null
  const out: Partial<Record<MeasureId, number>> = {}
  for (const id of MEASURE_IDS) {
    const n = v[id]
    if (n === undefined) {
      out[id] = 0
      continue
    }
    if (!isInt(n)) return null
    out[id] = n
  }
  return out as Measures
}

/** Настройки игры: только известные ключи, целые и в границах. Пусто — по умолчанию. */
function parseParams(v: unknown, errors: string[]): ChallengeParams {
  if (v === undefined || v === null) return {}
  if (!isDict(v)) {
    errors.push('Настройки игры должны быть словарём')
    return {}
  }
  const out: { -readonly [K in keyof ChallengeParams]?: number } = {}
  for (const [k, n] of Object.entries(v)) {
    if (!(PARAM_KEYS as readonly string[]).includes(k)) {
      errors.push(`Неизвестная настройка игры: «${k}»`)
      continue
    }
    const key = k as keyof ChallengeParams
    const lo = key === 'park' ? PARAMS.parkMin : 0
    const hi = key === 'park' ? PARAMS.parkMax : key === 'obstacles' ? PARAMS.obstaclesMax : PARAMS.gapsMax
    if (!isInt(n) || n < lo || n > hi) {
      errors.push(`Настройка «${k}»: целое число от ${lo} до ${hi}`)
      continue
    }
    out[key] = n
  }
  return out
}

function parseReference(v: unknown): Reference | null {
  if (!isDict(v)) return null
  const brain = parseBrain(v['brain'])
  if (!brain || !isInt(v['score']) || !isInt(v['ticks']) || typeof v['finished'] !== 'boolean') return null
  return {
    brain,
    score: v['score'],
    ticks: v['ticks'],
    finished: v['finished'],
    stars: isInt(v['stars']) ? v['stars'] : 0,
    core: typeof v['core'] === 'string' ? v['core'] : '',
  }
}

function parseResults(v: unknown): Results | null {
  if (!isDict(v) || !Array.isArray(v['top'])) return null
  const top: ResultRow[] = []
  for (const row of v['top'] as unknown[]) {
    if (!isDict(row)) continue
    const skin = parseSkin(row['skin'])
    if (!skin || typeof row['id'] !== 'string' || typeof row['name'] !== 'string') continue
    if (!isInt(row['score']) || !isInt(row['ticks']) || !isInt(row['rank'])) continue
    top.push({
      id: row['id'],
      name: row['name'],
      skin,
      score: row['score'],
      ticks: row['ticks'],
      stars: isInt(row['stars']) ? row['stars'] : 0,
      finished: row['finished'] === true,
      rank: row['rank'],
      measures: parseMeasures(row['measures']),
    })
  }
  return { top, total: isInt(v['total']) ? v['total'] : top.length, judgedAt: millis(v['judgedAt']) ?? 0 }
}

/**
 * Задание из документа. Пустой список ошибок — задание годится для ядра;
 * иначе `challenge` = null и ошибки по-русски, для админки и для журнала
 * функции. Черновик может быть неполным: для него зовут `draftProblems`.
 */
export function parseChallengeDoc(id: string, data: unknown): { challenge: LeagueChallenge | null; errors: string[] } {
  const errors: string[] = []
  if (!isDict(data)) return { challenge: null, errors: ['Документ пустой'] }

  const title = typeof data['title'] === 'string' ? data['title'].trim() : ''
  if (!title || title.length > LEAGUE.titleMax) errors.push(`Название: от 1 до ${LEAGUE.titleMax} символов`)

  const disciplineId = typeof data['discipline'] === 'string' ? data['discipline'] : ''
  const discipline = disciplineById(disciplineId)
  if (!discipline) errors.push(`Дисциплина «${disciplineId}» неизвестна`)

  const map = Array.isArray(data['map']) && (data['map'] as unknown[]).every((r) => typeof r === 'string')
    ? (data['map'] as string[])
    : null
  if (!map) errors.push('Карта: нужен список строк')
  else {
    const h = map.length
    const w = map[0]?.length ?? 0
    if (h < LEAGUE.mapMinH || h > LEAGUE.mapMaxH || w < LEAGUE.mapMinW || w > LEAGUE.mapMaxW) {
      errors.push(`Карта: от ${LEAGUE.mapMinW}×${LEAGUE.mapMinH} до ${LEAGUE.mapMaxW}×${LEAGUE.mapMaxH} клеток`)
    } else {
      try {
        const p = parseMap(map)
        // Что нужно карте, знает игра: гонке — финиш, линии — линия, миссии — задания.
        if (discipline) errors.push(...discipline.mapProblems(p))
        else if (!p.finish) errors.push('На карте нет финиша')
      } catch (e) {
        errors.push(`Карта: ${e instanceof Error ? e.message : String(e)}`)
      }
    }
  }

  const blocks: BlockId[] = []
  if (!Array.isArray(data['blocks']) || (data['blocks'] as unknown[]).length === 0) errors.push('Нет списка блоков')
  else {
    for (const b of data['blocks'] as unknown[]) {
      if (typeof b !== 'string' || !(b in BLOCKS)) {
        errors.push(`Неизвестный блок «${String(b)}»`)
        continue
      }
      const block = BLOCKS[b as BlockId]
      if (discipline && !block.worksIn.includes(discipline.id)) errors.push(`Блок «${block.ui.text}» не работает в дисциплине «${discipline.title}»`)
      if (!blocks.includes(block.id)) blocks.push(block.id)
    }
    if (!blocks.some((b) => BLOCKS[b].kind === 'cond')) errors.push('Нужно хотя бы одно условие')
    if (!blocks.some((b) => BLOCKS[b].kind === 'action')) errors.push('Нужно хотя бы одно действие')
  }

  const limits = isDict(data['limits']) ? data['limits'] : {}
  const maxRules = limits['maxRules']
  if (!isInt(maxRules) || maxRules < 1 || maxRules > LEAGUE.maxRulesHard) errors.push(`Мест в мозге: от 1 до ${LEAGUE.maxRulesHard}`)

  const scoring = parseScoring(data['scoring'], errors)
  const params = parseParams(data['params'], errors)

  const seed = data['seed']
  if (!isInt(seed)) errors.push('Сид должен быть целым числом')

  const mapModeRaw = data['mapMode']
  const mapMode: MapMode = mapModeRaw === 'random' ? 'random' : 'fixed'
  if (mapModeRaw !== undefined && mapModeRaw !== null && mapModeRaw !== 'fixed' && mapModeRaw !== 'random') {
    errors.push(`Режим карты «${String(mapModeRaw)}» неизвестен`)
  }
  if (mapMode === 'random' && map) {
    const h = map.length
    const w = map[0]?.length ?? 0
    if (w < GEN.minW || h < GEN.minH) errors.push(`Случайная карта: образец не меньше ${GEN.minW}×${GEN.minH} клеток`)
    if (discipline && !discipline.random) errors.push(`В игре «${discipline.title}» карта всегда одна на всех`)
  }

  const status = data['status']
  if (!(CHALLENGE_STATUSES as readonly unknown[]).includes(status)) errors.push(`Состояние «${String(status)}» неизвестно`)

  const week = data['week']
  if (!isInt(week) || week < 0) errors.push('Номер недели должен быть целым числом')

  const opensAt = millis(data['opensAt'])
  const closesAt = millis(data['closesAt'])
  if (opensAt !== null && closesAt !== null && closesAt <= opensAt) errors.push('Закрытие раньше открытия')

  if (errors.length > 0 || !discipline || !map) return { challenge: null, errors }
  return {
    challenge: {
      id,
      title,
      discipline: discipline.id,
      map,
      blocks,
      limits: { maxRules: maxRules as number },
      scoring,
      seed: seed as number,
      core: typeof data['core'] === 'string' ? data['core'] : CORE_VERSION,
      mapMode,
      params,
      status: status as ChallengeStatus,
      week: week as number,
      blurb: typeof data['blurb'] === 'string' ? data['blurb'].slice(0, LEAGUE.blurbMax) : '',
      opensAt,
      closesAt,
      reference: parseReference(data['reference']),
      results: parseResults(data['results']),
    },
    errors,
  }
}

/**
 * Чего не хватает, чтобы задание можно было открыть детям. Публикация без
 * эталона запрещена (ARENA-CONCEPT, «Редактор заданий»): это единственная
 * защита от невозможной недели.
 */
export function publishProblems(c: LeagueChallenge, nowMs: number): string[] {
  const out: string[] = []
  if (!c.reference) out.push('Нет проверочного мозга: соберите мозг во вкладке «Проверка» и нажмите «Проверить»')
  else {
    if (!c.reference.finished) out.push('Проверочный мозг не доезжает до финиша')
    if (c.reference.core !== CORE_VERSION) out.push(`Мозг проверен старой версией арены (${c.reference.core}, сейчас ${CORE_VERSION}) — проверьте заново`)
    if (c.reference.brain.rules.length > c.limits.maxRules) out.push('В проверочном мозге больше правил, чем разрешено детям')
    if (validateBrain(c.reference.brain, c).length > 0) out.push('Проверочный мозг пользуется блоками, которых нет в задании')
    else if (c.mapMode === 'random') {
      const r = randomFinishes(c, c.reference.brain)
      if (r.finished < r.total) out.push(`Проверочный мозг проходит только ${r.finished} из ${r.total} случайных карт — нужен мозг, который смотрит по сторонам`)
    }
  }
  if (c.closesAt === null) out.push('Не задано, когда приём закрывается')
  else if (c.closesAt <= nowMs) out.push('Время закрытия уже прошло')
  if (c.core !== CORE_VERSION) out.push(`Задание записано старой версией арены (${c.core}, сейчас ${CORE_VERSION}) — сохраните его заново`)
  return out
}

export function parseEntryDoc(id: string, data: unknown): Entry | null {
  if (!isDict(data)) return null
  const skin = parseSkin(data['skin'])
  const brain = parseBrain(data['brain'])
  const status = data['status']
  if (!skin || !brain || typeof data['uid'] !== 'string' || typeof data['childId'] !== 'string') return null
  if (!(ENTRY_STATUSES as readonly unknown[]).includes(status)) return null
  if (!isRobotName(data['name'])) return null
  return {
    id,
    uid: data['uid'],
    childId: data['childId'],
    name: data['name'],
    skin,
    brain,
    status: status as EntryStatus,
    attempt: isInt(data['attempt']) ? data['attempt'] : 1,
    submittedAt: millis(data['submittedAt']),
    score: isInt(data['score']) ? data['score'] : null,
    measures: parseMeasures(data['measures']),
    traceHash: typeof data['traceHash'] === 'string' ? data['traceHash'] : null,
    core: typeof data['core'] === 'string' ? data['core'] : null,
    judgedAt: millis(data['judgedAt']),
    judgeTries: isInt(data['judgeTries']) ? data['judgeTries'] : 0,
    error: typeof data['error'] === 'string' ? data['error'] : null,
    rank: isInt(data['rank']) ? data['rank'] : null,
  }
}

// ─────────────────────────────────────────────────────────────── судья

export const entryId = (uid: string, childId: string): string => `${uid}_${childId}`

/** Приём открыт: состояние `open` и срок не вышел. */
export function isOpen(c: LeagueChallenge, nowMs: number): boolean {
  return c.status === 'open' && (c.closesAt === null || nowMs < c.closesAt)
}

/**
 * Вердикт: тот же `simulate`, что у ребёнка на экране, только с одним
 * роботом и с весами задания. Бросает, если мозг не по правилам задания, —
 * функция запишет причину в `error`, а не будет судить чужие блоки.
 * `who` — имя попытки: на случайной карте от него зависит сама карта.
 */
export function judge(challenge: Challenge, brain: Brain, who = ''): Verdict {
  const problems = validateBrain(brain, challenge)
  if (problems.length > 0) throw new Error(problems.join('; '))
  const trace = simulate(challengeFor(challenge, who), [brain])
  const measures = trace.outcome.measures[0]
  if (!measures) throw new Error('Судья не получил меры')
  return {
    score: score(measures, challenge.scoring),
    measures,
    traceHash: traceHash(trace),
    ticks: measures.ticks,
    finished: measures.finished === 1,
    stars: measures.stars,
    core: CORE_VERSION,
  }
}

/** Эталон для задания: вердикт организаторского мозга в форме, которая хранится в документе. */
export function referenceOf(challenge: Challenge, brain: Brain): Reference {
  const v = judge(challenge, brain)
  return { brain, score: v.score, ticks: v.ticks, finished: v.finished, stars: v.stars, core: v.core }
}

/** Кто выше: очки, потом время, потом кто раньше отправил, потом имя документа. Ничьих нет. */
export function compareEntries(a: Entry, b: Entry): number {
  const sa = a.score ?? -1
  const sb = b.score ?? -1
  if (sa !== sb) return sb - sa
  const ta = a.measures?.ticks ?? MAX_TICKS
  const tb = b.measures?.ticks ?? MAX_TICKS
  if (ta !== tb) return ta - tb
  const da = a.submittedAt ?? Number.MAX_SAFE_INTEGER
  const db = b.submittedAt ?? Number.MAX_SAFE_INTEGER
  if (da !== db) return da - db
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

/** Только засчитанные, по местам. Проваленные и ждущие в таблицу не попадают. */
export function rankEntries(entries: readonly Entry[]): Entry[] {
  return entries
    .filter((e) => e.status === 'done' && e.score !== null)
    .sort(compareEntries)
    .map((e, i) => ({ ...e, rank: i + 1 }))
}

export function resultsOf(entries: readonly Entry[], judgedAt: number): Results {
  const ranked = rankEntries(entries)
  return {
    top: ranked.slice(0, LEAGUE.topSize).map((e) => ({
      id: e.id,
      name: e.name,
      skin: e.skin,
      score: e.score ?? 0,
      ticks: e.measures?.ticks ?? MAX_TICKS,
      stars: e.measures?.stars ?? 0,
      finished: (e.measures?.finished ?? 0) === 1,
      rank: e.rank ?? 0,
      measures: e.measures,
    })),
    total: ranked.length,
    judgedAt,
  }
}

/** Место в очереди судьи: сколько ждут впереди, плюс один. Ноль — не в очереди. */
export function queuePosition(entries: readonly Entry[], mine: Entry): number {
  if (mine.status !== 'queued' && mine.status !== 'judging') return 0
  const at = mine.submittedAt ?? Number.MAX_SAFE_INTEGER
  let ahead = 0
  for (const e of entries) {
    if (e.id === mine.id || (e.status !== 'queued' && e.status !== 'judging')) continue
    const t = e.submittedAt ?? Number.MAX_SAFE_INTEGER
    if (t < at || (t === at && e.id < mine.id)) ahead++
  }
  return ahead + 1
}

/** Судья взял запись и молчит дольше положенного. */
export function judgeStuck(e: Entry, nowMs: number): boolean {
  return e.status === 'judging' && (e.judgedAt === null || nowMs - e.judgedAt > LEAGUE.judgeStuckMs)
}
