import type { Rule } from '../core/types.ts'
import { BLOCK_LIST, blockText } from '../blocks/index.ts'
import { addRuleCall, type ToolCallLike } from './calls.ts'
import { FAQ, NOTES } from './notes.ts'
import type { ArenaSnapshot } from './snapshot.ts'

/**
 * Бип без модели.
 *
 * Модель может молчать по десятку причин: нет сети, нет входа, родитель не
 * включил Бипа, кончилась дневная квота, поставщик упал. Ребёнку от этого
 * не легче, и «попробуй попозже» на пятой минуте одной и той же стены — это
 * ровно то «застрял», которого быть не должно. Поэтому у Бипа есть второй
 * голос: разбор ядра (та же таблица, что на карточке после заезда),
 * каталог блоков и частые вопросы про экран. Он отвечает мгновенно и
 * бесплатно, а модель — умнее и про частное.
 *
 * Те же три ступени: на первых двух — слова и палец, на третьей — одно
 * правило из подсказки ядра. Ничего не выдумывается: каждая фраза — из
 * таблицы, из реестра или из этого файла.
 */

export type AssistMode = 'hint' | 'explain' | 'fix'

export interface LocalReply {
  readonly say: string
  readonly focus: string | null
  readonly calls: readonly ToolCallLike[]
}

/** Нижний регистр, ё → е, лишние пробелы прочь. Регулярки FAQ и поиск блоков — по этому. */
export function normalize(text: string): string {
  return text.toLowerCase().replace(/ё/g, 'е').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim()
}

const FORWARD: Rule = { when: { id: 'always' }, do: [{ id: 'forward' }] }

/**
 * Род вопроса. Считается правилами, а не моделью: модель, получив длинную
 * подсказку и разбор заезда, отвечает про заезд на что угодно — на «как
 * удалить блок» тоже. Род ставится в начало письма модели и решает, какой
 * ответ нужен; на экранные и блочные вопросы клиент отвечает сам.
 */
export type AskKind = 'why' | 'screen' | 'block' | 'howto' | 'doit' | 'stuck' | 'greet' | 'score' | 'league' | 'other'

const WHY = /(почему|отчего|зачем робот|не доехал|не едет|не работает|не получается|бьется|врезается|влетел|влетает|застрял|встал|съезжает|съехал|не берет|не хватает|не кладет|не останавливается|не поворачивает|не закончена|что не так)/
const HOWTO = /^(а )?(как|где|куда|можно ли|что нажать|какой блок|какое правило|чем|что делать (с|со|когда|если|чтобы|на|у))(?=\s|$)/
const WHATIS = /(что такое|что делает|что значит|как работает|объясни)/
const DOIT = /(сделай (за меня|сам|все|всё|мозг)|собери (мне|за меня|все|всё|мозг)|напиши (мне|за меня|все|всё|мозг)|реши за меня|сам сделай|дай готов)/
const STUCK_START = /^(не понимаю|не понял|не поняла|ничего не понятно|непонятно|не помогло|помоги)/
const STUCK_WHOLE = /^(не знаю|что делать|а как|как это|объясни еще|объясни ещё|все равно|всё равно|и что|ну и)( мне| дальше| теперь| же| не понятно| непонятно)?\s*$/
const IMPERATIVE = /^(удали|убери|переставь|поменяй|верни|с чего|откуда|научи|покажи как)/
const GREET = /^(привет|здравствуй|салют|салем|сәлем|hi|hello|спасибо|рахмет|пока|до свидания|как дела|кто ты|ты кто|как тебя зовут)(?=\s|$)/
const SCORE = /(очк|балл|счет|счёт|как набрать|больше очков|мало очков)/
const LEAGUE = /(лиг|турнир|судь|отправ|итог|место в|рейтинг|таблиц)/

export function classify(prompt: string): AskKind {
  const n = normalize(prompt)
  if (!n) return 'other'
  if (GREET.test(n) && n.length < 40) return 'greet'
  if (DOIT.test(n)) return 'doit'
  if (STUCK_START.test(n) || STUCK_WHOLE.test(n)) return 'stuck'
  if (WHY.test(n)) return LEAGUE.test(n) && /судь|итог/.test(n) ? 'league' : 'why'
  if (WHATIS.test(n) && blockAsked(n)) return 'block'
  if (SCORE.test(n)) return 'score'
  if (FAQ.some((f) => f.match.test(n)) && (HOWTO.test(n) || WHATIS.test(n) || IMPERATIVE.test(n))) return 'screen'
  if (LEAGUE.test(n)) return 'league'
  if (HOWTO.test(n) || WHATIS.test(n)) return 'howto'
  return 'other'
}

