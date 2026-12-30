/**
 * Проверка ответа модели по словарю действий.
 *
 * Один файл на обе стороны: его читает и воркер (`functions/assist-worker.js`),
 * и браузер (`src/assist/apply.ts`). Ответ модели — недоверенный ввод, и
 * проверяется он дважды не для надёжности «на всякий случай», а потому что
 * это два разных доверия: сервер не верит модели, клиент не верит серверу,
 * который однажды выкатят с другой версией словаря.
 *
 * Здесь нет ни eval, ни генерации кода — только сверка формы с JSON Schema.
 * Подмножество схемы маленькое и ровно то, что нужно словарю: объекты с
 * известными полями, строки с enum и потолком длины, числа с границами,
 * массивы. Всего остального в словарях нет, и валидатор об этом честно
 * говорит ошибкой, а не пропускает.
 *
 * Обычный JS, а не TypeScript: `functions/` собирается без транспилятора,
 * а Vite обычный JS импортирует как есть. Типы для клиента — в `validate.d.ts`.
 */

const TYPE_OF = (v) =>
  v === null ? 'null' : Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v

function typeOk(schemaType, value) {
  const actual = TYPE_OF(value)
  const wanted = Array.isArray(schemaType) ? schemaType : [schemaType]
  return wanted.some((t) => t === actual || (t === 'number' && actual === 'integer'))
}

/**
 * Проверить значение по схеме. Возвращает список ошибок; пустой — всё верно.
 * `path` — где именно, для сообщения в лог: «calls[1].args.value».
 */
export function check(schema, value, path = '$') {
  const errors = []
  if (!schema || typeof schema !== 'object') return errors

  if (schema.const !== undefined && value !== schema.const) {
    errors.push(`${path}: ожидалось ${JSON.stringify(schema.const)}`)
    return errors
  }
  if (schema.type && !typeOk(schema.type, value)) {
    errors.push(`${path}: ожидался ${Array.isArray(schema.type) ? schema.type.join('|') : schema.type}, пришёл ${TYPE_OF(value)}`)
    return errors
  }
  if (schema.enum && !schema.enum.includes(value)) {
    errors.push(`${path}: ${JSON.stringify(value)} не из списка ${schema.enum.join(', ')}`)
    return errors
  }
  if (schema.anyOf) {
    const fits = schema.anyOf.some((s) => check(s, value, path).length === 0)
    if (!fits) errors.push(`${path}: не подходит ни под один вариант`)
    return errors
  }

  if (typeof value === 'string') {
    if (schema.maxLength !== undefined && value.length > schema.maxLength) {
      errors.push(`${path}: длиннее ${schema.maxLength}`)
    }
    if (schema.minLength !== undefined && value.length < schema.minLength) {
      errors.push(`${path}: короче ${schema.minLength}`)
    }
  }
  if (typeof value === 'number') {
    if (schema.minimum !== undefined && value < schema.minimum) errors.push(`${path}: меньше ${schema.minimum}`)
    if (schema.maximum !== undefined && value > schema.maximum) errors.push(`${path}: больше ${schema.maximum}`)
  }
  if (Array.isArray(value)) {
    if (schema.maxItems !== undefined && value.length > schema.maxItems) errors.push(`${path}: больше ${schema.maxItems} элементов`)
    if (schema.items) value.forEach((v, i) => errors.push(...check(schema.items, v, `${path}[${i}]`)))
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const props = schema.properties ?? {}
    for (const key of schema.required ?? []) {
      if (!(key in value)) errors.push(`${path}.${key}: обязательное поле отсутствует`)
    }
    for (const [key, v] of Object.entries(value)) {
      if (props[key]) errors.push(...check(props[key], v, `${path}.${key}`))
      else if (schema.additionalProperties === false) errors.push(`${path}.${key}: лишнее поле`)
    }
  }
  return errors
}

/**
 * Проверить один вызов инструмента по словарю модуля.
 *
 * `tools` — массив `{ name, input_schema }` из `shared/assist/*.tools.json`.
 * Вызов вне словаря — ошибка, и это главная защита: модель не может
 * «придумать» действие, которого модуль не объявил.
 */
export function checkCall(tools, call) {
  if (!call || typeof call !== 'object') return ['вызов не объект']
  const spec = (tools ?? []).find((t) => t.name === call.tool)
  if (!spec) return [`инструмента «${String(call.tool)}» нет в словаре`]
  return check(spec.input_schema, call.args ?? {}, `${call.tool}`)
}

/**
 * Проверить весь ответ: фразу, фокус и список вызовов.
 *
 * `allowCalls` — ступень лестницы разрешает менять состояние. На ступенях
 * «показать» и «объяснить» модель инструментов не получала, и вызовы в
 * ответе там — признак того, что что-то пошло не так, а не повод их применить.
 */
