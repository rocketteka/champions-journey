/**
 * Каталог блоков для помощника — из того же файла, из которого строится палитра.
 *
 * Помощник должен знать, какие блоки есть, какие у них поля и что они делают.
 * Написать это руками — минутное дело, и ровно поэтому оно опасно: каталог,
 * написанный руками, расходится с палитрой на второй неделе, и Бип начинает
 * предлагать блок, которого нет, или поле, которое переименовали. Поэтому
 * каталог генерируется из `src/editor/blocks.ts`, как `scripts/gen-api-docs.mjs`
 * генерирует справочник API из рантайма.
 *
 * Как. `blocks.ts` — модуль TypeScript, который тянет `blockly/core` и при
 * импорте зовёт `Blockly.defineBlocksWithJsonArray(...)`. Мы поднимаем Vite
 * без сервера, подменяем `blockly/core` заглушкой, которая просто запоминает
 * переданный массив, и грузим модуль через `ssrLoadModule`. Транспилятор,
 * алиасы и `import.meta` — всё то же, что в обычной сборке, поэтому ничего
 * не надо парсить регулярками.
 *
 * Запуск: node scripts/gen-assist-catalog.mjs
 * Результат: shared/assist/blocks.catalog.json (и копия в functions/ через
 * `scripts/sync-shared.cjs`, чтобы её видел воркер).
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { createServer } from 'vite'

const root = resolve(import.meta.dirname, '..')
const stub = resolve(root, 'scripts', 'stubs', 'blockly-core.mjs')

const server = await createServer({
  root,
  configFile: false,
  logLevel: 'error',
  resolve: { alias: { 'blockly/core': stub } },
  server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true, include: [] },
})

/**
 * Две палитры — два каталога. Уроки динозавров идут на WeDo 2.0
 * (`wedo-blocks.ts`: два порта, наклон отдельным датчиком, лампочка), школа
 * кода и остальные уроки — на SPIKE Prime (`blocks.ts`: порт у мотора,
 * кнопка, цвет, экран). Типы кубиков у них совпадают, поля и железо — нет,
 * и Бип обязан знать, на какой из них смотрит.
 */
const PALETTES = [
  {
    module: '/src/editor/blocks.ts',
    out: 'blocks.catalog.json',
    hardware: 'spike',
    groups: {
      '#5b8def': 'ход программы',
      '#f2a33c': 'мотор',
      '#3ec9a7': 'наклон хаба',
      '#2ea3c9': 'датчик расстояния',
      '#e8697d': 'датчик силы (кнопка)',
      '#7cc36a': 'датчик цвета',
      '#b57bee': 'звук и экран хаба',
    },
  },
  {
    module: '/src/editor/wedo-blocks.ts',
    out: 'blocks.wedo.catalog.json',
    hardware: 'wedo',
    // Блоки WeDo объявляются функцией, а не при импорте.
    register: (m) => m.registerWedoBlocks(),
    groups: {
      '#5b8def': 'ход программы',
      '#f2a33c': 'мотор',
      '#3ec9a7': 'датчик наклона',
      '#2ea3c9': 'датчик движения',
      '#b57bee': 'звук и лампочка',
    },
  },
]

try {
  const { defined } = await server.ssrLoadModule(stub)
  for (const palette of PALETTES) {
    defined.length = 0
    const blocks = await server.ssrLoadModule(palette.module)
    palette.register?.(blocks)
    generate(blocks, defined.slice(), palette)
  }
} finally {
  await server.close()
}

function generate(blocks, defined, palette) {
  /** Порядок — как в палитре: ребёнок видит блоки именно так. */
  const order = blocks.TOOLBOX.contents.filter((c) => c.kind === 'block').map((c) => c.type)

  /**
   * Подпись блока без картинки: `%1 скорость мотора %2` → `скорость мотора {SPEED}`.
   * Поле в фигурных скобках — так помощник видит, где в подписи стоит значение.
   */
  function label(def) {
    const args = def.args0 ?? []
    return def.message0
      .replace(/%(\d+)/g, (_, n) => {
        const arg = args[Number(n) - 1]
        if (!arg || arg.type === 'field_image') return ''
        return `{${arg.name}}`
      })
      .replace(/\s+/g, ' ')
      .trim()
  }

  function field(arg) {
    if (arg.type === 'field_number') {
      const f = { name: arg.name, kind: 'number', default: arg.value }
      if (arg.min !== undefined) f.min = arg.min
      if (arg.max !== undefined) f.max = arg.max
      if (arg.precision !== undefined) f.precision = arg.precision
      return f
    }
    if (arg.type === 'field_dropdown') {
      return { name: arg.name, kind: 'dropdown', default: arg.options[0][1], options: arg.options.map(([text, key]) => ({ key, text })) }
    }
    return null
  }

  /** Цвет блока — это его железка; так же они сгруппированы в палитре. */
  const GROUPS = palette.groups

  const byType = new Map(defined.map((d) => [d.type, d]))
  const catalog = order.map((type) => {
    const def = byType.get(type)
    if (!def) throw new Error(`в палитре есть ${type}, а определения нет`)
    return {
      type,
      label: label(def),
      group: GROUPS[def.colour] ?? 'прочее',
      what: def.tooltip ?? '',
      fields: (def.args0 ?? []).map(field).filter(Boolean),
      /** Блок с телом: внутрь можно класть другие блоки. */
      body: Boolean(def.args1?.some((a) => a.type === 'input_statement')),
      /** Можно ли поставить под другой блок / поставить что-то под него. */
      prev: 'previousStatement' in def,
      next: 'nextStatement' in def,
    }
  })

  const missing = defined.map((d) => d.type).filter((t) => !order.includes(t))
  if (missing.length) console.warn('определены, но не в палитре (в каталог не идут):', missing.join(', '))

  const out = resolve(root, 'shared', 'assist', palette.out)
  mkdirSync(resolve(root, 'shared', 'assist'), { recursive: true })
  writeFileSync(out, JSON.stringify({ generatedFrom: palette.module.replace(/^\//, ''), hardware: palette.hardware, blocks: catalog }, null, 2) + '\n')
  console.log(`каталог ${palette.hardware}: ${catalog.length} блоков → ${out}`)
}
