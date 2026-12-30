import './assist.css'
import { Icon } from '../ui/icons'
import { mascot, type Mood } from '../ui/mascot'
import { sfx } from '../ui/sound'
import { speak, speechSupported, stopSpeaking } from '../ui/speak'
import { currentChild } from '../curriculum/progress'
import { hasNativeAssist, nativeAsk } from '../native/assist-bridge'
import { asksForFix, ladder, type Ladder } from './ladder'
import { sendAsk, waitAsk, type AskInput } from './queue'
import { ringOff } from './ring'
import { type Ask, type AssistModule, AssistError, type Exchange, type LocalReply, type Mode, type ToolCall } from './types'

/**
 * Панель Бипа: одна на все модули.
 *
 * Модуль отдаёт снимок и применяет вызовы; всё остальное — здесь: кнопка-лицо,
 * вопрос, ожидание, ответ вслух, «да / нет», отмена, ошибки словами. Ничего
 * про Blockly или игру панель не знает и знать не должна: на третьем модуле
 * это превратилось бы в свалку из трёх редакторов.
 *
 * Четыре правила, из которых нельзя делать настройку:
 *   - ничего не меняется без нажатия ребёнка — ни на какой ступени;
 *   - каждая правка отменяется одной кнопкой, пока ребёнок не пошёл дальше;
 *   - всё, что Бип говорит, произносится вслух;
 *   - взрослого отсюда не зовут.
 *
 * Последнее — про то, зачем всё это. Здесь была кнопка «Позвать взрослого»,
 * и она писала родителю на телефон. Убрана намеренно: ребёнок приходит сюда
 * учиться сам, и лестница «показать → объяснить → починить» кончается тем,
 * что он справился, а не тем, что за него позвали. Кнопка, зовущая человека,
 * всегда будет короткой дорогой мимо этой лестницы — а восьмилетка выбирает
 * короткую. Поэтому её нет вовсе, а не спрятана поглубже.
 *
 * Из этого следует и то, чего здесь нет ещё: причины по-взрослому. Строка
 * «ключ не настроен» ребёнку не говорит ничего, а показывалась она затем,
 * чтобы было что показать позванному взрослому. Звать некого — и строки нет;
 * причина уезжает в консоль (`console.warn`), где ей и место.
 *
 * И ещё одно следствие: Бип не молчит. Если до модели не достучаться (сеть,
 * вход, согласие, квота, поставщик), панель спрашивает у модуля ответ без
 * модели (`offline`) — арена отвечает разбором ядра и знанием об экране.
 * Ребёнок получает подсказку, а не «попробуй попозже» на пятой минуте у
 * одной и той же стены.
 */

/** Пауза между вопросами. Столько же на воркере — кнопка не должна врать. */
const COOLDOWN_MS = 3000

/** Сколько ребёнок видит каждую правку, прежде чем пойдёт следующая. */
const STEP_MS = 900

type State =
  | { kind: 'idle' }
  | { kind: 'thinking' }
  | { kind: 'answered'; ask: Ask; mode: Mode; prompt: string }
  | { kind: 'applying'; text: string }
  | { kind: 'applied'; undo: () => Promise<void> }
  | { kind: 'failed'; error: AssistError }

export interface AssistHandle {
  show(): void
  hide(): void
  /** Раскрыть панель, как если бы ребёнок нажал на лицо. Для кнопки «Спросить Бипа» на разборе. */
  open(): void
  /** Состояние модуля ушло дальше: кнопка отмены больше не про то, что на экране. */
  destroy(): void
}

export interface MountOptions {
  /** Куда встать. Кнопка и панель позиционируются относительно него. */
  readonly host: HTMLElement
  /** Как здороваться. По умолчанию — «Что не получается?». */
  readonly greeting?: string
}

/**
 * Ответ без модели в форме документа: панель рисует его теми же руками.
 * `direct` — вопрос про экран или блок, модель тут ни к чему, и кнопки
 * «объясни» у такого ответа нет; `offline` — модель недоступна, и лестница
 * работает как обычно: «почини» даст правило подсказки ядра.
 */
