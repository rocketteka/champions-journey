import { checkReply, replySchema, unflattenCalls } from './shared/assist/validate.js'
import { MODULES } from './assist/modules/index.js'
import { claimsAction, polishSay } from './assist/kid.js'

/**
 * Помощник: одно обращение к модели по просьбе ребёнка.
 *
 * Чистый модуль, как `game-worker.js`: на вход — документ просьбы и ключи, на
 * выход — фраза, фокус и проверенные вызовы. Ни Firestore, ни HTTP: тот же
 * код зовут облачный триггер (`assist.js`) и локальный воркер
 * (`worker-local.js`), и правится он без выкатки.
 *
 * ЧЕМ ОТЛИЧАЕТСЯ ОТ ИГРОВОГО ВОРКЕРА. Там ответ — файлы целиком и тридцать
 * секунд, здесь — три фразы и вызовы по закрытому словарю за секунды. Из
 * этого следуют три вещи, которых у игр нет:
 *
 *   1. Кэш подсказки. Каталог блоков, правила железа и словарь действий
 *      побайтово одинаковы для всего класса; тридцать детей на одном уроке —
 *      тридцать запросов с одинаковым префиксом. Статическая часть идёт
 *      первой и помечена `cache_control`; всё, что зависит от ребёнка, —
 *      строго после. Проверяется по `usage.cacheRead` в документе просьбы:
 *      ноль на повторных запросах значит, что в префикс протекло что-то
 *      переменное.
 *
 *   2. Модель по ступени, а не по «сложности». На ступенях «показать» и
 *      «объяснить» инструментов нет и ответ короткий — лёгкая модель, потому
 *      что быстро здесь важнее, чем умно. На ступени «починить» — модель
 *      покрупнее: правка чужой программы, которую нельзя сломать.
 *
 *   3. Проверка дважды. Ответ модели — недоверенный ввод: форма сверяется со
 *      словарём (`validate.js`), смысл — с каталогом и снимком
 *      (`module.checkCalls`). Не сошлось — вызовы отбрасываются целиком,
 *      фраза остаётся: ребёнок получает объяснение, а не половину правки.
 */

const ANTHROPIC_URL = 'https://api.anthropic.com/v1/messages'
const ANTHROPIC_VERSION = '2023-06-01'
const OPENROUTER_URL = 'https://openrouter.ai/api/v1/chat/completions'

/**
 * Модели по ступеням. Переопределяются переменными окружения
 * (`functions/.env`) — замер на детях решит, где какая нужна, и менять это
 * надо без правки кода.
 *
 * Через OpenRouter по умолчанию Gemini 2.5 Flash Lite на всех ступенях.
 * Выбор по замеру на эталонной просьбе (`scripts/try-assist.mjs`): ответ за
 * 1-2 с, действие правильное, кэш подсказки работает, цена в сорок раз ниже
 * Haiku. Из остальных дешёвых Qwen и GLM отвечают по 7-20 с, gpt-5-nano
 * съедает потолок ответа рассуждениями, DeepSeek бормочет и не вызывает
 * действие. Прямой путь в Anthropic остаётся на Haiku/Sonnet.
 */
export const MODELS = {
  claude: {
    light: process.env.ASSIST_MODEL_LIGHT || 'claude-haiku-4-5',
    fix: process.env.ASSIST_MODEL_FIX || 'claude-sonnet-5',
  },
  openrouter: {
    light: process.env.ASSIST_MODEL_LIGHT || 'google/gemini-2.5-flash-lite',
    fix: process.env.ASSIST_MODEL_FIX || 'google/gemini-2.5-flash-lite',
  },
}

/** Три фразы плюс вызовы — четырёхсот токенов хватает с большим запасом. */
const MAX_TOKENS = 500

// ──────────────────────────────────────────────────────────────── ошибки

/** Та же форма, что у игрового воркера: `retry`, `grown`, `spent`. */
function kidError(message, { retry = true, grown = null, spent = true } = {}) {
  const err = new Error(message)
  err.retry = retry
  err.grown = grown
  err.spent = spent
  return err
}

const NO_MONEY = /credit|billing|balance|insufficient|payment|too low|quota exceeded|out of funds/i
const NO_KEY = /api key|api_key|authentication|unauthorized|invalid key|permission/i

