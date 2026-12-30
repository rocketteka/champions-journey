import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/arena.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { coach, coachSeen, markCoachSeen, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { MASCOT_CSS, bipArt } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'

import {
  challengeById, challengeFor, debrief, decodeBrain, disciplineById, encodeBrain, entryId, isOpen, judgeStuck, LEAGUE,
  normalizeBrain, queuePosition, race, rankEntries, SANDBOX_CHALLENGES, simulate, statOfFrame, validateBrain,
  type Brain, type Challenge, type Debrief, type Entry, type LeagueChallenge, type LeagueInfo, type Rule, type Skin, type Stat, type Trace,
} from '../shared/arena/index'
import { createArenaView, type ArenaView, type ViewRobot } from './arena/render/view'
import { loadName, loadSkin } from './arena/skin'
import { blockIcon } from './arena/block-icons'
import type { BrainEditor, BrainEditorOptions } from './arena/brain-editor'
import { showDebrief } from './arena/coach'
import { seconds } from './arena/format'
import { mountArenaLayout } from './arena/layout'
import { createPlayer, type Player } from './arena/player'
import { schoolFinished } from './arena/school/progress'
import { openSheet } from './arena/sheet'
import { statIcon, statOf, statValue } from './arena/stat'
import { DICE_ICON, openSkinPicker } from './arena/skin-picker'
import { toast } from './arena/toast'
import type { AssistHandle } from './assist'
import type { ArenaAssistModule } from './assist/modules/arena'
import type { LeagueSession, SubmitError } from './backend/arena'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Арена: ребёнок собирает мозг робота из правил и смотрит заезд.
 *
 * Страница — это два столбца и один цикл: собрал мозг → «Поехали» → заезд
 * посчитался ядром за миллисекунды → показ → разбор → поправил → снова.
 * Сервера в цикле нет вовсе: ядро (`shared/arena`) чистое и детерминированное,
 * тот же мозг даёт тот же заезд на любом устройстве, поэтому и ссылка
 * «поделиться» несёт не запись, а мозг — двести байт в адресной строке.
 *
 * Мозг — скрипты «когда → делай» на холсте Blockly (`arena/blockly-brain.ts`),
 * как в Scratch: шапка и действия под ней, шапок сколько угодно. Редактор
 * один: второе лицо (плитки) убрано, потому что две морды одного мозга —
 * вторая вещь, которую ребёнку надо понять, а понять надо одну. Blockly
 * тяжёлый и приезжает отдельным куском; пока едет — «Загружаю блоки…».
 *
 * Карта бывает своя у каждого (`mapMode: 'random'`): страница, судья и
 * лобби строят её из сида задания и имени ребёнка одной функцией
 * (`challengeFor`), поэтому видят одно и то же. В песочнице имя — случайный
 * ключ в localStorage, и кнопка «Другая карта» его меняет: так ребёнок
 * учится писать мозг, который смотрит по сторонам, а не заучивает повороты.
 *
 * Бип (`assist/modules/arena.ts`) сидит в углу сцены и помогает подсказками:
 * показывает пальцем на правило, объясняет, на третьей ступени предлагает
 * одно правило — и только после «да».
 *
 * Лига (`?league=<id>`) — то же самое поверх задания из базы: чипс недели
 * встаёт первым в ряду трасс, под мозгом появляется полоса лиги, а рядом с
 * «Поехали» — «Отправить». Счёт считает судья в облаке тем же ядром.
 */

const style = document.createElement('style')
style.textContent = BRAND_CSS + MASCOT_CSS
document.head.append(style)

const $ = <T extends HTMLElement>(id: string): T => {
  const el = document.getElementById(id)
  if (!el) throw new Error(`нет элемента #${id}`)
  return el as T
}

const els = {
  logo: $('logo'),
  leagueLink: $<HTMLAnchorElement>('league-link'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),

  arena: $('arena'),
  left: $('left'),
  right: $('right'),
  tracks: $('tracks'),
  editor: $('editor'),
  leagueBar: $('league-bar'),
  go: $<HTMLButtonElement>('go'),
  send: $<HTMLButtonElement>('send'),
  share: $<HTMLButtonElement>('share'),
  debrief: $('debrief'),

  scoreNameBtn: $<HTMLButtonElement>('score-name-btn'),
  scoreDot: $('score-dot'),
  scoreName: $('score-name'),
  scorePen: $('score-pen'),
  scoreTime: $('score-time'),
  scoreStars: $('score-stars'),
  scorePoints: $('score-points'),
  stage: $('stage'),

  rewind: $<HTMLButtonElement>('pb-rewind'),
  play: $<HTMLButtonElement>('pb-play'),
  speed: $<HTMLButtonElement>('pb-speed'),
  reroll: $<HTMLButtonElement>('reroll'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.logo.innerHTML = LOGO
els.help.innerHTML = Icon.help
els.leagueLink.innerHTML = Icon.trophy
els.go.innerHTML = `${Icon.play}<span>Поехали</span>`
els.send.innerHTML = `${Icon.send}<span>Отправить в лигу</span>`
els.share.innerHTML = Icon.link
els.rewind.innerHTML = Icon.replay
els.play.innerHTML = Icon.play
// Кубик — тот же, что в «Моём роботе»: «случайно» ребёнку понятнее всего через него.
els.reroll.innerHTML = `${DICE_ICON}<span>Другая карта</span>`
els.scorePen.innerHTML = Icon.pen
els.scoreTime.insertAdjacentHTML('afterbegin', Icon.clock)
els.scorePoints.insertAdjacentHTML('afterbegin', Icon.spark)
els.themeSlot.append(themeButton())
// Арена — место, а не экран полного внимания: рейл навигации остаётся.
// Заезд идёт секунды, и всё это время мозг слева подсвечивает правило, которое
// рулит роботом, — прятать навигацию (и двигать колонки) посреди заезда не за что.
mountNav('arena')

// Сколько места мозгу, а сколько заезду, решает ребёнок: граница между
// колонками тянется, сцена отстёгивается в окошко или прячется.
const layout = mountArenaLayout({ arena: els.arena, left: els.left, right: els.right })

function paintVoice(): void {
  els.voice.innerHTML = voiceOn() ? Icon.sound : Icon.mute
  els.voice.classList.toggle('on', voiceOn())
}
if (!speechSupported()) els.voice.hidden = true
paintVoice()
els.voice.addEventListener('click', () => {
  setVoiceOn(!voiceOn())
  paintVoice()
  sfx('tap')
})

// ─── память ──────────────────────────────────────────────────────────────────

const KEY_TRACK = 'cj.arena.track'
const KEY_WHO = 'cj.arena.who'
const brainKey = (track: string): string => `cj.arena.brain.${track}`

/** Первый мозг: одно правило «всегда — ехать вперёд». Робот сразу едет. */
const FIRST_BRAIN: Brain = { v: 3, rules: [{ when: { id: 'always' }, do: [{ id: 'forward' }] }] }

function loadBrain(challenge: Challenge): Brain {
  try {
    const raw = localStorage.getItem(brainKey(challenge.id))
    if (raw) {
      // Мозги прежних версий переводятся на нынешний словарь сами.
      const parsed = normalizeBrain(JSON.parse(raw))
      if (parsed && validateBrain(parsed, challenge).length === 0) return parsed
    }
  } catch {
    /* сломанная запись — как будто её нет */
  }
  return FIRST_BRAIN
}

function saveBrain(challenge: Challenge, brain: Brain): void {
  try {
    localStorage.setItem(brainKey(challenge.id), JSON.stringify(brain))
  } catch {
    /* приватный режим: мозг доживёт до закрытия вкладки */
  }
}

/** Ключ песочницы для случайных карт: у устройства свой, «Другая карта» меняет. */
function localWho(fresh = false): string {
  try {
    const have = localStorage.getItem(KEY_WHO)
    if (have && !fresh) return have
    const next = `local-${Math.random().toString(36).slice(2, 10)}`
    localStorage.setItem(KEY_WHO, next)
    return next
  } catch {
    return 'local'
  }
}

// ─── состояние ───────────────────────────────────────────────────────────────

const params = new URLSearchParams(location.search)

const first0 = SANDBOX_CHALLENGES[0]
if (!first0) throw new Error('нет заданий песочницы')
const first: Challenge = first0

const leagueId = params.get('league')
const entryParam = params.get('entry')

/** Задание как оно задано: трасса песочницы или документ лиги. */
let base: Challenge =
  challengeById(params.get('track') ?? '') ?? challengeById(localStorage.getItem(KEY_TRACK) ?? '') ?? first
/** Задание глазами этого ребёнка: та же карта, если она одна на всех, своя — если случайная. */
let challenge: Challenge = base

let leagues: LeagueChallenge[] = []
let league: LeagueChallenge | null = null

let skin: Skin = loadSkin()
let name = loadName()

let view: ArenaView | null = null
let player: Player | null = null
let speed: 1 | 2 = 1
/** Разбор последнего заезда — для Бипа. Правка мозга его обнуляет. */
let lastRun: Debrief | null = null
/** Сколько раз подряд ребёнок жал «Поехали», не трогая мозг: Бипу видно, что он буксует. */
let runsSinceEdit = 0

let session: LeagueSession = { kind: 'loading' }

/** Чьё имя определяет случайную карту: попытка в лиге или ключ устройства. */
function who(): string {
  if (league && session.kind === 'ready') return entryId(session.uid, session.child.id)
  return localWho()
}

function resolve(): void {
  challenge = challengeFor(base, who())
}

// ─── мозг ────────────────────────────────────────────────────────────────────

/** Пока Blockly едет, редактор — заглушка: мозг помнит, наружу не отдаёт правок. */
function placeholderEditor(): BrainEditor {
  let brain: Brain = FIRST_BRAIN
  return {
    getBrain: () => brain,
    problems: () => [],
    setBrain(b) {
      brain = b
    },
    highlight() {},
    markUsed() {},
    setBlocks() {},
    hats: () => [],
    locate: () => null,
    destroy() {},
  }
}

const editorOpts: BrainEditorOptions = {
  blocks: challenge.blocks,
  maxRules: challenge.limits.maxRules,
  onChange(brain) {
    saveBrain(base, brain)
    // Мозг поменялся — прошлый заезд про другой мозг.
    player?.pause()
    editor.highlight(null)
    els.debrief.hidden = true
    lastRun = null
    runsSinceEdit = 0
    assistModule?.settle()
    stale()
  },
}

let editor: BrainEditor = placeholderEditor()

async function loadEditor(): Promise<void> {
  try {
    const mod = await import('./arena/blockly-brain')
    const brain = editor.getBrain()
    editor.destroy()
    editor = mod.createBlocklyBrainEditor(els.editor, {
      ...editorOpts,
      blocks: challenge.blocks,
      maxRules: challenge.limits.maxRules,
    })
    editor.setBrain(brain)
  } catch (err) {
    console.warn('блоки не загрузились', err)
    els.editor.innerHTML = '<p class="editor-wait">Блоки не загрузились. Проверь интернет и обнови страницу</p>'
    toast('Блоки не загрузились — обнови страницу')
  }
}

// ─── трассы ──────────────────────────────────────────────────────────────────

/** Значок трассы: прямая — ракета, лес — стена, звёзды — звезда, лабиринт — стена сбоку, линия — волна, миссия — кубик. */
const TRACK_ICON: Readonly<Record<string, string>> = {
  sprint: Icon.rocket,
  forest: blockIcon('wall', 'ahead'),
  stars: Icon.star,
  maze: blockIcon('wall', 'left'),
  'maze-random': blockIcon('free', 'right'),
  'race-random': blockIcon('spike', 'ahead'),
  line: blockIcon('line', 'under'),
  'line-random': blockIcon('line', 'right'),
  'line-hard': blockIcon('wall', 'ahead'),
  mission: Icon.cube,
}

function paintTracks(): void {
  const chips: HTMLElement[] = []
  for (const c of leagues) {
    const chip = document.createElement('button')
    chip.type = 'button'
    chip.className = 'chip track league'
    chip.classList.toggle('on', base.id === c.id)
    chip.innerHTML = `${Icon.trophy}<span>${c.title}</span>`
    chip.title = `Турнир · неделя ${c.week}`
    chip.addEventListener('click', () => {
      sfx('tap')
      speak(`Турнир: ${c.title}`)
      if (base.id !== c.id) enterLeague(c)
    })
    chips.push(chip)
  }
  const sandbox = !league
  const chip = document.createElement('button')
  chip.type = 'button'
  chip.className = 'chip track sandbox'
  chip.classList.toggle('on', sandbox)
  const sandboxTrack = sandbox ? base : (challengeById(localStorage.getItem(KEY_TRACK) ?? '') ?? first)
  chip.innerHTML = `${TRACK_ICON[sandboxTrack.id] ?? Icon.grid}<span>${leagues.length > 0 ? 'Песочница · ' : ''}${sandboxTrack.title}</span>`
  chip.title = 'Песочница: выбрать трассу'
  chip.addEventListener('click', () => {
    sfx('tap')
    pickSandboxTrack()
  })
  chips.push(chip)

  // Автошкола — своя страница, и фишка ведёт туда: занятия с Бипом на
  // маленьких картах. Она всегда на месте, и после выпускного тоже:
  // «забыл, как что» — самый частый вопрос через неделю.
  const school = document.createElement('a')
  school.className = 'chip track school'
  school.href = '/arena-school.html'
  school.innerHTML = `${Icon.school}<span>Автошкола</span>`
  school.title = 'Автошкола: Бип научит собирать мозг'
  school.addEventListener('click', () => sfx('tap'))
  chips.push(school)
  els.tracks.replaceChildren(...chips)

  // «Другая карта» — только в песочнице на случайной трассе: в лиге карта
  // ребёнка одна на всю неделю, как и у всех.
  els.reroll.hidden = !(sandbox && base.mapMode === 'random')
}

function pickSandboxTrack(): void {
  openSheet({
    title: 'Песочница',
    speech: 'Выбери трассу для тренировки',
    build(body, close) {
      const grid = document.createElement('div')
      grid.className = 'sheet-tiles'
      for (const c of SANDBOX_CHALLENGES) {
        const btn = document.createElement('button')
        btn.type = 'button'
        btn.className = 'chip track big'
        btn.classList.toggle('on', !league && c.id === base.id)
        btn.innerHTML = `${TRACK_ICON[c.id] ?? Icon.grid}<span>${c.title}</span>`
        btn.addEventListener('click', () => {
          sfx('ok')
          close()
          if (league || c.id !== base.id) {
            switchTrack(c)
            if (c.discipline !== 'race') sayGoal(c)
            else speak(c.title)
          } else speak(c.title)
        })
        grid.append(btn)
      }
      body.append(grid)
    },
  })
}

/** Общее для смены задания: сцена, мозг, боты — всё про карту. */
function applyChallenge(c: Challenge): void {
  base = c
  resolve()
  player?.destroy()
  player = null
  els.debrief.hidden = true
  lastRun = null
  runsSinceEdit = 0

  editor.setBlocks(challenge.blocks, challenge.limits.maxRules)
  editor.setBrain(loadBrain(base))
  paintTracks()
  rebuildView()
  stale()
}

function switchTrack(c: Challenge): void {
  localStorage.setItem(KEY_TRACK, c.id)
  history.replaceState(null, '', `?${new URLSearchParams({ track: c.id })}`)
  league = null
  applyChallenge(c)
  watchMine()
}

function enterLeague(c: LeagueChallenge): void {
  history.replaceState(null, '', `?${new URLSearchParams({ league: c.id })}`)
  league = c
  applyChallenge(c)
  watchMine()
}

/** Карта поменялась (другое имя или другой ключ), задание то же: пересобрать сцену. */
function remap(): void {
  const before = challenge.map.join('\n')
  resolve()
  if (challenge.map.join('\n') === before) return
  player?.destroy()
  player = null
  els.debrief.hidden = true
  lastRun = null
  rebuildView()
  stale()
}

els.reroll.addEventListener('click', () => {
  sfx('tap')
  localWho(true)
  remap()
  speak('Вот другая карта. Мозг тот же — доедет ли он?')
})

// ─── сцена ───────────────────────────────────────────────────────────────────

/** На сцене один робот — свой. Соперники живут в лиге, а не на трассе. */
function viewRobots(): ViewRobot[] {
  return [{ skin, ghost: false }]
}

function rebuildView(): void {
  view?.destroy()
  view = createArenaView(els.stage, challenge.map, viewRobots())
}

// ─── счёт ────────────────────────────────────────────────────────────────────

function paintName(): void {
  els.scoreName.textContent = name
  els.scoreDot.style.background = skin.body
}

const discipline = () => disciplineById(challenge.discipline) ?? race

/** Третья клетка табло — главная мера игры: звёзды, съезды, удары, задания. Картинка и подпись — по игре. */
function paintScore(tick: number, stat: Stat, points: string): void {
  els.scoreTime.querySelector('b')!.textContent = seconds(tick)
  els.scoreStars.innerHTML = `${statIcon(stat.kind)}<b></b>`
  els.scoreStars.querySelector('b')!.textContent = statValue(stat)
  els.scoreStars.title = stat.label
  els.scoreStars.className = `score-cell ${stat.kind}`
  els.scorePoints.querySelector('b')!.textContent = points
}

/** Заезда нет или он устарел: робот на старте, нули на табло. */
function stale(): void {
  player?.seek(0)
  paintScore(0, statOf(challenge, null), '—')
  paintPlay()
}

function paintPlay(): void {
  const on = player?.playing ?? false
  els.play.innerHTML = on ? Icon.pause : Icon.play
  els.play.title = on ? 'Пауза' : 'Смотреть'
  els.play.setAttribute('aria-label', els.play.title)
  els.speed.textContent = `×${speed}`
  els.speed.classList.toggle('on', speed === 2)
}

// ─── заезд ───────────────────────────────────────────────────────────────────

/** Мозг годится для заезда или отправки; иначе объясняет, чего не хватает. */
function readyBrain(): Brain | null {
  const brain = editor.getBrain()
  if (brain.rules.length === 0) {
    sfx('nope')
    const problem = editor.problems()[0]
    const msg = problem ?? 'Мозг пустой. Вытащи из палитры шапку «всегда» с «ехать вперёд» — и робот поедет'
    speak(msg)
    toast(msg)
    return null
  }
  const firstError = validateBrain(brain, challenge)[0]
  if (firstError) {
    sfx('nope')
    speak(firstError)
    toast(firstError)
    return null
  }
  return brain
}

function run(): void {
  const brain = readyBrain()
  if (!brain) return
  // Спрятанная сцена на время заезда возвращается: смотреть — то, ради чего страница.
  layout.show()
  if (!view) rebuildView()

  const brains: Brain[] = [brain]
  let t: Trace
  try {
    t = simulate(challenge, brains)
  } catch (err) {
    sfx('nope')
    const msg = err instanceof Error ? err.message : 'Заезд не посчитался'
    speak(msg)
    toast(msg)
    return
  }

  player?.destroy()
  els.debrief.hidden = true
  editor.markUsed(null)
  runsSinceEdit++
  assistModule?.settle()

  const v = view!
  player = createPlayer({
    trace: t,
    view: v,
    brains,
    onTick(tick, rule) {
      editor.highlight(rule >= 0 ? rule : null)
      const frame = t.frames[tick]
      const stat = frame ? statOfFrame(discipline(), frame, 0, challenge.map) : statOf(challenge, null)
      paintScore(tick, stat, els.scorePoints.querySelector('b')!.textContent ?? '—')
    },
    onEnd() {
      const d = debrief({ brain, trace: t, robot: 0, challenge })
      lastRun = d
      editor.highlight(null)
      editor.markUsed(d.used)
      paintScore(d.ticks, d.stat, String(d.score))
      paintPlay()
      showDebrief(els.debrief, d, {
        onAddRule(rule: Rule) {
          const cur = editor.getBrain()
          if (cur.rules.length >= challenge.limits.maxRules) {
            sfx('nope')
            const msg = 'Мест для правил больше нет — убери одно'
            speak(msg)
            toast(msg)
            return
          }
          // Подсказанное правило встаёт первым: правила про шипы и стены
          // работают только выше «всегда — вперёд».
          editor.setBrain({ v: 3, rules: [rule, ...cur.rules] })
          saveBrain(base, editor.getBrain())
          els.debrief.hidden = true
          lastRun = null
          runsSinceEdit = 0
          assistModule?.settle()
          stale()
          speak('Правило добавлено первым. Жми «Поехали» и смотри, что изменилось')
        },
        onReplay() {
          els.debrief.hidden = true
          player?.seek(0)
          player?.play()
          paintPlay()
        },
        onEdit() {
          els.debrief.hidden = true
          speak('Поправь правила и снова жми «Поехали»')
        },
        onAsk: assist
          ? () => {
              els.debrief.hidden = true
              assist?.open()
            }
          : undefined,
      })
    },
  })
  player.setSpeed(speed)
  sfx('unlock')
  speak('Поехали!')
  player.play()
  paintPlay()
}

els.go.addEventListener('click', run)

// ─── пульт показа ────────────────────────────────────────────────────────────

function needRun(): boolean {
  if (player) return false
  sfx('nope')
  const msg = 'Сначала нажми «Поехали»'
  speak(msg)
  toast(msg)
  return true
}

els.play.addEventListener('click', () => {
  if (needRun()) return
  sfx('tap')
  player!.toggle()
  paintPlay()
})
els.rewind.addEventListener('click', () => {
  if (needRun()) return
  sfx('tap')
  player!.pause()
  player!.seek(0)
  els.debrief.hidden = true
  paintPlay()
})
els.speed.addEventListener('click', () => {
  sfx('tap')
  speed = speed === 1 ? 2 : 1
  player?.setSpeed(speed)
  speak(speed === 2 ? 'Вдвое быстрее' : 'Обычная скорость')
  paintPlay()
})

// ─── мой робот ───────────────────────────────────────────────────────────────

els.scoreNameBtn.addEventListener('click', () => {
  sfx('tap')
  openSkinPicker({
    skin,
    name,
    onChange(s, n) {
      skin = s
      name = n
      paintName()
      view?.setSkin(0, s)
    },
  })
})

// ─── поделиться ──────────────────────────────────────────────────────────────

function shareLink(): string {
  const q = new URLSearchParams()
  if (league && base.id === league.id) q.set('league', league.id)
  else q.set('track', base.id)
  q.set('brain', encodeBrain(editor.getBrain()))
  return `${location.origin}${location.pathname}?${q}`
}

els.share.addEventListener('click', async () => {
  sfx('tap')
  const link = shareLink()
  try {
    await navigator.clipboard.writeText(link)
    toast('Ссылка скопирована — отправь её другу')
    speak('Ссылка скопирована. Отправь её другу, и он увидит твой мозг')
  } catch {
    openSheet({
      title: 'Ссылка на мой мозг',
      speech: 'Скопируй ссылку и отправь другу',
      build(body) {
        const input = document.createElement('input')
        input.className = 'share-link selectable'
        input.readOnly = true
        input.value = link
        input.addEventListener('focus', () => input.select())
        body.append(input)
      },
    })
  }
})

// ─── Бип ─────────────────────────────────────────────────────────────────────

/** Лига глазами Бипа: турнир, приём, что с попыткой. Без имени ребёнка. */
function leagueInfo(): LeagueInfo | null {
  const c = league
  if (!c || base.id !== c.id) return null
  const now = Date.now()
  const rank = mine && mine.status === 'done'
    ? (c.status === 'done' ? mine.rank : rankEntries(entries).find((e) => e.id === mine?.id)?.rank ?? null)
    : null
  return {
    title: c.title,
    week: c.week,
    state: leagueState(c, now),
    open: isOpen(c, now),
    signedIn: session.kind === 'ready',
    mine: mine
      ? { status: mine.status, score: mine.score ?? null, rank: rank ?? null, attempt: mine.attempt, error: mine.error ?? null }
      : null,
  }
}

let assist: AssistHandle | null = null
let assistModule: ArenaAssistModule | null = null

/**
 * Помощник грузится отдельно и после блоков: страница без него работает
 * целиком, а он — только надстройка над тем, что уже на экране.
 */
async function loadAssist(): Promise<void> {
  try {
    const [{ mountAssist }, { createArenaModule }] = await Promise.all([
      import('./assist'),
      import('./assist/modules/arena'),
    ])
    assistModule = createArenaModule({
      challenge: () => challenge,
      brain: () => editor.getBrain(),
      setBrain(b) {
        editor.setBrain(b)
        saveBrain(base, b)
        els.debrief.hidden = true
        lastRun = null
        runsSinceEdit = 0
        stale()
      },
      watched: () => lastRun !== null,
      problems: () => [...editor.problems(), ...validateBrain(editor.getBrain(), challenge)],
      highlight: (rule) => editor.highlight(rule),
      locate: (spot) => editor.locate(spot),
      button: (name) => (name === 'go' ? els.go : name === 'send' ? (els.send.hidden ? null : els.send) : els.tracks),
      runsSinceEdit: () => runsSinceEdit,
      league: leagueInfo,
      leagueId: league?.id ?? null,
    })
    assist = mountAssist(assistModule, {
      host: els.arena,
      greeting: 'Робот не доехал? Спроси меня — подскажу, куда смотреть.',
    })
  } catch (err) {
    console.warn('Бип не загрузился', err)
  }
}

// ─── лига ────────────────────────────────────────────────────────────────────

let mine: Entry | null = null
let entries: Entry[] = []
let sending = false
let sentAt = 0
let stopEntry: (() => void) | null = null
let stopEntries: (() => void) | null = null
let entryShown = false
let leagueApi: typeof import('./backend/arena') | null = null

function spanText(ms: number): string {
  const m = Math.max(0, Math.round(ms / 60_000))
  if (m < 1) return 'меньше минуты'
  if (m < 60) return `${m} мин`
  const h = Math.floor(m / 60)
  if (h < 24) return `${h} ч ${m % 60} мин`
  const d = Math.floor(h / 24)
  return `${d} д ${h % 24} ч`
}

function leagueState(c: LeagueChallenge, now: number): string {
  switch (c.status) {
    case 'open':
      if (c.closesAt === null) return 'Приём открыт'
      return now < c.closesAt ? `Приём открыт · осталось ${spanText(c.closesAt - now)}` : 'Приём закрыт, судья считает итоги'
    case 'scheduled':
      return c.opensAt !== null && c.opensAt > now ? `Откроется через ${spanText(c.opensAt - now)}` : 'Откроется скоро'
    case 'closed':
    case 'judging':
      return 'Приём закрыт, судья считает итоги'
    case 'done':
      return 'Итоги готовы — смотри в лиге'
    case 'draft':
      return 'Черновик: видит только организатор'
  }
}

function paintLeagueBar(): void {
  const c = league
  if (!c || base.id !== c.id) {
    els.leagueBar.hidden = true
    els.send.hidden = true
    return
  }
  const now = Date.now()
  const open = isOpen(c, now)
  els.send.hidden = false
  els.leagueBar.hidden = false
  els.leagueBar.className = ''
  els.leagueBar.classList.toggle('closed', !open)

  const random = c.mapMode === 'random' ? '<div class="lb-state">Карта у каждого своя — мозг должен смотреть по сторонам</div>' : ''
  const head = `<div class="lb-head">${Icon.trophy}<span class="lb-title">Неделя ${c.week} · ${c.title}</span></div>` +
    `<div class="lb-state">${leagueState(c, now)}</div>${random}`

  let mineHtml = ''
  if (session.kind === 'ready' && mine) {
    // Ссылка — кнопкой, а не словом в строке: ничего нажимаемого меньше 56px.
    const link = `<a class="btn lb-link" href="/league.html"><span>В лигу</span>${Icon.next}</a>`
    const waited = now - (mine.submittedAt ?? (sentAt || now))
    switch (mine.status) {
      case 'queued': {
        const pos = queuePosition(entries, mine)
        const hold = waited > LEAGUE.verdictWaitMs
        if (hold) els.leagueBar.classList.add('hold')
        mineHtml = `<div class="lb-mine"><i class="spin"></i><span>${hold ? 'Судья задерживается — результат появится сам' : `В очереди к судье${pos > 0 ? `: ${pos}-й` : ''}`}</span>${link}</div>`
        break
      }
      case 'judging': {
        const hold = judgeStuck(mine, now) || waited > LEAGUE.verdictWaitMs
        if (hold) els.leagueBar.classList.add('hold')
        mineHtml = `<div class="lb-mine"><i class="spin"></i><span>${hold ? 'Судья задерживается — результат появится сам' : 'Судья смотрит твой заезд'}</span>${link}</div>`
        break
      }
      case 'done': {
        els.leagueBar.classList.add('judged')
        const rank = c.status === 'done' ? mine.rank : rankEntries(entries).find((e) => e.id === mine?.id)?.rank ?? null
        mineHtml = `<div class="lb-mine">${Icon.spark}<b>${mine.score ?? 0}</b><span>очков${rank ? ` · место ${rank}` : ''} · попытка ${mine.attempt}</span>${link}</div>`
        break
      }
      case 'failed':
        els.leagueBar.classList.add('hold')
        mineHtml = `<div class="lb-mine">${Icon.warn}<span>${mine.error ?? 'Судья не смог посчитать'} — поправь и отправь снова</span>${link}</div>`
        break
    }
  } else if (session.kind === 'ready') {
    mineHtml = `<div class="lb-mine">${Icon.send}<span>${open ? 'Собери мозг и жми «Отправить»' : 'Ты не отправлял на этой неделе'}</span></div>`
  } else if (session.kind === 'signed-out') {
    mineHtml = `<div class="lb-mine">${Icon.lock}<span>В лигу заезд уходит после входа</span><a class="btn lb-link" href="/account.html"><span>Войти</span>${Icon.next}</a></div>`
  }
  els.leagueBar.innerHTML = head + mineHtml
}

/** Ребёнок из ссылки: чужой мозг открывается только после итогов или если он свой. */
async function maybeShowEntry(): Promise<void> {
  if (entryShown || !league || !entryParam || !leagueApi) return
  if (session.kind === 'loading') return
  entryShown = true
  const e = await leagueApi.fetchEntry(league.id, entryParam).catch(() => null)
  if (!e) {
    toast('Такого заезда нет')
    return
  }
  const own = session.kind === 'ready' && e.uid === session.uid
  if (!own && league.status !== 'done') {
    toast('Мозги откроются, когда судья подведёт итоги')
    return
  }
  if (validateBrain(e.brain, league).length > 0) return
  editor.setBrain(e.brain)
  stale()
  speak(`Это мозг робота ${e.name}. Можно посмотреть и поправить`)
  toast(`Мозг робота ${e.name}`)
}

function watchMine(): void {
  stopEntry?.()
  stopEntries?.()
  stopEntry = null
  stopEntries = null
  mine = null
  entries = []
  if (!league || !leagueApi || session.kind !== 'ready') {
    paintLeagueBar()
    return
  }
  const api = leagueApi
  const cid = league.id
  const eid = entryId(session.uid, session.child.id)
  stopEntry = api.watchEntry(cid, eid, (e) => {
    const was = mine?.status
    mine = e
    if (e && was !== 'done' && e.status === 'done' && (was !== undefined || sentAt > 0)) {
      sfx('win')
      const rank = rankEntries(entries).find((x) => x.id === e.id)?.rank
      const said = `Судья посчитал: ${e.score ?? 0} очков${rank ? `, место ${rank}` : ''}`
      speak(said)
      toast(said)
    }
    if (e && was !== 'failed' && e.status === 'failed' && (was !== undefined || sentAt > 0)) {
      sfx('nope')
      speak(e.error ?? 'Судья не смог посчитать этот мозг')
    }
    paintLeagueBar()
  })
  stopEntries = api.watchEntries(cid, (list) => {
    entries = list
    paintLeagueBar()
  })
}

async function startLeague(wanted: string | null): Promise<void> {
  try {
    leagueApi = await import('./backend/arena')
  } catch (err) {
    console.warn('лига недоступна', err)
    if (wanted) toast('Лига не загрузилась — пока песочница')
    return
  }
  const api = leagueApi
  api.watchLeagueSession((s) => {
    const wasReady = session.kind === 'ready' ? `${session.uid}/${session.child.id}` : ''
    session = s
    const nowReady = s.kind === 'ready' ? `${s.uid}/${s.child.id}` : ''
    if (wasReady !== nowReady) {
      watchMine()
      // Вошёл другой ребёнок — на случайной карте у него своя.
      if (league) remap()
    } else {
      paintLeagueBar()
    }
    void maybeShowEntry()
  })
  let seen = false
  api.watchChallenges((list) => {
    const now = Date.now()
    leagues = list.filter((c) => isOpen(c, now) || c.id === wanted || c.id === league?.id)
    const firstSnapshot = !seen
    seen = true
    if (firstSnapshot && wanted) {
      const c = leagues.find((x) => x.id === wanted)
      if (c) enterLeague(c)
      else toast(list.length === 0 && session.kind === 'signed-out' ? 'Лигу видно после входа' : 'Такого турнира нет — открыл песочницу')
    } else if (league) {
      const c = leagues.find((x) => x.id === league?.id)
      if (!c) {
        switchTrack(first)
        toast('Турнир закрыт организатором — открыл песочницу')
      } else if (c !== league) {
        // Организатор поправил задание на ходу: блоки и лимит обновляем,
        // мозг остаётся, если он всё ещё по правилам.
        league = c
        base = c
        resolve()
        const brain = editor.getBrain()
        editor.setBlocks(challenge.blocks, challenge.limits.maxRules)
        if (validateBrain(brain, challenge).length > 0) editor.setBrain(loadBrain(base))
      }
    }
    paintTracks()
    paintLeagueBar()
    void maybeShowEntry()
  })
  setInterval(paintLeagueBar, 15_000)
}

els.send.addEventListener('click', async () => {
  const c = league
  if (!c || base.id !== c.id) return
  sfx('tap')
  if (!isOpen(c, Date.now())) {
    sfx('nope')
    const msg = c.status === 'done' ? 'Неделя закончилась — итоги в лиге' : 'Приём закрыт — судья считает итоги'
    speak(msg)
    toast(msg)
    return
  }
  if (session.kind === 'loading') {
    toast('Секунду, проверяю вход')
    return
  }
  if (session.kind !== 'ready') {
    sfx('nope')
    /*
     * Заезд уходит в лигу от имени ребёнка, а имени пока нет: либо не вошли,
     * либо профиль не выбран. Это про аккаунт, а не про то, что ребёнку нужен
     * человек, — поэтому и говорится про вход, а не про взрослого. Арена при
     * этом никуда не делась: гонять и переделывать мозг можно дальше, просто
     * без таблицы.
     */
    const msg = session.kind === 'signed-out'
      ? 'В лигу заезд уходит после входа. А гонять на арене можно и так'
      : 'Осталось выбрать, кто играет, — и отправим'
    speak(msg)
    openSheet({
      title: 'Пока без лиги',
      speech: msg,
      build(body) {
        const p = document.createElement('p')
        p.className = 'lead'
        p.textContent = msg
        const a = document.createElement('a')
        a.className = 'btn primary huge'
        a.href = '/account.html'
        a.innerHTML = `${Icon.lock}<span>${session.kind === 'signed-out' ? 'Вход' : 'Выбрать профиль'}</span>`
        body.append(p, a)
      },
    })
    return
  }
  if (mine && (mine.status === 'queued' || mine.status === 'judging')) {
    sfx('nope')
    const msg = 'Судья ещё смотрит прошлую попытку — подожди немного'
    speak(msg)
    toast(msg)
    return
  }
  const brain = readyBrain()
  if (!brain || sending || !leagueApi) return
  sending = true
  els.send.classList.add('busy')
  try {
    const d = debrief({ brain, trace: simulate(challenge, [brain]), robot: 0, challenge })
    speak(`По моим подсчётам ${d.score} очков. Отправляю судье`)
    const attempt = await leagueApi.submitEntry(c.id, { uid: session.uid, childId: session.child.id }, { name, skin, brain })
    sentAt = Date.now()
    sfx('unlock')
    toast(attempt === 1 ? 'Отправлено! Судья посмотрит' : `Отправлено снова, попытка ${attempt}`)
  } catch (err) {
    sfx('nope')
    const msg = (err as SubmitError).message || 'Не получилось отправить'
    speak(msg)
    toast(msg)
  } finally {
    sending = false
    els.send.classList.remove('busy')
    paintLeagueBar()
  }
})

// ─── подсказка Бипа ──────────────────────────────────────────────────────────

const TOUR: readonly CoachStep[] = [
  { target: '#editor', text: 'Это мозг робота. Шапка «когда» и под ней что делать. Верхнее правило — главнее', mood: 'think' },
  { target: '#go', text: 'Собрал? Жми «Поехали» — робот поедет сам, по твоим правилам', mood: 'happy' },
  { target: '#stage', text: 'А здесь заезд. Над роботом видно, какое правило им рулит прямо сейчас', mood: 'cheer' },
]

/** Чем эта игра отличается: одна фраза при смене трассы, чтобы ребёнок знал, что делать. */
function sayGoal(c: Challenge): void {
  const d = disciplineById(c.discipline)
  if (!d || d.id === 'race') return
  speak(`${d.title}: ${d.goal}`)
}

const SEND_STEP: CoachStep = { target: '#send', text: 'Доволен заездом? «Отправить» — и судья лиги посчитает очки', mood: 'happy' }
const SCHOOL_STEP: CoachStep = {
  target: '#tracks .chip.school',
  text: 'Забыл, как тут что устроено? Автошкола Бипа покажет всё заново, шаг за шагом',
  mood: 'happy',
}
/** Только на широком экране: на телефоне границы нет, а сцена всегда сверху. */
const SPLIT_STEP: CoachStep = {
  target: '#split',
  text: 'Тесно блокам? Потяни эту границу. А кнопка в углу сцены прячет её в окошко',
  mood: 'think',
}
const tour = (): readonly CoachStep[] => {
  const steps = layout.wide() && layout.mode === 'dock' ? [...TOUR, SPLIT_STEP] : [...TOUR]
  return [...(els.send.hidden ? steps : [...steps, SEND_STEP]), SCHOOL_STEP]
}

els.help.addEventListener('click', () => {
  sfx('tap')
  void coach(tour())
})

/**
 * Первый раз на арене: не тур по кнопкам, а выбор — пойти в автошколу, где
 * Бип проведёт за руку по шести занятиям, или разобраться самому и получить
 * тот же тур. Кто автошколу уже прошёл, того не спрашиваем: арена целиком
 * там уже была. Лист закрыт мимо кнопок — значит «я сам».
 */
function welcome(): void {
  if (coachSeen('arena')) return
  markCoachSeen('arena')
  if (schoolFinished()) return
  let chosen = false
  openSheet({
    title: 'Первый раз на арене?',
    speech: 'Первый раз на арене? Бип научит собирать мозг за пять минут',
    build(body, close) {
      body.innerHTML = `
        <div class="welcome">
          <div class="welcome-art">${bipArt('wave')}</div>
          <p class="lead">Бип покажет, как собрать мозг, запустить заезд и прочитать разбор. Шесть коротких занятий — и ты готов к гонкам</p>
        </div>`
      const go = document.createElement('a')
      go.className = 'btn primary huge'
      go.href = '/arena-school.html'
      go.innerHTML = `${Icon.school}<span>Учиться с Бипом</span>`
      go.addEventListener('click', () => {
        chosen = true
        sfx('ok')
      })
      const self = document.createElement('button')
      self.type = 'button'
      self.className = 'btn huge'
      self.innerHTML = `${Icon.play}<span>Я сам разберусь</span>`
      self.addEventListener('click', () => {
        sfx('tap')
        close()
      })
      body.append(go, self)
    },
    onClose() {
      if (!chosen) void coach(tour())
    },
  })
}

// ─── старт ───────────────────────────────────────────────────────────────────

/** Мозг из ссылки важнее сохранённого: друг прислал именно его. */
function startBrain(): Brain {
  const shared = params.get('brain')
  if (shared) {
    const b = decodeBrain(shared)
    if (b && validateBrain(b, challenge).length === 0) return b
    toast('Ссылка сломана — открыл твой мозг')
  }
  return loadBrain(base)
}

localStorage.setItem(KEY_TRACK, base.id)
resolve()
editor.setBrain(startBrain())
paintTracks()
paintName()
rebuildView()
stale()
paintLeagueBar()

void loadEditor().then(loadAssist)
void startLeague(leagueId)

welcome()
