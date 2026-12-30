import { requireAccess } from './backend/guard'
import './ui/theme.css'
import './ui/make.css'
import { BRAND_CSS, LOGO } from './ui/brand'
import { coach, coachOnce, type CoachStep } from './ui/coach'
import { Icon } from './ui/icons'
import { bipArt, MASCOT_CSS } from './ui/mascot'
import { mountNav } from './ui/nav'
import { sfx } from './ui/sound'
import { setVoiceOn, speak, speechSupported, voiceOn } from './ui/speak'
import { themeButton } from './ui/theme'

import type { BufferGeometry } from 'three'
import { estimate, fit, measure } from './print/measure'
import { PRINTERS, printerById } from './print/printers'
import { PartViewer } from './print/viewer'
import type { CatalogPart, PrinterProfile } from './print/types'
import { loadCatalog } from './print/catalog'

import { capabilities, fromImages } from './make/meshy'
import { IDEAS } from './make/gallery'
import { applyEdit, parseStl, toStl } from './make/model'
import { offersFor, type SliceResult } from './make/print'
import {
  creation, creations, getModel, MAKE_EVENT, mergeRemote, putModel, remove, save,
  updateEdit, updateThumb,
} from './make/store'
import { drawSheet, splitViews } from './make/views'
import { DEFAULT_EDIT, MakeError, type Creation, type Edit, type Progress, type Source } from './make/types'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

/**
 * Мастерская: ребёнок придумывает модель и печатает её.
 *
 * Четыре экрана, и переключаются они не роутером, а показом одной секции из
 * четырёх: страница целиком помещается в один файл, а лишний слой навигации
 * здесь нечем оправдать.
 *
 *   витрина -> как придумать -> ожидание -> готовая модель
 *
 * Устройство всего остального описано в docs/MAKE-MODULE.md.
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
  back: $<HTMLButtonElement>('back'),
  voice: $<HTMLButtonElement>('voice'),
  themeSlot: $('theme-slot'),
  help: $<HTMLButtonElement>('help'),

  shelf: $('shelf'),
  new: $<HTMLButtonElement>('new'),
  mineTitle: $('mine-title'),
  mine: $('mine'),
  ideas: $('ideas'),
  partsTitle: $('parts-title'),
  parts: $('parts'),

  ask: $('ask'),
  askBack: $<HTMLButtonElement>('ask-back'),
  wayVoice: $<HTMLButtonElement>('way-voice'),
  wayText: $<HTMLButtonElement>('way-text'),
  wayPhoto: $<HTMLButtonElement>('way-photo'),
  photoInput: $<HTMLInputElement>('photo-input'),
  typeBox: $('type-box'),
  type: $<HTMLTextAreaElement>('type'),
  typeGo: $<HTMLButtonElement>('type-go'),

  make: $('make'),
  approve: $('approve'),
  sheet: $('sheet'),
  approveGo: $<HTMLButtonElement>('approve-go'),
  approveAgain: $<HTMLButtonElement>('approve-again'),
  approveBack: $<HTMLButtonElement>('approve-back'),
  work: $('work'),
  workMascot: $('work-mascot'),
  workText: $('work-text'),
  workBar: $('work-bar'),
  workShots: $('work-shots'),
  workStop: $<HTMLButtonElement>('work-stop'),

  made: $('made'),
  view: $('view'),
  size: $<HTMLInputElement>('size'),
  sizeOut: $<HTMLOutputElement>('size-out'),
  turnLeft: $<HTMLButtonElement>('turn-left'),
  turnRight: $<HTMLButtonElement>('turn-right'),
  base: $<HTMLButtonElement>('base'),
  facts: $('facts'),
  ladder: $('ladder'),
  again: $<HTMLButtonElement>('again'),
  drop: $<HTMLButtonElement>('drop'),
}

els.logo.innerHTML = LOGO
els.back.innerHTML = Icon.prev
els.help.innerHTML = Icon.help
els.askBack.innerHTML = Icon.close
els.new.innerHTML = `${Icon.spark}<span>Придумать своё</span>`
els.typeGo.innerHTML = `${Icon.spark}<span>Слепить</span>`
els.workStop.innerHTML = `${Icon.close}<span>Отменить</span>`
els.approveGo.innerHTML = `${Icon.check}<span>Да, лепим!</span>`
els.approveAgain.innerHTML = `${Icon.replay}<span>Другого</span>`
els.approveBack.innerHTML = `${Icon.close}<span>Придумать заново</span>`
els.turnLeft.innerHTML = `${Icon.prev}<span>Повернуть</span>`
els.turnRight.innerHTML = `${Icon.next}<span>Повернуть</span>`
els.again.innerHTML = `${Icon.replay}<span>Слепить заново</span>`
els.drop.innerHTML = `${Icon.close}<span>Удалить</span>`
$('way-voice').querySelector('.way-icon')!.innerHTML = Icon.mic
$('way-text').querySelector('.way-icon')!.innerHTML = Icon.puzzle
$('way-photo').querySelector('.way-icon')!.innerHTML = Icon.photo
els.themeSlot.append(themeButton())
mountNav('make')

// ─── звук подсказок ──────────────────────────────────────────────────────────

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

// ─── облако ──────────────────────────────────────────────────────────────────

/**
 * Firebase подтягивается отдельным куском и только здесь.
 *
 * Витрина и просмотр модели обязаны открываться без сети и до всякого входа,
 * а SDK весит больше, чем вся остальная страница. Поэтому он грузится фоном
 * после первой отрисовки: вошедший получит свои модели через секунду, а не
 * вошедший не заплатит за них вовсе.
 */
