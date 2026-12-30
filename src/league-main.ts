import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/arena.css'
import './ui/league.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { bipArt, mascot, MASCOT_CSS, type BipArt } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'

import {
  entryId, isOpen, judgeStuck, LEAGUE, queuePosition, rankEntries,
  type Entry, type LeagueChallenge,
} from '../shared/arena/index'
import { watchChallenges, watchEntries, watchLeagueSession, type LeagueSession } from './backend/arena'
import { seconds } from './arena/format'
import { statIcon, statOf, statValue } from './arena/stat'
import { closeSheet } from './arena/sheet'
import { toast } from './arena/toast'
import { startAir, type Air, type AirRow } from './league/air'
import { openReplay } from './league/replay'
import { ago, left, placeShort, placeWord, points } from './league/time'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Лига: лобби ребёнка. Задание недели, очередь судьи, таблица, повторы, эфир.
 *
 * Мозг здесь не собирают — за этим уходят на арену (`arena.html?league=…`),
 * и зелёная кнопка страницы почти всегда ведёт именно туда. Лобби отвечает на
 * четыре вопроса, и в этом порядке они и стоят сверху вниз: что за неделя, я
 * как, очередь идёт, кто впереди.
 *
 * Три решения, из которых выведено остальное.
 *
 * **Очередь видна.** Судья живёт в облаке и считает записи по одной, поэтому
 * между «отправил» и «есть результат» проходят десятки секунд, а в понедельник
 * вечером и минуты. Спрятать это ожидание за крутилкой — значит превратить
 * его в поломку: ребёнок жмёт «обновить», потом уходит. Показанная очередь
 * («перед тобой четверо», и список едет) делает то же ожидание событием, за
 * которым интересно следить, и снимает главный вопрос «оно вообще работает».
 *
 * **Повторы считаются на месте.** В базе лежит не запись заезда, а мозг —
 * двести байт. Ядро (`shared/arena`) детерминированное: тот же мозг на той же
 * карте даёт тот же самый заезд у судьи в облаке и здесь на планшете.
 * Поэтому чужой заезд не скачивается, а пересчитывается за миллисекунды —
 * и таблица на пятьдесят строк не тянет за собой пятьдесят видеофайлов.
 *
 * **Часы устройства сильнее статуса.** Приём закрывает облачная функция, и
 * между «время вышло» и «в документе написано closed» проходит до пяти минут.
 * Табличка, которая всё это время зовёт собирать мозг, врёт ребёнку: он
 * пойдёт на арену и упрётся в отказ базы. Поэтому строка состояния и зелёная
 * кнопка смотрят на `closesAt` и на местные часы, а не только на `status`, —
 * рассинхронизация часов на минуту-другую тут безопаснее, чем обещание,
 * которого мы не сдержим.
 *
 * Всё живое: подписки Firestore, а не запросы по кнопке. Часы отдельно —
 * один интервал в пятнадцать секунд перерисовывает только то, что зависит от
 * времени (обратный отсчёт, «отправлено сорок секунд назад», задержка судьи).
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
  toArena: $<HTMLAnchorElement>('to-arena'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),

  main: $('league'),
  gate: $('gate'),
  lobby: $('lobby'),
  weeks: $('weeks'),
  challenge: $('challenge'),
  mine: $('mine'),
  queue: $('queue'),
  table: $('table'),
  air: $('air'),
}

// ─── шапка ───────────────────────────────────────────────────────────────────

els.logo.innerHTML = LOGO
els.toArena.innerHTML = Icon.prev
els.help.innerHTML = Icon.help
els.themeSlot.append(themeButton())
// Лига живёт внутри места «Арена»: в рейле горит арена, «назад» слева ведёт туда же.
mountNav('arena')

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

// ─── состояние ───────────────────────────────────────────────────────────────

let session: LeagueSession = { kind: 'loading' }
let challenges: LeagueChallenge[] = []
let entries: Entry[] = []
/** Неделя, выбранная пальцем. Пусто — берём ту, которая сейчас важнее всего. */
let picked: string | null = null
let current: LeagueChallenge | null = null
let air: Air | null = null