function upstreamFail(status, detail) {
  console.error('assist-worker:', status, detail)
  const text = String(detail ?? '')
  const grown = `${status}: ${text}`.slice(0, 300)
  if (status === 402 || NO_MONEY.test(text)) {
    return kidError('У Бипа кончились монетки. Ты всё сделал правильно — я скоро починюсь, спроси попозже.', { retry: false, spent: false, grown })
  }
  if (status === 401 || status === 403 || NO_KEY.test(text)) {
    return kidError('Бип на ремонте. Это не из-за тебя — я скоро вернусь, спроси попозже.', { retry: false, spent: false, grown })
  }
  if (status === 429) return kidError('Слишком много вопросов сразу. Подожди чуть-чуть и спроси ещё раз.', { spent: false, grown })
  if (status === 529 || status >= 500) return kidError('Бип задумался и не ответил. Спроси ещё раз.', { spent: false, grown })
  return kidError('Бип не понял. Попробуй спросить по-другому.', { grown })
}

function noKey(who) {
  return kidError('Бип на ремонте. Это не из-за тебя — я скоро вернусь, спроси попозже.', { retry: false, spent: false, grown: `ключ ${who} не настроен` })
}

// ───────────────────────────────────────────────────────────── поставщики

/**
 * Прямой путь в Anthropic.
 *
 * Порядок склейки — `tools` → `system` → `messages`, и точка кэша стоит на
 * последнем статическом куске: на системной подсказке. Инструмент один и он
 * зависит от словаря модуля и ступени — тоже статика, он идёт до системы и
 * попадает в тот же префикс.
 */
async function askAnthropic({ model, system, message, schema }, key) {
  const res = await fetch(ANTHROPIC_URL, {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': ANTHROPIC_VERSION, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      tools: [{ name: 'reply', description: 'Ответить ребёнку.', input_schema: schema }],
      tool_choice: { type: 'tool', name: 'reply' },
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: message }],
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw upstreamFail(res.status, json?.error?.message || res.statusText)
  const use = (json.content ?? []).find((c) => c.type === 'tool_use' && c.name === 'reply')
  if (!use) throw upstreamFail(502, 'модель не вызвала инструмент')
  const u = json.usage ?? {}
  return {
    reply: use.input ?? {},
    usage: {
      model,
      input: u.input_tokens ?? 0,
      output: u.output_tokens ?? 0,
      cacheRead: u.cache_read_input_tokens ?? 0,
      cacheWrite: u.cache_creation_input_tokens ?? 0,
    },
  }
}

/**
 * Через OpenRouter — диалект OpenAI. `cache_control` на части системного
 * сообщения OpenRouter пробрасывает в Anthropic как есть; попадания видно в
 * `prompt_tokens_details.cached_tokens`.
 */
async function askOpenRouter({ model, system, message, schema }, key) {
  const res = await fetch(OPENROUTER_URL, {
    method: 'POST',
    headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      model,
      max_tokens: MAX_TOKENS,
      messages: [
        { role: 'system', content: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }] },
        { role: 'user', content: message },
      ],
      tools: [{ type: 'function', function: { name: 'reply', description: 'Ответить ребёнку.', parameters: schema } }],
      tool_choice: { type: 'function', function: { name: 'reply' } },
      usage: { include: true },
    }),
  })
  const json = await res.json().catch(() => ({}))
  if (!res.ok) throw upstreamFail(res.status, json?.error?.message || res.statusText)
  if (json.error) throw upstreamFail(Number(json.error.code) || 502, json.error.message)
  const choice = json.choices?.[0]
  const call = (choice?.message?.tool_calls ?? []).find((c) => c.function?.name === 'reply')
  if (!call) throw upstreamFail(502, `модель не вызвала инструмент, finish_reason=${choice?.finish_reason}`)
  let reply
  try {
    reply = JSON.parse(call.function?.arguments ?? '{}')
  } catch {
    throw upstreamFail(502, `ответ не разобрался, finish_reason=${choice?.finish_reason}`)
  }
  const u = json.usage ?? {}
  return {
    reply,
    usage: {
      model,
      input: u.prompt_tokens ?? 0,
      output: u.completion_tokens ?? 0,
      cacheRead: u.prompt_tokens_details?.cached_tokens ?? 0,
      cacheWrite: u.prompt_tokens_details?.cache_write_tokens ?? 0,
    },
  }
}

function pick(keys, provider) {
  const want = (provider || '').toLowerCase()
  if (want === 'openrouter') {
    if (!keys.openrouter) throw noKey('OpenRouter')
    return 'openrouter'
  }
  if (want === 'claude' || want === 'anthropic') {
    if (!keys.anthropic) throw noKey('Claude')
    return 'claude'
  }
  if (keys.anthropic) return 'claude'
  if (keys.openrouter) return 'openrouter'
  throw noKey('модели')
}

