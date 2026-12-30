/*
 * Домашняя библиотека игры: то, что одинаково в любой игре ребёнка.
 *
 * Едет в песочницу файлом `/kit.js` рядом с `/room.js` и `/index.js` (см.
 * `sandbox.ts`). Наш код, не модели: строитель его импортирует, но не пишет.
 *
 * Зачем. У строителя шестнадцать тысяч токенов на игру, и половину из них он
 * раз за разом тратит на одно и то же: завести WebGLRenderer, посчитать
 * ресайз, собрать пул частиц, синтезировать писк из осциллятора, потрясти
 * камеру. Это не игра — это обвязка, и она одинаковая. Написанная нами один
 * раз, она освобождает половину места под то, ради чего ребёнок пришёл:
 * героя, правила и изюминку. Заодно исчезает целый класс поломок — забытый
 * cancelAnimationFrame, мыльная картинка без devicePixelRatio, AudioContext,
 * который браузер не включил без жеста.
 *
 * Обычный JavaScript: файл исполняет бандлер внутри айфрейма, а не наша
 * сборка. Никаких импортов из нашего кода — их там нет.
 */

import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

/* ─────────────────────────────────────────────────────────────── палитры */

/*
 * Пять готовых наборов. Каждый цвет назван по роли: небо, туман, герой,
 * предмет, враг, акцент. Модель, которой не дали палитру, берёт красный,
 * зелёный и синий — три чистых цвета рядом выглядят как школьная поделка
 * независимо от того, что ими нарисовано.
 */
const PALETTES = {
  sunset: { sky: '#2b1055', fog: '#7597de', hero: '#ff6b9d', item: '#ffe66d', enemy: '#ffb56b', accent: '#ffffff' },
  neon: { sky: '#050514', fog: '#12123a', hero: '#00f5d4', item: '#fee440', enemy: '#f15bb5', accent: '#ffffff' },
  candy: { sky: '#ffd6e8', fog: '#fff0f6', hero: '#a06cd5', item: '#ff8fab', enemy: '#4cc9f0', accent: '#3a2e4f' },
  deep: { sky: '#03045e', fog: '#0077b6', hero: '#90e0ef', item: '#caf0f8', enemy: '#00b4d8', accent: '#ffffff' },
  forest: { sky: '#1b3a2f', fog: '#2d6a4f', hero: '#f4a261', item: '#ffe8d6', enemy: '#74c69d', accent: '#ffffff' },
}

/**
 * Палитра по имени.
 *
 * Цвета названы по РОЛИ, а не по номеру, и это не украшательство. Пока
 * палитра отдавалась массивом, модель брала из него `num[0]` для героя —
 * а нулевой цвет в наборе всегда самый тёмный, потому что он для неба.
 * Корабль выходил чёрным на чёрном: игра собиралась, работала, считала очки
 * и была не видна. Роль перепутать нельзя: `hero` — это герой.
 *
 * `.hex` — строки для Tailwind и HTML, `.num` — числа для three.js.
 */
export function palette(name = 'sunset') {
  const p = PALETTES[name] ?? PALETTES.sunset
  const num = (h) => Number('0x' + h.slice(1))
  return {
    name: PALETTES[name] ? name : 'sunset',
    hex: { ...p },
    sky: num(p.sky),
    fog: num(p.fog),
    hero: num(p.hero),
    item: num(p.item),
    enemy: num(p.enemy),
    accent: num(p.accent),
    /** Все цвета числами — на случай, когда нужен просто «ещё один цвет». */
    num: [num(p.hero), num(p.item), num(p.enemy), num(p.accent)],
  }
}

/* ─────────────────────────────────────────────────────────────────── звук */

/*
 * Осциллятор вместо файлов: файлов взять негде. Контекст заводится лениво и
 * только внутри жеста — иначе браузер его глушит, и это выглядит как «звук
 * не работает», хотя код исправен.
 */
let ctx = null
let muted = false

function ac() {
  if (!ctx) {
    const C = window.AudioContext || window.webkitAudioContext
    if (!C) return null
    ctx = new C()
  }
  if (ctx.state === 'suspended') ctx.resume()
  return ctx
}