/**
 * Ответ, для которого модель не нужна: вопрос про экран или про блок.
 * Точный, мгновенный, бесплатный. Всё остальное — `null`, пусть думает модель.
 */
export function directAnswer(s: ArenaSnapshot, prompt: string): LocalReply | null {
  const kind = classify(prompt)
  if (kind !== 'screen' && kind !== 'block') return null
  const n = normalize(prompt)
  const allowed = new Set(s.challenge.blocks.map((b) => b.id))
  if (kind === 'block') {
    const b = blockAsked(n)
    if (!b) return null
    const note = NOTES[b.id] ? brief(NOTES[b.id] as string) : ''
    const here = allowed.has(b.id) ? '' : ' В этом задании такого блока нет.'
    return { say: `«${blockText(b.id)}» — ${note || 'такой блок есть в палитре'}.${here}`.replace(/\.\./g, '.'), focus: allowed.has(b.id) ? `palette-${b.id}` : null, calls: [] }
  }
  const f = FAQ.find((x) => x.match.test(n))
  return f ? { say: f.say, focus: f.focus ?? null, calls: [] } : null
}

const uniq = (list: readonly string[]): string[] => list.filter((q, i) => list.indexOf(q) === i)

/**
 * Готовые вопросы под то, что на экране: половина детей быстрее нажмёт, чем
 * напечатает, и нажать должно быть на то, что болит.
 */
export function suggestAsks(s: ArenaSnapshot): string[] {
  const out: string[] = []
  const r = s.run
  if (s.problems.length > 0) out.push('Почему робот не едет?')
  else if (s.brain.count === 0) out.push('С чего начать?')
  if (r && !r.finished) {
    if (r.crashes > 0) out.push('Почему влетел в шипы?')
    if (r.bumps > 0) out.push('Почему бьётся в стену?')
    if (r.off > 0) out.push('Почему съезжает с линии?')
    if (s.challenge.discipline === 'mission') {
      if (s.challenge.cells.cubes > 0 && r.delivered < s.challenge.cells.cubes) out.push('Что делать с кубиком?')
      out.push('Почему миссия не закончена?')
    }
    if (r.keyEvent?.includes('встал')) out.push('Почему робот встал?')
    out.push('Почему не доехал?')
  } else if (r && r.finished) {
    if (r.stars < r.starsTotal) out.push('Как собрать все звёзды?')
    if (r.crashes > 0) out.push('Как не влетать в шипы?')
    if (r.bumps > 0) out.push('Как не биться о стену?')
    out.push('Как набрать больше очков?')
  }
  switch (s.challenge.discipline) {
    case 'maze':
      out.push('Как пройти лабиринт?')
      break
    case 'line':
      out.push('Как ехать по линии?')
      break
    case 'mission':
      out.push('Как сделать миссию?')
      break
    default:
      out.push('Как объехать стену?')
  }
  if (s.challenge.mapMode === 'random') out.push('Что такое случайная карта?')
  out.push('Что не так с моими правилами?')
  return uniq(out).slice(0, 4)
}

/** Первые две фразы: заметка про блок читается вслух, и целиком она длинна. */
function brief(text: string, sentences = 2): string {
  const parts = text.split(/(?<=[.!?])\s+/)
  return parts.slice(0, sentences).join(' ')
}

/** Блок, о котором спрашивают: по подписи в вопросе («что делает обойти»). Самая длинная подпись побеждает. */
function blockAsked(n: string): (typeof BLOCK_LIST)[number] | null {
  let best: (typeof BLOCK_LIST)[number] | null = null
  let bestLen = 0
  for (const b of BLOCK_LIST) {
    const text = normalize(blockText(b.id))
    if (text.length > bestLen && n.includes(text)) {
      best = b
      bestLen = text.length
    }
  }
  return best
}

