import * as Blockly from 'blockly/core'
import * as Ru from 'blockly/msg/ru'
import { toolboxFor } from '../editor/blocks'
import type { Runner } from '../editor/runner'
import type { WedoRunner } from '../editor/wedo-runner'
import type { SmartHub, HubEvents } from '../hub/smarthub'
import type { LessonProgram } from '../lesson/programs'
import type { PrimeHub } from '../hub/prime-hub'
import { coach } from '../ui/coach'
import { Icon } from '../ui/icons'
import { homeworkCard } from '../ui/homework-card'
import { homeworkItem } from '../lesson/homework'
import { sfx } from '../ui/sound'
import { speak } from '../ui/speak'
import { isDark } from '../ui/theme'
import { mountAssist, type AssistHandle } from '../assist'
import { createBlocksModule } from '../assist/modules/blocks'
import { createGuide, type Guide } from './guide'
import { introSeen, markIntroSeen, showIntro } from './intro'

/**
 * Третья часть урока — программа.
 *
 * Это тот же редактор, что в мастерской, но раздетый до того, что нужно
 * ребёнку: палитра из полутора десятков блоков, две огромные круглые кнопки
 * «пуск» и «стоп» поверх холста, и справа — что вообще должно получиться.
 *
 * Ни режима кода, ни ручного пульта, ни лога с байтами тут нет. Всё это живёт
 * в `studio.html` для взрослых. Ребёнку на первом уроке шестнадцатеричный дамп
 * не помогает, а мешает: он занимает место, где должна быть подсказка.
 *
 * Blockly весит больше мегабайта, поэтому модуль подтягивается динамическим
 * импортом — на первых двух частях урока он не нужен.
 */

export interface CodeStage {
  /** Пересчитать размеры холста: Blockly сам этого не делает. */
  resize(): void
  leave(): void
  /** Знакомство с кубиками показано (или не понадобилось). Тур по редактору — после. */
  readonly introDone: Promise<void>
  /** Показать знакомство ещё раз — по «?». */
  showIntro(): Promise<void>
}

export type CodeHardware =
  | { readonly hardware: 'wedo'; readonly hub: SmartHub }
  | { readonly hardware: 'spike'; readonly hub: PrimeHub }

export type CodeStageOptions = CodeHardware & {
  readonly lessonId: string
  /** Готовая программа урока — её показывает кнопка «покажи, как можно». */
  readonly program: LessonProgram | null
  /** Одной фразой: что должно получиться. */
  readonly goal: string
  /** Все пункты проверки отмечены — часть урока засчитана. */
  readonly onDone: () => void
  readonly alreadyDone: boolean
}

const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T

/** Мастерская ребёнка сохраняется по уроку: собранное вчера не должно пропасть. */
const wsKey = (lessonId: string) => `robolab.ws.${lessonId}`
const checksKey = (lessonId: string) => `robolab.checks.${lessonId}`

