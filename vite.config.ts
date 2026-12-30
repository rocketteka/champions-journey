import { defineConfig, type Plugin } from 'vite'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { devApi } from './server/dev-api.mjs'
import { LOGO } from './src/ui/brand'
import { isPlace, navHtml } from './src/ui/nav-markup'

/**
 * Первый кадр страницы — уже настоящий: стили, тема, рейл мест и знак.
 *
 * Каждый переход между местами — новая страница. Раньше до загрузки скрипта
 * места на экране был голый HTML: на dev-сервере Vite стили приезжают только
 * вместе со скриптом (Times и синие ссылки на белом), тема ставилась скриптом
 * (белая вспышка перед тёмной), рейл рисовал `mountNav` (вкладки пропадали).
 *
 * - Стили страницы: из `import './ui/*.css'` её скрипта — `<link>` в `<head>`,
 *   только на dev-сервере (в сборке Vite ставит `<link>` сам). Модуль тот же,
 *   стиль из скрипта потом просто совпадёт.
 * - Тема: крошечный скрипт в `<head>` читает выбор до первой отрисовки.
 * - Рейл: страница места помечает `<body data-nav="path">`, сюда вклеивается
 *   готовый `<nav>` (тот же, что строит `mountNav`, — он его подхватит).
 */
function firstPaint(): Plugin {
  let dev = false
  return {
    name: 'cj-first-paint',
    configResolved(config) { dev = config.command === 'serve' },
    transformIndexHtml(html) {
      // Размер прямо в разметке — на случай, если CSS всё же опоздает:
      // стили его перебивают, а без них иконка остаётся иконкой, не плакатом.
      const sized = (svg: string): string => svg.replace(/<svg(?![^>]*\swidth=)/g, '<svg width="32" height="32"')

      const head: string[] = [
        // Ключ и значения — как в `src/ui/theme.ts`.
        `<script>try{var t=localStorage.getItem('robolab.theme');if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t)}catch(e){}</script>`,
      ]
      const entry = html.match(/<script type="module" src="\/(src\/[\w-]+\.ts)"/)?.[1]
      if (dev && entry) {
        const code = readFileSync(resolve(import.meta.dirname, entry), 'utf8')
        for (const m of code.matchAll(/^import '\.\/(ui\/[\w-]+\.css)'/gm)) {
          head.push(`<link rel="stylesheet" href="/src/${m[1]}">`)
        }
      }
      let out = html.replace('</head>', `    ${head.join('\n    ')}\n  </head>`)

      out = out.replace('<span id="logo"></span>', `<span id="logo">${sized(LOGO)}</span>`)
      out = out.replace(/<body([^>]*?)\sdata-nav="([\w-]+)"([^>]*)>/, (whole, before: string, place: string, after: string) => {
        if (!isPlace(place)) return whole
        const attrs = `${before}${after}`.replace(/class="([^"]*)"/, (_m, cls: string) => `class="${cls} has-nav"`)
        return `<body${attrs.includes('class=') ? attrs : `${attrs} class="has-nav"`}>\n    ${sized(navHtml(place))}`
      })
      return out
    },
  }
}