/** Подписки. Заданий — одна на вход, попыток — одна на неделю. */
let stopSession: (() => void) | null = null
let stopChallenges: (() => void) | null = null
let stopEntries: (() => void) | null = null
let subFor: string | null = null
let entriesFor: string | null = null
/** Счётчик поколений: снимок, приехавший после смены недели, выбрасывается. */
let generation = 0

let clock = 0
/** Что перерисовать по часам. Собирается заново при каждой отрисовке. */
let ticks: (() => void)[] = []

let toldOffline = false
let toured = false
let gateSaid: string | null = null
let saidWeek: string | null = null
let saidKey: string | null = null

const arenaLink = (id: string): string => `/arena.html?league=${encodeURIComponent(id)}`

// ─── мелкие сборщики разметки ────────────────────────────────────────────────

function el<T extends HTMLElement>(tag: string, cls?: string, html?: string): T {
  const node = document.createElement(tag) as T
  if (cls) node.className = cls
  if (html !== undefined) node.innerHTML = html
  return node
}

function linkButton(href: string, icon: string, text: string, cls = 'btn'): HTMLAnchorElement {
  const a = el<HTMLAnchorElement>('a', cls, `${icon}<span></span>`)
  a.href = href
  a.querySelector('span')!.textContent = text
  return a
}

/** Кружок цвета робота: тем же цветом он едет в повторе. */
function dot(color: string): HTMLElement {
  const i = el('i', 'bot-dot')
  i.style.background = color
  i.style.opacity = '1'
  return i
}

/** Тёплая табличка: не ошибка, а «подожди». Такая же, как подсказка на арене. */
function note(text: string): HTMLElement {
  const box = el('div', 'lg-note', Icon.warn)
  const p = el('p')
  p.textContent = text
  box.append(p)
  return box
}

// ─── заглушки ────────────────────────────────────────────────────────────────

/** Заглушка — большой момент: Бип здесь крупный, пластилиновый, а не векторный. */
function showGate(key: string, art: BipArt, title: string, lead: string, actions: HTMLElement[]): void {
  els.lobby.hidden = true
  els.air.hidden = true
  els.gate.hidden = false

  const face = el('div', 'lg-face big', bipArt(art))
  const head = el('h2')
  head.textContent = title
  const p = el('p', 'lg-lead')
  p.textContent = lead
  const tools = el('div', 'lg-gate-actions')
  tools.append(...actions)
  els.gate.replaceChildren(face, head, p, tools)

  if (gateSaid !== key) {
    gateSaid = key
    speak(`${title}. ${lead}`)
  }
}

// ─── недели ──────────────────────────────────────────────────────────────────

const WEEK_ICON: Readonly<Record<string, string>> = {
  draft: Icon.pen,
  scheduled: Icon.clock,
  open: Icon.send,
  closed: Icon.queue,
  judging: Icon.queue,
  done: Icon.trophy,
}

/**
 * Какая неделя важнее всего прямо сейчас: открытая, потом та, что судится,
 * потом ближайшая будущая, потом последняя завершённая. Порядок ровно такой,
 * потому что таков и порядок дел ребёнка: успеть отправить, дождаться,
 * приготовиться, посмотреть итоги.
 */
function auto(list: readonly LeagueChallenge[], now: number): LeagueChallenge | null {
  const byWeek = (a: LeagueChallenge, b: LeagueChallenge): number => b.week - a.week
  const open = list.filter((c) => c.status === 'open').sort(byWeek)[0]
  if (open) return open
  const counting = list.filter((c) => c.status === 'judging' || c.status === 'closed').sort(byWeek)[0]
  if (counting) return counting
  const soon = list
    .filter((c) => c.status === 'scheduled')
    .sort((a, b) => (a.opensAt ?? Number.MAX_SAFE_INTEGER) - (b.opensAt ?? Number.MAX_SAFE_INTEGER))
  const next = soon.find((c) => (c.opensAt ?? 0) >= now) ?? soon[0]
  if (next) return next
  return list.filter((c) => c.status === 'done').sort(byWeek)[0] ?? list[0] ?? null
}

function pick(now: number): LeagueChallenge | null {
  if (picked) {
    const found = challenges.find((c) => c.id === picked)
    if (found) return found
  }
  return auto(challenges, now)
}