type Cloud = typeof import('./make/cloud')
let cloud: Cloud | null = null
let stopWatch: (() => void) | null = null

async function connectCloud(): Promise<void> {
  try {
    cloud = await import('./make/cloud')
  } catch {
    return
  }
  cloud.onCloud((target) => {
    stopWatch?.()
    stopWatch = null
    if (!target || !cloud) return
    // Слить, а не заменить: слепленное в офлайне ещё не доехало до облака.
    stopWatch = cloud.watchCreations((list) => mergeRemote(list))
  })
  cloud.startCloud()
}

// ─── состояние ───────────────────────────────────────────────────────────────

const viewer = new PartViewer(els.view)
let printer: PrinterProfile = printerById(localStorage.getItem('printer') ?? 'bambu-a1-mini')
viewer.setPrinter(printer)

/**
 * Открытая сейчас модель.
 *
 * Разобранная сетка лежит рядом с файлом нарочно: разбор шестидесяти тысяч
 * треугольников заметен на глаз, а правки идут пачками — ребёнок возит
 * ползунком. Поэтому STL разбираем один раз при открытии, а на каждую правку
 * кладём матрицы поверх готовой сетки.
 */
let open: { made: Creation; stl: ArrayBuffer; mesh: BufferGeometry } | null = null
let edit: Edit = DEFAULT_EDIT
/** Оценки слайсера с последней нарезки: до неё честных цифр у нас нет. */
let sliced: SliceResult | null = null
/** Поднят, когда ребёнок нажал «отменить»: длинные генерации надо уметь бросать. */
let cancelled = false

type Screen = 'shelf' | 'ask' | 'work' | 'approve' | 'made'

function show(screen: Screen): void {
  els.shelf.hidden = screen !== 'shelf'
  els.ask.hidden = screen !== 'ask'
  els.work.hidden = screen !== 'work'
  els.approve.hidden = screen !== 'approve'
  els.made.hidden = screen !== 'made'
  // Стол с моделью — экран полного внимания: навигация между местами уходит
  // (theme.css, `body.focus`), а вместо неё в шапке появляется «назад».
  const focus = screen === 'made'
  document.body.classList.toggle('focus', focus)
  els.back.hidden = !focus
  // Прокручивает контейнер страницы, а не окно: `body` тут `overflow: hidden`,
  // и `scrollTo` у окна не делает ничего.
  els.make.scrollTop = 0
}

// ─── витрина ─────────────────────────────────────────────────────────────────

/**
 * Картинка плитки: пластилиновая из `public/art`, а под ней запасной знак на
 * случай, если картинку ещё не нарисовали. Картинка не загрузилась — прячем
 * её и показываем знак; ребёнок разницы не заметит, плитка не пустая.
 */
function art(src: string, fallback: string): string {
  return `<span class="shot"><img src="${src}" alt="" draggable="false" data-fallback /><span class="shot-fallback" hidden>${fallback}</span></span>`
}