// ──────────────────────────────────────────────────────────────────── работа

/**
 * Ответить на просьбу.
 *
 * `ask` — данные документа `users/{uid}/asks/{id}`. Возвращает
 * `{ say, focus, calls, verdict, usage, modelMs, dropped }`; `dropped` —
 * сколько вызовов отброшено проверкой (в лог и родителю, ребёнку — нет),
 * `verdict` — одна фраза о том, что изменится от правки, если модуль умеет
 * это проверить.
 *
 * ПРОВЕРКА ПРОГОНОМ. Модуль может уметь `verify(calls, snapshot)`: применить
 * правку к снимку и посчитать, что будет (арена гоняет заезд ядром). Правка,
 * от которой стало хуже или ничего не изменилось, до ребёнка не доходит:
 * модель получает вердикт и ОДИН второй заход. Второй заход тоже не
 * прошёл — вызовы отбрасываются, остаётся фраза. Один повтор, не цикл:
 * каждый — это ещё секунда ожидания, а третья попытка модели редко лучше
 * второй.
 */
export async function answerAsk(ask, { keys = {}, provider } = {}) {
  const mod = MODULES[ask.moduleId]
  if (!mod) throw kidError('Бип здесь пока не работает.', { retry: false, spent: false, grown: `модуля ${ask.moduleId} нет` })
  if (ask.moduleVersion !== undefined && ask.moduleVersion !== mod.version) {
    throw kidError('Бип обновляется. Обнови страницу и спроси ещё раз.', {
      retry: false,
      spent: false,
      grown: `словарь модуля ${ask.moduleId}: у клиента v${ask.moduleVersion}, у воркера v${mod.version}`,
    })
  }
  const prompt = String(ask.prompt ?? '').trim()
  if (!prompt) throw kidError('Ты ничего не спросил. Скажи, что не получается.', { spent: false, grown: 'пустая просьба' })

  const allowCalls = ask.mode === 'fix'
  const who = pick(keys, provider)
  const model = MODELS[who][allowCalls ? 'fix' : 'light']
  const ask1 = who === 'openrouter' ? (c) => askOpenRouter(c, keys.openrouter) : (c) => askAnthropic(c, keys.anthropic)
  const snapshot = ask.snapshot ?? {}
  const system = mod.system()
  const schema = replySchema(mod.tools, { allowCalls })

  /** Один заход к модели: фраза, палец и вызовы, прошедшие форму и смысл. */
  async function once(verifyNote) {
    const t0 = Date.now()
    const { reply, usage } = await ask1({
      model,
      system,
      message: mod.message({ ...ask, prompt: prompt.slice(0, 1000), verify: verifyNote }),
      schema,
    })
    const modelMs = Date.now() - t0
    if (reply && typeof reply === 'object' && Array.isArray(reply.calls)) reply.calls = unflattenCalls(mod.tools, reply.calls)
    const formErrors = checkReply(mod.tools, reply, { allowCalls })
    if (formErrors.some((e) => e.startsWith('say'))) {
      throw upstreamFail(502, `ответ без фразы: ${formErrors.join('; ')}`)
    }
    let calls = Array.isArray(reply.calls) ? reply.calls : []
    if (typeof mod.normalizeCalls === 'function') calls = mod.normalizeCalls(calls, snapshot, reply.say, prompt)
    let dropped = 0
    let problem = null
    const callErrors = formErrors.filter((e) => e.startsWith('calls'))
    const meaning = callErrors.length ? [] : mod.checkCalls(calls, snapshot)
    if (callErrors.length || meaning.length) {
      problem = [...callErrors, ...meaning].join('; ')
      console.warn('assist-worker: вызовы отброшены —', problem)
      dropped = calls.length
      calls = []
    }
    const rawFocus = typeof reply.focus === 'string' && reply.focus.trim() ? reply.focus.trim() : null
    const focus = typeof mod.focusOk === 'function' ? mod.focusOk(rawFocus, snapshot) : rawFocus
    return {
      say: polishSay(reply.say, { hasCalls: calls.length > 0 }),
      /** Слова модели говорят о правке («поставлю», «я прикрепил»). Без вызовов это неправда — см. `honest`. */
      claimed: claimsAction(reply.say),
      focus,
      calls,
      usage,
      modelMs,
      dropped,
      /** Почему вызовы отброшены проверкой формы или смысла — повод для второго захода. */
      problem,
    }
  }

  const merge = (a, b) => ({
    ...b,
    usage: {
      ...b.usage,
      input: (a.usage.input ?? 0) + (b.usage.input ?? 0),
      output: (a.usage.output ?? 0) + (b.usage.output ?? 0),
      cacheRead: (a.usage.cacheRead ?? 0) + (b.usage.cacheRead ?? 0),
      cacheWrite: (a.usage.cacheWrite ?? 0) + (b.usage.cacheWrite ?? 0),
    },
    modelMs: a.modelMs + b.modelMs,
    dropped: a.dropped + b.dropped,
  })

  const first = await once(null)
  const canVerify = typeof mod.verify === 'function'

  /**
   * Ступень «починить», а правки так и нет (обе попытки отброшены): слова
   * модели уже спрашивают «добавить?», а нажать нечего. Тогда отвечает
   * модуль сам — подсказкой ядра с её правилом, если она проходит прогон.
   */
  const rescue = (out) => {
    if (!allowCalls || out.calls.length > 0 || (out.dropped === 0 && !out.claimed) || typeof mod.fallback !== 'function') return out
    const fb = mod.fallback({ ...ask, prompt })
    if (!fb || !Array.isArray(fb.calls) || fb.calls.length === 0) return out
    const bad = mod.checkCalls(fb.calls, snapshot)
    if (bad.length) return out
    const v = canVerify ? mod.verify(fb.calls, snapshot) : { ok: true, kid: null }
    if (!v.ok) return out
    console.warn('assist-worker: правку предложило ядро вместо модели')
    return { ...out, say: polishSay(fb.say, { hasCalls: true }), focus: fb.focus ?? out.focus, calls: fb.calls, verdict: v.kid ?? null }
  }

  /**
   * Правки нет, а слова модели про правку: «Хорошо, поставлю сто секунд»,
   * «я прикрепил кубик, динозавр поехал». Чистка фразы вырезает обещание, но
   * остаток («Динозавр поехал») всё равно неправда. Отвечает разбор модуля —
   * словами, без правки, — а если его нет, остаётся вычищенная фраза.
   */
  const honest = (out) => {
    const { claimed, problem, ...rest } = out
    if (rest.calls.length > 0 || !claimed || typeof mod.fallback !== 'function') return rest
    const fb = mod.fallback({ ...ask, prompt, mode: ask.mode === 'hint' ? 'hint' : 'explain' })
    if (!fb?.say?.trim()) return rest
    console.warn('assist-worker: модель пообещала правку без правки — ответил разбор')
    return { ...rest, say: polishSay(fb.say), focus: fb.focus ?? rest.focus, verdict: null }
  }

  return honest(await decide())

  async function decide() {
    // Вызов не прошёл форму или смысл (забыт вариант у «повернуть», индекс не
    // тот) — это тоже повод на один второй заход: ошибка названа словами.
    if (first.calls.length === 0) {
      if (!allowCalls || (!first.problem && !first.claimed)) return { ...first, verdict: null }
      if (!first.problem) return rescue({ ...first, verdict: null })
      const again = merge(first, await once(`твой прошлый вызов не прошёл проверку: ${first.problem}`))
      if (again.calls.length === 0 || !canVerify) return rescue({ ...again, verdict: null })
      const v = mod.verify(again.calls, snapshot)
      if (v.ok) return { ...again, verdict: v.kid ?? null }
      console.warn('assist-worker: правка со второго захода не прошла прогон —', v.note)
      return rescue({ ...again, say: polishSay(again.say), calls: [], dropped: again.dropped + again.calls.length, verdict: null })
    }
    if (!canVerify) return { ...first, verdict: null }

    const v1 = mod.verify(first.calls, snapshot)
    if (v1.ok) return { ...first, verdict: v1.kid ?? null }

    console.warn('assist-worker: правка не прошла прогон —', v1.note)
    const merged = merge(first, await once(v1.note))
    if (merged.calls.length === 0) return rescue({ ...merged, dropped: merged.dropped + first.calls.length, verdict: null })
    const v2 = mod.verify(merged.calls, snapshot)
    if (v2.ok) return { ...merged, verdict: v2.kid ?? null }
    console.warn('assist-worker: и вторая правка не прошла прогон —', v2.note)
    return rescue({ ...merged, say: polishSay(merged.say), calls: [], dropped: merged.dropped + merged.calls.length, verdict: null })
  }
}