function tone(freq, ms, type = 'sine', gain = 0.15) {
  if (muted) return
  const a = ac()
  if (!a) return
  const osc = a.createOscillator()
  const g = a.createGain()
  osc.type = type
  osc.frequency.setValueAtTime(freq, a.currentTime)
  g.gain.setValueAtTime(gain, a.currentTime)
  g.gain.exponentialRampToValueAtTime(0.001, a.currentTime + ms / 1000)
  osc.connect(g).connect(a.destination)
  osc.start()
  osc.stop(a.currentTime + ms / 1000)
  return osc
}

export const sound = {
  /** Собрал предмет. */
  blip(step = 0) {
    tone(660 + step * 60, 120, 'triangle', 0.12)
  },
  /** Ударился. */
  boom() {
    const o = tone(160, 320, 'sawtooth', 0.18)
    if (o) o.frequency.exponentialRampToValueAtTime(50, ac().currentTime + 0.3)
  },
  /** Рекорд или победа: три ноты вверх. */
  win() {
    ;[523, 659, 784].forEach((f, i) => setTimeout(() => tone(f, 200, 'triangle', 0.14), i * 110))
  },
  /** Нажатие кнопки. */
  click() {
    tone(880, 60, 'square', 0.07)
  },
  /** Прыжок или взмах. */
  jump() {
    const o = tone(300, 160, 'sine', 0.12)
    if (o) o.frequency.exponentialRampToValueAtTime(700, ac().currentTime + 0.15)
  },
  get muted() {
    return muted
  },
  toggle() {
    muted = !muted
    if (!muted) sound.click()
    return muted
  },
}

/* ───────────────────────────────────────────────────────────────── частицы */

/*
 * Один THREE.Points на всю игру и кольцевой буфер внутри. Сто отдельных Mesh
 * на взрыв кладут планшет; здесь взрывов может быть сколько угодно, а на
 * сцене всегда один объект.
 */
export class Sparks {
  constructor(scene, { count = 400, size = 0.22 } = {}) {
    this.n = count
    this.pos = new Float32Array(count * 3)
    this.vel = new Float32Array(count * 3)
    this.life = new Float32Array(count)
    this.col = new Float32Array(count * 3)
    this.head = 0

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3))
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    this.geo = geo
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        sizeAttenuation: true,
      }),
    )
    this.points.frustumCulled = false
    scene.add(this.points)
    this.c = new THREE.Color()
    // Пока частиц нет, все они сидят далеко внизу и не видны.
    for (let i = 0; i < count; i++) this.pos[i * 3 + 1] = -9999
  }

  /** Вспышка из точки: цвет числом или строкой, n частиц, spread — разлёт. */
  burst(position, color = 0xffffff, n = 24, spread = 4) {
    this.c.set(color)
    for (let k = 0; k < n; k++) {
      const i = this.head = (this.head + 1) % this.n
      this.pos[i * 3] = position.x
      this.pos[i * 3 + 1] = position.y
      this.pos[i * 3 + 2] = position.z
      this.vel[i * 3] = (Math.random() - 0.5) * spread
      this.vel[i * 3 + 1] = (Math.random() - 0.2) * spread
      this.vel[i * 3 + 2] = (Math.random() - 0.5) * spread
      this.col[i * 3] = this.c.r
      this.col[i * 3 + 1] = this.c.g
      this.col[i * 3 + 2] = this.c.b
      this.life[i] = 0.7 + Math.random() * 0.5
    }
  }

  /** Шаг: зови из onFrame. */
  step(dt, gravity = -6) {
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) continue
      this.life[i] -= dt
      this.vel[i * 3 + 1] += gravity * dt
      this.pos[i * 3] += this.vel[i * 3] * dt
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt
      const f = Math.max(0, this.life[i])
      this.col[i * 3] *= 0.985
      this.col[i * 3 + 1] *= 0.985
      this.col[i * 3 + 2] *= 0.985
      if (f <= 0) this.pos[i * 3 + 1] = -9999
    }
    this.geo.attributes.position.needsUpdate = true
    this.geo.attributes.color.needsUpdate = true
  }
}