function tile(options: {
  /** Готовая разметка `.shot` — картинка, снимок или иконка. */
  shot: string
  title: string
  note?: string
  ready?: boolean
  onClick: () => void
}): HTMLButtonElement {
  const button = document.createElement('button')
  button.className = 'tile'
  button.innerHTML = `
    ${options.shot}
    <b>${options.title}</b>
    ${options.note ? `<i>${options.note}</i>` : ''}
    ${options.ready ? `<span class="ready">${Icon.printer}<span>можно печатать сразу</span></span>` : ''}`
  for (const img of button.querySelectorAll<HTMLImageElement>('img[data-fallback]')) {
    img.addEventListener('error', () => {
      img.hidden = true
      const spare = img.nextElementSibling as HTMLElement | null
      if (spare) spare.hidden = false
    })
  }
  button.addEventListener('click', () => {
    sfx('tap')
    options.onClick()
  })
  return button
}

function renderMine(): void {
  const list = creations()
  els.mine.replaceChildren()
  els.mine.hidden = list.length === 0
  els.mineTitle.hidden = list.length === 0

  for (const made of list) {
    els.mine.append(
      tile({
        shot: made.thumb
          ? `<span class="shot photo"><img src="${made.thumb}" alt="" draggable="false" /></span>`
          : `<span class="shot">${Icon.cube}</span>`,
        title: made.title,
        note: `${made.edit.height} мм`,
        onClick: () => void openCreation(made.id),
      }),
    )
  }
}

function renderIdeas(): void {
  els.ideas.replaceChildren()
  for (const idea of IDEAS) {
    els.ideas.append(
      tile({
        shot: art(`/art/idea-${idea.id}.png`, idea.emoji),
        title: idea.title,
        onClick: () => void wish({ title: idea.title, source: 'gallery', idea: idea.prompt, photo: null }),
      }),
    )
  }
}

/**
 * Готовые детали из каталога печати. Они уже нарезаны, поэтому попадают на
 * витрину как есть — самый короткий путь до принтера, какой здесь бывает.
 * Если каталога нет, ряд просто не появляется: пустой заголовок хуже, чем
 * никакого.
 */
async function renderParts(): Promise<void> {
  let parts: readonly CatalogPart[] = []
  try {
    parts = await loadCatalog()
  } catch {
    return
  }
  if (parts.length === 0) return

  els.parts.replaceChildren()
  els.parts.hidden = false
  els.partsTitle.hidden = false
  for (const part of parts) {
    els.parts.append(
      tile({
        shot: `<span class="shot">${Icon.bricks}</span>`,
        title: part.name,
        ready: Boolean(part.sliced?.[printer.id]),
        onClick: () => {
          location.href = `/print.html#${part.id}`
        },
      }),
    )
  }
}

// ─── как придумать ───────────────────────────────────────────────────────────

els.new.addEventListener('click', () => {
  sfx('tap')
  els.typeBox.hidden = true
  show('ask')
  speak('Что слепить? Можешь сказать голосом, написать или показать фотографию.')
})

els.askBack.addEventListener('click', () => {
  sfx('tap')
  show('shelf')
})

els.back.addEventListener('click', () => {
  sfx('tap')
  show('shelf')
})

els.wayText.addEventListener('click', () => {
  sfx('tap')
  els.typeBox.hidden = false
  els.type.focus()
})

els.typeGo.addEventListener('click', () => {
  const idea = els.type.value.trim()
  if (!idea) {
    sfx('nope')
    void coach([{ target: els.type, text: 'Сначала напиши, что слепить.', mood: 'think', ok: 'Ладно' }])
    return
  }
  void wish({ title: idea, source: 'text', idea, photo: null })
})

/**
 * Голосом. Распознавание браузерное: своего сервера речи у нас нет, а Chrome
 * на макбуке и на планшете справляется. Где его нет — кнопка не показывается.
 */
type SpeechCtor = new () => {
  lang: string
  interimResults: boolean
  onresult: ((e: { results: { 0: { 0: { transcript: string } } } }) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start(): void
  stop(): void
}

const Recognition = (window as unknown as {
  SpeechRecognition?: SpeechCtor
  webkitSpeechRecognition?: SpeechCtor
}).SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: SpeechCtor }).webkitSpeechRecognition

