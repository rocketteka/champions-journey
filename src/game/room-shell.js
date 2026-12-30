/*
 * Объект `room`: всё, что игра видит из мультиплеера.
 *
 * Этот файл едет внутрь песочницы файлом `/room.js` — вместе с `/index.js`,
 * поверх файлов модели (см. `sandbox.ts`, «обвязка побеждает»). Здесь нет ни
 * сети, ни ключей, ни Firestore: соединение живёт на нашей странице, а сюда
 * приходят только сообщения через postMessage. Поэтому транспорт можно
 * поменять целиком, не тронув ни одной уже сделанной ребёнком игры.
 *
 * Обычный JavaScript, а не TypeScript, — нарочно: файл исполняет бандлер
 * внутри айфрейма, а не наша сборка, и ему нужен готовый код. Страница
 * подхватывает его как текст (`?raw`).
 *
 * Правило, которое держит весь мультиплеер: ГОСТЬ НЕ СИМУЛИРУЕТ НИЧЕГО.
 * Ведущий считает мир и шлёт снимок, гость рисует `room.world` и шлёт своё
 * состояние. Для модели это превращает «напиши мультиплеер» в «оберни цикл в
 * проверку `room.isHost`».
 */

const CJ = 'cj-room'

/*
 * Пределы те же, что на странице (`net/types.ts`). Дублируются, потому что
 * этот файл не может ничего импортировать из нашего кода: он живёт в чужом
 * origin. Страница всё равно проверит своё, здесь ограничение — вежливость:
 * не заваливать канал из цикла с ошибкой.
 */
const SENDS_PER_SECOND = 20
const SCORES_PER_SECOND = 1
/*
 * Насколько «в прошлом» рисуются другие игроки. Два интервала отправки: за это
 * время почти всегда успевает приехать следующая точка, и между двумя точками
 * можно провести прямую вместо того, чтобы прыгать. Модель про это не знает и
 * знать не должна — она просто читает `room.others` каждый кадр.
 */
const LAG_MS = 100
/** Точка старше этого — устарела, дальше неё не тянем. */
const STALE_MS = 400

/*
 * Обвязка живёт в одном экземпляре на окно. Бандлер перезапускает `/index.js`
 * на каждую правку, а слушатель сообщений и состояние игроков переживать
 * перезапуск обязаны: иначе после правки руками пропадал бы второй игрок.
 */
const shared = (window.__cjRoom = window.__cjRoom || { room: null })