function localAsk(reply: LocalReply, kind: 'direct' | 'offline'): Ask {
  return {
    id: `local-${kind}`,
    status: 'done',
    say: reply.say,
    focus: reply.focus,
    calls: reply.calls,
    verdict: null,
    error: null,
    canRetry: true,
    grown: null,
    dropped: 0,
    usage: null,
    modelMs: null,
  }
}

export function mountAssist(module: AssistModule, options: MountOptions): AssistHandle {
  const place = `${module.id}:${module.lessonId ?? '-'}`
  const steps: Ladder = ladder(place)
  const history: Exchange[] = []

  let state: State = { kind: 'idle' }
  let open = false
  let lastSentAt = 0
  let uid: string | null = null
  let undoAvailable: (() => Promise<void>) | null = null

  // ─── разметка ──────────────────────────────────────────────────────────────

  const fab = document.createElement('button')
  fab.className = 'assist-fab'
  fab.type = 'button'
  fab.title = 'Спросить Бипа'
  fab.setAttribute('aria-label', 'Спросить Бипа')
  fab.innerHTML = mascot('idle')

  const panel = document.createElement('div')
  panel.className = 'assist-panel'
  panel.setAttribute('role', 'dialog')
  panel.setAttribute('aria-live', 'polite')
  panel.hidden = true

  options.host.append(fab, panel)

  const face = (mood: Mood): string => `<div class="assist-face">${mascot(mood)}</div>`

  /** Готовые вопросы под то, что на экране сейчас; модуль без `suggest` даёт постоянные. */
  function chips(): readonly string[] {
    try {
      return module.suggest?.() ?? module.quickAsks
    } catch (err) {
      console.warn('[бип] готовые вопросы не собрались:', err)
      return module.quickAsks
    }
  }

  function render(): void {
    fab.classList.toggle('open', open)
    fab.innerHTML = mascot(state.kind === 'failed' ? 'oops' : state.kind === 'thinking' ? 'think' : 'idle')
    panel.hidden = !open
    if (!open) return

    switch (state.kind) {
      case 'idle':
        panel.innerHTML = `
          <div class="assist-head">${face('idle')}<p class="assist-say">${esc(options.greeting ?? 'Что не получается? Спроси меня.')}</p></div>
          <div class="assist-chips">${chips().map((q) => `<button class="btn" type="button" data-ask="${esc(q)}">${esc(q)}</button>`).join('')}</div>
          <div class="assist-row">
            <input id="assist-text" type="text" maxlength="300" placeholder="Или напиши сам" autocomplete="off" />
            <button class="icon-btn primary" type="button" data-act="send" title="Спросить" aria-label="Спросить">${Icon.next}</button>
          </div>`
        break

      case 'thinking':
        panel.innerHTML = `
          <div class="assist-head">${face('think')}<p class="assist-say thinking">Думаю<i>…</i></p></div>`
        break

      case 'answered': {
        const { ask, mode } = state
        const calls = ask.calls
        const plan = calls.length
          ? `<ul class="assist-plan">${calls.map((c) => `<li>${esc(module.explain(c))}</li>`).join('')}</ul>` +
            (ask.verdict ? `<p class="assist-verdict">${esc(ask.verdict)}</p>` : '')
          : ''
        const above = ask.id === 'local-direct' ? null : steps.above(mode)
        const climb = !calls.length && above
          ? `<button class="btn" type="button" data-act="climb" data-mode="${above}">${Icon.hint}<span>${above === 'explain' ? 'Объясни' : 'Почини'}</span></button>`
          : ''
        panel.innerHTML = `
          <div class="assist-head">${face(calls.length ? 'happy' : 'think')}<p class="assist-say">${esc(ask.say ?? '')}</p></div>
          ${plan}
          <div class="assist-actions">
            ${calls.length
              ? `<button class="btn primary" type="button" data-act="yes">${Icon.check}<span>Да, сделай</span></button>
                 <button class="btn" type="button" data-act="no">${Icon.close}<span>Нет</span></button>`
              : `${climb}<button class="btn" type="button" data-act="more">${Icon.hint}<span>Ещё вопрос</span></button>`}
            ${sayButton()}
          </div>`
        break
      }

      case 'applying':
        panel.innerHTML = `<div class="assist-head">${face('happy')}<p class="assist-say">${esc(state.text)}</p></div>`
        break

      case 'applied':
        panel.innerHTML = `
          <div class="assist-head">${face('happy')}<p class="assist-say">Готово! Запусти и проверь.</p></div>
          <div class="assist-actions">
            <button class="btn" type="button" data-act="undo">${Icon.replay}<span>Верни как было</span></button>
            <button class="btn" type="button" data-act="more">${Icon.hint}<span>Ещё вопрос</span></button>
          </div>`
        break

      case 'failed': {
        const { error } = state
        panel.innerHTML = `
          <div class="assist-head">${face('oops')}<p class="assist-say">${esc(error.message)}</p></div>
          <div class="assist-actions">
            ${error.retry ? `<button class="btn primary" type="button" data-act="more">${Icon.replay}<span>Спросить ещё</span></button>` : ''}
            ${sayButton()}
          </div>`
        break
      }
    }
  }

  const sayButton = (): string =>
    speechSupported()
      ? `<button class="icon-btn" type="button" data-act="say" title="Прочитать вслух" aria-label="Прочитать вслух">${Icon.speaker}</button>`
      : ''

  /** Что произнести из ответа: фразу и, если есть, что изменится от правки. */
  const spoken = (ask: Ask): string => [ask.say ?? '', ask.calls.length ? ask.verdict ?? '' : ''].join(' ').trim()

  // ─── действия ──────────────────────────────────────────────────────────────

  fab.addEventListener('click', () => {
    sfx('tap')
    open = !open
    fab.classList.remove('news')
    if (!open) {
      stopSpeaking()
      module.focus(null)
      ringOff()
    } else if (state.kind === 'answered') {
      speak(spoken(state.ask), { force: true })
      module.focus(state.ask.focus)
    }
    render()
    if (open && state.kind === 'idle') focusInput()
  })

  /**
   * Курсор в поле — только там, где есть клавиатура на столе. На планшете
   * фокус в поле сразу выдвигает экранную клавиатуру на полэкрана, и готовые
   * вопросы, ради которых панель открывали, уезжают под неё.
   */
  function focusInput(): void {
    if (!matchMedia('(pointer: fine)').matches) return
    panel.querySelector<HTMLInputElement>('#assist-text')?.focus()
  }

  panel.addEventListener('click', (e) => {
    const target = (e.target as HTMLElement).closest<HTMLElement>('[data-ask], [data-act]')
    if (!target) return
    sfx('tap')
    const quick = target.dataset.ask
    if (quick) {
      void ask(quick, null)
      return
    }
    switch (target.dataset.act) {
      case 'send': {
        const input = panel.querySelector<HTMLInputElement>('#assist-text')
        const text = input?.value.trim() ?? ''
        if (!text) {
          speak('Скажи или напиши, что не получается.', { force: true })
          input?.focus()
          return
        }
        void ask(text, null)
        break
      }
      case 'climb':
        if (state.kind === 'answered') void ask(state.prompt, target.dataset.mode as Mode)
        break
      case 'yes':
        if (state.kind === 'answered') void apply(state.ask.calls)
        break
      case 'no':
        speak('Хорошо, ничего не трогаю.', { force: true })
        setState({ kind: 'idle' })
        break
      case 'undo':
        void undo()
        break
      case 'more':
        // Новый вопрос — старое кольцо больше ни на что не показывает.
        module.focus(null)
        ringOff()
        setState({ kind: 'idle' })
        focusInput()
        break
      case 'say':
        if (state.kind === 'answered') speak(spoken(state.ask), { force: true })
        if (state.kind === 'failed') speak(state.error.message, { force: true })
        break
    }
  })

  panel.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && (e.target as HTMLElement).id === 'assist-text') {
      e.preventDefault()
      panel.querySelector<HTMLButtonElement>('[data-act="send"]')?.click()
    }
  })

  function setState(next: State): void {
    state = next
    render()
  }

  /** Кто спрашивает. Firebase грузится лениво: до первого вопроса он не нужен. */
  async function whoAmI(): Promise<string | null> {
    if (uid) return uid
    try {
      const { currentUser } = await import('../backend/auth')
      uid = (await currentUser())?.uid ?? null
    } catch (err) {
      console.warn('[бип] вход не проверился:', err)
      uid = null
    }
    return uid
  }

  /** Ответ пришёл — от модели или от модуля: показать, произнести, запомнить. */
  function answered(reply: Ask, mode: Mode, prompt: string, climb = true): void {
    if (climb) steps.climbed(mode)
    history.push({ prompt, say: reply.say ?? '' })
    if (history.length > 3) history.shift()
    setState({ kind: 'answered', ask: reply, mode, prompt })
    speak(spoken(reply), { force: true })
    if (open) module.focus(reply.focus)
    else fab.classList.add('news')
    sfx('ok')
  }

  /**
   * До модели не достучаться. Модуль, который умеет отвечать сам, отвечает
   * сам; причина уходит в консоль. Иначе — честная фраза для ребёнка.
   */
  function fallback(prompt: string, mode: Mode, error: AssistError): void {
    console.warn('[бип]', error.message, error.grown ?? '')
    let local: LocalReply | null = null
    try {
      local = module.offline?.(prompt, mode) ?? null
    } catch (err) {
      console.warn('[бип] ответ без модели не собрался:', err)
    }
    if (local && local.say.trim()) {
      answered(localAsk(local, 'offline'), mode, prompt)
      return
    }
    setState({ kind: 'failed', error })
    speak(error.message, { force: true })
    sfx('nope')
  }

  async function ask(prompt: string, forced: Mode | null): Promise<void> {
    if (state.kind === 'thinking' || state.kind === 'applying') return
    if (Date.now() - lastSentAt < COOLDOWN_MS) {
      speak('Секундочку, я ещё думаю над прошлым.', { force: true })
      return
    }

    const mode = forced ?? module.mode() ?? (asksForFix(prompt) ? 'fix' : steps.next())
    module.focus(null)
    ringOff()

    // Вопрос про экран или про блок: модуль знает ответ сам — точно и сразу.
    // Лестница помощи про заезд, и такой вопрос её не двигает.
    if (!forced) {
      let direct: LocalReply | null = null
      try {
        direct = module.direct?.(prompt) ?? null
      } catch (err) {
        console.warn('[бип] прямой ответ не собрался:', err)
      }
      if (direct && direct.say.trim()) {
        answered(localAsk(direct, 'direct'), mode, prompt, false)
        return
      }
    }

    // Офлайн — ответ модуля, если он умеет, а не молчащая кнопка.
    if (!navigator.onLine) {
      fallback(prompt, mode, new AssistError('Нет интернета. Бип сейчас не слышит — попробуй, когда сеть вернётся.'))
      return
    }

    setState({ kind: 'thinking' })
    // Внутри приложения на iOS письмо относит нативная часть: у страницы
    // там нет своей сессии, а у приложения есть (native/assist-bridge.ts).
    const native = hasNativeAssist()
    const who = native ? 'native' : await whoAmI()
    if (!who) {
      // Вход — не то, что ребёнок может сделать, и не то, за чем его надо
      // куда-то посылать. Отвечаем тем, что знаем сами, или говорим, что
      // Бип сейчас не слышит, и всё.
      fallback(prompt, mode, new AssistError('Я тебя сейчас не слышу. Попробуй попозже.', false, 'нет входа'))
      return
    }

    lastSentAt = Date.now()
    const t0 = performance.now()

    try {
      const input: AskInput = {
        childId: currentChild() || null,
        moduleId: module.id,
        moduleVersion: module.version,
        lessonId: module.lessonId,
        mode,
        prompt,
        snapshot: module.snapshot(),
        history,
      }
      const reply = native ? await nativeAsk(input) : await waitAsk(who, await sendAsk(who, input))
      measure(Math.round(performance.now() - t0), reply)
      answered(reply, mode, prompt)
    } catch (err) {
      const error = err instanceof AssistError ? err : new AssistError('Не получилось спросить. Попробуй ещё раз.')
      fallback(prompt, mode, error)
    }
  }

  /**
   * Ребёнок сказал «да». Вызовы применяются по одному, с фразой и паузой:
   * правка, появившаяся мгновенно и целиком, — это не «мне помогли», это
   * «за меня сделали».
   */
  async function apply(calls: readonly ToolCall[]): Promise<void> {
    setState({ kind: 'applying', text: 'Сейчас…' })
    const sorry = 'Не получилось поменять. Попробуй сам, как я сказал.'
    try {
      const applied = await module.apply(calls, async (text, focus) => {
        setState({ kind: 'applying', text })
        speak(text, { force: true })
        if (focus !== undefined) module.focus(focus)
        await sleep(STEP_MS)
      })
      undoAvailable = applied.ok ? applied.undo : null
      const said = applied.ok ? 'Готово! Запусти и проверь.' : applied.why ?? sorry
      setState(applied.ok ? { kind: 'applied', undo: applied.undo } : { kind: 'failed', error: new AssistError(said) })
      speak(said, { force: true })
      sfx(applied.ok ? 'ok' : 'nope')
    } catch (err) {
      console.warn('[бип] apply', err)
      setState({ kind: 'failed', error: new AssistError(sorry) })
      speak(sorry, { force: true })
      sfx('nope')
    }
  }

  async function undo(): Promise<void> {
    if (!undoAvailable) return
    await undoAvailable()
    undoAvailable = null
    module.focus(null)
    ringOff()
    speak('Вернул как было.', { force: true })
    setState({ kind: 'idle' })
  }

  /*
   * Ребёнок пошёл дальше: запустил программу или поправил сам. Кнопка
   * «верни как было» после этого вернула бы не то, что он помнит, — прячем.
   */
  const stopSettled = module.onSettled(() => {
    undoAvailable = null
    if (state.kind === 'applied') setState({ kind: 'idle' })
  })

  render()

  return {
    show() {
      fab.hidden = false
    },
    open() {
      fab.hidden = false
      if (!open) fab.click()
    },
    hide() {
      fab.hidden = true
      open = false
      module.focus(null)
      ringOff()
      render()
    },
    destroy() {
      stopSettled()
      ringOff()
      fab.remove()
      panel.remove()
    },
  }
}