/**
 * Кто слушает.
 *
 * Внутри приложения — система, через мост. Конструктор `webkitSpeechRecognition`
 * в WKWebView объявлен, но не работает: разрешения на микрофон у встроенного
 * веба своего нет, и `start()` тихо заканчивается ошибкой. Поэтому одного
 * наличия конструктора мало — кнопка оставалась бы живой и молча ничего не
 * делала.
 *
 * В браузере слушает он же, `webkitSpeechRecognition`. Нет ни того, ни
 * другого — прячем кнопку целиком: гасить можно только то, чего на этом шаге
 * не существует, а погашенная кнопка выглядит сломанной.
 */
const native = window.webkit?.messageHandlers?.robolabMake
if (!Recognition && !native) els.wayVoice.hidden = true

function heardIt(said: string): void {
  const text = said.trim()
  if (text) void wish({ title: text, source: 'voice', idea: text, photo: null })
}

function deaf(why: string): void {
  sfx('nope')
  void coach([{
    target: els.wayText,
    text: `${why} Давай напишем словами?`,
    mood: 'oops',
    ok: 'Ладно',
  }])
}

els.wayVoice.addEventListener('click', () => {
  sfx('tap')

  const label = els.wayVoice.querySelector('b')!
  const listening = (on: boolean): void => {
    label.textContent = on ? 'Слушаю…' : 'Сказать голосом'
    els.wayVoice.classList.toggle('listening', on)
  }

  // В приложении слушает система: у встроенного веба микрофона нет.
  if (native) {
    listening(true)
    void native.postMessage({ method: 'listen' })
      .then((res) => {
        listening(false)
        const said = res as { heard?: boolean; text?: string; why?: string }
        if (said.heard && said.text) heardIt(said.text)
        else deaf(said.why ?? 'Я ничего не расслышал.')
      })
      .catch((err: unknown) => {
        listening(false)
        deaf(err instanceof Error ? err.message : 'Не получилось послушать.')
      })
    return
  }

  if (!Recognition) return
  const recognition = new Recognition()
  recognition.lang = 'ru-RU'
  recognition.interimResults = false

  listening(true)
  const done = (): void => listening(false)

  recognition.onresult = (event) => {
    done()
    heardIt(event.results[0][0].transcript)
  }
  // Молчать про отказ нельзя: ребёнок нажал и ждёт, а ничего не происходит.
  recognition.onerror = () => {
    done()
    deaf('Не слышу микрофон.')
  }
  recognition.onend = done
  recognition.start()
})

/**
 * По фотографии. Снимок нужен ровно один раз — на первый ракурс — и дальше не
 * хранится нигде: ни в карточке, ни в базе. По цепочке едет уже рисунок героя.
 */
els.wayPhoto.addEventListener('click', () => {
  sfx('tap')
  els.photoInput.click()
})

els.photoInput.addEventListener('change', async () => {
  const file = els.photoInput.files?.[0]
  els.photoInput.value = ''
  if (!file) return

  const photo = await shrink(file)
  void wish({ title: 'Мой герой', source: 'photo', idea: '', photo })
})

/**
 * Ужать снимок до килобайтов. Телефон отдаёт двенадцать мегапикселей, модели
 * нужен примерно один: остальное — это минута загрузки и ничего больше.
 */
function shrink(file: File, max = 1024): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.onload = () => {
      const scale = Math.min(1, max / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(image.width * scale)
      canvas.height = Math.round(image.height * scale)
      canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(image.src)
      resolve(canvas.toDataURL('image/jpeg', 0.9))
    }
    image.onerror = () => reject(new MakeError('не читается фотография'))
    image.src = URL.createObjectURL(file)
  })
}

// ─── ожидание ────────────────────────────────────────────────────────────────

/**
 * Доля пути вместо процентов Meshy.
 *
 * Ожиданий теперь два — рисунок и лепка, — и между ними ребёнок принимает
 * решение. Поэтому каждое считается от нуля до ста само по себе: полоса,
 * доползшая до трети и замершая до нажатия, читалась бы как «зависло».
 * Стадии не пересекаются, поэтому одной таблицы хватает на оба.
 */
const WEIGHT: Record<Progress['stage'], [number, number]> = {
  idea: [0, 8],
  views: [8, 100],
  sculpt: [8, 92],
  download: [92, 100],
  done: [100, 100],
}

