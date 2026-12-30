/**
 * Живой запуск игры: Sandpack без React.
 *
 * Sandpack известен как набор React-компонентов, и в этом месте легко
 * ошибиться пакетом. `@codesandbox/sandpack-react` затащил бы React и
 * react-dom в проект, где фреймворка нет сознательно (см. CLAUDE.md,
 * «Решение по платформе»). Нам нужен слой ниже — `@codesandbox/sandpack-client`:
 * тот же самый бандлер, но управляется двумя функциями и рисует в обычный
 * `<iframe>`. React в проект не приезжает вовсе.
 *
 * Что происходит внутри: клиент отдаёт файлы бандлеру, который живёт в
 * отдельном origin внутри айфрейма. Тот собирает их прямо во вкладке, а
 * зависимости (react, react-dom) тянет уже собранными с CDN — никакого
 * `npm install` и никакого сервера сборки у нас.
 *
 * Три следствия, ради которых всё это и выбрано:
 *
 * 1. Класс из тридцати детей — это тридцать вкладок, считающих сами за себя.
 *    Наш счёт за это не растёт вообще: мы не поднимаем ни контейнера, ни
 *    виртуалки на ребёнка.
 * 2. Правка показывается за доли секунды. Виртуалка стартует секунд десять,
 *    и на десятой секунде восьмилетка уже нажал кнопку ещё четыре раза.
 * 3. Чужой origin — это песочница в прямом смысле: код, который написала
 *    модель, не дотянется ни до нашей страницы, ни до сессии Firebase.
 *
 * Чего здесь нет и не будет: настоящего Node. Ни базы, ни серверных
 * маршрутов у игры ребёнка не появится. Рекорды она хранит у себя в памяти
 * или в localStorage своего origin, и для «своей игры» это ровно то, что
 * нужно.
 */

import { loadSandpackClient, type SandboxSetup, type SandpackClient } from '@codesandbox/sandpack-client'
import type { GameFiles } from './types'
import { CJ, type ShellIn, type ShellOut } from './net/types'
/*
 * Обвязка `room` — как текст, а не как модуль: этот файл исполняет бандлер
 * внутри айфрейма, наша сборка его не трогает. `?raw` отдаёт содержимое
 * строкой, и оно уезжает в песочницу файлом `/room.js` вместе с `/index.js`.
 */
import ROOM_SHELL from './room-shell.js?raw'
/*
 * Домашняя библиотека игры — тем же способом и по той же причине: файл
 * исполняет бандлер, а не наша сборка, поэтому он едет строкой.
 */
import KIT from './kit.js?raw'

/**
 * Обвязка, которую пишем мы, а не модель.
 *
 * Модель отвечает за `/App.js` и файлы рядом с ним — за то, что видно.
 * Точка входа не меняется никогда, поэтому и просить её у модели незачем:
 * каждый лишний файл в ответе — это лишний шанс, что она забудет `root` или
 * переименует `App`, и ребёнок получит белый экран вместо игры.
 */