/* ────────────────────────────────────────────────────────────────── тряска */

/*
 * Тряска живёт на камере, а не на CSS: сдвиг CSS у контейнера рвёт попадания
 * мыши и на планшете дёргает всю страницу.
 */
const shakes = new WeakMap()

export function shake(camera, power = 0.4) {
  const s = shakes.get(camera) ?? { power: 0, base: camera.position.clone() }
  s.power = Math.min(1.5, s.power + power)
  shakes.set(camera, s)
}

/** Зови из onFrame после того, как поставил камеру на её честное место. */
export function shakeStep(camera, dt) {
  const s = shakes.get(camera)
  if (!s || s.power <= 0.001) return
  s.power *= Math.pow(0.02, dt)
  camera.position.x += (Math.random() - 0.5) * s.power
  camera.position.y += (Math.random() - 0.5) * s.power
}

/* ────────────────────────────────────────────────────────────── сцена и цикл */

/**
 * Готовая трёхмерная сцена и цикл кадров.
 *
 * Возвращает `{ view, scene, camera, renderer, ready }`, и главное здесь —
 * `view`: это уже готовый элемент <div>, который игра вставляет в свою
 * разметку как есть. Отдавать наружу `ref` было бы честнее, но проверка
 * показала, чем это кончается: модель, которой вернули `ref`, пишет
 * `{three.div}`, `<div ref={three}>` и ещё три варианта, и игра открывается
 * пустым экраном без единой ошибки в консоли. Готовый элемент вставить
 * неправильно почти невозможно.
 *
 * `onFrame(dt, t, api)` зовётся каждый кадр: dt в секундах и зажат сверху
 * 50 мс, чтобы после свёрнутой вкладки мир не прыгнул на минуту вперёд.
 * В `api` лежат scene, camera, renderer и источники света.
 */
export function useThree(onFrame, opts = {}) {
  const {
    sky = 0x0b1030,
    fog = 0x0b1030,
    fogDensity = 0.035,
    fov = 60,
    camera: camPos = [0, 3, 8],
  } = opts

  const ref = useRef(null)
  const box = useRef({})
  const frame = useRef(onFrame)
  frame.current = onFrame
  const [ready, setReady] = useState(false)

  useEffect(() => {
    const host = ref.current
    if (!host) return

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false })
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.domElement.style.display = 'block'
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(sky)
    if (fogDensity > 0) scene.fog = new THREE.FogExp2(fog, fogDensity)

    const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, 500)
    camera.position.set(camPos[0], camPos[1], camPos[2])

    // Три источника: солнце, заполняющий и цветной подсвет снизу. Один свет
    // делает любую сцену плоской, сколько бы геометрии в ней ни было.
    const sun = new THREE.DirectionalLight(0xffffff, 2.2)
    sun.position.set(4, 8, 5)
    const ambient = new THREE.AmbientLight(0xffffff, 0.55)
    const rim = new THREE.PointLight(fog, 1.4, 60)
    rim.position.set(-5, 2, -6)
    scene.add(sun, ambient, rim)

    const resize = () => {
      const w = host.clientWidth || 1
      const h = host.clientHeight || 1
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(host)

    Object.assign(box.current, { scene, camera, renderer, sun, ambient, rim })
    setReady(true)

    let raf = 0
    let last = performance.now()
    const loop = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      frame.current?.(dt, now / 1000, box.current)
      shakeStep(camera, dt)
      renderer.render(scene, camera)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      renderer.dispose()
      if (renderer.domElement.parentNode === host) host.removeChild(renderer.domElement)
    }
    // Сцена заводится один раз: настройки читаются на старте и потом не
    // меняются. Иначе каждая перерисовка React пересоздавала бы мир.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return {
    /** Вставь это в разметку игры как есть: <div className="w-full h-full">{three.view}</div> */
    view: React.createElement('div', { ref, className: 'absolute inset-0' }),
    ref,
    ready,
    get scene() { return box.current.scene },
    get camera() { return box.current.camera },
    get renderer() { return box.current.renderer },
  }
}

/* ─────────────────────────────────────────────────────────────── управление */