function report(p: Progress): void {
  const [from, to] = WEIGHT[p.stage]
  els.workBar.style.width = `${from + ((to - from) * p.percent) / 100}%`
  els.workText.textContent = p.text

  if (p.previews) {
    els.workShots.replaceChildren()
    for (const src of p.previews) {
      const img = document.createElement('img')
      img.src = src
      els.workShots.append(img)
    }
  }
}

els.workStop.addEventListener('click', () => {
  cancelled = true
  sfx('tap')
  show('shelf')
})

/**
 * Общий путь для всех трёх способов: показать ожидание, дождаться модели,
 * сохранить и открыть. Отличается только тем, что передали в `build`.
 */
/**
 * Что ребёнок попросил. Держим целиком, потому что «нарисуй другого» — это
 * повтор той же просьбы, а не новая: описание и фотография должны пережить
 * сколько угодно попыток.
 */
interface Wish {
  readonly title: string
  readonly source: Source
  /** Описание для модели. У фотографии может быть пустым. */
  readonly idea: string
  readonly photo: string | null
}

let asked: Wish | null = null
/** Лист с тремя видами, который сейчас показан на подтверждении. */
let sheet: string | null = null

/**
 * Можно ли вообще лепить.
 *
 * Причин «нельзя» две, и они требуют разных слов. Вход — дело аккаунта и
 * решается за минуту; «недоступна» — это поломка у нас, и чинится она у нас.
 * Ребёнку во втором случае говорится ровно это: не ты сломал и не тебе
 * чинить, приходи попозже. Звать за этим взрослого незачем — он тоже ничего
 * не починит, а ребёнок запомнит, что, когда трудно, надо звать человека.
 */
async function allowed(): Promise<boolean> {
  const caps = await capabilities()
  if (caps.meshy) return true

  if (caps.signedIn === false) {
    // И сразу отводим ко входу. Сказать «нужно войти» и оставить на месте —
    // это тупик: кнопки входа на детском экране нет и быть не должно, а
    // догадаться про адрес кабинета ребёнку неоткуда.
    await coach([{
      target: null,
      text: 'Чтобы лепить свои модели, родителю нужно войти в аккаунт.',
      mood: 'think',
      ok: 'Войти',
    }])
    location.href = '/account.html'
    return false
  }

  void coach([{
    target: null,
    text: 'Мастерская сейчас отдыхает — это не из-за тебя. Я починюсь, загляни попозже.',
    mood: 'think',
    ok: 'Ладно',
  }])
  return false
}

/** Общее начало любого ожидания: Бип, полоса и чистый экран. */
function waiting(text: string): void {
  cancelled = false
  els.workShots.replaceChildren()
  els.workMascot.innerHTML = bipArt('think')
  report({ stage: 'idea', percent: 0, text })
  show('work')
}

/**
 * Шаг первый: нарисовать героя и показать ребёнку.
 *
 * Порядок здесь и есть смысл всей затеи. Лепка идёт полторы минуты и стоит
 * денег, рисунок — полминуты. Показать картинку до лепки значит отсечь
 * неудачную выдумку до того, как за неё заплачено ожиданием.
 */
async function wish(what: Wish): Promise<void> {
  if (!(await allowed())) return
  asked = what
  await drawAgain()
}

async function drawAgain(): Promise<void> {
  const what = asked
  if (!what) return

  waiting('Рисую героя')
  speak('Рисую героя. Посмотришь и скажешь, такой ли.')

  try {
    const drawn = await drawSheet(what.idea, what.photo, report)
    if (cancelled) return
    sheet = drawn
    els.sheet.classList.remove('waiting')
    els.sheet.replaceChildren(Object.assign(new Image(), { src: drawn, alt: '' }))
    sfx('ok')
    show('approve')
    speak('Такой герой? Если нравится — лепим.')
  } catch (err) {
    if (!cancelled) fell(err)
  }
}

/**
 * Шаг второй: слепить объём.
 *
 * Лист режем на отдельные виды: многоракурсной лепке нужны три картинки, а
 * склейку Meshy попробует слепить как есть, вместе с соседями по кадру.
 */