function paintWeeks(c: LeagueChallenge): void {
  // Турниров бывает несколько разом — каждый со своей трассой и очками, —
  // поэтому фишка подписана названием, а не номером недели. Восемь штук —
  // это открытые сейчас плюс пара прошлых; дальше ребёнок не помнит.
  const list = challenges.slice(0, 8)
  els.weeks.hidden = list.length < 2
  els.weeks.replaceChildren(
    ...list.map((week) => {
      const chip = el<HTMLButtonElement>('button', 'chip lg-week')
      chip.type = 'button'
      chip.classList.toggle('on', week.id === c.id)
      chip.innerHTML = `${WEEK_ICON[week.status] ?? Icon.flag}<span></span>`
      chip.querySelector('span')!.textContent = week.title
      chip.title = `Неделя ${week.week}`
      chip.addEventListener('click', () => {
        sfx('tap')
        speak(`Турнир: ${week.title}`)
        if (week.id === c.id) return
        picked = week.id
        render()
      })
      return chip
    }),
  )
}

// ─── карточка недели ─────────────────────────────────────────────────────────

/**
 * Строка состояния. Смотрит и на статус, и на часы: документ закрывает
 * облако с задержкой до пяти минут, а ребёнок видит время сам.
 */
function paintPill(host: HTMLElement, c: LeagueChallenge): void {
  const now = Date.now()
  let tone = 'wait'
  let icon = Icon.clock
  let spin = false
  let text: string

  if (isOpen(c, now)) {
    tone = 'open'
    icon = Icon.send
    text = c.closesAt === null ? 'Приём открыт' : `Приём открыт · осталось ${left(c.closesAt - now)}`
  } else if (c.status === 'open') {
    spin = true
    text = 'Приём закрыт, судья считает итоги'
  } else if (c.status === 'scheduled') {
    text = c.opensAt === null || c.opensAt <= now ? 'Откроется скоро' : `Откроется через ${left(c.opensAt - now)}`
  } else if (c.status === 'closed' || c.status === 'judging') {
    spin = true
    text = 'Судья считает итоги'
  } else if (c.status === 'done') {
    tone = 'done'
    icon = Icon.trophy
    text = 'Итоги готовы'
  } else {
    icon = Icon.pen
    text = 'Задание готовится'
  }

  host.className = `lg-pill ${tone}`
  host.innerHTML = spin ? '<i class="lg-spin"></i>' : icon
  const span = el('span')
  span.textContent = text
  host.append(span)
}

/**
 * Зелёная кнопка на странице ровно одна, и она всегда значит «жми сюда».
 * Пока приём открыт — это дорога на арену за мозгом; когда закрыт — эфир,
 * если он есть, и песочница, если нет. Погашенной она не бывает никогда.
 */
function paintGo(host: HTMLElement, c: LeagueChallenge): void {
  if (isOpen(c, Date.now())) {
    host.replaceChildren(linkButton(arenaLink(c.id), Icon.pen, 'Собрать мозг', 'btn primary huge'))
    return
  }
  if (airRows().length > 0) {
    const go = el<HTMLButtonElement>('button', 'btn primary huge', `${Icon.play}<span>Смотреть эфир</span>`)
    go.type = 'button'
    go.addEventListener('click', () => {
      sfx('unlock')
      openAir()
    })
    host.replaceChildren(go)
    return
  }
  host.replaceChildren(linkButton('/arena.html', Icon.play, 'На арену', 'btn primary huge'))
}

function paintChallenge(c: LeagueChallenge): void {
  const blurb = c.blurb.trim() || c.title

  const head = el('div', 'lg-head')
  const face = el('div', 'lg-face small', mascot('think'))
  const box = el('div', 'lg-title')
  const week = el('span', 'lg-eyebrow')
  week.textContent = `Неделя ${c.week}`
  const title = el('h2')
  title.textContent = c.title
  const lead = el('p', 'lg-lead')
  lead.textContent = blurb
  box.append(week, title, lead)
  const say = el<HTMLButtonElement>('button', 'icon-btn', Icon.speaker)
  say.type = 'button'
  say.title = 'Прочитать вслух'
  say.setAttribute('aria-label', 'Прочитать вслух')
  say.addEventListener('click', () => speak(`${c.title}. ${blurb}`, { force: true }))
  head.append(face, box, say)

  const pill = el('div', 'lg-pill')
  paintPill(pill, c)

  const go = el('div', 'lg-go')
  paintGo(go, c)

  els.challenge.replaceChildren(head, pill, go)
  ticks.push(() => {
    paintPill(pill, c)
    paintGo(go, c)
  })
}