const SHELL: GameFiles = {
  /*
   * Точка входа. Она же ставит стиль, и это не прихоть, а обход поведения
   * бандлера.
   *
   * Своя разметка страницы бандлеру не отдаётся: он собирает превью на
   * собственном шаблоне и `/public/index.html` из файлов не читает. Проверено
   * прямо: `<div id="root">` в превью есть, хотя мы его не клали, а наш
   * `<style>` для шрифта не применился. То есть положить `<script>` с
   * Tailwind в свою разметку можно, но в превью он не поедет — а снаружи это
   * выглядит как «игра сделалась без стилей», и виноватой кажется модель.
   *
   * Поэтому Tailwind подключаем отсюда, из кода, который бандлер исполняет
   * точно. Play-версия с CDN сама следит за DOM и дорисовывает стили по мере
   * появления классов, поэтому порядок «сначала стиль, потом React» соблюдать
   * не обязательно — но мы всё равно ждём загрузки, чтобы ребёнок не увидел
   * полсекунды голого текста.
   *
   * `onerror` рисует так же, как `onload`: без сети игра покажется
   * неоформленной, и это несравнимо лучше пустого экрана.
   *
   * Высота в сто процентов у трёх элементов сразу — это про игры, а не про
   * аккуратность. Игра почти всегда рисует поле во всю площадь и считает
   * высоту от родителя; без явных ста процентов на `html`, `body` и `#root`
   * это ноль, и поле схлопывается в полоску. Пролезает такое молча: ошибки
   * нет, игра «просто не видна».
   *
   * `overflow: hidden` там же и по той же причине: игра, которая шевелит
   * фигурками у края, иначе выдавливает полосу прокрутки, и экран дёргается
   * на каждом кадре.
   */
  '/index.js': `import React from 'react'
import { createRoot } from 'react-dom/client'
import room from './room'
import App from './App'

const base = document.createElement('style')
base.textContent = 'html,body,#root{height:100%;margin:0;overflow:hidden;overscroll-behavior:none}' +
  'body{font-family:ui-rounded,"SF Pro Rounded","Nunito",system-ui,sans-serif;-webkit-user-select:none;user-select:none;touch-action:manipulation;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}' +
  'canvas{touch-action:none;display:block}input,textarea{-webkit-user-select:text;user-select:text}'
document.head.append(base)

// Телефон и iPad: страница не масштабируется щипком и двойным касанием, не
// уезжает под пальцем и не показывает меню по долгому нажатию — иначе игра
// под пальцем «плывёт», а зажатая экранная кнопка открывает «Скопировать».
let vp = document.querySelector('meta[name="viewport"]')
if (!vp) { vp = document.createElement('meta'); vp.name = 'viewport'; document.head.append(vp) }
vp.content = 'width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no,viewport-fit=cover'
for (const t of ['gesturestart', 'gesturechange']) document.addEventListener(t, (e) => e.preventDefault())
document.addEventListener('touchmove', (e) => { if (e.touches.length > 1 || e.target.tagName === 'CANVAS') e.preventDefault() }, { passive: false })
document.addEventListener('contextmenu', (e) => { if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'TEXTAREA') e.preventDefault() })

const paint = () => createRoot(document.getElementById('root')).render(<App room={room} />)

const tw = document.createElement('script')
tw.src = 'https://cdn.tailwindcss.com'
tw.onload = paint
tw.onerror = paint
document.head.append(tw)
`,
  /*
   * Мультиплеер, каким его видит игра. Соединения здесь нет — только зеркало
   * того, что страница присылает через postMessage, и дроссели на то, что
   * игра шлёт обратно. Файл наш, поэтому лежит в обвязке, а не в ответе
   * модели; модели он доступен как глобальный `room` и как проп `App`.
   */
  '/room.js': ROOM_SHELL,
  /*
   * Готовые сцена, частицы, звук и палитры. Модель их импортирует, но не
   * пишет: см. шапку `kit.js` — освобождённые токены уходят в саму игру.
   */
  '/kit.js': KIT,
}

/**
 * Что можно импортировать в игре ребёнка.
 *
 * Список короткий нарочно. Каждая зависимость — это файл, который вкладка
 * скачивает перед первым показом, и десяток «полезных на всякий случай»
 * библиотек превращает полсекунды ожидания в пять. React нужен по существу,
 * иконки — чтобы кнопки игры не были стеной текста. Игровых движков здесь нет
 * и не надо: игра восьмилетки — это `<canvas>` или десяток `<div>`, и всё, что
 * для неё требуется, в React уже есть.
 *
 * Список продублирован словами в системной подсказке модели
 * (`server/ai-game.mjs`): бандлер про неё не знает, а модель не знает про
 * бандлер. Меняется одно — меняется и второе, иначе импорт несуществующего
 * пакета уронит сборку у ребёнка.
 */
const DEPENDENCIES: Record<string, string> = {
  react: '^18.2.0',
  'react-dom': '^18.2.0',
  'lucide-react': '^0.400.0',
  three: '^0.180.0',
}

/**
 * Описание песочницы для бандлера.
 *
 * `entry` здесь обязателен, и это первое, обо что спотыкается тот, кто пришёл
 * из `sandpack-react`. Там точку входа подставляет шаблон, и о её
 * существовании можно не знать вовсе. Здесь шаблона нет — есть голый клиент,
 * и без `entry` он падает с «"entry" was not specified», а на экране ребёнка
 * это просто белый прямоугольник: ошибка ушла в консоль, а сборка не началась.
 */