/**
 * Четыре страницы, и разделены они не по технологии, а по тому, кто перед
 * экраном и что он сейчас делает:
 *
 * - `index.html` — карта пути. Ребёнок выбирает урок. Остров «Мира динозавров»
 *    рисует three.js (общий кусок с уроком и ареной), сама сцена приезжает
 *    динамическим импортом; модель робота в карточке — айфрейм `robot-preview.html`.
 * - `lesson.html` — урок целиком: ролик, сборка, программа. Blockly подтягивается
 *    динамическим импортом только на третьей части, потому что первые две
 *    ребёнок проходит с планшетом в руках и редактор ему там не нужен.
 * - `prime.html` — взрослая страница про железо: подключение, шесть портов
 *    вживую, заливка программы на хаб и её вывод. Пришла на смену `studio.html`,
 *    которая была целиком про WeDo — её пульт писал байты прямо в мотор, а у
 *    SPIKE Prime такой команды нет вовсе (см. docs/SPIKE-PRIME.md).
 * - `print.html` — разведка печати деталей, отдельно, чтобы её было легко
 *    и выкинуть, и вынести в свой продукт.
 * - `account.html` — кабинет родителя: вход, оплата, профили детей. Взрослая
 *    страница, и единственная, которую читают словами, а не иконками.
 * - `model.html` — разведка сборки из модели LDraw вместо стопки картинок.
 *    Тоже отдельно и тоже на выброс, пока не решено, переезжаем мы на неё
 *    или остаёмся на картинках (см. docs/STUDIO-SPIKE.md).
 * - `make.html` — мастерская: ребёнок придумывает свою модель и печатает её.
 *    Детская страница, в отличие от `print.html`, которая осталась разведкой
 *    для взрослых (см. docs/MAKE-MODULE.md).
 * - `game.html` — игровая мастерская: ребёнок делает свою игру словами и правит
 *    её словами же. Бандлер Sandpack и three.js (птичка на время ожидания)
 *    приезжают отдельными кусками и только сюда: на карту пути и в урок они не
 *    нужны (см. docs/GAME-MODULE.md).
 * - `catalog.html` — каталог игр, которые дети выложили сами: чужие игры
 *    можно тут же запустить, взять себе или переделать. Песочница та же, что
 *    в мастерской, а Флэппи и редактор кода сюда не едут (см. docs/GAME-MODULE.md).
 * - `play.html` — чужая игра по ссылке и игра вдвоём. Намеренно тощая: тема,
 *    вход, песочница; ни витрины, ни редактора. В продакшене отдаётся со
 *    второго сайта Hosting (см. docs/MULTIPLAYER.md).
 * - `stand.html` — стенд для взрослых: два айфрейма на одной странице,
 *    соединённые без сети, с ручками задержки и потерь.
 * - `arena.html` — арена: ребёнок собирает мозг робота из правил и смотрит
 *    заезд с ботами. Ядро гонки лежит в `shared/arena` и общее с облачной
 *    функцией; three.js приезжает только сюда (см. docs/ARENA-CONCEPT.md).
 * - `league.html` — лобби лиги: задание недели, очередь судьи, таблица,
 *    повторы чужих заездов и эфир. Детская страница.
 * - `arena-school.html` — автошкола: Бип учит собирать мозг на шести
 *   маленьких картах. Тот же редактор и та же сцена, что на арене, поэтому
 *   и грузит то же самое (Blockly, three.js) — отдельными кусками.
 * - `arena-admin.html` — организатор: карта кистями, блоки, веса, эталон,
 *    публикация, очередь судьи. Взрослая страница, как `studio.html`.
 * - `code-school.html` — школа кода: Бип учит собирать программу из кубиков
 *    на живом динозавре (three.js) без хаба. Те же кубики, что в уроке, —
 *    Blockly и three приезжают отдельными кусками (см. docs/CODE-SCHOOL.md).
 * - `homework.html` — домашка: всё, что осталось сделать дома, одним списком —
 *    ждёт, сделано, впереди. Карточка общая с уроком (`src/ui/homework-card.ts`).
 */
export default defineConfig({
  // Ключи Meshy, Gemini и Claude и запуск слайсера — на сервере: в бандле их
  // быть не должно. В продакшене те же пути отдаёт облачная функция.
  plugins: [devApi(), firstPaint()],
  /*
   * Порт берём из `PORT`, если он задан.
   *
   * Своего у Vite такого чтения нет: без этой строки он всегда садится на 5173
   * и второй запуск падает на «порт занят». А занят он бывает буднично —
   * открытая вторая копия проекта, оболочка, которая поднимает сервер сама.
   * Умолчание при этом прежнее, и `npm run dev` работает как работал.
   */
  server: { port: Number(process.env.PORT) || 5173 },
  build: {
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        lesson: resolve(import.meta.dirname, 'lesson.html'),
        print: resolve(import.meta.dirname, 'print.html'),
        model: resolve(import.meta.dirname, 'model.html'),
        'robot-preview': resolve(import.meta.dirname, 'robot-preview.html'),
        make: resolve(import.meta.dirname, 'make.html'),
        game: resolve(import.meta.dirname, 'game.html'),
        prime: resolve(import.meta.dirname, 'prime.html'),
        catalog: resolve(import.meta.dirname, 'catalog.html'),
        play: resolve(import.meta.dirname, 'play.html'),
        stand: resolve(import.meta.dirname, 'stand.html'),
        account: resolve(import.meta.dirname, 'account.html'),
        arena: resolve(import.meta.dirname, 'arena.html'),
        league: resolve(import.meta.dirname, 'league.html'),
        'arena-school': resolve(import.meta.dirname, 'arena-school.html'),
        'arena-admin': resolve(import.meta.dirname, 'arena-admin.html'),
        'code-school': resolve(import.meta.dirname, 'code-school.html'),
        homework: resolve(import.meta.dirname, 'homework.html'),
      },
    },
  },
})