export function checkReply(tools, reply, { allowCalls = true, maxCalls = 6 } = {}) {
  const errors = []
  if (!reply || typeof reply !== 'object') return ['ответ не объект']
  if (typeof reply.say !== 'string' || !reply.say.trim()) errors.push('say: пустая фраза')
  if (reply.focus !== undefined && reply.focus !== null && typeof reply.focus !== 'string') errors.push('focus: не строка')
  const calls = reply.calls ?? []
  if (!Array.isArray(calls)) errors.push('calls: не массив')
  else {
    if (!allowCalls && calls.length > 0) errors.push('calls: на этой ступени действий быть не должно')
    if (calls.length > maxCalls) errors.push(`calls: больше ${maxCalls}`)
    calls.forEach((c, i) => errors.push(...checkCall(tools, c).map((e) => `calls[${i}] ${e}`)))
  }
  return errors
}

/**
 * Схема ответа модели, собранная из словаря модуля.
 *
 * Один принудительный инструмент `reply`, а не несколько нативных: так ответ
 * одинаково разбирается и через Anthropic, и через OpenRouter, а «на этой
 * ступени действий нет» выражается тем, что в схеме просто нет поля `calls`.
 * Вызовы внутри описаны через `anyOf` по словарю — модель видит поля каждого
 * действия прямо в схеме, а не только в тексте подсказки.
 *
 * ДВЕ СХЕМЫ У ОДНОГО ДЕЙСТВИЯ. Модели уходит `model_schema`, если словарь её
 * даёт, иначе `input_schema`; проверяется ответ всегда по `input_schema`.
 * Причина — ограниченное декодирование у поставщика: Gemini отказывает
 * схеме с вложенными `anyOf`, потолками длины массивов и границами чисел
 * («too many states»). Словарь арены описывает шаги правила с «если» и
 * «повторить» — это нужно проверке, а модели хватает плоского варианта.
 */
export function replySchema(tools, { allowCalls = true, maxCalls = 6 } = {}) {
  const properties = {
    say: {
      type: 'string',
      maxLength: 320,
      description: 'Что сказать ребёнку. По-русски, на «ты», 1-3 короткие фразы. Её прочитает вслух робот Бип.',
    },
    focus: {
      type: 'string',
      description: 'id блока или объекта, на который показать пальцем. Пусто, если показывать не на что.',
    },
  }
  const required = ['say']
  if (allowCalls && tools.length > 0) {
    /*
     * ОДИН ПЛОСКИЙ ОБЪЕКТ НА ВЫЗОВ, А НЕ `anyOf` ПО ИНСТРУМЕНТАМ. Раньше вызов
     * описывался как «один из» объектов `{ tool: const, args: схема }`. С
     * ограниченным декодированием у Gemini это давало вызовы с чужим именем:
     * модель говорила «добавить правило», а в вызове стояло `set_action` с
     * полями от `add_rule`, и проверка отбрасывала правку целиком. Теперь
     * инструмент — обычное поле-перечисление первым по порядку, а поля всех
     * инструментов лежат рядом; какие из них нужны этому инструменту, решает
     * проверка по `input_schema` (`unflattenCalls` оставляет только свои).
     */
    const props = {
      tool: {
        type: 'string',
        enum: tools.map((t) => t.name),
        description: tools.map((t) => `${t.name} — ${t.description}`).join('\n'),
      },
    }
    for (const t of tools) {
      for (const [key, schema] of Object.entries((t.model_schema ?? t.input_schema).properties ?? {})) props[key] ??= schema
    }
    properties.calls = {
      type: 'array',
      maxItems: maxCalls,
      description: 'Что изменить, по порядку. Применится только после того, как ребёнок нажмёт «да». Пусто — если менять нечего или ты только объясняешь. У каждого вызова — tool и только те поля, что нужны этому инструменту.',
      items: { type: 'object', properties: props, required: ['tool'] },
    }
  }
  return { type: 'object', properties, required, additionalProperties: false }
}

/**
 * Вызовы из ответа модели → форма словаря `{ tool, args }`.
 *
 * Плоский вызов `{ tool, when, do, rule }` разбирается по словарю: в `args`
 * остаются только поля, которые у этого инструмента объявлены, — лишние
 * (модель заполнила соседние) молча отбрасываются, а не валят проверку.
 * Вызов, уже пришедший как `{ tool, args }` (тесты, прямой путь), не трогается.
 */
export function unflattenCalls(tools, calls) {
  if (!Array.isArray(calls)) return calls
  return calls.map((c) => {
    if (!c || typeof c !== 'object' || 'args' in c) return c
    const spec = (tools ?? []).find((t) => t.name === c.tool)
    const known = spec ? Object.keys(spec.input_schema?.properties ?? {}) : Object.keys(c).filter((k) => k !== 'tool')
    const args = {}
    for (const k of known) if (k in c && c[k] !== null && c[k] !== undefined) args[k] = c[k]
    return { tool: c.tool, args }
  })
}