/**
 * Замер задержки: то, ради чего очередь могла бы проиграть HTTP-запросу.
 * В консоль и в `window.__assist`, чтобы смотреть на живом уроке без
 * дополнительной обвязки: сколько всего, сколько из этого модель, попал ли
 * кэш подсказки.
 */
function measure(totalMs: number, ask: Ask): void {
  const queueMs = ask.startedAt && ask.at ? ask.startedAt.toMillis() - ask.at.toMillis() : null
  const stat = { totalMs, queueMs, modelMs: ask.modelMs, model: ask.usage?.model, cacheRead: ask.usage?.cacheRead, input: ask.usage?.input, dropped: ask.dropped }
  ;(window as unknown as { __assist: { last: unknown; all: unknown[] } }).__assist ??= { last: null, all: [] }
  const w = (window as unknown as { __assist: { last: unknown; all: unknown[] } }).__assist
  w.last = stat
  w.all.push(stat)
  console.info(`[бип] ответ за ${totalMs} мс: до воркера ${queueMs ?? '?'} мс, модель ${ask.modelMs ?? '?'} мс (${ask.usage?.model ?? '?'}), кэш ${ask.usage?.cacheRead ?? 0}/${ask.usage?.input ?? 0}`)
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

function esc(text: string): string {
  const div = document.createElement('div')
  div.textContent = text
  return div.innerHTML
}