async function sculpt(): Promise<void> {
  const what = asked
  if (!what || !sheet) return

  sliced = null
  waiting('Леплю объём')
  speak('Леплю. Это займёт пару минут.')

  try {
    const views = await splitViews(sheet)
    if (cancelled) return
    report({ stage: 'sculpt', percent: 0, text: 'Леплю объём', previews: views })

    const model = await fromImages(views, report)
    if (cancelled) return

    const made = await save(
      { title: what.title, source: what.source, prompt: what.idea, thumb: model.thumb ?? sheet },
      model.stl,
    )
    sfx('win')
    renderMine()
    await openCreation(made.id)

    // Облако — фоном и после показа. Ребёнок уже крутит свою фигурку, ждать
    // загрузки трёх мегабайт ему незачем; не доехало — доедет в другой раз.
    void cloud?.pushCreation(made, model.stl).then((res) => {
      if (res?.thumb) updateThumb(made.id, res.thumb)
    }).catch(() => {})
  } catch (err) {
    if (!cancelled) fell(err)
  }
}

function fell(err: unknown): void {
  els.workMascot.innerHTML = bipArt('oops')
  els.workText.textContent = 'Не получилось'
  speak('Не получилось. Попробуем ещё раз?')
  void coach([{
    target: null,
    text: err instanceof Error ? err.message : String(err),
    mood: 'oops',
    ok: 'Ладно',
  }])
}

els.approveGo.addEventListener('click', () => { sfx('tap'); void sculpt() })
els.approveAgain.addEventListener('click', () => { sfx('tap'); void drawAgain() })
els.approveBack.addEventListener('click', () => {
  sfx('tap')
  els.typeBox.hidden = true
  show('ask')
})

// ─── готовая модель ──────────────────────────────────────────────────────────

async function openCreation(id: string): Promise<void> {
  const made = creation(id)

  // На этом устройстве сетки может не быть вовсе: карточка приехала из облака,
  // а три мегабайта за ней — нет. Качаем по требованию и оставляем себе.
  let stl = await getModel(id)
  if (!stl && cloud) {
    const remote = await cloud.pullModel(id)
    if (remote) {
      await putModel(id, remote)
      stl = remote
    }
  }

  if (!made || !stl) {
    void coach([{ target: null, text: 'Эта модель потерялась.', mood: 'oops', ok: 'Ладно' }])
    return
  }

  open = { made, stl, mesh: parseStl(stl) }
  edit = made.edit
  sliced = null
  els.size.value = String(edit.height)
  show('made')
  paintModel()
  void tour()
}

/** Пересобрать и показать. Дёшево: тяжёлый разбор уже сделан при открытии. */
function paintModel(): void {
  if (!open) return

  const geometry = applyEdit(open.mesh, edit)
  const sizes = measure(geometry)
  const room = fit(sizes, printer)
  viewer.show(geometry, room.fits)

  els.sizeOut.textContent = `${edit.height} мм`
  els.base.innerHTML = `${edit.base ? Icon.check : Icon.cube}<span>Подставка</span>`
  // «Выбрано» — мягкая зелёная заливка, как у всякого включённого переключателя.
  els.base.classList.toggle('soft', edit.base)

  // «Примерно» пропадает только когда цифра пришла от слайсера. Нарезка сама
  // по себе её не даёт: профиль может не посчитать расход, и тогда на экране
  // остаётся наша прикидка — а выдавать прикидку за точное число нельзя.
  const spend = estimate(sizes, printer)
  const grams = sliced?.grams ?? spend.grams
  const exact = sliced?.grams !== undefined

  els.facts.innerHTML = `
    <div class="line"><span>Размер</span><span>${sizes.size.x.toFixed(0)} × ${sizes.size.y.toFixed(0)} × ${sizes.size.z.toFixed(0)} мм</span></div>
    <div class="line"><span>Пластика</span><span>${grams.toFixed(0)} г${exact ? '' : ' примерно'}</span></div>
    ${sliced?.time ? `<div class="line"><span>Печать</span><span>${sliced.time}</span></div>` : ''}
    ${room.fits ? '' : `<div class="line bad"><span>Не влезает на стол</span><span>на ${room.over.toFixed(0)} мм по ${room.axis.toUpperCase()}</span></div>`}`

  void renderLadder(room.fits)
}