export async function createCodeStage(options: CodeStageOptions): Promise<CodeStage> {
  const { hub, program } = options
  // Объявлена наверху: домашку показывает `showChecks()`, а он зовётся из
  // восстановления лесенки раньше, чем карточка домашки рисуется.
  const homework = homeworkItem(options.lessonId)
  const observeStatus = (cb: HubEvents['status']): (() => void) => options.hardware === 'wedo'
    ? options.hub.on('status', cb) : options.hub.on('status', cb)
  const observeBattery = (cb: HubEvents['battery']): (() => void) => options.hardware === 'wedo'
    ? options.hub.on('battery', cb) : options.hub.on('battery', cb)
  const blocks = options.hardware === 'wedo'
    ? await import('../editor/wedo-blocks').then((module) => { module.registerWedoBlocks(); return module })
    : await import('../editor/blocks')
  const { TOOLBOX, STARTER_WORKSPACE } = blocks
  const makeRunner: (ws: Blockly.WorkspaceSvg) => Runner | WedoRunner = options.hardware === 'wedo'
    ? await import('../editor/wedo-runner').then(({ WedoRunner }) => (ws: Blockly.WorkspaceSvg) => new WedoRunner(ws, options.hub, say))
    : await import('../editor/runner').then(({ Runner }) => (ws: Blockly.WorkspaceSvg) => new Runner(ws, options.hub, say))

  const els = {
    stage: $('stage-code'),
    blockly: $('blockly'),
    drawer: $<HTMLButtonElement>('drawer'),
    run: $<HTMLButtonElement>('run'),
    halt: $<HTMLButtonElement>('halt'),
    connect: $<HTMLButtonElement>('connect'),
    missionFace: $<HTMLButtonElement>('mission-face'),
    missionArt: $<HTMLImageElement>('mission-art'),
    missionGoal: $('mission-goal'),
    guide: $('guide'),
    showAnswer: $<HTMLButtonElement>('show-answer'),
    checksCard: $('checks-card'),
    checks: $('checks'),
    log: $('code-log'),
    homework: $('homework'),
  }

  els.run.innerHTML = Icon.play
  els.halt.innerHTML = Icon.stop
  els.connect.innerHTML = Icon.bluetooth
  /**
   * Задание — картинкой и голосом. На карточке робот урока и Бип; сам текст
   * задания ребёнок 4–7 лет не прочитает, поэтому он в `aria` и в голосе:
   * нажал на карточку — Бип рассказал. Читающему текст покажет подсказка «?».
   */
  els.missionFace.querySelector('.mission-speaker')!.innerHTML = Icon.speaker
  els.missionArt.src = `/art/lesson-${options.lessonId}.png`
  els.missionArt.addEventListener('error', () => { els.missionArt.hidden = true })
  els.missionGoal.textContent = options.goal
  els.missionFace.setAttribute('aria-label', options.goal)
  els.missionFace.addEventListener('click', () => { sfx('tap'); speak(options.goal, { force: true }) })
  els.showAnswer.innerHTML = `${Icon.bulb}<span>Покажи</span>`
  els.showAnswer.hidden = !program
  /**
   * В первый раз — знакомство с кубиками поверх редактора, и только потом
   * задание. Ребёнок ещё не знает, что такое кубик, — задание про кубики
   * ему пока не о чем. Задание говорится само, один раз: ребёнок не знает,
   * что на карточку можно нажать, а без задания непонятно, зачем блоки.
   */
  const art = `/art/lesson-${options.lessonId}.png`
  const intro = (): Promise<void> => showIntro({ host: els.stage, art })
  const introDone: Promise<void> = program?.guide?.length && !introSeen()
    ? intro().then(() => markIntroSeen())
    : Promise.resolve()
  void introDone.then(() => speak(options.goal))

  // ─── холст ─────────────────────────────────────────────────────────────────

  Blockly.setLocale(Ru as unknown as Record<string, string>)

  /**
   * Тема берётся один раз при создании холста. Переключение светлой и тёмной
   * посреди урока Blockly пережить не может — он рисует цвета в SVG, а не
   * через переменные CSS. Ребёнок в середине урока тему не крутит; взрослый
   * увидит новую после перезагрузки.
   */
  const dark = isDark()
  /**
   * Цвета холста — из токенов темы, а не свои. Blockly не читает переменные
   * CSS, поэтому берём их вычисленными в момент создания холста: холст
   * получает то же небо и те же линии, что и остальная страница.
   */
  const token = (name: string): string => getComputedStyle(document.documentElement).getPropertyValue(name).trim()
  const theme = Blockly.Theme.defineTheme(dark ? 'cj-dark' : 'cj-light', {
    name: dark ? 'cj-dark' : 'cj-light',
    base: Blockly.Themes.Classic,
    componentStyles: {
      workspaceBackgroundColour: token('--bg'),
      toolboxBackgroundColour: token('--panel'),
      flyoutBackgroundColour: token('--panel'),
      flyoutOpacity: 1,
      scrollbarColour: token('--line-strong'),
      insertionMarkerColour: token('--act'),
      insertionMarkerOpacity: 0.6,
    },
  })

  /**
   * Где лежит палитра блоков.
   *
   * `side` — столбиком слева, как в мастерской. `strip` — лентой поверху.
   *
   * Дело не в красоте, а в арифметике. Палитра занимает под свои блоки
   * порядка 320px, и на айфоне стоймя (393px) она забирала холст целиком:
   * ребёнку оставалась полоска в 73px, куда блок не помещался физически.
   * Лёжа палитра столбиком уместна — там мало высоты, а не ширины.
   *
   * Программа — это столбик блоков сверху вниз. Экран стоймя — тоже столбик.
   * Значит, отнимать надо у высоты (лента поверху), а не у ширины.
   */
  type Palette = 'side' | 'strip'

  /** Пороги те же, что в `player.css`: раскладка и палитра обязаны совпадать. */
  const PHONE_PORTRAIT = '(orientation: portrait) and (max-width: 700px)'
  const PHONE_LANDSCAPE = '(orientation: landscape) and (max-height: 560px)'

  const paletteFor = (): Palette => (matchMedia(PHONE_PORTRAIT).matches ? 'strip' : 'side')

  /**
   * Блоки на телефоне мельче, но не мельче пальца: 0.72 от обычного — это всё
   * ещё блок высотой около 40px. Крупнее не влезает столбик из четырёх блоков,
   * а ради него всё и затевалось.
   */
  function scaleFor(): number {
    if (matchMedia(PHONE_PORTRAIT).matches) return 0.78
    if (matchMedia(PHONE_LANDSCAPE).matches) return 0.72
    return 1
  }

  const phone = (): boolean => matchMedia(PHONE_PORTRAIT).matches || matchMedia(PHONE_LANDSCAPE).matches

  let palette = paletteFor()
  let scale = scaleFor()

  function makeWorkspace(): Blockly.WorkspaceSvg {
    return Blockly.inject(els.blockly, {
      // Палитра под урок: у динозавров нет кнопки и датчика цвета — и их блоков тоже.
      toolbox: program?.palette ? toolboxFor(program.palette, TOOLBOX) : TOOLBOX,
      theme,
      renderer: 'zelos', // крупные скруглённые блоки, детям привычнее по Scratch
      horizontalLayout: palette === 'strip',
      toolboxPosition: 'start',
      grid: { spacing: 26, length: 3, colour: token('--line'), snap: true },
      // Стартовый масштаб крупнее обычного: блок должен попадаться под палец.
      zoom: { controls: !phone(), wheel: true, startScale: scale, minScale: 0.4, maxScale: 2.2 },
      /*
       * Корзины нет, и это не потеря. Blockly ставит её в правый нижний угол —
       * ровно туда, где у нас «пуск», и она пряталась под ним на любом экране,
       * от телефона до ноутбука. Выбирать между корзиной и главной кнопкой
       * урока не приходится: палитра у Blockly сама по себе место удаления
       * (`Flyout extends DeleteArea`), и блок стирается перетаскиванием
       * обратно к остальным — тот же жест, что в Scratch, дети его уже знают.
       */
      trashcan: false,
      move: { scrollbars: true, drag: true, wheel: true },
    })
  }

  let workspace = makeWorkspace()

  restoreWorkspace()

  /**
   * «Покажи, как можно» подставляет готовую программу, своя при этом ждёт в
   * `mine`. Объявлено здесь, а не рядом с кнопкой: лесенке надо знать, что
   * сейчас на холсте не программа ребёнка, и молчать.
   */
  let peeking = false
  let mine: object | null = null

  /**
   * Лесенка: по блоку за шаг, см. `guide.ts`. Есть не у каждого урока —
   * первый семестр собирают без неё, по одному заданию.
   */
  const guide: Guide | null = program?.guide?.length
    ? createGuide({
        host: els.guide,
        steps: program.guide,
        workspace: () => workspace,
        muted: () => peeking,
        onComplete: () => showChecks(),
      })
    : null

  function restoreWorkspace(): void {
    const saved = localStorage.getItem(wsKey(options.lessonId))
    try {
      loadInto(saved ? (JSON.parse(saved) as { [key: string]: unknown }) : STARTER_WORKSPACE)
    } catch {
      loadInto(STARTER_WORKSPACE)
    }
  }

  function loadInto(state: { [key: string]: unknown }): void {
    Blockly.serialization.workspaces.load(state, workspace)
  }

  // Сохраняем с задержкой: ребёнок таскает блок, событий идёт десятки в секунду.
  let saveTimer = 0
  function onWorkspaceChange(event: Blockly.Events.Abstract): void {
    if (event.isUiEvent) return
    guide?.update()
    clearTimeout(saveTimer)
    saveTimer = window.setTimeout(() => {
      localStorage.setItem(wsKey(options.lessonId), JSON.stringify(Blockly.serialization.workspaces.save(workspace)))
    }, 400)
  }
  workspace.addChangeListener(onWorkspaceChange)

  new ResizeObserver(() => Blockly.svgResize(workspace)).observe(els.blockly)

  /**
   * Поворот телефона: пересчитать холст, а если сменилась раскладка — пересобрать.
   *
   * Где палитра и какого размера блоки, Blockly решает один раз при создании
   * холста — поменять это у живого нельзя. Поворот случается редко и по воле
   * ребёнка, поэтому пересоздать холст дешевле, чем писать свою палитру ради
   * одного случая. Собранная программа переезжает как есть, через то же
   * сохранение, что и в localStorage.
   */
  function relayout(): void {
    const nextPalette = paletteFor()
    const nextScale = scaleFor()
    if (nextPalette === palette && nextScale === scale) {
      Blockly.svgResize(workspace)
      return
    }

    const state = Blockly.serialization.workspaces.save(workspace)
    if (runner.isRunning) runner.stop()

    palette = nextPalette
    scale = nextScale
    runner.dispose()
    workspace.dispose()
    workspace = makeWorkspace()
    loadInto(state)
    workspace.addChangeListener(onWorkspaceChange)
    guide?.update()
    // У исполнителя внутри ссылка на холст: старый уже мёртв, нужен новый.
    // Старый обязан отписаться от хаба — иначе подсветка поедет на мёртвый
    // холст, и Blockly упадёт где-то глубоко внутри себя.
    runner = makeRunner(workspace)
  }

  // ─── лог ───────────────────────────────────────────────────────────────────

  /**
   * Сообщения ребёнку, а не разработчику. Сюда попадает только то, что можно
   * прочитать вслух: «программа закончилась», «хаб не подключён».
   */
  const logLines: string[] = []
  function say(line: string, isError = false): void {
    logLines.push(line)
    if (logLines.length > 12) logLines.shift()
    const row = document.createElement('div')
    if (isError) row.className = 'err'
    row.textContent = line
    els.log.append(row)
    els.log.scrollTop = els.log.scrollHeight
    while (els.log.childElementCount > 40) els.log.firstElementChild?.remove()
    if (isError) speak(line)
  }

  // ─── хаб ───────────────────────────────────────────────────────────────────

  const HUB_TEXT = {
    disconnected: 'Хаб не подключён',
    connecting: 'Ищу хаб…',
    connected: 'Хаб на связи',
    reconnecting: 'Связь пропала, ищу…',
  } as const

  /**
   * Состояние хаба — это цвет кружка в шапке, а не строчка текста.
   *
   * Раньше чип с подписью «Хаб не подключён» стоял первым в панели задания и
   * занимал её верх — на телефоне это заметная доля экрана под сообщение,
   * которое ребёнку нужно ровно один раз за урок. Подпись осталась в
   * подсказке кнопки: она для взрослого, который заглянул через плечо.
   */
  function paintHub(text: string, state: keyof typeof HUB_TEXT): void {
    els.connect.title = text
    els.connect.setAttribute('aria-label', text)
    els.connect.classList.toggle('on', state === 'connected')
    els.connect.classList.toggle('wait', state === 'connecting' || state === 'reconnecting')
    // Не подключён — значит, жать надо именно сюда, и кнопка зелёная.
    els.connect.classList.toggle('primary', state === 'disconnected')
  }

  observeStatus((state) => {
    paintHub(HUB_TEXT[state], state)
    syncRunButtons()
    if (state === 'connected') { sfx('unlock'); speak('Хаб на связи! Можно запускать.') }
  })

  observeBattery((percent) => {
    if (!hub.connected) return
    paintHub(`Хаб на связи · ${percent}%`, 'connected')
    // Про садящуюся батарейку ребёнок должен узнать до того, как мотор начнёт
    // врать по скорости и он решит, что программа неправильная.
    if (percent < 20) say('Батарейки в хабе почти сели — пора их поменять.', true)
  })

  paintHub(HUB_TEXT.disconnected, 'disconnected')

  els.connect.addEventListener('click', () => {
    sfx('tap')
    // Подключённый хаб отключать по нажатию нельзя: ребёнок метит в кружок,
    // чтобы проверить, всё ли хорошо, а не чтобы оборвать связь посреди урока.
    if (hub.connected) {
      speak(els.connect.title, { force: true })
      return
    }
    hub.connect().catch((error: unknown) => say(String((error as Error)?.message ?? error), true))
  })

  // ─── ящик с заданием ───────────────────────────────────────────────────────

  /**
   * Задание убирается вбок, и холст забирает освободившееся.
   *
   * Читают его один раз в начале и потом вспоминают в конце, по списку
   * проверок, — а место оно занимает всё время. Створка запоминается на все
   * уроки сразу: это привычка ребёнка, а не свойство урока.
   */
  const DRAWER_KEY = 'robolab.drawer'

  function paintDrawer(): void {
    const open = !els.stage.classList.contains('tucked')
    els.drawer.innerHTML = open ? Icon.next : Icon.prev
    els.drawer.setAttribute('aria-expanded', String(open))
    const label = open ? 'Спрятать задание' : 'Показать задание'
    els.drawer.title = label
    els.drawer.setAttribute('aria-label', label)
  }

  els.stage.classList.toggle('tucked', localStorage.getItem(DRAWER_KEY) === 'off')
  paintDrawer()

  els.drawer.addEventListener('click', () => {
    sfx('tap')
    const tucked = els.stage.classList.toggle('tucked')
    localStorage.setItem(DRAWER_KEY, tucked ? 'off' : 'on')
    paintDrawer()
    // Размер холста пересчитает ResizeObserver: створка едет с анимацией,
    // и он поспевает за каждым её кадром сам.
  })

  // ─── запуск ────────────────────────────────────────────────────────────────

  let runner = makeRunner(workspace)
  let runs = 0

  /**
   * Кнопку «пуск» не гасим, пока хаб не подключён. Погашенная кнопка для
   * ребёнка выглядит сломанной, и он идёт искать взрослого. Нажатая без хаба —
   * сама объясняет голосом, чего не хватает, и подсвечивает «подключить».
   */
  function syncRunButtons(): void {
    els.run.hidden = runner.isRunning
    els.halt.hidden = !runner.isRunning
    els.run.title = hub.connected ? 'Запустить' : 'Сначала подключи хаб'
  }

  els.run.addEventListener('click', () => {
    if (!hub.connected) {
      sfx('nope')
      speak('Сначала подключи хаб — кнопка справа.', { force: true })
      void coach([{ target: '#connect', text: 'Включи хаб на модели и нажми сюда. Без этого программе некого запускать.', mood: 'think' }])
      return
    }
    sfx('ok')
    runs += 1
    void runner.run({ kind: 'blocks' }).finally(syncRunButtons)
    syncRunButtons()
  })

  els.halt.addEventListener('click', () => {
    sfx('tap')
    runner.stop()
    syncRunButtons()
  })

  syncRunButtons()

  // ─── подсказка ─────────────────────────────────────────────────────────────

  /**
   * «Покажи, как можно» подставляет готовую программу урока. Это не читерство:
   * ребёнок, который застрял на десять минут, закрывает приложение, а не
   * догадывается. Собранное им до этого не пропадает — оно уже в localStorage
   * под тем же ключом и вернётся, если нажать «моя программа».
   */
  els.showAnswer.addEventListener('click', () => {
    if (!program) return
    sfx('tap')
    if (!peeking) {
      mine = Blockly.serialization.workspaces.save(workspace)
      Blockly.serialization.workspaces.load(program.workspace as { [key: string]: unknown }, workspace)
      peeking = true
      els.showAnswer.innerHTML = `${Icon.replay}<span>Вернуть мою программу</span>`
      speak('Вот один из вариантов. Посмотри, как стоят блоки, и собери свой.', { force: true })
    } else {
      if (mine) Blockly.serialization.workspaces.load(mine as { [key: string]: unknown }, workspace)
      peeking = false
      els.showAnswer.innerHTML = `${Icon.help}<span>Покажи, как можно</span>`
    }
    workspace.zoomToFit()
    workspace.setScale(Math.max(workspace.scale * 0.9, 0.5))
    workspace.scrollCenter()
  })

  // ─── проверка на модели ────────────────────────────────────────────────────

  /**
   * Чек-лист — это и есть приёмка урока. Программу мы не проверяем машиной:
   * правильных решений много, а модель у ребёнка перед глазами. Он отмечает
   * то, что увидел своими глазами, и это честнее любого автотеста.
   */
  const items = program?.check ?? ['Программа запускается', 'Модель двигается так, как задумано']
  const saved = loadChecks(items.length)

  /**
   * Пока программа не собрана, ребёнок видит только лесенку. Проверка
   * появляется, когда программа собрана (или лесенки нет), и вместе с ней —
   * домашка: она стояла последней и появлялась после всех галочек, и дети
   * уходили с урока, не заметив её. Теперь она видна, пока отмечают галочки,
   * а праздник «Урок пройден!» напоминает о ней ещё раз.
   */
  function showChecks(): void {
    if (els.checksCard.hidden) {
      els.checksCard.hidden = false
      els.checksCard.classList.add('pop-in')
      els.checksCard.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
    showHomework()
  }
  if (!guide || guide.complete() || options.alreadyDone) showChecks()

  function loadChecks(count: number): boolean[] {
    try {
      const raw = JSON.parse(localStorage.getItem(checksKey(options.lessonId)) ?? '[]') as unknown
      const list = Array.isArray(raw) ? raw : []
      return Array.from({ length: count }, (_, i) => Boolean(list[i]))
    } catch {
      return Array.from({ length: count }, () => false)
    }
  }

  function renderChecks(): void {
    els.checks.replaceChildren(
      ...items.map((text, i) => {
        const li = document.createElement('li')
        const button = document.createElement('button')
        button.className = `check-item${saved[i] ? ' on' : ''}`
        button.innerHTML = `<span class="box">${Icon.check}</span><span class="num">${i + 1}</span><span class="text"></span>`
        button.querySelector('.text')!.textContent = text
        // Нечитающему надо услышать, что он отмечает: включаем — Бип читает.
        button.addEventListener('click', () => {
          saved[i] = !saved[i]
          localStorage.setItem(checksKey(options.lessonId), JSON.stringify(saved))
          sfx(saved[i] ? 'ok' : 'tap')
          if (saved[i]) speak(text, { force: true })
          renderChecks()
          if (saved.every(Boolean)) finish()
        })
        li.append(button)
        return li
      }),
    )
  }

  function finish(): void {
    showHomework()
    options.onDone()
  }

  renderChecks()
  if (!options.alreadyDone && saved.every(Boolean)) finish()

  // ─── домашка ───────────────────────────────────────────────────────────────

  /**
   * Что распечатать дома и что с этим сделать. Карточка общая с вкладкой
   * «Домашка» (`ui/homework-card.ts`): наклейка, Бип с заголовком, картинки
   * деталей с кнопкой-принтером и «Сделал!». Здесь она стоит под проверкой.
   */
  function showHomework(): void {
    if (!homework || !els.homework.hidden) return
    els.homework.hidden = false
    els.homework.classList.add('pop-in')
  }
  if (homework) els.homework.replaceChildren(homeworkCard(homework))

  // ─── Бип ───────────────────────────────────────────────────────────────────

  /**
   * Помощник живёт в левом нижнем углу холста, напротив «пуска». Он видит
   * программу через холст (по функции: холст пересоздаётся при повороте),
   * хаб, лог и число запусков — этого хватает, чтобы отличить «скорость
   * десять» от «хаб не подключён». Устройство — docs/ASSIST-MODULE.md.
   */
  const assist: AssistHandle = mountAssist(
    createBlocksModule({
      workspace: () => workspace,
      hub,
      hardware: options.hardware,
      lessonId: options.lessonId,
      program,
      goal: options.goal,
      log: () => logLines,
      runs: () => runs,
    }),
    { host: els.blockly.parentElement ?? els.stage, greeting: 'Что не получается? Спроси меня.' },
  )

  const stopWhenHidden = (): void => {
    if (document.hidden) runner.stop()
  }
  document.addEventListener('visibilitychange', stopWhenHidden)
  window.addEventListener('pagehide', () => runner.stop())

  return {
    // Вернулись на часть «программируем»: холст пересчитать, Бипа показать —
    // `leave` его прятал, и без этого он не возвращался до перезагрузки.
    resize: () => {
      relayout()
      assist.show()
    },
    introDone,
    showIntro: intro,
    leave: () => {
      if (runner.isRunning) runner.stop()
      assist.hide()
    },
  }
}