// ─── мой результат ───────────────────────────────────────────────────────────

/** Табло из четырёх клеток: очки, место, время и главная мера игры (звёзды, съезды, задания). */
function stats(c: LeagueChallenge, e: Entry, rank: number): HTMLElement {
  const box = el('div', 'lg-stats')
  const st = statOf(c, e.measures)
  const cell = (icon: string, value: string, label: string, cls = ''): HTMLElement => {
    const node = el('div', `lg-stat ${cls}`, icon)
    const b = el('b')
    b.textContent = value
    const i = el('i')
    i.textContent = label
    node.append(b, i)
    return node
  }
  box.append(
    cell(Icon.spark, String(e.score ?? 0), 'очки', 'big'),
    cell(Icon.trophy, rank > 0 ? placeShort(rank) : '—', 'место'),
    cell(Icon.clock, seconds(e.measures?.ticks ?? 0), 'время'),
    cell(statIcon(st.kind), statValue(st), st.label, st.kind),
  )
  return box
}

function announce(c: LeagueChallenge, mine: Entry | null, rank: number): void {
  const key = mine ? `${mine.status}:${mine.attempt}` : 'none'
  // Первая отрисовка недели молчит: это не новость, это просто открытая страница.
  if (saidWeek !== c.id) {
    saidWeek = c.id
    saidKey = key
    return
  }
  if (saidKey === key) return
  saidKey = key
  if (!mine) return
  if (mine.status === 'done') {
    sfx('win')
    speak(`Судья посчитал: ${points(mine.score ?? 0)}${rank > 0 ? `, ${placeWord(rank)} место` : ''}`)
  } else if (mine.status === 'failed') {
    speak(mine.error ?? 'Судья не смог посчитать этот мозг')
  }
}

function paintMine(c: LeagueChallenge): void {
  const s = session
  if (s.kind !== 'ready') {
    els.mine.hidden = true
    return
  }
  els.mine.hidden = false

  const now = Date.now()
  const open = isOpen(c, now)
  const id = entryId(s.uid, s.child.id)
  const mine = entries.find((e) => e.id === id) ?? null
  const ranked = rankEntries(entries)
  const liveRank = ranked.findIndex((e) => e.id === id) + 1
  // Пока неделя идёт, место живое — оно двигается под ребёнком. Когда итоги
  // подведены, место фиксирует судья, и спорить с ним мы не будем.
  const rank = c.status === 'done' && mine?.rank !== null && mine?.rank !== undefined ? mine.rank : liveRank

  const head = el('h3', 'lg-sub')
  head.textContent = 'Мой результат'
  const parts: HTMLElement[] = [head]

  if (!mine) {
    const face = el('div', 'lg-face small', mascot(open ? 'idle' : 'think'))
    const line = el('div', 'lg-line')
    const p = el('p', 'lg-lead')
    p.textContent = open
      ? 'Ты ещё не отправлял мозг на этой неделе'
      : 'На этой неделе ты мозг не отправлял'
    line.append(face, p)
    parts.push(line)
    if (open) parts.push(linkButton(arenaLink(c.id), Icon.pen, 'Собрать и отправить'))
  } else if (mine.status === 'queued' || mine.status === 'judging') {
    const line = el('div', 'lg-line')
    line.append(el('i', 'lg-spin big'))
    const p = el('p', 'lg-lead strong')
    const pos = queuePosition(entries, mine)
    p.textContent = mine.status === 'judging'
      ? 'Судья смотрит твой заезд'
      : `В очереди к судье: ${pos}-й`
    line.append(p)
    const since = el('p', 'lg-muted')
    const paintSince = (): void => {
      since.textContent = mine.submittedAt === null ? '' : `отправлено ${ago(Date.now() - mine.submittedAt)}`
    }
    paintSince()
    ticks.push(paintSince)
    parts.push(line, since)

    // Судья задерживается — это не ошибка и не повод жать кнопки: результат
    // приедет сюда сам, подпиской. Говорим об этом спокойно и без кнопки.
    const late = judgeStuck(mine, now)
      || (mine.status === 'queued' && mine.submittedAt !== null && now - mine.submittedAt > LEAGUE.verdictWaitMs)
    if (late) parts.push(note('Судья задерживается. Результат появится здесь сам — можно подождать или вернуться позже'))
  } else if (mine.status === 'failed') {
    const line = el('div', 'lg-line')
    line.append(el('div', 'lg-face small', mascot('oops')))
    const p = el('p', 'lg-lead strong')
    p.textContent = mine.error ?? 'Судья не смог посчитать этот мозг'
    line.append(p)
    parts.push(line, linkButton(arenaLink(c.id), Icon.send, 'Отправить снова'))
  } else {
    parts.push(stats(c, mine, rank))
    const finished = (mine.measures?.finished ?? 0) === 1
    const flag = el('div', `lg-flag ${finished ? 'yes' : 'no'}`, finished ? Icon.flag : Icon.warn)
    const flagText = el('span')
    flagText.textContent = finished ? 'Доехал до финиша' : 'До финиша не доехал'
    flag.append(flagText)
    parts.push(flag)

    const tools = el('div', 'lg-tools')
    const watch = el<HTMLButtonElement>('button', 'btn', `${Icon.eye}<span>Смотреть</span>`)
    watch.type = 'button'
    watch.addEventListener('click', () => {
      sfx('tap')
      openReplay(c, { name: mine.name, skin: mine.skin, brain: mine.brain, score: mine.score, who: mine.id })
    })
    tools.append(watch)
    if (open) tools.append(linkButton(arenaLink(c.id), Icon.pen, 'Улучшить'))
    parts.push(tools)
  }

  els.mine.replaceChildren(...parts)
  announce(c, mine, rank)
}