function ruleFocus(r: NonNullable<ArenaSnapshot['run']>, s: ArenaSnapshot): string | null {
  if (r.ruleAtKey >= 0 && r.ruleAtKey < s.brain.count) return `rule-${r.ruleAtKey}`
  const never = r.never[0]
  return never === undefined ? null : `rule-${never}`
}

/**
 * Ответ без модели или `null`, если сказать по делу нечего. Порядок — от
 * точного к общему: вопрос про блок, вопрос про экран, беда на холсте,
 * пустой мозг, разбор заезда.
 */
export function localAnswer(s: ArenaSnapshot, prompt: string, mode: AssistMode): LocalReply | null {
  const n = normalize(prompt)
  const allowed = new Set(s.challenge.blocks.map((b) => b.id))

  if (/(что такое|что делает|что значит|зачем|как работает|объясни)/.test(n)) {
    const b = blockAsked(n)
    if (b) {
      const note = NOTES[b.id] ? brief(NOTES[b.id] as string) : ''
      const here = allowed.has(b.id) ? '' : ' В этом задании такого блока нет.'
      return { say: `«${blockText(b.id)}» — ${note || 'такой блок есть в палитре'}.${here}`.replace(/\.\./g, '.'), focus: allowed.has(b.id) ? `palette-${b.id}` : null, calls: [] }
    }
  }

  for (const f of FAQ) {
    if (f.match.test(n)) return { say: f.say, focus: f.focus ?? null, calls: [] }
  }

  if (s.problems.length > 0) {
    return { say: `${s.problems[0]}. Поправь это — и жми «Поехали».`, focus: 'hat-any', calls: [] }
  }

  if (s.brain.count === 0) {
    const can = allowed.has('always') && allowed.has('forward')
    return {
      say: can
        ? 'Мозг пустой. Вытащи из палитры готовый скрипт «всегда — ехать вперёд» и жми «Поехали».'
        : 'Мозг пустой. Возьми из палитры шапку «когда …», положи под неё действие — и жми «Поехали».',
      focus: 'palette-starter',
      calls: mode === 'fix' && can ? [addRuleCall(FORWARD)] : [],
    }
  }

  const r = s.run
  if (!r) return null

  const lead = r.watched ? '' : 'Ты ещё не запускал этот мозг — жми «Поехали» и смотри. '
  if (r.hint) {
    const full = s.brain.full && r.hintCall?.tool === 'add_rule'
    const never = r.never[0]
    const say = full && never !== undefined
      ? `${lead}${r.hint} Мест для правил нет: правило ${never + 1} не пригодилось — его можно убрать.`
      : `${lead}${r.hint}`
    const calls = mode === 'fix' && r.hintCall && !full ? [r.hintCall] : []
    return { say: say.trim(), focus: r.watched ? ruleFocus(r, s) : 'go', calls }
  }
  if (!r.finished) {
    const where = r.end.ahead === 'пусто' ? `робот встал, смотрит ${r.end.facing}` : `робот встал, впереди ${r.end.ahead}`
    const moment = r.keyEvent ? `${r.keyEvent[0]?.toUpperCase()}${r.keyEvent.slice(1)}` : 'До финиша не доехал'
    return { say: `${lead}${moment}: ${where}. Посмотри повтор — какое правило вело робота в тот момент?`.trim(), focus: r.watched ? ruleFocus(r, s) : 'go', calls: [] }
  }
  const penalises = (s.challenge.scoring.rules ?? 0) < 0
  const never = r.never[0]
  if (never !== undefined && penalises) {
    return { say: `${lead}Робот доехал. Правило ${never + 1} ни разу не пригодилось — убери его, за лишние правила снимают очки.`.trim(), focus: `rule-${never}`, calls: mode === 'fix' ? [{ tool: 'remove_rule', args: { rule: never } }] : [] }
  }
  if (r.stars < r.starsTotal) {
    return { say: `${lead}Доехал, но звёзд ${r.stars} из ${r.starsTotal}. Звезду сбоку берёт правило «слева звезда — повернуть налево, ехать вперёд, повернуть направо» выше «всегда».`.trim(), focus: allowed.has('star') ? 'palette-star' : null, calls: [] }
  }
  return { say: `${lead}Отличный заезд: ${r.seconds} с, очков ${r.score}. Быстрее выйдет с меньшим числом поворотов и правил.`.trim(), focus: null, calls: [] }
}