function makeRoom() {
  /** Кому отвечать. Узнаём из первого `hello`: отвечать «всем» нельзя. */
  let parentOrigin = null
  let me = { id: 'me', name: 'Ты', champion: 'bolt' }
  let isHost = true
  let shape = 'solo'
  let started = false
  /** id -> { info, score, samples: [{ t, s }] } */
  const peers = new Map()
  let world = {}
  let turnHolder = null
  const handlers = { join: [], leave: [], start: [] }

  const post = (msg) => {
    if (!parentOrigin) return
    window.parent.postMessage({ cj: CJ, ...msg }, parentOrigin)
  }

  const emit = (event, arg) => {
    for (const fn of handlers[event] || []) {
      try {
        fn(arg)
      } catch (err) {
        // Обработчик игры упал — это её дело, а не наше: следующее событие
        // всё равно должно дойти до остальных обработчиков.
        console.error(err)
      }
    }
  }

  // ─── дроссели ──────────────────────────────────────────────────────────────

  /**
   * Не чаще N раз в секунду, но последнее значение не теряется: если игра
   * зовёт `send` шестьдесят раз в секунду, уходит каждое третье, и всегда
   * самое свежее. Состояние, а не события, поэтому пропуски безвредны.
   */
  function throttle(perSecond, fn) {
    const gap = 1000 / perSecond
    let last = 0
    let timer = null
    let pending
    const flush = () => {
      timer = null
      last = Date.now()
      fn(pending)
      pending = undefined
    }
    return (value) => {
      pending = value
      if (timer) return
      const wait = gap - (Date.now() - last)
      if (wait <= 0) flush()
      else timer = setTimeout(flush, wait)
    }
  }

  const sendState = throttle(SENDS_PER_SECOND, (s) => post({ type: 'send', s }))
  const sendWorld = throttle(SENDS_PER_SECOND, (w) => post({ type: 'world', w }))
  const sendScore = throttle(SCORES_PER_SECOND, (score) => post({ type: 'score', score }))

  /*
   * Повтор последнего состояния сам по себе, пока идёт партия.
   *
   * Быстрый канал теряет пакеты, и игра, которая шлёт состояние только когда
   * оно изменилось (ход в крестиках-ноликах — один раз), могла бы потерять
   * его насовсем. Повтор раз в 200 мс закрывает это без надёжного канала:
   * состояние — идемпотентно, лишняя копия ничего не ломает.
   */
  let lastState = null
  let lastWorld = null
  setInterval(() => {
    if (!started) return
    if (lastState) post({ type: 'send', s: lastState })
    if (isHost && lastWorld) post({ type: 'world', w: lastWorld })
  }, 200)

  // ─── сглаживание ───────────────────────────────────────────────────────────

  /**
   * Состояние другого игрока на «сейчас минус LAG_MS».
   *
   * Числа тянутся линейно между двумя соседними точками, всё остальное берётся
   * из более поздней. Если свежих точек нет — последняя как есть, без
   * предсказания: экстраполяция при обрыве уводит героя в стену.
   */
  function smoothed(entry) {
    const samples = entry.samples
    const latest = samples[samples.length - 1]
    if (!latest) return {}
    const at = performance.now() - LAG_MS
    if (samples.length < 2 || latest.t <= at || performance.now() - latest.t > STALE_MS) return latest.s
    let a = samples[0]
    let b = latest
    for (let i = samples.length - 1; i > 0; i--) {
      if (samples[i - 1].t <= at) {
        a = samples[i - 1]
        b = samples[i]
        break
      }
    }
    const span = b.t - a.t
    const k = span > 0 ? Math.min(1, Math.max(0, (at - a.t) / span)) : 1
    const out = { ...b.s }
    for (const key of Object.keys(b.s)) {
      const x = a.s[key]
      const y = b.s[key]
      if (typeof x === 'number' && typeof y === 'number') out[key] = x + (y - x) * k
    }
    return out
  }

  /** Список игроков — один и тот же объект на кадр, чтобы игра не пересоздавала массивы зря. */
  let othersCache = { at: -1, list: [] }
  function others() {
    const now = performance.now()
    if (othersCache.at === now) return othersCache.list
    const list = []
    for (const entry of peers.values()) {
      list.push({ ...smoothed(entry), id: entry.info.id, name: entry.info.name, champion: entry.info.champion, score: entry.score })
    }
    othersCache = { at: now, list }
    return list
  }

  // ─── сообщения со страницы ────────────────────────────────────────────────

  function addPeer(info) {
    if (peers.has(info.id)) return
    peers.set(info.id, { info, score: 0, samples: [] })
    if (started) emit('join', { ...info })
  }

  window.addEventListener('message', (e) => {
    if (e.source !== window.parent) return
    const m = e.data
    if (!m || m.cj !== CJ) return

    if (m.type === 'hello') {
      parentOrigin = e.origin
      me = m.me
      isHost = m.isHost
      shape = m.shape
      started = m.started
      // Снимок заменяет список, но не точки уже известных игроков: страница
      // представляется заново и на каждый перезапуск `/index.js`, а сглаживание
      // не должно на этом дёргаться.
      for (const id of [...peers.keys()]) if (!m.peers.some((p) => p.id === id)) peers.delete(id)
      for (const p of m.peers) if (!peers.has(p.id)) peers.set(p.id, { info: p, score: 0, samples: [] })
      return
    }
    // Всё остальное — только от того, кто представился. Чужая страница,
    // вложившая нас в свой айфрейм, дальше `hello` не пройдёт: `hello` тоже
    // принимается лишь от `window.parent`, а он у нас один.
    if (!parentOrigin || e.origin !== parentOrigin) return

    switch (m.type) {
      case 'join':
        addPeer(m.peer)
        break
      case 'leave': {
        const entry = peers.get(m.id)
        if (!entry) break
        peers.delete(m.id)
        if (turnHolder === m.id) turnHolder = null
        emit('leave', { ...entry.info })
        break
      }
      case 'start':
        if (started) break
        started = true
        emit('start')
        break
      case 'state': {
        const entry = peers.get(m.from)
        if (!entry) break
        entry.samples.push({ t: performance.now(), s: m.s })
        // Три точки: текущая, предыдущая и одна в запас на неровную доставку.
        if (entry.samples.length > 3) entry.samples.shift()
        break
      }
      case 'world':
        if (!isHost) world = m.w
        break
      case 'turn':
        turnHolder = m.holder
        break
      case 'score': {
        const entry = peers.get(m.id)
        if (entry) entry.score = m.score
        break
      }
    }
  })

  // ─── сам объект ───────────────────────────────────────────────────────────

  const room = {
    get isHost() {
      return isHost
    },
    get me() {
      return { ...me }
    },
    get others() {
      return others()
    },
    /** Один — пока партия не началась или все ушли. Игра тогда ведёт себя как обычная. */
    get alone() {
      return !started || peers.size === 0
    },
    get shape() {
      return shape
    },
    get started() {
      return started
    },
    send(state) {
      if (!state || typeof state !== 'object') return
      lastState = state
      if (started) sendState(state)
    },
    setWorld(obj) {
      if (!isHost || !obj || typeof obj !== 'object') return
      world = obj
      lastWorld = obj
      if (started) sendWorld(obj)
    },
    get world() {
      return world
    },
    turn: {
      /** Одному — ход всегда мой: игра без второго игрока обязана работать. */
      get isMine() {
        return room.alone || turnHolder === me.id
      },
      get who() {
        return room.alone ? me.id : turnHolder
      },
      end() {
        if (room.alone) return
        if (turnHolder !== me.id) return
        // Сразу отдаём ход, не дожидаясь ответа: иначе между `end()` и ответом
        // ведущего игра успела бы сделать второй ход.
        turnHolder = null
        post({ type: 'turnEnd' })
      },
    },
    score(n) {
      const value = Number(n)
      if (!Number.isFinite(value)) return
      sendScore(Math.round(value))
    },
    on(event, fn) {
      if (handlers[event] && typeof fn === 'function') handlers[event].push(fn)
      return () => room.off(event, fn)
    },
    off(event, fn) {
      const list = handlers[event]
      if (!list) return
      const i = list.indexOf(fn)
      if (i >= 0) list.splice(i, 1)
    },
  }

  // Страница могла отправить `hello` раньше, чем мы повесили слушатель, —
  // маячок просит повторить. В нём нет данных, поэтому адресат — любой.
  window.parent.postMessage({ cj: CJ, type: 'ready' }, '*')

  return room
}

if (!shared.room) shared.room = makeRoom()

const room = shared.room
window.room = room

export default room
