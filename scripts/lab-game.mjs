/**
 * Лаборатория игровой мастерской: одна просьба, разные модели и редакции
 * подсказки, результат — рядом и его видно.
 *
 * Что делает: зовёт дизайнера и строителя ровно тем же кодом, что прод
 * (`functions/game-worker.js`), подменяя только модель и системную подсказку.
 * Файлы кладёт в `public/lab/<имя>.json`, откуда их показывает стенд
 * `/lab.html?f=<имя>` — та же самая песочница, что у ребёнка.
 *
 * Запуск:
 *   node scripts/lab-game.mjs --variant three --model x-ai/grok-build-0.1 --prompt fox
 *   node scripts/lab-game.mjs --matrix        # все редакции × все модели
 */
import { readFileSync, writeFileSync, mkdirSync, appendFileSync } from 'node:fs'
import { buildGame, designGame, actualShape, missingMarkers } from '../functions/game-worker.js'
import { VARIANTS, CHILD_PROMPTS } from './lab-prompts.mjs'
import { measure } from './lab-measure.mjs'

const env = Object.fromEntries(
  readFileSync('.env', 'utf8').split('\n').filter((l) => l.includes('=') && !l.startsWith('#'))
    .map((l) => [l.slice(0, l.indexOf('=')).trim(), l.slice(l.indexOf('=') + 1).trim()]),
)
const keys = { openrouter: env.openrouter_api_key, anthropic: env.anthropic_api_key }
const provider = 'openrouter'

/**
 * Сколько денег на ключе прямо сейчас.
 *
 * Цену прогона считаем разницей до и после, а не по числу токенов: у каждого
 * поставщика свои округления и своя наценка, и оценка «по символам»
 * ошибается вдвое. Здесь же — ровно та сумма, которая уйдёт со счёта.
 */
async function spent() {
  try {
    const res = await fetch('https://openrouter.ai/api/v1/key', {
      headers: { authorization: `Bearer ${keys.openrouter}` },
    })
    const json = await res.json()
    return Number(json?.data?.usage) || 0
  } catch {
    return 0
  }
}

const arg = (name, dflt) => {
  const i = process.argv.indexOf(`--${name}`)
  return i > 0 ? process.argv[i + 1] : dflt
}

async function run({ variant, model, promptKey, tag, maxTokens }) {
  const v = VARIANTS[variant]
  if (!v) throw new Error(`нет редакции ${variant}`)
  const prompt = CHILD_PROMPTS[promptKey] ?? promptKey
  /*
   * Потолок — часть имени, когда он задан вручную: один и тот же прогон с
   * 16k и с 60k даёт разные игры, и затирать первый вторым значит потерять
   * ровно то, ради чего потолок и двигали.
   */
  const cap = maxTokens ? `-${Math.round(maxTokens / 1000)}k` : ''
  const name = tag ?? `${variant}-${model.split('/').pop()}-${promptKey}${cap}`

  /*
   * Цену берём из самого ответа: у OpenRouter в `usage` лежит и стоимость, и
   * сколько токенов подсказки приехало из кеша. Считать разницей по счёту
   * ключа не выходит — тот эндпоинт отстаёт на несколько секунд, и цена
   * одного прогона садится в следующий.
   */
  const bills = []
  const onUsage = (u) => u && bills.push(u)

  const t0 = Date.now()
  const design = await designGame({ prompt, keys, provider, model, system: v.design, onUsage })
  const tDesign = ((Date.now() - t0) / 1000).toFixed(1)

  const t1 = Date.now()
  const made = await buildGame({
    mode: 'new', prompt, title: design.title, files: {}, design,
    keys, provider, model, system: v.build, onUsage, maxTokens,
  })
  const tBuild = ((Date.now() - t1) / 1000).toFixed(1)
  const cost = bills.reduce((sum, u) => sum + (Number(u.cost) || 0), 0)
  const cached = bills.reduce((sum, u) => sum + (Number(u.prompt_tokens_details?.cached_tokens) || 0), 0)
  const promptTokens = bills.reduce((sum, u) => sum + (Number(u.prompt_tokens) || 0), 0)

  // Файлы на диск до любого разбора: ответ уже оплачен, и уронить его на
  // опечатке в мерке — значит заплатить второй раз за то же самое.
  mkdirSync('public/lab', { recursive: true })
  writeFileSync(`public/lab/${name}.json`, JSON.stringify({ name, variant, model, promptKey, design, ...made }, null, 2))

  const shape = design.multiplayer.shape
  const m = measure(made.files)
  const row = {
    name, variant, model, promptKey, title: made.title, note: made.note, maxTokens: maxTokens ?? null,
    design: { title: design.title, world: design.world, twist: design.twist, juice: design.juice },
    tDesign, tBuild, cost: Number(cost.toFixed(5)), cached, promptTokens, shape, actual: actualShape(made.files, shape),
    missing: missingMarkers(made.files, shape), ...m,
  }

  writeFileSync(`public/lab/${name}.json`, JSON.stringify({ ...row, files: made.files }, null, 2))
  appendFileSync('public/lab/_runs.jsonl', JSON.stringify(row) + '\n')
  console.log(`${name}: «${made.title}» ${m.chars} симв, ${m.files} файл(ов), three=${m.three} webgl=${m.webgl} эмодзи=${m.emoji} звук=${m.audio} форма ${shape}→${row.actual} (${tDesign}с + ${tBuild}с, $${cost.toFixed(4)}, из кеша ${cached} токенов)`)
  return row
}

/*
 * `--max-tokens` — потолок выходных токенов строителя.
 *
 * По умолчанию его нет и работает `BUILD_MAX_TOKENS` (16000), как в проде.
 * Флаг нужен, чтобы отделить «модель не умеет» от «модели не хватило места»:
 * рассуждающие модели тратят бюджет на размышление и до вызова инструмента не
 * доходят вовсе — `finish_reason=length` и ноль файлов. Сравнивать их с
 * остальными по этому падению нечестно, пока не проверено, что с большим
 * потолком выходит.
 */
const maxTokens = Number(arg('max-tokens', 0)) || undefined

if (process.argv.includes('--matrix')) {
  const models = (arg('models', 'x-ai/grok-build-0.1')).split(',')
  const variants = (arg('variants', 'base,three')).split(',')
  const prompts = (arg('prompts', 'fox')).split(',')
  for (const model of models) for (const variant of variants) for (const promptKey of prompts) {
    try { await run({ variant, model, promptKey, maxTokens }) } catch (e) { console.log(`ПАДЕНИЕ ${variant}/${model}/${promptKey}: ${e.message} ${e.grown ?? ''}`) }
  }
} else {
  await run({
    variant: arg('variant', 'three'),
    model: arg('model', 'x-ai/grok-build-0.1'),
    promptKey: arg('prompt', 'fox'),
    tag: arg('name'),
    maxTokens,
  })
}