/*
 * Игра ребёнка открывается на трёх разных вещах: телефон в руке, iPad на столе,
 * ноутбук с клавиатурой. Модель, которой сказали «сделай и касание тоже»,
 * пишет управление стрелками и в лучшем случае «тап — прыжок»; на планшете
 * такой бегун не бегает влево, а на телефоне кнопки налезают на счёт.
 *
 * Поэтому управление одно на все устройства и сделано здесь. Экранные кнопки
 * (`Pad`) не зовут игру напрямую — они шлют в окно те же `keydown`/`keyup`,
 * что и настоящая клавиатура. Игра пишет логику один раз, по клавишам
 * (`useKeys`), и одинаково работает под пальцем и под клавиатурой. На
 * устройстве без касания кнопки не рисуются вовсе.
 */

/** Есть ли у устройства палец. iPad с клавиатурой — тоже да. */
export const touch = typeof window !== 'undefined' &&
  ((window.matchMedia && window.matchMedia('(pointer: coarse)').matches) || navigator.maxTouchPoints > 0)

const CODES = { ' ': 'Space', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', Enter: 'Enter' }
const codeOf = (key) => CODES[key] ?? (key.length === 1 ? 'Key' + key.toUpperCase() : key)

/** Нажать или отпустить клавишу так, как это сделала бы клавиатура. */
export function press(key, down = true) {
  window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { key, code: codeOf(key), bubbles: true }))
}

const HELD = {}
if (typeof window !== 'undefined') {
  const scroll = new Set([' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'])
  window.addEventListener('keydown', (e) => {
    HELD[e.key] = true
    if (e.code === 'Space') HELD[' '] = true
    if (scroll.has(e.key) && e.target === document.body) e.preventDefault()
  })
  window.addEventListener('keyup', (e) => {
    HELD[e.key] = false
    if (e.code === 'Space') HELD[' '] = false
  })
  // Ушёл из вкладки с зажатой кнопкой — без этого герой бежит сам вечно.
  window.addEventListener('blur', () => { for (const k in HELD) HELD[k] = false })
}

/**
 * Что сейчас зажато — с клавиатуры и с экранных кнопок одинаково.
 * `const keys = useKeys()` и в кадре `if (keys.ArrowLeft) ...`, `if (keys[' ']) ...`.
 * Объект живой: в useRef класть не нужно, читать можно прямо из цикла.
 */
export function useKeys() {
  return HELD
}

const PAD_ARROWS = {
  lr: [['ArrowLeft', '◀'], ['ArrowRight', '▶']],
  ud: [['ArrowUp', '▲'], ['ArrowDown', '▼']],
  all: [['ArrowUp', '▲'], ['ArrowLeft', '◀'], ['ArrowRight', '▶'], ['ArrowDown', '▼']],
}

function padButton(key, label, size, extra = {}) {
  // Зажатость — на самой кнопке, а не в замыкании: игра перерисовывается на
  // каждое очко, и новое замыкание не знало бы, что палец ещё держит кнопку.
  const up = (e) => {
    const el = e.currentTarget
    if (el.dataset.held !== '1') return
    el.dataset.held = ''
    el.style.transform = ''
    press(key, false)
  }
  return React.createElement('button', {
    key,
    type: 'button',
    'aria-label': label,
    onPointerDown: (e) => {
      // Не даём касанию кнопки дойти до onPointerDown поля: иначе «Прыжок» ещё и «тап по полю».
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      e.currentTarget.dataset.held = '1'
      e.currentTarget.style.transform = 'scale(0.92)'
      press(key, true)
    },
    onPointerUp: up,
    onPointerCancel: up,
    onLostPointerCapture: up,
    onContextMenu: (e) => e.preventDefault(),
    style: {
      width: size, height: size, borderRadius: 999, border: '3px solid rgba(255,255,255,0.55)',
      background: 'rgba(255,255,255,0.18)', color: '#fff', fontSize: size * 0.36, fontWeight: 900,
      display: 'grid', placeItems: 'center', touchAction: 'none', userSelect: 'none',
      WebkitUserSelect: 'none', WebkitTapHighlightColor: 'transparent', pointerEvents: 'auto',
      backdropFilter: 'blur(2px)', transition: 'transform 60ms', lineHeight: 1, padding: 0,
      ...extra,
    },
  }, label)
}

