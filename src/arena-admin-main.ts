import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/arena.css'
import './ui/arena-admin.css'

import { BRAND_CSS, LOGO } from './ui/brand'
import { Icon } from './ui/icons'
import { setVoiceOn, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'

import {
  blockText, BLOCK_LIST, CORE_VERSION, disciplineById, DISCIPLINE_LIST, EMPTY_BRAIN, GEN, generateMap,
  genKindOf, judgeStuck, LEAGUE, mapProblemsFor, PARAMS, parseChallengeDoc, publishProblems, randomFinishes, rankEntries,
  referenceOf, sampleWho, SANDBOX_CHALLENGES, simulate, TRACKS, whoSeed,
  type BlockId, type Brain, type ChallengeParams, type ChallengeStatus, type DisciplineId, type Entry, type LeagueChallenge,
  type MapMode, type MeasureId, type Reference, type Skin,
} from '../shared/arena/index'

import { createArenaView, type ArenaView } from './arena/render/view'
import { blockIcon } from './arena/block-icons'
import type { BrainEditor } from './arena/brain-editor'
import { seconds } from './arena/format'
import { createPlayer, type Player } from './arena/player'
import { toast } from './arena/toast'

import { onUser, signIn, signOut } from './backend/auth'
import {
  createChallenge, deleteChallenge, requeueEntry, setChallengeStatus, updateChallenge,
  watchChallenges, watchEntries, watchLeagueSession,
  type ChallengeDraft, type LeagueSession,
} from './backend/arena'
import { createMapEditor, mapGridEl, type MapEditor } from './admin/map-editor'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Организатор лиги: неделя как документ, а не как выкатка.
 *
 * Смысл страницы один: недельный цикл лиги не должен упираться в программиста
 * (ARENA-CONCEPT, «Редактор заданий для организатора»). Задание — документ в
 * Firestore, публикация — смена одного поля, и всё, что нужно, чтобы неделя
 * состоялась, проверяется здесь же, до детей.
 *
 * Взрослая страница, как `studio.html`: словами, мелким шрифтом, без озвучки
 * и без правила 56 пикселей. Общие токены и `.btn`/`.card` те же — это одно
 * приложение, а не соседнее.
 *
 * Три решения, из которых выведено остальное.
 *
 * 1. **Публикацию держит проверочный мозг** (в ядре — `reference`, «эталон»).
 *    Пока организатор не собрал мозг, который задание проходит, кнопка
 *    «Открыть детям» не нажимается, и рядом написано, чего не хватает
 *    (`publishProblems`). Это единственная защита от невозможной недели:
 *    карту без финиша или лимит в два правила при пятиправильной трассе
 *    видно только прогоном, и увидеть это должен организатор, а не двести
 *    детей в понедельник.
 *
 * 2. **Правка карты обесценивает проверку.** Проверочный мозг — это вердикт
 *    для конкретной карты, блоков, весов, сида и режима карты; поменялось
 *    хоть что-то из этого — прошлый вердикт больше ни о чём не говорит.
 *    Поэтому сохранение с такой правкой отправляет `reference: null` явно
 *    (этого же требует `updateChallenge`), и задание честно возвращается в
 *    «не проверено».
 *
 * 3. **Открытое задание заморожено.** Пока дети отправляют попытки, карта,
 *    блоки, веса и лимит не меняются: судья считает старые попытки новыми
 *    правилами, и таблица недели превращается в лотерею. Правятся только
 *    название, фраза Бипа и срок закрытия — то, что ничего не пересчитывает.
 *
 * Слова на экране — для организатора, а не для программиста. Сида в форме
 * нет вовсе (он рождается при создании и живёт в документе), «эталон» на
 * экране — «ваш мозг», «дисциплина» — «игра», веса очков и наборы блоков —
 * готовыми фишками, а числа и галочки — под ними, для тех, кому надо тоньше.
 *
 * Форма живёт отдельно от снимка базы. Живой снимок применяется, только пока
 * organizer ничего не трогал; если правки есть, приходит полоса «задание
 * изменилось в базе — перезагрузить?», и решает человек. Иначе чужое
 * сохранение стирало бы наполовину набранное задание прямо под руками.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  logo: $('logo'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  signout: $<HTMLButtonElement>('signout'),

  gate: $('gate'),
  work: $('work'),

  newBtn: $<HTMLButtonElement>('new'),
  fromSandbox: $('from-sandbox'),
  list: $('list'),

  statusPill: $('status-pill'),
  headTitle: $('head-title'),
  pubActions: $('pub-actions'),
  preview: $<HTMLAnchorElement>('preview'),
  pubProblems: $('pub-problems'),
  remoteNote: $('remote-note'),
  steps: $('steps'),

  tabTask: $<HTMLButtonElement>('tab-task'),
  tabRef: $<HTMLButtonElement>('tab-ref'),
  tabQueue: $<HTMLButtonElement>('tab-queue'),
  paneTask: $('pane-task'),
  paneRef: $('pane-ref'),
  paneQueue: $('pane-queue'),

  frozenNote: $('frozen-note'),
  fTitle: $<HTMLInputElement>('f-title'),
  fBlurb: $<HTMLInputElement>('f-blurb'),
  fDiscipline: $<HTMLSelectElement>('f-discipline'),
  fGameHint: $('f-game-hint'),
  fWeek: $<HTMLInputElement>('f-week'),
  fOpens: $<HTMLInputElement>('f-opens'),
  fCloses: $<HTMLInputElement>('f-closes'),
  fRules: $<HTMLInputElement>('f-rules'),
  fRulesNum: $('f-rules-num'),
  fScoringPresets: $('f-scoring-presets'),
  fScoring: $('f-scoring'),
  fBlockPresets: $('f-block-presets'),
  fBlocks: $('f-blocks'),
  fMapMode: $('f-map-mode'),
  fMap: $('f-map'),
  fParamsBox: $('f-params-box'),
  fParamsHint: $('f-params-hint'),
  fParams: $('f-params'),
  fSamples: $('f-samples'),
  fSamplesGrid: $('f-samples-grid'),
  fSamplesMore: $<HTMLButtonElement>('f-samples-more'),
  fSamplesHint: $('f-samples-hint'),
  taskErrors: $('task-errors'),
  save: $<HTMLButtonElement>('save'),
  del: $<HTMLButtonElement>('delete'),

  refEditor: $('ref-editor'),
  stage: $('stage'),
  refRewind: $<HTMLButtonElement>('ref-rewind'),
  refPlay: $<HTMLButtonElement>('ref-play'),
  refCheck: $<HTMLButtonElement>('ref-check'),
  refSave: $<HTMLButtonElement>('ref-save'),
  refLine: $('ref-line'),
  refRandom: $('ref-random'),
  refStored: $('ref-stored'),

  qCounters: $('q-counters'),
  qResults: $('q-results'),
  qTable: $('q-table'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.logo.innerHTML = LOGO
els.themeSlot.append(themeButton())
els.signout.innerHTML = Icon.close
els.newBtn.innerHTML = `${Icon.spark}<span>Новое задание</span>`
els.save.innerHTML = `${Icon.check}<span>Сохранить</span>`
els.del.innerHTML = `${Icon.close}<span>Удалить черновик</span>`
els.preview.innerHTML = `${Icon.eye}<span>Глазами ребёнка</span>`
els.refRewind.innerHTML = Icon.replay
els.refPlay.innerHTML = Icon.play
els.refCheck.innerHTML = `${Icon.flag}<span>Проверить</span>`
els.refSave.innerHTML = `${Icon.check}<span>Сохранить мозг</span>`
els.fSamplesMore.innerHTML = `${Icon.replay}<span>Другие примеры</span>`

function paintVoice(): void {
  els.voice.innerHTML = voiceOn() ? Icon.sound : Icon.mute
  els.voice.classList.toggle('on', voiceOn())
}
if (!speechSupported()) els.voice.hidden = true
paintVoice()
els.voice.addEventListener('click', () => {
  // Редактор мозга общий с детской ареной и проговаривает правила вслух.
  // Взрослому в кабинете это чаще мешает — переключатель тот же, что там.
  setVoiceOn(!voiceOn())
  paintVoice()
})
els.signout.addEventListener('click', () => {
  if (dirty() && !confirm('Есть несохранённые правки. Выйти?')) return
  void signOut().catch((e: unknown) => toast(errText(e)))
})

// ─── форма ───────────────────────────────────────────────────────────────────

interface Form {
  title: string
  blurb: string
  discipline: DisciplineId
  map: string[]
  blocks: BlockId[]
  maxRules: number
  scoring: Partial<Record<MeasureId, number>>
  /** Рождается при создании задания и на экране не показывается: организатору он ни о чём. */
  seed: number
  mapMode: MapMode
  /** Настройки игры: секунды на парковке, столбики и разрывы случайной линии. */
  params: ChallengeParams
  week: number
  opensAt: number | null
  closesAt: number | null
}

const MEASURE_TEXT: Readonly<Record<MeasureId, string>> = {
  finished: 'доехал',
  ticks: 'за каждую десятую секунды',
  stars: 'за звезду',
  crashes: 'за шипы',
  bumps: 'за удар о стену',
  rules: 'за каждое правило',
  dist: 'за клетку пути',
  off: 'за съезд с линии',
  parked: 'за парковку',
  delivered: 'за доставленный кубик',
}

/** Настройки игры словами: подпись, границы, где показывать. */
interface ParamField {
  readonly key: keyof ChallengeParams
  readonly text: string
  readonly hint: string
  readonly min: number
  readonly max: number
  readonly fallback: number
  readonly only: readonly DisciplineId[]
  /** Только для случайных карт: на нарисованной вручную это ни на что не влияет. */
  readonly randomOnly?: boolean
}

const PARAM_FIELDS: readonly ParamField[] = [
  {
    key: 'park', text: 'Стоять на парковке, секунд', hint: 'сколько робот должен простоять на парковке, не двигаясь',
    min: PARAMS.parkMin, max: PARAMS.parkMax, fallback: PARAMS.parkDefault, only: ['mission'],
  },
  {
    key: 'obstacles', text: 'Столбиков на линии', hint: 'сколько поместится на прямых участках: на короткой линии это один-два, сколько бы вы ни просили',
    min: 0, max: PARAMS.obstaclesMax, fallback: 0, only: ['line'], randomOnly: true,
  },
  {
    key: 'gaps', text: 'Разрывов линии', hint: 'пустая клетка посреди прямой: датчики молчат, надо проехать вперёд. Тоже сколько поместится',
    min: 0, max: PARAMS.gapsMax, fallback: 0, only: ['line'], randomOnly: true,
  },
]

/**
 * Готовые наборы очков. Семь чисел с весами — это язык судьи, а не
 * организатора; организатор выбирает, за что хвалить. Сравнение с формой
 * идёт только по мерам выбранной игры: у лабиринта звёзд нет, и вес за них
 * ничего не значит. `only` — набор есть не во всякой игре.
 */
interface ScoringPreset {
  readonly id: string
  readonly text: string
  readonly hint: string
  readonly weights: Partial<Record<MeasureId, number>>
  readonly only?: readonly DisciplineId[]
}

const SCORING_PRESETS: readonly ScoringPreset[] = [
  { id: 'finish', text: 'Доехать', hint: 'главное — добраться; короткий мозг чуть выгоднее', weights: { finished: 100, ticks: -1, rules: -2 }, only: ['race', 'maze', 'line'] },
  { id: 'speed', text: 'На скорость', hint: 'кто быстрее, тот и выше', weights: { finished: 100, ticks: -3 }, only: ['race', 'maze', 'line'] },
  { id: 'stars', text: 'Собрать звёзды', hint: 'звёзды в плюс, шипы в минус', weights: { finished: 100, stars: 20, crashes: -20, ticks: -1 }, only: ['race'] },
  { id: 'careful', text: 'Аккуратно', hint: 'за удары о стены и шипы — минус', weights: { finished: 100, bumps: -10, crashes: -30, ticks: -1 }, only: ['race', 'maze'] },
  { id: 'line', text: 'По линии', hint: 'съезд с линии дороже десяти секунд', weights: { finished: 100, off: -15, ticks: -1, rules: -2 }, only: ['line'] },
  { id: 'mission', text: 'Миссия', hint: 'очки за каждое задание, всё сделал и вернулся — премия', weights: { finished: 50, parked: 30, delivered: 50, crashes: -20, ticks: -1 }, only: ['mission'] },
]

const fits = (p: ScoringPreset, d: DisciplineId): boolean => !p.only || p.only.includes(d)

/**
 * Готовые наборы блоков. «Для новичков» — то, чем ребёнок уже умеет
 * пользоваться после автошколы: ехать, поворачивать, видеть стену и шипы;
 * на линии — датчик линии, в миссии — станции и рука. Пересекается с
 * блоками игры: чего в игре нет, того и в наборе нет.
 */
const NOVICE_BLOCKS: Readonly<Partial<Record<DisciplineId, readonly BlockId[]>>> = {
  race: ['start', 'always', 'forward', 'wall', 'turn', 'spike', 'repeat'],
  maze: ['start', 'always', 'forward', 'wall', 'turn', 'spike', 'repeat'],
  line: ['start', 'always', 'forward', 'turn', 'line', 'wall', 'repeat'],
  mission: ['start', 'always', 'forward', 'turn', 'stop', 'wait', 'repeat', 'park', 'cube', 'take', 'blue', 'drop'],
}

const noviceFor = (d: DisciplineId): readonly BlockId[] => NOVICE_BLOCKS[d] ?? NOVICE_BLOCKS.race ?? []

type BlockPreset = 'all' | 'novice' | 'custom'

const BLOCK_PRESET_TEXT: Readonly<Record<BlockPreset, string>> = {
  all: 'Все блоки',
  novice: 'Для новичков',
  custom: 'Свой набор',
}

/** Две карточки над редактором карты: чья карта — общая или у каждого своя. */
const MAP_MODE_TEXT: Readonly<Record<MapMode, { readonly title: string; readonly sub: string }>> = {
  fixed: { title: 'Одна на всех', sub: 'та, что нарисована ниже' },
  random: { title: 'У каждого ребёнка своя, случайная', sub: 'нарисованная ниже задаёт только размер' },
}

/** Сид на новое задание: случайные карты у разных недель должны быть разными. */
const newSeed = (): number => Math.floor(Math.random() * 1e6)

const STATUS_TEXT: Readonly<Record<ChallengeStatus, string>> = {
  draft: 'черновик',
  scheduled: 'по расписанию',
  open: 'приём открыт',
  closed: 'приём закрыт',
  judging: 'судья считает',
  done: 'итоги готовы',
}

/** Внешность эталонного робота: одна на всю страницу, выбирать её незачем. */
const REF_SKIN: Skin = { chassis: 'rover', body: '#3b6fd6', accent: '#f5c518', eye: '#ffffff', decal: 'star' }

const clone = (f: Form): Form => ({ ...f, map: [...f.map], blocks: [...f.blocks], scoring: { ...f.scoring }, params: { ...f.params } })
const same = (a: Form, b: Form): boolean => JSON.stringify(a) === JSON.stringify(b)

function formOf(c: LeagueChallenge): Form {
  return {
    title: c.title,
    blurb: c.blurb,
    discipline: c.discipline,
    map: [...c.map],
    blocks: [...c.blocks],
    maxRules: c.limits.maxRules,
    scoring: { ...c.scoring },
    seed: c.seed,
    mapMode: c.mapMode ?? 'fixed',
    params: { ...(c.params ?? {}) },
    week: c.week,
    opensAt: c.opensAt,
    closesAt: c.closesAt,
  }
}

/** Через неделю в это же время: срок по умолчанию, который почти всегда верен. */
const weekAhead = (): number => Date.now() + 7 * 24 * 3600_000

function blankForm(week: number): Form {
  const race = DISCIPLINE_LIST[0]
  return {
    title: '',
    blurb: '',
    discipline: race?.id ?? 'race',
    map: [...TRACKS.sprint],
    blocks: [...(race?.blocks ?? [])],
    maxRules: 3,
    scoring: { ...(SCORING_PRESETS[0]?.weights ?? { finished: 100 }) },
    seed: newSeed(),
    mapMode: 'fixed',
    params: {},
    week,
    opensAt: null,
    closesAt: weekAhead(),
  }
}

// ─── состояние ───────────────────────────────────────────────────────────────

let session: LeagueSession = { kind: 'loading' }
let email = ''
let list: LeagueChallenge[] = []

/** id выбранного задания в базе; `null` — черновик, которого в базе ещё нет. */
let selId: string | null = null
/** Есть ли вообще что редактировать (форма открыта). */
let form: Form | null = null
/** Форма такой, какой её загрузили: по разнице с ней считается «есть правки». */
let base: Form | null = null
/** Снимок выбранного задания из базы; `null` для несохранённого черновика. */
let doc: LeagueChallenge | null = null
/** Снимок разошёлся с загруженным, а править продолжают: спрашиваем человека. */
let conflict: LeagueChallenge | null = null
/** Отпечаток снимка, из которого набрана форма: по нему видно, что снимок новый. */
let docSig = ''

let tab: 'task' | 'ref' | 'queue' = 'task'
let entries: Entry[] = []

let checked: Reference | null = null
/** Для случайных карт: сколько из образцов прошёл проверенный мозг. */
let randomCheck: { finished: number; total: number } | null = null
let refErrors: string[] = []
let refEditor: BrainEditor | null = null
/**
 * Мозг, который надо показать в редакторе, когда тот появится. Редактор —
 * Blockly, он приезжает отдельным куском и меряет холст по хозяину, а хозяин
 * во вкладке «Задание» спрятан и нулевой. Поэтому редактор строится только
 * когда вкладку «Проверка» правда показали, а до того мозг ждёт здесь.
 */
let refBrain: Brain = EMPTY_BRAIN
/** Номер последней загрузки редактора: устаревшая не должна встать поверх новой. */
let refLoad = 0
let view: ArenaView | null = null
let player: Player | null = null

/** Организатор нажал «Своё» в очках: числа видны, даже если совпали с готовым набором. */
let scoringCustom = false
/** «Другие примеры» листает случайные карты тройками. */
let sampleOffset = 0

let stopChallenges: (() => void) | null = null
let stopEntries: (() => void) | null = null

const dirty = (): boolean => form !== null && base !== null && !same(form, base)

function errText(e: unknown): string {
  const code = (e as { code?: string }).code ?? ''
  if (code === 'permission-denied') return 'Нет прав: правила базы отказали'
  if (code === 'unavailable' || code === 'deadline-exceeded') return 'Нет связи с базой'
  return e instanceof Error ? e.message : String(e)
}

// ─── проходная ───────────────────────────────────────────────────────────────

function renderGate(): void {
  const admin = session.kind === 'ready' && session.admin
  els.work.hidden = !admin
  els.gate.hidden = admin
  els.signout.hidden = session.kind === 'loading' || session.kind === 'signed-out'
  if (admin) {
    ensureWatching()
    return
  }
  els.gate.replaceChildren()
  const card = document.createElement('div')
  card.className = 'card gate-card'
  if (session.kind === 'loading') {
    card.innerHTML = `<h1>Проверяем вход…</h1>`
  } else if (session.kind === 'signed-out') {
    card.innerHTML = `
      <h1>Кабинет организатора</h1>
      <p>Задания лиги правит взрослый с правами организатора. Войдите тем же
        аккаунтом, которому выданы права.</p>`
    const go = document.createElement('button')
    go.className = 'btn primary'
    go.type = 'button'
    go.textContent = 'Войти'
    go.addEventListener('click', () => void signIn('google').catch((e: unknown) => toast(errText(e))))
    card.append(go)
  } else {
    card.innerHTML = `
      <h1>Эта страница только для организатора</h1>
      <p>Вошли как <b>${escapeHtml(email || session.uid)}</b>. Прав организатора
        у этого аккаунта нет — их выдаёт админ документом <code>admins/${escapeHtml(session.uid)}</code>.</p>`
    const out = document.createElement('button')
    out.className = 'btn'
    out.type = 'button'
    out.textContent = 'Выйти из аккаунта'
    out.addEventListener('click', () => void signOut().catch((e: unknown) => toast(errText(e))))
    card.append(out)
  }
  els.gate.append(card)
}

function escapeHtml(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}

function ensureWatching(): void {
  if (stopChallenges) return
  stopChallenges = watchChallenges(onList, { drafts: true })
}

function onList(next: LeagueChallenge[]): void {
  list = next
  renderList()
  if (selId === null) return
  const fresh = next.find((c) => c.id === selId) ?? null
  if (!fresh) {
    // Задание удалили из-под нас (или это наш собственный «Удалить»).
    closeForm()
    return
  }
  doc = fresh
  const sig = sigOf(fresh)
  if (sig === docSig) {
    // Снимок про другое задание: перечитывать форму не за чем. Иначе каждая
    // чужая правка сбрасывала бы наполовину собранный эталонный мозг.
    renderHead()
    return
  }
  if (!dirty()) {
    docSig = sig
    conflict = null
    loadForm(fresh)
  } else if (base && !same(formOf(fresh), base)) {
    conflict = fresh
  }
  renderHead()
  renderRemoteNote()
}

/** Всё, что страница читает из документа. Совпало — перечитывать нечего. */
function sigOf(c: LeagueChallenge): string {
  return JSON.stringify([formOf(c), c.reference, c.status, c.results])
}

// ─── список ──────────────────────────────────────────────────────────────────

const nextWeek = (): number => list.reduce((m, c) => Math.max(m, c.week), 0) + 1

function statusPill(status: ChallengeStatus): HTMLElement {
  const el = document.createElement('span')
  el.className = `status-pill st-${status}`
  el.textContent = STATUS_TEXT[status]
  return el
}

function renderList(): void {
  els.list.replaceChildren(
    ...list.map((c) => {
      const row = document.createElement('button')
      row.type = 'button'
      row.className = 'week-row'
      row.classList.toggle('on', c.id === selId)
      const head = document.createElement('div')
      head.className = 'week-head'
      const no = document.createElement('span')
      no.className = 'week-no'
      no.textContent = `неделя ${c.week}`
      head.append(no, statusPill(c.status))
      const title = document.createElement('b')
      title.textContent = c.title
      const sub = document.createElement('span')
      sub.className = 'week-sub'
      const size = `${c.map[0]?.length ?? 0}×${c.map.length}${c.mapMode === 'random' ? ', у каждого своя' : ''}`
      sub.textContent = `${disciplineById(c.discipline)?.title ?? c.discipline} · ${size} · ${c.limits.maxRules} правил`
      row.append(head, title, sub)
      row.addEventListener('click', () => select(c.id))
      return row
    }),
  )
  if (list.length === 0) {
    const empty = document.createElement('p')
    empty.className = 'hint'
    empty.textContent = 'Заданий пока нет. Начните с песочницы — трассы уже проверены.'
    els.list.append(empty)
  }
  if (selId === null && form) {
    const row = document.createElement('div')
    row.className = 'week-row on new'
    row.innerHTML = `<div class="week-head"><span class="week-no">неделя ${form.week}</span>
      <span class="status-pill st-draft">не сохранён</span></div>
      <b>${escapeHtml(form.title || 'Новое задание')}</b>
      <span class="week-sub">черновик живёт только в этой вкладке</span>`
    els.list.prepend(row)
  }
}

els.newBtn.addEventListener('click', () => openNew(blankForm(nextWeek())))

function renderSandboxButtons(): void {
  els.fromSandbox.replaceChildren(
    ...SANDBOX_CHALLENGES.map((c) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn small'
      btn.innerHTML = `${Icon.grid}<span>${escapeHtml(c.title)}</span>`
      btn.title = `Черновик из трассы «${c.title}»`
      btn.addEventListener('click', () => {
        openNew({
          title: c.title,
          blurb: '',
          discipline: c.discipline,
          map: [...c.map],
          blocks: [...c.blocks],
          maxRules: c.limits.maxRules,
          scoring: { ...c.scoring },
          // Свой сид, а не сид песочницы: иначе случайные карты недели
          // совпали бы с теми, что ребёнок уже видел в тренажёре.
          seed: newSeed(),
          mapMode: c.mapMode ?? 'fixed',
          params: { ...(c.params ?? {}) },
          week: nextWeek(),
          opensAt: null,
          closesAt: weekAhead(),
        })
      })
      return btn
    }),
  )
}
renderSandboxButtons()

// ─── выбор задания ───────────────────────────────────────────────────────────

function guard(): boolean {
  if (!dirty()) return true
  return confirm('Есть несохранённые правки. Бросить их?')
}

function select(id: string): void {
  if (id === selId) return
  if (!guard()) return
  const c = list.find((x) => x.id === id)
  if (!c) return
  selId = id
  doc = c
  conflict = null
  loadForm(c)
  watchQueue(id)
  renderList()
}

function openNew(f: Form): void {
  if (!guard()) return
  selId = null
  doc = null
  conflict = null
  docSig = ''
  form = f
  base = clone(f)
  checked = null
  refErrors = []
  watchQueue(null)
  fillTaskPane()
  fillRefPane(EMPTY_BRAIN)
  renderList()
  renderHead()
  renderRemoteNote()
  showTab('task')
}

function loadForm(c: LeagueChallenge): void {
  docSig = sigOf(c)
  form = formOf(c)
  base = clone(form)
  // Только что сохранённый мозг приезжает обратно снимком: узнаём его и не
  // делаем вид, что проверки не было.
  if (!c.reference || JSON.stringify(c.reference) !== JSON.stringify(checked)) {
    checked = null
    randomCheck = null
  }
  refErrors = []
  fillTaskPane()
  fillRefPane(c.reference?.brain ?? EMPTY_BRAIN)
  renderHead()
}

function closeForm(): void {
  selId = null
  doc = null
  form = null
  base = null
  conflict = null
  docSig = ''
  checked = null
  randomCheck = null
  watchQueue(null)
  fillTaskPane()
  fillRefPane(EMPTY_BRAIN)
  renderList()
  renderHead()
  renderRemoteNote()
}

// ─── что заморожено ──────────────────────────────────────────────────────────

type Freeze = 'none' | 'partial' | 'all'

function freeze(): Freeze {
  const status = doc?.status
  if (!status || status === 'draft' || status === 'scheduled') return 'none'
  if (status === 'open') return 'partial'
  return 'all'
}

// ─── вкладка «Задание» ───────────────────────────────────────────────────────

let mapEditor: MapEditor | null = null

function ensureMapEditor(): MapEditor {
  mapEditor ??= createMapEditor(els.fMap, {
    onChange(map) {
      if (!form) return
      form.map = map
      // Размер образца — это размер случайных карт: перерисовать примеры.
      renderSamples()
      touched()
    },
    // Что нужно карте, знает игра: гонке — финиш, линии — линия, миссии — задания.
    check: (map) => (form ? mapProblemsFor(form.discipline, map) : []),
  })
  return mapEditor
}

function toLocalInput(ms: number | null): string {
  if (ms === null) return ''
  const d = new Date(ms)
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function fromLocalInput(value: string): number | null {
  if (!value) return null
  const ms = new Date(value).getTime()
  return Number.isFinite(ms) ? ms : null
}

/** Веса только тех мер, которые умеет дисциплина: остальные ничего не значат. */
function measuresOf(id: DisciplineId): readonly MeasureId[] {
  return disciplineById(id)?.measures ?? []
}

/** Веса в форме, сведённые к мерам игры и без нулей: в таком виде они и уходят в документ. */
function scoringOf(f: Form, weights: Partial<Record<MeasureId, number>>): Partial<Record<MeasureId, number>> {
  const out: Partial<Record<MeasureId, number>> = {}
  for (const m of measuresOf(f.discipline)) {
    const w = weights[m] ?? 0
    if (w !== 0) out[m] = w
  }
  return out
}

/** Готовый набор, с которым совпадают веса формы по мерам игры; `null` — своё. */
function scoringPresetOf(f: Form): ScoringPreset | null {
  const measures = measuresOf(f.discipline)
  return (
    SCORING_PRESETS.find(
      (p) => fits(p, f.discipline) && measures.every((m) => (p.weights[m] ?? 0) === (f.scoring[m] ?? 0)),
    ) ?? null
  )
}

/** Фишка-радиокнопка: один ряд для очков и для блоков, чтобы читались одинаково. */
function chip(text: string, on: boolean, off: boolean, hint: string, run: () => void): HTMLButtonElement {
  const btn = document.createElement('button')
  btn.type = 'button'
  btn.className = 'chip'
  btn.classList.toggle('on', on)
  btn.setAttribute('role', 'radio')
  btn.setAttribute('aria-checked', on ? 'true' : 'false')
  btn.textContent = text
  btn.disabled = off
  if (hint) btn.title = hint
  btn.addEventListener('click', run)
  return btn
}

/** Ряд фишек очков. Отдельно от чисел: числа перерисовывать на каждый ввод нельзя — уйдёт фокус. */
function fillScoringChips(): void {
  if (!form) return
  const f = form
  const off = freeze() !== 'none'
  const preset = scoringPresetOf(f)
  const custom = scoringCustom || preset === null
  els.fScoringPresets.replaceChildren(
    ...SCORING_PRESETS.filter((p) => fits(p, f.discipline)).map((p) =>
      chip(p.text, !custom && preset?.id === p.id, off, p.hint, () => {
        scoringCustom = false
        f.scoring = scoringOf(f, p.weights)
        fillScoring()
        touched()
      }),
    ),
    chip('Своё', custom, off, 'показать числа и настроить вручную', () => {
      scoringCustom = true
      fillScoring()
    }),
  )
  els.fScoring.hidden = !custom
}

function fillScoring(): void {
  if (!form) return
  const f = form
  const off = freeze() !== 'none'
  fillScoringChips()
  els.fScoring.replaceChildren(
    ...measuresOf(f.discipline).map((m) => {
      const label = document.createElement('label')
      label.className = 'weight'
      const text = document.createElement('span')
      text.textContent = MEASURE_TEXT[m]
      const input = document.createElement('input')
      input.type = 'number'
      input.step = '1'
      input.min = String(-LEAGUE.weightMax)
      input.max = String(LEAGUE.weightMax)
      input.value = String(f.scoring[m] ?? 0)
      input.disabled = off
      input.addEventListener('input', () => {
        f.scoring[m] = Math.trunc(Number(input.value) || 0)
        touched()
      })
      label.append(text, input)
      return label
    }),
  )
}

/** Какой набор блоков стоит в форме: все блоки игры, новички или что-то своё. */
function blockPresetOf(f: Form): BlockPreset {
  const key = (ids: readonly BlockId[]): string => [...new Set(ids)].sort().join(',')
  const have = key(f.blocks)
  const all = disciplineById(f.discipline)?.blocks ?? []
  if (have === key(all)) return 'all'
  if (have === key(noviceFor(f.discipline).filter((b) => all.includes(b)))) return 'novice'
  return 'custom'
}

function fillBlockPresets(): void {
  if (!form) return
  const f = form
  const off = freeze() !== 'none'
  const current = blockPresetOf(f)
  const all = disciplineById(f.discipline)?.blocks ?? []
  const sets: Readonly<Record<BlockPreset, readonly BlockId[] | null>> = {
    all,
    novice: noviceFor(f.discipline).filter((b) => all.includes(b)),
    custom: null,
  }
  els.fBlockPresets.replaceChildren(
    ...(['all', 'novice', 'custom'] as const).map((id) =>
      chip(BLOCK_PRESET_TEXT[id], current === id, off, id === 'custom' ? 'отметьте галочками ниже' : '', () => {
        const set = sets[id]
        if (!set) return
        f.blocks = [...set]
        fillBlocks()
        syncRefEditor()
        touched()
      }),
    ),
  )
}

function fillBlocks(): void {
  if (!form) return
  const f = form
  const off = freeze() !== 'none'
  fillBlockPresets()
  const groups: readonly { readonly kind: 'cond' | 'action' | 'control'; readonly title: string }[] = [
    { kind: 'cond', title: 'Шапки и датчики: что робот видит впереди, сбоку и под собой' },
    { kind: 'action', title: 'Команды' },
    { kind: 'control', title: 'Управление: если, повторить, пока не' },
  ]
  /** Что стоит знать про блок до галочки: сейчас — только про руку и датчики заданий. */
  const BLOCK_NOTE: Readonly<Partial<Record<BlockId, string>>> = {
    take: 'с этим блоком звёзды не берутся сами — только рукой',
    free: 'с «повернуть, ехать вперёд» — правило левой руки, проходит любой лабиринт без петель',
    park: 'горит, пока парковка не отстояна: «подо мной парковка — стоп» само отпускает робота',
    blue: 'горит только с кубиком в руке',
  }
  els.fBlocks.replaceChildren(
    ...groups.map((g) => {
      const box = document.createElement('div')
      box.className = 'block-group'
      const head = document.createElement('h4')
      head.textContent = g.title
      box.append(head)
      const pool = BLOCK_LIST.filter((b) => b.kind === g.kind && b.worksIn.includes(f.discipline))
      for (const b of pool) {
        const label = document.createElement('label')
        label.className = 'block-check'
        const mark = document.createElement('input')
        mark.type = 'checkbox'
        mark.checked = f.blocks.includes(b.id)
        mark.disabled = off
        mark.addEventListener('change', () => {
          if (mark.checked) {
            if (!f.blocks.includes(b.id)) f.blocks.push(b.id)
          } else {
            f.blocks = f.blocks.filter((x) => x !== b.id)
          }
          fillBlockPresets()
          touched()
          syncRefEditor()
        })
        const icon = document.createElement('i')
        icon.innerHTML = blockIcon(b.id)
        const text = document.createElement('span')
        text.textContent = blockText(b.id)
        label.append(mark, icon, text)
        const note = BLOCK_NOTE[b.id]
        if (note) {
          label.title = note
          const small = document.createElement('small')
          small.className = 'block-note'
          small.textContent = note
          label.append(small)
        }
        box.append(label)
      }
      if (pool.length === 0) {
        const none = document.createElement('p')
        none.className = 'hint'
        none.textContent = 'В этой игре таких блоков нет'
        box.append(none)
      }
      return box
    }),
  )
}

function fillGameHint(): void {
  els.fGameHint.textContent = form ? (disciplineById(form.discipline)?.goal ?? '') : ''
}

/**
 * Настройки игры: числа, которые есть не у всякой игры. У миссии — секунды на
 * парковке, у случайной линии — столбики и разрывы. Игре без настроек
 * коробка не показывается вовсе.
 */
function fillParams(): void {
  if (!form) {
    els.fParamsBox.hidden = true
    return
  }
  const f = form
  const off = freeze() !== 'none'
  const fields = PARAM_FIELDS.filter((p) => p.only.includes(f.discipline) && (!p.randomOnly || f.mapMode === 'random'))
  els.fParamsBox.hidden = fields.length === 0
  els.fParamsHint.textContent = f.discipline === 'mission'
    ? 'Дом миссии — финиш, а без него старт: робот должен вернуться туда, откуда выехал.'
    : 'Столбики и разрывы ставит генератор — на каждой случайной карте по-своему.'
  els.fParams.replaceChildren(
    ...fields.map((p) => {
      const label = document.createElement('label')
      label.className = 'field'
      const text = document.createElement('span')
      text.textContent = p.text
      const input = document.createElement('input')
      input.type = 'number'
      input.step = '1'
      input.min = String(p.min)
      input.max = String(p.max)
      input.value = String(f.params[p.key] ?? p.fallback)
      input.disabled = off
      input.addEventListener('input', () => {
        const n = Math.trunc(Number(input.value))
        const v = Number.isFinite(n) ? Math.min(p.max, Math.max(p.min, n)) : p.fallback
        const next: { -readonly [K in keyof ChallengeParams]?: number } = { ...f.params }
        if (v === p.fallback && p.key !== 'park') delete next[p.key]
        else next[p.key] = v
        f.params = next
        renderSamples()
        touched()
      })
      const hint = document.createElement('small')
      hint.className = 'field-hint'
      hint.textContent = p.hint
      label.append(text, input, hint)
      return label
    }),
  )
}

/** Две карточки: чья карта. Смена режима — правка задания, как и смена карты. */
function fillMapMode(): void {
  if (!form) return
  const f = form
  const off = freeze() !== 'none'
  const canRandom = disciplineById(f.discipline)?.random ?? false
  if (!canRandom && f.mapMode === 'random') f.mapMode = 'fixed'
  els.fMapMode.replaceChildren(
    ...(['fixed', 'random'] as const).map((mode) => {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'mode-card'
      btn.classList.toggle('on', f.mapMode === mode)
      btn.setAttribute('role', 'radio')
      btn.setAttribute('aria-checked', f.mapMode === mode ? 'true' : 'false')
      btn.disabled = off || (mode === 'random' && !canRandom)
      btn.innerHTML = `${mode === 'random' ? Icon.spark : Icon.grid}<span><b></b><small></small></span>`
      btn.querySelector('b')!.textContent = MAP_MODE_TEXT[mode].title
      btn.querySelector('small')!.textContent = mode === 'random' && !canRandom
        ? 'у этой игры карта всегда одна: поле рисует организатор'
        : MAP_MODE_TEXT[mode].sub
      btn.addEventListener('click', () => {
        if (f.mapMode === mode) return
        f.mapMode = mode
        fillMapMode()
        fillParams()
        renderSamples()
        touched()
      })
      return btn
    }),
  )
}

/**
 * Три случайные карты того размера, что нарисован в образце, — те же, что
 * получили бы дети с именами `sample-N`. Организатор видит, что генератор
 * сделает из его размера, до того, как нажмёт «Открыть детям».
 */
function renderSamples(): void {
  const kind = form ? genKindOf(form.discipline) : null
  if (!form || form.mapMode !== 'random' || !kind) {
    els.fSamples.hidden = true
    return
  }
  const f = form
  els.fSamples.hidden = false
  const h = f.map.length
  const w = f.map[0]?.length ?? 0
  const small = w < GEN.minW || h < GEN.minH
  els.fSamplesHint.textContent = small
    ? `Для случайных карт образец нужен не меньше ${GEN.minW}×${GEN.minH} клеток — сейчас ${w}×${h}`
    : `Размер ${w}×${h}, как у образца; у каждого ребёнка карта своя и на всю неделю одна`
  els.fSamplesHint.classList.toggle('err', small)
  els.fSamplesGrid.replaceChildren(
    ...[0, 1, 2].map((i) => mapGridEl(generateMap(kind, w, h, whoSeed(f.seed, sampleWho(sampleOffset + i)), f.params))),
  )
}

els.fSamplesMore.addEventListener('click', () => {
  sampleOffset += 3
  renderSamples()
})

/** Заполнить поля значениями формы. Зовётся на смену задания, не на каждый ввод. */
function fillTaskPane(): void {
  if (!form) {
    els.paneTask.classList.add('empty')
    return
  }
  els.paneTask.classList.remove('empty')
  const f = form
  els.fTitle.maxLength = LEAGUE.titleMax
  els.fBlurb.maxLength = LEAGUE.blurbMax
  els.fRules.min = '1'
  els.fRules.max = String(LEAGUE.maxRulesHard)

  els.fDiscipline.replaceChildren(
    ...DISCIPLINE_LIST.map((d) => {
      const o = document.createElement('option')
      o.value = d.id
      o.textContent = d.title
      return o
    }),
  )

  els.fTitle.value = f.title
  els.fBlurb.value = f.blurb
  els.fDiscipline.value = f.discipline
  els.fWeek.value = String(f.week)
  els.fOpens.value = toLocalInput(f.opensAt)
  els.fCloses.value = toLocalInput(f.closesAt)
  els.fRules.value = String(f.maxRules)
  els.fRulesNum.textContent = String(f.maxRules)

  // Числа очков показываем только тому, у кого они не сходятся с готовыми.
  scoringCustom = scoringPresetOf(f) === null
  sampleOffset = 0

  fillGameHint()
  fillScoring()
  fillBlocks()
  fillMapMode()
  fillParams()
  ensureMapEditor().setMap(f.map)
  renderSamples()

  applyFreeze()
  touched()
}

function applyFreeze(): void {
  const mode = freeze()
  const hard = mode !== 'none'
  const all = mode === 'all'
  els.fTitle.disabled = all
  els.fBlurb.disabled = all
  els.fCloses.disabled = all
  els.fDiscipline.disabled = hard
  els.fWeek.disabled = hard
  els.fOpens.disabled = hard
  els.fRules.disabled = hard
  ensureMapEditor().setDisabled(hard)
  for (const el of [...els.fScoringPresets.children, ...els.fBlockPresets.children, ...els.fMapMode.children]) {
    if (el instanceof HTMLButtonElement) el.disabled = hard
  }
  for (const el of els.fParams.querySelectorAll('input')) el.disabled = hard
  els.frozenNote.hidden = mode === 'none'
  els.frozenNote.textContent =
    mode === 'partial'
      ? 'Приём открыт: после открытия карту не меняют. Правятся только название, фраза Бипа и срок закрытия.'
      : 'Неделя закончена: задание больше не правят — по нему уже посчитаны итоги.'
  els.del.hidden = doc !== null && doc.status !== 'draft'
}

/** Правка, после которой прошлая проверка ничего не значит. */
function affectsReference(a: Form, b: Form): boolean {
  return (
    a.discipline !== b.discipline ||
    a.seed !== b.seed ||
    a.mapMode !== b.mapMode ||
    a.maxRules !== b.maxRules ||
    a.map.join('\n') !== b.map.join('\n') ||
    [...a.blocks].sort().join(',') !== [...b.blocks].sort().join(',') ||
    JSON.stringify(a.scoring) !== JSON.stringify(b.scoring) ||
    JSON.stringify(a.params) !== JSON.stringify(b.params)
  )
}

/** Кандидат в документ: ровно те поля, что читает ядро при разборе. */
function candidate(status: ChallengeStatus, reference: Reference | null): Record<string, unknown> {
  const f = form
  if (!f) return {}
  const scoring: Partial<Record<MeasureId, number>> = {}
  for (const m of measuresOf(f.discipline)) {
    const w = f.scoring[m] ?? 0
    if (w !== 0) scoring[m] = w
  }
  return {
    title: f.title,
    blurb: f.blurb,
    discipline: f.discipline,
    map: [...f.map],
    blocks: [...f.blocks],
    limits: { maxRules: f.maxRules },
    scoring,
    seed: f.seed,
    mapMode: f.mapMode,
    params: { ...f.params },
    core: CORE_VERSION,
    status,
    week: f.week,
    opensAt: f.opensAt,
    closesAt: f.closesAt,
    reference,
    results: doc?.results ?? null,
  }
}

function validateNow(): { challenge: LeagueChallenge | null; errors: string[] } {
  if (!form) return { challenge: null, errors: [] }
  return parseChallengeDoc(selId ?? 'draft', candidate(doc?.status ?? 'draft', checked ?? doc?.reference ?? null))
}

function problemList(host: HTMLElement, problems: readonly string[]): void {
  host.hidden = problems.length === 0
  host.replaceChildren(
    ...problems.map((p) => {
      const li = document.createElement('div')
      li.className = 'problem'
      li.innerHTML = `${Icon.warn}<span></span>`
      li.querySelector('span')!.textContent = p
      return li
    }),
  )
}

/** Форму тронули: пересчитать ошибки, кнопки и шапку. Поля не перезаполняем. */
function touched(): void {
  const { errors } = validateNow()
  problemList(els.taskErrors, errors)
  els.save.disabled = !form || errors.length > 0 || freeze() === 'all' || (!dirty() && selId !== null)
  renderList()
  renderHead()
}

// поля → форма

els.fTitle.addEventListener('input', () => {
  if (!form) return
  form.title = els.fTitle.value
  touched()
})
els.fBlurb.addEventListener('input', () => {
  if (!form) return
  form.blurb = els.fBlurb.value
  touched()
})
els.fDiscipline.addEventListener('change', () => {
  if (!form) return
  const d = disciplineById(els.fDiscipline.value)
  if (!d) return
  form.discipline = d.id
  // Блоки и веса чужой дисциплины ничего не значат: оставляем пересечение.
  form.blocks = form.blocks.filter((b) => d.blocks.includes(b))
  if (form.blocks.length === 0) form.blocks = [...d.blocks]
  // Настройки чужой игры — тоже: секунды парковки линии ни к чему.
  const keep = PARAM_FIELDS.filter((p) => p.only.includes(d.id)).map((p) => p.key)
  form.params = Object.fromEntries(Object.entries(form.params).filter(([k]) => (keep as string[]).includes(k)))
  fillGameHint()
  fillBlocks()
  fillScoring()
  fillMapMode()
  fillParams()
  // Генератор случайных карт у каждой игры свой: примеры перерисовать; проверка карты — тоже по игре.
  renderSamples()
  ensureMapEditor().recheck()
  syncRefEditor()
  touched()
})
els.fWeek.addEventListener('input', () => {
  if (!form) return
  form.week = Math.max(0, Math.trunc(Number(els.fWeek.value) || 0))
  touched()
})
els.fOpens.addEventListener('input', () => {
  if (!form) return
  form.opensAt = fromLocalInput(els.fOpens.value)
  touched()
})
els.fCloses.addEventListener('input', () => {
  if (!form) return
  form.closesAt = fromLocalInput(els.fCloses.value)
  touched()
})
els.fRules.addEventListener('input', () => {
  if (!form) return
  form.maxRules = Math.trunc(Number(els.fRules.value) || 1)
  els.fRulesNum.textContent = String(form.maxRules)
  syncRefEditor()
  touched()
})

// ─── сохранение ──────────────────────────────────────────────────────────────

function draftOf(f: Form): ChallengeDraft {
  const scoring: Partial<Record<MeasureId, number>> = {}
  for (const m of measuresOf(f.discipline)) {
    const w = f.scoring[m] ?? 0
    if (w !== 0) scoring[m] = w
  }
  return {
    title: f.title.trim(),
    blurb: f.blurb.trim(),
    discipline: f.discipline,
    map: [...f.map],
    blocks: [...f.blocks],
    limits: { maxRules: f.maxRules },
    scoring,
    seed: f.seed,
    mapMode: f.mapMode,
    params: { ...f.params },
    week: f.week,
    opensAt: f.opensAt,
    closesAt: f.closesAt,
  }
}

els.save.addEventListener('click', () => void doSave())

async function doSave(): Promise<void> {
  if (!form) return
  const { errors } = validateNow()
  if (errors.length > 0) {
    toast('Сначала поправьте ошибки задания')
    return
  }
  const f = form
  els.save.disabled = true
  try {
    if (selId === null) {
      const id = await createChallenge(draftOf(f))
      selId = id
      base = clone(f)
      conflict = null
      watchQueue(id)
      toast('Черновик создан')
    } else {
      const lost = base !== null && affectsReference(base, f)
      await updateChallenge(selId, lost ? { ...draftOf(f), reference: null } : draftOf(f))
      base = clone(f)
      conflict = null
      if (lost) {
        checked = null
        randomCheck = null
        toast('Карта или правила недели изменились — проверка сброшена, соберите и проверьте мозг заново')
      } else {
        toast('Сохранено')
      }
    }
  } catch (e) {
    toast(errText(e))
  }
  renderHead()
  renderRefLine()
  touched()
}

els.del.addEventListener('click', () => {
  if (!form) return
  if (selId === null) {
    if (!confirm('Бросить несохранённый черновик?')) return
    closeForm()
    return
  }
  if (doc && doc.status !== 'draft') {
    toast('Удалять можно только черновик')
    return
  }
  if (!confirm('Удалить черновик насовсем?')) return
  const id = selId
  void deleteChallenge(id)
    .then(() => toast('Черновик удалён'))
    .catch((e: unknown) => toast(errText(e)))
})

// ─── шапка редактора и публикация ────────────────────────────────────────────

const when = (ms: number): string => new Date(ms).toLocaleString('ru-RU', { dateStyle: 'short', timeStyle: 'short' })

function renderHead(): void {
  els.statusPill.className = 'status-pill'
  els.pubActions.replaceChildren()
  els.preview.hidden = selId === null
  if (selId !== null) els.preview.href = `arena.html?league=${encodeURIComponent(selId)}`

  if (!form) {
    els.headTitle.textContent = 'Задание не выбрано'
    els.statusPill.hidden = true
    els.pubProblems.hidden = true
    els.steps.hidden = true
    return
  }
  els.headTitle.textContent = form.title || 'Без названия'
  els.statusPill.hidden = false
  const status: ChallengeStatus = doc?.status ?? 'draft'
  // Три шага — только черновику: открытой неделе объяснять уже нечего.
  els.steps.hidden = status !== 'draft'
  els.statusPill.classList.add(`st-${status}`)
  els.statusPill.textContent = doc ? STATUS_TEXT[status] : 'не сохранён'

  if (!doc) {
    problemList(els.pubProblems, ['Черновик ещё не в базе: сохраните его, и появится публикация'])
    return
  }

  const problems = [...publishProblems(doc, Date.now())]
  if (dirty()) problems.push('Есть несохранённые правки — сохраните их, публикуется то, что в базе')

  const act = (text: string, icon: string, primary: boolean, run: () => void): HTMLButtonElement => {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = primary ? 'btn primary' : 'btn'
    btn.innerHTML = `${icon}<span>${escapeHtml(text)}</span>`
    btn.addEventListener('click', run)
    return btn
  }

  const move = (next: ChallengeStatus): void => {
    const id = selId
    if (!id) return
    void setChallengeStatus(id, next)
      .then(() => toast(`Состояние: ${STATUS_TEXT[next]}`))
      .catch((e: unknown) => toast(errText(e)))
  }

  if (status === 'draft') {
    const later = doc.opensAt !== null && doc.opensAt > Date.now()
    const btn = act(
      later ? `Открыть ${when(doc.opensAt as number)}` : 'Открыть детям',
      Icon.send,
      true,
      () => move(later ? 'scheduled' : 'open'),
    )
    btn.disabled = problems.length > 0
    btn.title = later
      ? 'Задание встанет в расписание: облачные часы откроют приём сами'
      : 'Приём откроется прямо сейчас'
    els.pubActions.append(btn)
  } else if (status === 'scheduled') {
    els.pubActions.append(
      act('Открыть сейчас', Icon.send, true, () => move('open')),
      act('Вернуть в черновик', Icon.replay, false, () => move('draft')),
    )
  } else if (status === 'open') {
    els.pubActions.append(
      act('Закрыть приём сейчас', Icon.flag, false, () => {
        if (!confirm('Закрыть приём? Дети больше не смогут отправлять — облачные часы посчитают итоги за пять минут.')) return
        move('closed')
      }),
    )
  } else if (status === 'closed' || status === 'judging') {
    const note = document.createElement('span')
    note.className = 'head-note'
    note.innerHTML = `${Icon.clock}<span>судья считает итоги…</span>`
    els.pubActions.append(note)
  } else {
    const note = document.createElement('span')
    note.className = 'head-note'
    note.innerHTML = `${Icon.trophy}<span>итоги готовы: ${doc.results?.total ?? 0} в зачёте</span>`
    els.pubActions.append(note)
  }

  problemList(els.pubProblems, status === 'draft' || status === 'scheduled' ? problems : [])
}

function renderRemoteNote(): void {
  els.remoteNote.hidden = conflict === null
  if (!conflict) return
  els.remoteNote.replaceChildren()
  const text = document.createElement('span')
  text.textContent = 'Задание изменилось в базе, а у вас есть правки. Перезагрузить из базы?'
  const yes = document.createElement('button')
  yes.type = 'button'
  yes.className = 'btn small'
  yes.textContent = 'Перезагрузить'
  yes.addEventListener('click', () => {
    const fresh = conflict
    if (!fresh) return
    conflict = null
    doc = fresh
    loadForm(fresh)
    renderRemoteNote()
  })
  const no = document.createElement('button')
  no.type = 'button'
  no.className = 'btn small'
  no.textContent = 'Оставить своё'
  no.addEventListener('click', () => {
    conflict = null
    renderRemoteNote()
  })
  els.remoteNote.append(text, yes, no)
}

// ─── вкладки ─────────────────────────────────────────────────────────────────

function showTab(next: 'task' | 'ref' | 'queue'): void {
  tab = next
  els.tabTask.classList.toggle('on', next === 'task')
  els.tabRef.classList.toggle('on', next === 'ref')
  els.tabQueue.classList.toggle('on', next === 'queue')
  els.paneTask.hidden = next !== 'task'
  els.paneRef.hidden = next !== 'ref'
  els.paneQueue.hidden = next !== 'queue'
  // Сцена и холст Blockly меряют себя по хозяину, а спрятанный хозяин
  // нулевой: строим их только когда вкладку правда показали.
  if (next === 'ref') void openRefPane()
  if (next === 'queue') renderQueue()
}

els.tabTask.addEventListener('click', () => showTab('task'))
els.tabRef.addEventListener('click', () => showTab('ref'))
els.tabQueue.addEventListener('click', () => showTab('queue'))

// ─── вкладка «Проверка» ──────────────────────────────────────────────────────

/**
 * Новое задание во вкладке: старый редактор и сцена сносятся, мозг ждёт в
 * `refBrain`. Сам редактор строится в `openRefPane`, когда вкладка видна.
 */
function fillRefPane(brain: Brain): void {
  refEditor?.destroy()
  refEditor = null
  // Загрузка, которая ещё едет, — про прошлое задание: пусть не встаёт.
  refLoad++
  player?.destroy()
  player = null
  view?.destroy()
  view = null
  refBrain = brain
  refErrors = []
  randomCheck = null
  if (!form) return
  renderRefLine()
  renderStored()
  if (tab === 'ref') void openRefPane()
}

/**
 * Сцена и редактор — по показу вкладки. Blockly приезжает отдельным куском
 * (`import()`), поэтому `refEditor` какое-то время `null`: «Проверить» в это
 * время честно говорит, что редактор ещё грузится, а не молчит.
 */
async function openRefPane(): Promise<void> {
  if (!form) return
  rebuildView()
  if (refEditor) return
  const load = ++refLoad
  let make: typeof import('./arena/blockly-brain').createBlocklyBrainEditor
  try {
    ;({ createBlocklyBrainEditor: make } = await import('./arena/blockly-brain'))
  } catch (err) {
    console.warn('блоки не загрузились', err)
    if (load !== refLoad) return
    refErrors = ['Редактор блоков не загрузился — проверьте связь и откройте вкладку «Проверка» ещё раз']
    renderRefLine()
    return
  }
  // Пока ехало, задание сменили или вкладку закрыли: строить не по чему.
  if (load !== refLoad || !form || tab !== 'ref' || refEditor) return
  refEditor = make(els.refEditor, {
    blocks: form.blocks,
    maxRules: form.maxRules,
    onChange(brain) {
      // Мозг другой — прошлая проверка была про прошлый мозг.
      refBrain = brain
      checked = null
      randomCheck = null
      refErrors = []
      player?.pause()
      renderRefLine()
    },
  })
  refEditor.setBrain(refBrain)
}

function syncRefEditor(): void {
  if (!form || !refEditor) return
  refEditor.setBlocks(form.blocks, form.maxRules)
}

function rebuildView(): void {
  if (!form) return
  player?.destroy()
  player = null
  view?.destroy()
  view = createArenaView(els.stage, form.map, [{ skin: REF_SKIN, ghost: false }])
}

function renderRefLine(): void {
  els.refSave.disabled = checked === null || selId === null
  if (refErrors.length > 0) {
    els.refLine.className = 'ref-line problems'
    problemList(els.refLine, refErrors)
    els.refLine.hidden = false
    return
  }
  els.refLine.replaceChildren()
  els.refLine.className = 'ref-line'
  els.refLine.hidden = false
  renderRandomLine()
  if (!checked) {
    els.refLine.classList.add('idle')
    els.refLine.textContent = 'Соберите мозг и нажмите «Проверить»: пока ваш мозг не доезжает, неделя детям не открывается.'
    return
  }
  const rules = checked.brain.rules.length
  if (checked.finished) {
    els.refLine.classList.add('ok')
    els.refLine.textContent = `Ваш мозг доезжает за ${seconds(checked.ticks)}, набирает ${checked.score} очков, правил ${rules}`
  } else {
    els.refLine.classList.add('warn')
    els.refLine.textContent = `Ваш мозг не доезжает: ${seconds(checked.ticks)}, ${checked.score} очков, правил ${rules}`
  }
}

/**
 * Для случайных карт одного заезда по образцу мало: мозг, подогнанный под
 * образец, у детей не доедет. Поэтому рядом — сколько из проверочных карт
 * он прошёл; меньше всех — красным и с подсказкой, какой мозг тут нужен.
 */
function renderRandomLine(): void {
  const r = randomCheck
  els.refRandom.hidden = r === null
  els.refRandom.replaceChildren()
  if (!r) return
  const all = r.finished >= r.total
  els.refRandom.className = `ref-random ${all ? 'ok' : 'bad'}`
  const line = document.createElement('div')
  line.textContent = `Проходит ${r.finished} из ${r.total} случайных карт`
  els.refRandom.append(line)
  if (!all) {
    const hint = document.createElement('div')
    hint.className = 'ref-random-hint'
    hint.textContent =
      'Нужен мозг, который смотрит по сторонам: например, правило левой руки — «свободно слева → повернуть налево, ехать вперёд»'
    els.refRandom.append(hint)
  }
}

function renderStored(): void {
  const ref = doc?.reference ?? null
  els.refStored.replaceChildren()
  if (!ref) {
    els.refStored.className = 'ref-stored none'
    els.refStored.textContent = 'В базе проверочного мозга ещё нет'
    return
  }
  const stale = ref.core !== CORE_VERSION
  els.refStored.className = `ref-stored${stale ? ' warn' : ''}`
  const line = document.createElement('div')
  line.textContent = `В базе: ${ref.score} очков, ${seconds(ref.ticks)}, правил ${ref.brain.rules.length}, ядро ${ref.core || '—'}`
  els.refStored.append(line)
  if (stale) {
    const w = document.createElement('div')
    w.className = 'problem'
    w.innerHTML = `${Icon.warn}<span></span>`
    w.querySelector('span')!.textContent = `Мозг проверен ядром ${ref.core || '—'}, сейчас ${CORE_VERSION} — проверьте заново`
    els.refStored.append(w)
  }
}

els.refCheck.addEventListener('click', () => {
  if (!form) return
  if (!refEditor) {
    toast('Редактор блоков ещё грузится — секунду')
    return
  }
  const { challenge, errors } = validateNow()
  if (!challenge) {
    refErrors = errors.length > 0 ? errors : ['Задание пока с ошибками']
    renderRefLine()
    return
  }
  // Пустая шапка или действия без шапки — это не мозг, а полмозга: сказать
  // до заезда, иначе робот стоит, а почему — непонятно.
  const holes = refEditor.problems()
  if (holes.length > 0) {
    checked = null
    randomCheck = null
    refErrors = holes
    renderRefLine()
    return
  }
  const brain = refEditor.getBrain()
  try {
    checked = referenceOf(challenge, brain)
    randomCheck = challenge.mapMode === 'random' ? randomFinishes(challenge, brain) : null
    refErrors = []
  } catch (e) {
    checked = null
    randomCheck = null
    refErrors = String(e instanceof Error ? e.message : e).split('; ')
    renderRefLine()
    return
  }
  // Сцена — заезд по образцу: на случайных картах он один на всех, а
  // общий счёт по ним стоит строкой ниже.
  rebuildView()
  const stage = view
  if (stage) {
    const trace = simulate(challenge, [brain])
    player = createPlayer({ trace, view: stage, brains: [brain], onEnd: paintPlay })
    player.play()
    paintPlay()
  }
  renderRefLine()
})

function paintPlay(): void {
  const on = player?.playing ?? false
  els.refPlay.innerHTML = on ? Icon.pause : Icon.play
  els.refPlay.title = on ? 'Пауза' : 'Смотреть'
}

els.refPlay.addEventListener('click', () => {
  if (!player) {
    toast('Сначала «Проверить» — заезда ещё нет')
    return
  }
  player.toggle()
  paintPlay()
})
els.refRewind.addEventListener('click', () => {
  player?.pause()
  player?.seek(0)
  paintPlay()
})


els.refSave.addEventListener('click', () => {
  const id = selId
  const ref = checked
  if (!id || !ref) return
  void updateChallenge(id, { reference: ref })
    .then(() => toast('Мозг сохранён — задание проверено'))
    .catch((e: unknown) => toast(errText(e)))
})

// ─── вкладка «Очередь и итоги» ───────────────────────────────────────────────

function watchQueue(id: string | null): void {
  stopEntries?.()
  stopEntries = null
  entries = []
  if (id) {
    stopEntries = watchEntries(id, (next) => {
      entries = next
      if (tab === 'queue') renderQueue()
    })
  }
  renderQueue()
}

const short = (s: string): string => (s.length > 8 ? `${s.slice(0, 6)}…` : s)

function renderQueue(): void {
  const now = Date.now()
  els.qCounters.replaceChildren()
  els.qResults.replaceChildren()
  els.qTable.replaceChildren()
  if (selId === null) {
    els.qCounters.textContent = 'Черновик ещё не в базе — очереди у него нет.'
    return
  }

  const counts: readonly (readonly [string, number, string])[] = [
    ['в очереди', entries.filter((e) => e.status === 'queued').length, 'queued'],
    ['судья смотрит', entries.filter((e) => e.status === 'judging').length, 'judging'],
    ['засчитано', entries.filter((e) => e.status === 'done').length, 'done'],
    ['не вышло', entries.filter((e) => e.status === 'failed').length, 'failed'],
  ]
  for (const [text, n, kind] of counts) {
    const cell = document.createElement('div')
    cell.className = `counter c-${kind}`
    cell.innerHTML = `<b>${n}</b><span>${text}</span>`
    els.qCounters.append(cell)
  }

  const results = doc?.results ?? null
  if (results) {
    const box = document.createElement('div')
    box.className = 'results-box'
    const head = document.createElement('h4')
    head.innerHTML = `${Icon.trophy}<span>Итоги недели: ${results.total} в зачёте</span>`
    box.append(head)
    for (const row of results.top) {
      const line = document.createElement('div')
      line.className = 'results-row'
      line.textContent = `${row.rank}. ${row.name} — ${row.score} очков, ${seconds(row.ticks)}`
      box.append(line)
    }
    els.qResults.append(box)
  }

  if (entries.length === 0) {
    const none = document.createElement('p')
    none.className = 'hint'
    none.textContent = 'Попыток пока нет.'
    els.qTable.append(none)
    return
  }

  const ranked = rankEntries(entries)
  const rest = entries.filter((e) => !ranked.some((r) => r.id === e.id))
  const rows = [...ranked, ...rest]

  const table = document.createElement('table')
  table.className = 'grid-table'
  table.innerHTML = `<thead><tr>
    <th>#</th><th>Имя</th><th>Кто</th><th>Состояние</th><th>Попытка</th>
    <th>Очки</th><th>Время</th><th>Звёзды</th><th>Судил</th><th>Что не так</th><th></th>
  </tr></thead>`
  const body = document.createElement('tbody')
  for (const e of rows) {
    const stuck = judgeStuck(e, now)
    const tr = document.createElement('tr')
    tr.className = stuck ? 'stuck' : e.status === 'failed' ? 'failed' : ''
    const cells: string[] = [
      e.rank ? String(e.rank) : '—',
      e.name,
      `${short(e.uid)}_${short(e.childId)}`,
      stuck ? 'судья пропал' : e.status,
      String(e.attempt),
      e.score === null ? '—' : String(e.score),
      e.measures ? seconds(e.measures.ticks) : '—',
      e.measures ? String(e.measures.stars) : '—',
      e.judgedAt ? when(e.judgedAt) : '—',
      e.error ?? '',
    ]
    for (const c of cells) {
      const td = document.createElement('td')
      td.textContent = c
      tr.append(td)
    }
    const act = document.createElement('td')
    if (stuck || e.status === 'failed') {
      const btn = document.createElement('button')
      btn.type = 'button'
      btn.className = 'btn small'
      btn.innerHTML = `${Icon.queue}<span>Пересудить</span>`
      btn.addEventListener('click', () => {
        const id = selId
        if (!id) return
        void requeueEntry(id, e.id)
          .then(() => toast('Попытка вернулась в очередь'))
          .catch((err: unknown) => toast(errText(err)))
      })
      act.append(btn)
    }
    tr.append(act)
    body.append(tr)
  }
  table.append(body)
  els.qTable.append(table)
}

// Часы: «судья пропал» — это про время, а не про снимок, поэтому таблицу
// пересчитываем сами, даже когда из базы ничего не пришло.
const clock = window.setInterval(() => {
  if (tab === 'queue') renderQueue()
}, 15_000)

// ─── жизнь страницы ──────────────────────────────────────────────────────────

addEventListener('resize', () => view?.resize())

addEventListener('beforeunload', (e) => {
  if (!dirty()) return
  e.preventDefault()
  e.returnValue = ''
})

const stopUser = onUser((u) => {
  email = u?.email ?? u?.displayName ?? ''
  if (session.kind === 'ready' && !session.admin) renderGate()
})

const stopSession = watchLeagueSession((s) => {
  // `admin` приезжает отдельным чтением уже после «ready», поэтому рисуем
  // проходную на каждый вызов, а не только на смену вида сессии.
  session = s
  renderGate()
})

addEventListener('pagehide', () => {
  clearInterval(clock)
  stopUser()
  stopSession()
  stopChallenges?.()
  stopEntries?.()
  player?.destroy()
  view?.destroy()
  refEditor?.destroy()
  mapEditor?.destroy()
})

renderGate()
fillTaskPane()
renderHead()
renderQueue()