// ─── очередь судьи ───────────────────────────────────────────────────────────

function paintQueue(): void {
  const waiting = entries.filter((e) => e.status === 'queued')
  const looking = entries.filter((e) => e.status === 'judging')
  const done = entries.filter((e) => e.status === 'done').length
  const failed = entries.filter((e) => e.status === 'failed').length

  const head = el('h3', 'lg-sub')
  head.textContent = 'Судья'

  const row = el('div', 'lg-stats')
  const cell = (icon: string, value: number, label: string, cls = ''): HTMLElement => {
    const node = el('div', `lg-stat ${cls}`, icon)
    const b = el('b')
    b.textContent = String(value)
    const i = el('i')
    i.textContent = label
    node.append(b, i)
    return node
  }
  row.append(
    cell(Icon.queue, waiting.length, 'ждут'),
    cell(Icon.eye, looking.length, 'смотрит'),
    cell(Icon.check, done, 'засчитано', 'good'),
    cell(Icon.warn, failed, 'не вышло', 'bad'),
  )

  const parts: HTMLElement[] = [head, row]

  // Очередь именно списком, а не числом: движущийся список видно, а
  // уменьшающееся число — нет.
  const line = [...looking, ...waiting]
  if (line.length === 0) {
    const p = el('p', 'lg-muted')
    p.textContent = 'Очередь пустая — судья свободен'
    parts.push(p)
  } else {
    const list = el('div', 'lg-queue')
    for (const e of line.slice(0, 20)) {
      const item = el('span', `lg-queue-item${e.status === 'judging' ? ' now' : ''}`)
      item.append(dot(e.skin.body))
      const b = el('b')
      b.textContent = e.name
      item.append(b)
      list.append(item)
    }
    parts.push(list)
    if (line.length > 20) {
      const more = el('p', 'lg-muted')
      more.textContent = `и ещё ${line.length - 20}`
      parts.push(more)
    }
  }

  els.queue.replaceChildren(...parts)
}

// ─── таблица ─────────────────────────────────────────────────────────────────

const TABLE_MAX = 50