async function renderLadder(fits: boolean): Promise<void> {
  if (!open) return
  const made = open.made

  const offers = await offersFor(
    made.title,
    async () => toStl(applyEdit(open!.mesh, edit)),
    printer,
    (result) => {
      sliced = result
      paintModel()
    },
  )

  els.ladder.replaceChildren()
  offers.forEach((offer, i) => {
    const button = document.createElement('button')
    button.className = `step${i === 0 && fits ? ' first' : ''}`
    button.innerHTML = `<b>${offer.label}</b><i>${offer.hint}</i>`
    button.addEventListener('click', async () => {
      // Деталь, которая не влезает, не поедет на принтер и нарезаться не станет:
      // лучше сказать это здесь, чем показать ошибку слайсера.
      if (!fits) {
        sfx('nope')
        void coach([{
          target: els.size,
          text: 'Слишком большая для стола. Сделай поменьше ползунком.',
          mood: 'think',
          ok: 'Ладно',
        }])
        return
      }
      sfx('tap')
      button.disabled = true
      const label = button.querySelector('b')!
      const was = label.textContent
      label.textContent = offer.id === 'slice' ? 'Нарезаю…' : 'Готовлю…'
      try {
        await offer.send()
        sfx('ok')
      } catch (err) {
        sfx('nope')
        void coach([{
          target: null,
          text: err instanceof Error ? err.message : String(err),
          mood: 'oops',
          ok: 'Ладно',
        }])
      } finally {
        label.textContent = was
        button.disabled = false
      }
    })
    els.ladder.append(button)
  })
}

/** Правка меняет только `edit`: исходная сетка не трогается никогда. */
function change(next: Partial<Edit>): void {
  if (!open) return
  edit = { ...edit, ...next }
  sliced = null
  updateEdit(open.made.id, edit)
  void cloud?.pushEdit(open.made.id, edit).catch(() => {})
  paintModel()
}

els.size.addEventListener('input', () => {
  els.sizeOut.textContent = `${els.size.value} мм`
})
els.size.addEventListener('change', () => change({ height: Number(els.size.value) }))
els.turnLeft.addEventListener('click', () => { sfx('tap'); change({ turn: edit.turn - 45 }) })
els.turnRight.addEventListener('click', () => { sfx('tap'); change({ turn: edit.turn + 45 }) })
els.base.addEventListener('click', () => { sfx('tap'); change({ base: !edit.base }) })

els.again.addEventListener('click', () => {
  if (!open) return
  const { title, prompt, source } = open.made
  sfx('tap')
  void wish({ title, source, idea: prompt, photo: null })
})

els.drop.addEventListener('click', async () => {
  if (!open) return
  sfx('tap')
  await remove(open.made.id)
  void cloud?.removeRemote(open.made.id).catch(() => {})
  open = null
  renderMine()
  show('shelf')
})

// ─── знакомство ──────────────────────────────────────────────────────────────

function tour(force = false): Promise<void> {
  const steps = [
    { target: '#stage', text: 'Вот твоя модель. Крути её пальцем, чтобы рассмотреть.', mood: 'happy' as const },
    { target: '#size', text: 'Ползунок делает её больше или меньше. Внизу написано, сколько это в миллиметрах.', mood: 'think' as const },
    { target: '#base', text: 'Если фигурка падает — включи подставку, она будет стоять.', mood: 'idle' as const },
    { target: '.step', text: 'А это — печать. Верхняя кнопка самая простая.', mood: 'cheer' as const },
  ]
  return force ? coach(steps) : coachOnce('make-model', steps)
}

/** Тур по витрине: сам один раз при первом входе, дальше — по «?». */
const SHELF_TOUR: CoachStep[] = [
  { target: '#new', text: 'Здесь ты придумываешь свою модель, а я её леплю.', mood: 'happy' },
  { target: '#ideas', text: 'Не знаешь, что выбрать — нажми любую идею.', mood: 'think' },
]

els.help.addEventListener('click', () => {
  if (!els.made.hidden) return void tour(true)
  void coach(SHELF_TOUR)
})

// ─── старт ───────────────────────────────────────────────────────────────────

addEventListener(MAKE_EVENT, renderMine)

renderMine()
renderIdeas()
void renderParts()
show('shelf')
void coachOnce('make-shelf', SHELF_TOUR)
void connectCloud()

// Принтер выбирают в мастерской для взрослых; здесь только показываем, какой
// сейчас выбран, чтобы размеры и лесенка считались от него.
if (!PRINTERS.some((p) => p.id === printer.id)) printer = printerById('bambu-a1-mini')
