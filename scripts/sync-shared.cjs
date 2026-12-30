/**
 * Положить `shared/` внутрь `functions/` перед выкаткой и перед локальным
 * воркером.
 *
 * Словарь помощника, каталог блоков и валидатор лежат одним экземпляром в
 * `shared/` — их читают и браузер, и воркер. Но `firebase deploy` собирает
 * функцию только из каталога `functions/` и наверх не смотрит; символическую
 * ссылку он тоже не упаковывает. Значит, перед выкаткой файлы надо положить
 * внутрь. Копия — в `.gitignore`: в репозитории правда одна, в `shared/`.
 *
 * Две части, и они разные:
 *
 * - `shared/assist` — уже JavaScript, копируется как есть.
 * - `shared/arena`, `shared/assist-blocks` и `shared/assist-lesson` — TypeScript, и функции его не прочитают. Собираются
 *   `tsc` по `shared/arena/tsconfig.build.json` в обычные ES-модули с
 *   переписанными расширениями (`./x.ts` → `./x.js`). Это тот же код, что
 *   гоняет заезд у ребёнка в браузере: судья честен ровно потому, что
 *   считает тем же ядром, и никакой второй реализации нет.
 *
 * Зовётся из `firebase.json` (predeploy), из `npm run worker` и из
 * `npm run test:functions`. CommonJS, а не `.mjs`: predeploy у Firebase CLI
 * исполняется его собственным Node, который ES-модуль через `require` не
 * открывает.
 */
const { cpSync, mkdirSync, rmSync, existsSync } = require('node:fs')
const { execFileSync } = require('node:child_process')
const { resolve } = require('node:path')

const root = resolve(__dirname, '..')

// ── assist: копия
const assistFrom = resolve(root, 'shared', 'assist')
const assistTo = resolve(root, 'functions', 'shared', 'assist')
rmSync(assistTo, { recursive: true, force: true })
mkdirSync(assistTo, { recursive: true })
cpSync(assistFrom, assistTo, { recursive: true, filter: (p) => !p.endsWith('.d.ts') })
console.log('shared/assist → functions/shared/assist')

// ── arena: сборка
const arenaTo = resolve(root, 'functions', 'shared', 'arena')
rmSync(arenaTo, { recursive: true, force: true })
const tsc = resolve(root, 'node_modules', 'typescript', 'bin', 'tsc')
if (!existsSync(tsc)) throw new Error('нет node_modules/typescript: npm install в корне')

/*
 * Каким Node звать tsc. Не обязательно тем, что исполняет этот файл:
 * глобальный `firebase` бывает автономной сборкой (pkg) со своим Node 18.5
 * внутри, и `process.execPath` тогда — сам бинарник firebase. Нынешний
 * TypeScript на таком Node не стартует («Cannot use import statement outside
 * a module»). Берём первый Node не старше 20 из NODE_BINARY, PATH и обычных
 * мест установки.
 */
function pickNode() {
  const fits = (bin) => {
    try {
      const v = execFileSync(bin, ['-p', 'process.pkg ? 0 : process.versions.node.split(".")[0]'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })
      return Number(v.trim()) >= 20
    } catch {
      return false
    }
  }
  if (!process.pkg && Number(process.versions.node.split('.')[0]) >= 20) return process.execPath
  const dirs = (process.env.PATH || '').split(':').map((d) => resolve(d, 'node'))
  const candidates = [process.env.NODE_BINARY, ...dirs, '/opt/homebrew/bin/node', '/usr/local/bin/node', '/usr/bin/node']
  for (const bin of candidates) if (bin && existsSync(bin) && fits(bin)) return bin
  throw new Error('нужен Node 20+ для tsc; укажи путь в NODE_BINARY')
}
const node = pickNode()
execFileSync(node, [tsc, '-p', resolve(root, 'shared', 'arena', 'tsconfig.build.json')], { stdio: 'inherit' })
if (!existsSync(resolve(arenaTo, 'index.js'))) throw new Error('shared/arena не собрался')
console.log('shared/arena → functions/shared/arena (tsc)')

// ── assist-blocks: сборка (разбор программы кубиков без модели — общий с воркером)
const blocksTo = resolve(root, 'functions', 'shared', 'assist-blocks')
rmSync(blocksTo, { recursive: true, force: true })
execFileSync(node, [tsc, '-p', resolve(root, 'shared', 'assist-blocks', 'tsconfig.build.json')], { stdio: 'inherit' })
if (!existsSync(resolve(blocksTo, 'local.js'))) throw new Error('shared/assist-blocks не собрался')
console.log('shared/assist-blocks → functions/shared/assist-blocks (tsc)')

// ── assist-lesson: сборка (Бип в части «смотрим» и в программе пилота — общий с воркером)
const lessonTo = resolve(root, 'functions', 'shared', 'assist-lesson')
rmSync(lessonTo, { recursive: true, force: true })
execFileSync(node, [tsc, '-p', resolve(root, 'shared', 'assist-lesson', 'tsconfig.build.json')], { stdio: 'inherit' })
if (!existsSync(resolve(lessonTo, 'local.js'))) throw new Error('shared/assist-lesson не собрался')
console.log('shared/assist-lesson → functions/shared/assist-lesson (tsc)')