function setup(files: GameFiles): SandboxSetup {
  return {
    files: bundle(files),
    entry: '/index.js',
    template: 'create-react-app',
    dependencies: DEPENDENCIES,
  }
}

/**
 * Мост в песочницу: сообщения обвязке `room` и от неё.
 *
 * Игра исполняется на чужом origin и не должна держать ни наших ключей, ни
 * нашей сессии, ни нашего соединения. Соединение живёт на странице
 * (`net/engine.ts`), а внутрь уезжают только сообщения — и только после
 * проверки, что окно по ту сторону наше. Проверяются обе стороны: здесь —
 * что прислал именно наш айфрейм с origin бандлера, там — что прислала
 * страница-родитель, которая представилась первой.
 */
export interface Bridge {
  /** Отправить обвязке. До её готовности — копится и уходит по `ready`. */
  post(msg: ShellIn): void
  onMessage(cb: (msg: ShellOut) => void): () => void
}

export interface Sandbox {
  /** Показать новые файлы. Пересобирается только то, что изменилось. */
  show(files: GameFiles): void
  readonly bridge: Bridge
  /**
   * Отдать айфрейму фокус клавиатуры.
   *
   * Для сайта это было не нужно, для игры — обязательно: половина игр
   * управляется стрелками, и пока фокус на нашей странице, стрелки уезжают в
   * прокрутку, а не в игру. Ребёнок при этом жмёт на клавиши и видит, что
   * ничего не происходит.
   */
  focus(): void
  destroy(): void
}

/**
 * Ошибки сборки, о которых стоит знать снаружи.
 *
 * Модель иногда пишет код с опечаткой, и это нормальный рабочий случай, а не
 * поломка платформы. Страница ловит такую ошибку и просит модель починить
 * саму себя — ребёнок в идеале не замечает, что что-то шло не так.
 */
export type OnError = (message: string) => void

/** Бандлер собрал и запустил. По этому событию гасится последняя галочка. */
export type OnReady = () => void

/**
 * Поднять песочницу в переданном контейнере.
 *
 * Айфрейм создаём сами и держим на него ссылку: `loadSandpackClient` умеет
 * принимать селектор, но тогда на странице с двумя песочницами (а она
 * появится, как только заведём «сравни два варианта») селектор начнёт
 * попадать не туда.
 */
export async function sandbox(
  host: HTMLElement,
  files: GameFiles,
  hooks: { onError?: OnError; onReady?: OnReady } = {},
): Promise<Sandbox> {
  const frame = document.createElement('iframe')
  frame.className = 'sandbox-frame'
  frame.title = 'Твоя игра'
  // Без `allow-scripts` не выполнится вообще ничего, включая сам бандлер.
  // `allow-same-origin` здесь безопасен: origin у айфрейма чужой, и «свой»
  // для него — это origin бандлера, а не наш.
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-popups allow-modals')
  host.replaceChildren(frame)

  const bridge = makeBridge(frame)

  let client: SandpackClient

  try {
    client = await loadSandpackClient(
      frame,
      setup(files),
      {
        showOpenInCodeSandbox: false,
        // Экран ошибки бандлера — это красный текст по-английски со стеком.
        // Ребёнку он не говорит ничего; ошибку мы перехватываем и разбираемся
        // с ней сами, показывая Бипа вместо стека.
        showErrorScreen: false,
        showLoadingScreen: false,
      },
    )
  } catch (err) {
    throw new Error(`песочница не поднялась: ${err instanceof Error ? err.message : String(err)}`)
  }

  client.listen((msg) => {
    if (msg.type === 'action' && msg.action === 'show-error') {
      hooks.onError?.([msg.title, msg.message].filter(Boolean).join(': '))
      return
    }
    // `done` приходит на каждую сборку, и поле в нём названо с опечаткой —
    // это имя из протокола Sandpack, а не наше. Ошибку сборки ловим выше,
    // здесь важен только успех: он и есть «игра запустилась».
    if (msg.type === 'done' && !msg.compilatonError) hooks.onReady?.()
  })

  return {
    bridge,

    show(next) {
      client.updateSandbox(setup(next))
    },

    focus() {
      frame.focus()
    },

    destroy() {
      bridge.destroy()
      client.destroy()
      frame.remove()
    },
  }
}