function paintTable(c: LeagueChallenge): void {
  const s = session
  const myId = s.kind === 'ready' ? entryId(s.uid, s.child.id) : null
  const ranked = rankEntries(entries)

  const head = el('h3', 'lg-sub')
  head.textContent = 'Таблица'
  const parts: HTMLElement[] = [head]

  if (ranked.length === 0) {
    const p = el('p', 'lg-muted')
    p.textContent = 'Пока никто не доехал. Будь первым'
    parts.push(p)
    els.table.replaceChildren(...parts)
    return
  }

  const wrap = el('div', 'lg-table-wrap')
  const table = el('div', 'lg-table')
  for (const e of ranked.slice(0, TABLE_MAX)) {
    const row = el<HTMLButtonElement>('button', 'lg-row')
    row.type = 'button'
    row.classList.toggle('me', e.id === myId)
    const rank = el('span', 'lg-rank')
    rank.textContent = String(e.rank ?? 0)
    const name = el('span', 'lg-name')
    name.textContent = e.name
    const num = (icon: string, value: string, cls = ''): HTMLElement => {
      const node = el('span', `lg-num ${cls}`, icon)
      const b = el('b')
      b.textContent = value
      node.append(b)
      return node
    }
    row.append(
      rank,
      dot(e.skin.body),
      name,
      num(Icon.spark, String(e.score ?? 0)),
      num(Icon.clock, seconds(e.measures?.ticks ?? 0)),
      num(statIcon(statOf(c, e.measures).kind), statValue(statOf(c, e.measures)), statOf(c, e.measures).kind),
    )
    row.addEventListener('click', () => {
      sfx('tap')
      openReplay(c, { name: e.name, skin: e.skin, brain: e.brain, score: e.score, who: e.id })
    })
    table.append(row)
  }
  wrap.append(table)
  parts.push(wrap)

  if (ranked.length > TABLE_MAX) {
    const more = el('p', 'lg-muted')
    more.textContent = `и ещё ${ranked.length - TABLE_MAX}`
    parts.push(more)
  }

  els.table.replaceChildren(...parts)
}

// ─── эфир ────────────────────────────────────────────────────────────────────

/**
 * Кого показывать в эфире. Итоги недели, если судья их уже записал, иначе
 * живая таблица — она даёт ту же восьмёрку, пока итогов ещё нет. Мозг берём
 * из попытки: в итогах его нет, там только имя, цвет и очки.
 */
function airRows(): AirRow[] {
  const c = current
  if (!c) return []
  if (c.status !== 'closed' && c.status !== 'judging' && c.status !== 'done') return []

  const byId = new Map(entries.map((e) => [e.id, e]))
  const fromResults: AirRow[] = []
  for (const r of c.results?.top ?? []) {
    const e = byId.get(r.id)
    if (!e) continue
    fromResults.push({
      name: r.name, skin: r.skin, brain: e.brain, score: r.score, who: e.id,
      ticks: r.ticks, stars: r.stars, finished: r.finished, rank: r.rank,
      measures: r.measures ?? e.measures,
    })
  }
  if (fromResults.length > 0) return fromResults

  return rankEntries(entries).slice(0, LEAGUE.topSize).map((e) => ({
    name: e.name,
    skin: e.skin,
    brain: e.brain,
    who: e.id,
    score: e.score ?? 0,
    ticks: e.measures?.ticks ?? 0,
    stars: e.measures?.stars ?? 0,
    finished: (e.measures?.finished ?? 0) === 1,
    rank: e.rank ?? 0,
    measures: e.measures,
  }))
}

function openAir(): void {
  const c = current
  if (!c) return
  const rows = airRows()
  if (rows.length === 0) {
    toast('Эфира пока нет')
    return
  }
  // Одна сцена на страницу: лист с повтором закрываем до того, как эфир
  // возьмёт свой контекст WebGL.
  closeSheet()
  air?.stop()
  els.gate.hidden = true
  els.lobby.hidden = true
  els.main.scrollTop = 0
  air = startAir(els.air, c, rows, () => {
    air = null
    render()
  })
}

// ─── отрисовка ───────────────────────────────────────────────────────────────