/** Джойстик: тянешь палец от центра — зажимаются стрелки в ту сторону. */
function Stick({ size }) {
  const knob = useRef(null)
  const state = useRef({ id: null, cx: 0, cy: 0, on: {} })
  const set = (dx, dy) => {
    const s = state.current
    const dead = size * 0.18
    const want = { ArrowLeft: dx < -dead, ArrowRight: dx > dead, ArrowUp: dy < -dead, ArrowDown: dy > dead }
    for (const k in want) {
      if (!!s.on[k] !== want[k]) { s.on[k] = want[k]; press(k, want[k]) }
    }
    const r = size * 0.32
    const len = Math.hypot(dx, dy) || 1
    const k = Math.min(1, r / len)
    if (knob.current) knob.current.style.transform = `translate(${dx * k}px, ${dy * k}px)`
  }
  const end = () => { state.current.id = null; set(0, 0) }
  return React.createElement('div', {
    onPointerDown: (e) => {
      // Не даём касанию кнопки дойти до onPointerDown поля: иначе «Прыжок» ещё и «тап по полю».
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.setPointerCapture?.(e.pointerId)
      const b = e.currentTarget.getBoundingClientRect()
      Object.assign(state.current, { id: e.pointerId, cx: b.left + b.width / 2, cy: b.top + b.height / 2 })
      set(e.clientX - state.current.cx, e.clientY - state.current.cy)
    },
    onPointerMove: (e) => {
      if (state.current.id !== e.pointerId) return
      set(e.clientX - state.current.cx, e.clientY - state.current.cy)
    },
    onPointerUp: end,
    onPointerCancel: end,
    onContextMenu: (e) => e.preventDefault(),
    style: {
      width: size, height: size, borderRadius: 999, position: 'relative', touchAction: 'none',
      border: '3px solid rgba(255,255,255,0.45)', background: 'rgba(255,255,255,0.12)', pointerEvents: 'auto',
    },
  }, React.createElement('div', {
    ref: knob,
    style: {
      position: 'absolute', left: '50%', top: '50%', width: size * 0.42, height: size * 0.42,
      margin: -size * 0.21, borderRadius: 999, background: 'rgba(255,255,255,0.6)', pointerEvents: 'none',
    },
  }))
}

/**
 * Экранные кнопки для пальца. Слева — движение, справа — действия.
 *
 *   <Pad move="lr" buttons={[{ key: ' ', label: 'Прыжок' }]} hidden={screen !== 'play'} />
 *
 * move: 'lr' (◀ ▶), 'ud' (▲ ▼), 'all' (крестик), 'stick' (джойстик), null (без движения).
 * buttons: до трёх кнопок справа, каждая шлёт свою клавишу.
 * На устройстве без касания ничего не рисует, если не передать always.
 * Размер кнопок сам подстраивается под экран: крупно на iPad, помещается на телефоне.
 */