/**
 * Мост поверх postMessage.
 *
 * Origin айфрейма узнаём из его `src`: бандлер сам выбирает себе поддомен на
 * каждый запуск, заранее он не известен. Всё, что пришло не из этого окна и
 * не с этого origin, молча отбрасывается — в том числе служебные сообщения
 * самого бандлера, у которых нет нашей метки.
 *
 * Первое `hello` уходит по маячку `ready` от обвязки: она шлёт его, как
 * только загрузилась, и ещё раз на каждый перезапуск `/index.js`. До первого
 * маячка сообщения копятся: игра, которая стартовала раньше соединения,
 * получит всё, что успело случиться.
 */
function makeBridge(frame: HTMLIFrameElement): Bridge & { destroy(): void } {
  const listeners = new Set<(msg: ShellOut) => void>()
  let ready = false
  let queue: ShellIn[] = []
  /** Последнее `hello`: обвязка перезапустилась — представляемся заново. */
  let hello: ShellIn | null = null

  const origin = (): string | null => {
    try {
      return frame.src ? new URL(frame.src).origin : null
    } catch {
      return null
    }
  }

  const send = (msg: ShellIn): void => {
    const to = origin()
    if (!to || !frame.contentWindow) return
    frame.contentWindow.postMessage({ cj: CJ, ...msg }, to)
  }

  const onMessage = (e: MessageEvent): void => {
    if (e.source !== frame.contentWindow) return
    if (e.origin !== origin()) return
    const m = e.data as { cj?: string } & ShellOut
    if (!m || m.cj !== CJ || typeof m.type !== 'string') return

    if (m.type === 'ready') {
      ready = true
      if (hello) send(hello)
      for (const queued of queue) send(queued)
      queue = []
      return
    }
    for (const cb of listeners) cb(m)
  }
  window.addEventListener('message', onMessage)

  return {
    post(msg) {
      if (msg.type === 'hello') {
        hello = msg
        // Свежее `hello` заменяет всё, что копилось до него: оно несёт полный
        // снимок, а старые сообщения описывали состояние до снимка.
        queue = []
        if (ready) send(msg)
        return
      }
      if (ready) send(msg)
      else queue.push(msg)
    },
    onMessage(cb) {
      listeners.add(cb)
      return () => listeners.delete(cb)
    },
    destroy() {
      window.removeEventListener('message', onMessage)
      listeners.clear()
      queue = []
    },
  }
}

/**
 * Файлы ребёнка плюс обвязка, в форме, которую ждёт бандлер.
 *
 * Обвязка кладётся ПОСЛЕДНЕЙ и побеждает. Это не перестраховка: сначала было
 * наоборот, и проверка показала, чем это кончается.
 *
 * В подсказке модели написано «не создавай /index.js», но написанное в
 * подсказке — просьба, а не запрет. Стоит модели её нарушить, и наш `/index.js`
 * заменяется её версией — без строчки, которая подключает Tailwind, и без ста
 * процентов высоты. Игра при этом собирается и работает: ошибки нет, показать
 * нечего, чинить нечему. Ребёнок видит голый текст засечками вместо своей
 * игры, самопочинка не срабатывает (ей нужна ошибка сборки), а любая
 * следующая просьба уходит в `/App.js` — то есть мимо. Выхода из этого
 * состояния у ребёнка нет вообще.
 *
 * Один порядок ключей дешевле любой проверки: файл с этим путём просто не
 * доезжает до бандлера. Когда понадобится урок «а что там внутри», запрет
 * снимется здесь же, одной строкой, и осознанно.
 */
function bundle(files: GameFiles): Record<string, { code: string }> {
  const all: GameFiles = { ...files, ...SHELL }
  return Object.fromEntries(Object.entries(all).map(([path, code]) => [path, { code }]))
}