function render(): void {
  // Эфир — сам себе экран: пока он идёт, лобби не трогаем, иначе сцена
  // пересобиралась бы на каждый снимок из базы.
  if (air) return

  ticks = []
  const s = session

  if (s.kind === 'loading') {
    showGate('loading', 'think', 'Смотрю, что там в лиге', 'Одну секунду', [])
    return
  }
  /*
   * Вход и выбор профиля — это про аккаунт, а не про то, что ребёнку нужен
   * человек. Поэтому здесь нет ни «позови взрослого», ни «загляните вдвоём»:
   * дверь называется дверью, а первым делом предлагается то, что ребёнок
   * может прямо сейчас, — арена. Она открыта без входа.
   */
  if (s.kind === 'signed-out') {
    showGate(
      'signed-out',
      'wave',
      'Лига открывается после входа',
      'В лиге задание недели, очередь судьи и таблица. А на арене можно гонять прямо сейчас',
      [
        linkButton('/arena.html', Icon.play, 'На арену', 'btn primary huge'),
        linkButton('/account.html', Icon.lock, 'Вход'),
      ],
    )
    return
  }
  if (s.kind === 'setup') {
    showGate(
      'setup',
      'think',
      'Осталось выбрать, кто играет',
      'В лигу заезд отправляется от твоего имени, а профиль ещё не выбран',
      [
        linkButton('/arena.html', Icon.play, 'На арену', 'btn primary huge'),
        linkButton('/account.html', Icon.lock, 'Выбрать профиль'),
      ],
    )
    return
  }

  const now = Date.now()
  current = pick(now)
  syncEntries()

  if (!current) {
    showGate(
      'empty',
      'wave',
      'Лига ещё не началась',
      'Задания недели пока нет. Потренируйся на арене — там те же правила и те же роботы',
      [linkButton('/arena.html', Icon.play, 'На арену', 'btn primary huge')],
    )
    return
  }

  gateSaid = null
  els.gate.hidden = true
  els.air.hidden = true
  els.lobby.hidden = false

  const c = current
  paintWeeks(c)
  paintChallenge(c)
  paintMine(c)
  paintQueue()
  paintTable(c)

  if (!toured) {
    toured = true
    void coachOnce('league', TOUR)
  }
}

// ─── подписки ────────────────────────────────────────────────────────────────

function syncEntries(): void {
  const id = current?.id ?? null
  if (entriesFor === id) return
  entriesFor = id
  generation += 1
  const mine = generation
  stopEntries?.()
  stopEntries = null
  entries = []
  if (!id) return
  stopEntries = watchEntries(id, (list) => {
    if (mine !== generation) return
    entries = list
    render()
  })
}

function syncChallenges(uid: string | null): void {
  if (subFor === uid) return
  subFor = uid
  stopChallenges?.()
  stopChallenges = null
  challenges = []
  entriesFor = null
  stopEntries?.()
  stopEntries = null
  entries = []
  if (!uid) return
  stopChallenges = watchChallenges(
    (list) => {
      challenges = list
      render()
    },
    {
      onError: () => {
        if (toldOffline) return
        toldOffline = true
        toast('Нет связи с лигой')
      },
    },
  )
}

function boot(): void {
  if (stopSession) return
  stopSession = watchLeagueSession((s) => {
    session = s
    syncChallenges(s.kind === 'ready' ? s.uid : null)
    render()
  })
  // Один интервал на всю страницу, и он перерисовывает только время:
  // обратный отсчёт, «отправлено сорок секунд назад», задержку судьи.
  clock = window.setInterval(() => {
    for (const paint of ticks) paint()
  }, 15_000)
}

function stopAll(): void {
  air?.stop()
  air = null
  closeSheet()
  clearInterval(clock)
  clock = 0
  stopEntries?.()
  stopChallenges?.()
  stopSession?.()
  stopEntries = null
  stopChallenges = null
  stopSession = null
  subFor = null
  entriesFor = null
}

// Уход со страницы разбирает всё: живые подписки и контекст WebGL за спиной
// никому не нужны. Возврат из кэша браузера поднимает страницу заново.
addEventListener('pagehide', stopAll)
addEventListener('pageshow', (e) => {
  if (e.persisted) boot()
})

// ─── подсказка Бипа ──────────────────────────────────────────────────────────

const TOUR: readonly CoachStep[] = [
  { target: '#challenge', text: 'Это лига: задание недели, твой результат и таблица', mood: 'happy' },
  { target: '#queue', text: 'Тут очередь к судье: он смотрит заезды по порядку', mood: 'think' },
  { target: '#table', text: 'Нажми на строку — увидишь чужой заезд', mood: 'cheer' },
]

els.help.addEventListener('click', () => {
  sfx('tap')
  void coach(TOUR)
})

// ─── старт ───────────────────────────────────────────────────────────────────

render()
boot()