export function Pad({ move = 'lr', buttons = [], hidden = false, always = false }) {
  const [box, setBox] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }))
  useEffect(() => {
    const on = () => setBox({ w: window.innerWidth, h: window.innerHeight })
    window.addEventListener('resize', on)
    return () => window.removeEventListener('resize', on)
  }, [])
  // Отпустить всё при скрытии: иначе стрелка «залипает» между экранами.
  useEffect(() => {
    if (!hidden) return
    for (const k in HELD) if (HELD[k]) press(k, false)
  }, [hidden])
  if (hidden || !(touch || always)) return null

  const size = Math.round(Math.max(64, Math.min(96, Math.min(box.w, box.h) * 0.16)))
  const gap = Math.round(size * 0.18)
  const edge = Math.round(size * 0.3)
  const layer = { position: 'absolute', bottom: edge, display: 'flex', gap, alignItems: 'flex-end', pointerEvents: 'none', zIndex: 30 }

  let left = null
  if (move === 'stick') left = React.createElement(Stick, { size: size * 1.7 })
  else if (move === 'all') {
    const [u, l, r, d] = PAD_ARROWS.all
    left = React.createElement('div', {
      style: { display: 'grid', gridTemplateColumns: `repeat(3, ${size}px)`, gap: gap / 2, pointerEvents: 'none' },
    },
    React.createElement('span'), padButton(u[0], u[1], size), React.createElement('span'),
    padButton(l[0], l[1], size), React.createElement('span'), padButton(r[0], r[1], size),
    React.createElement('span'), padButton(d[0], d[1], size), React.createElement('span'))
  } else if (PAD_ARROWS[move]) {
    left = PAD_ARROWS[move].map(([k, label]) => padButton(k, label, size))
  }

  const right = buttons.slice(0, 3).map((b, i) =>
    padButton(b.key, b.label, i === 0 ? size * 1.2 : size, { fontSize: Math.max(14, size * 0.2), padding: 4 }))

  return React.createElement(React.Fragment, null,
    left && React.createElement('div', { style: { ...layer, left: edge } }, left),
    right.length > 0 && React.createElement('div', { style: { ...layer, right: edge, flexDirection: 'row-reverse' } }, right),
  )
}

/**
 * Меньшая сторона поля в «клетках»: во сколько раз мир надо уменьшить, чтобы
 * он влез и в телефон стоя, и в ноутбук лёжа. `fit(w, h, 16, 9)` — масштаб
 * для мира шириной 16 и высотой 9 условных единиц.
 */
export function fit(w, h, worldW, worldH) {
  return Math.min(w / worldW, h / worldH)
}

/* ─────────────────────────────────────────────────────────────── строители */

/**
 * Персонаж из примитивов: тело, глаза и по желанию уши, крылья, хвост.
 * Возвращает THREE.Group, который уже умеет «дышать» через bob().
 */
export function creature({ color = 0xff6b9d, size = 1, eyes = true, ears = 0, tail = false } = {}) {
  const g = new THREE.Group()
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.45, metalness: 0.1, flatShading: true })
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(size * 0.6, 1), mat)
  g.add(body)

  if (eyes) {
    const white = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.2 })
    const dark = new THREE.MeshBasicMaterial({ color: 0x161629 })
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(size * 0.17, 12, 12), white)
      e.position.set(s * size * 0.24, size * 0.18, size * 0.5)
      const p = new THREE.Mesh(new THREE.SphereGeometry(size * 0.08, 8, 8), dark)
      p.position.set(0, 0, size * 0.11)
      e.add(p)
      g.add(e)
    }
  }
  for (let i = 0; i < ears; i++) {
    const ear = new THREE.Mesh(new THREE.ConeGeometry(size * 0.16, size * 0.42, 5), mat)
    ear.position.set((i % 2 ? 1 : -1) * size * 0.3, size * 0.6, 0)
    ear.rotation.z = (i % 2 ? -1 : 1) * 0.25
    g.add(ear)
  }
  if (tail) {
    const t = new THREE.Mesh(new THREE.ConeGeometry(size * 0.2, size * 0.8, 6), mat)
    t.position.set(0, size * 0.1, -size * 0.6)
    t.rotation.x = Math.PI / 2.4
    g.add(t)
  }
  return g
}

/** Покачивание: зови из onFrame, и объект перестанет быть мёртвым. */
export function bob(obj, t, { amp = 0.12, speed = 3, tilt = 0 } = {}) {
  obj.position.y += Math.sin(t * speed) * amp * 0.02
  obj.rotation.z = Math.sin(t * speed * 0.7) * 0.06 + tilt
}

/** Бесконечная земля в клетку: дешёвый способ дать миру пол и скорость. */
export function ground(scene, { color = 0x2d6a4f, grid = 0x74c69d, size = 200 } = {}) {
  const g = new THREE.Group()
  const plane = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({ color, roughness: 0.95 }),
  )
  plane.rotation.x = -Math.PI / 2
  const lines = new THREE.GridHelper(size, size / 4, grid, grid)
  lines.material.transparent = true
  lines.material.opacity = 0.25
  lines.position.y = 0.01
  g.add(plane, lines)
  scene.add(g)
  return g
}
