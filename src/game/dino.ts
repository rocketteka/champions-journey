/**
 * Дино — игра на время ожидания.
 *
 * Модель пишет игру двадцать-сорок секунд. Для восьмилетки это очень долго:
 * он уже нажал кнопку, и всё, что ему предлагалось раньше, — смотреть на
 * ползущую полосу. Полоса осталась (она в левой колонке, вместе с ходом
 * работы), но правую половину экрана занимает не она, а игра, в которую можно
 * играть прямо сейчас.
 *
 * Почему именно динозаврик из браузера без интернета: его знают все, он
 * объясняется одной фразой («перепрыгни кактус»), управляется одной кнопкой и
 * не требует ни чтения, ни выбора сложности. Ребёнок, который зашёл сюда
 * впервые, разберётся в нём за полторы секунды и не потратит на это ни капли
 * того внимания, которое нужно ему для своей игры.
 *
 * Почему трёхмерный: у нас уже стоит three.js ради мастерской моделей, и
 * объёмный динозавр среди объёмных кактусов в пустыне с летящими облаками —
 * это несравнимо интереснее серых пикселей, которые ребёнок видел в телефоне
 * сто раз. Стоит это одного динамического импорта: сама three приезжает
 * отдельным куском и только сюда, витрина от неё не тяжелеет (см.
 * `game-main.ts`, где модуль подгружается заранее, пока ребёнок печатает
 * просьбу).
 *
 * Правило, которое здесь важнее остального: игра **не должна мешать**. Она
 * умирает по `destroy()` вместе со всеми слушателями, не трогает клавиатуру,
 * пока ребёнок печатает в поле, и не издаёт ни звука, пока в неё не нажали.
 */

import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Fog,
  Group,
  Mesh,
  MeshStandardMaterial,
  MeshBasicMaterial,
  PerspectiveCamera,
  Scene,
  SphereGeometry,
  WebGLRenderer,
} from 'three'

/** Рекорд переживает вкладку: ребёнок возвращается сюда за каждой правкой. */
const BEST_KEY = 'cj.game.dino.best'

/*
 * Числа игры.
 *
 * Подбирались на слух, а не выводились: единственный критерий — «взрослый
 * перепрыгивает первые пять кактусов с первой попытки, ребёнок — со
 * второй-третьей». Слишком лёгкая игра надоедает за полминуты, слишком
 * тяжёлая обижает именно в тот момент, когда ребёнок и так ждёт.
 */
const GRAVITY = -32
const JUMP = 14.4
/** Скорость мира едет со счётом: игра растёт вместе с ним. */
const SPEED_FROM = 9
const SPEED_TO = 17
/** За сколько очков сложность доходит до предела. */
const RAMP = 400
/** Промежуток между препятствиями, в единицах мира: от и до, случайно. */
const GAP_FROM = 9
const GAP_TO = 16
/** С какого счёта в небе появляются птеродактили. */
const PTERO_FROM = 80
/** Через сколько очков день сменяется ночью и обратно — как в оригинале. */
const DAY_LENGTH = 300

const DINO_X = -5
const GROUND_Y = 0
const SPAWN_X = 22
const DESPAWN_X = -16

/** Тело динозавра для столкновений: ширина и рост стоя и пригнувшись. */
const DINO_W = 1.1
const DINO_H = 2.1
const DUCK_H = 1.15

/** Цвета мира. Свои, не темовые: игра — это отдельный мир, а не панель. */
const DAY_SKY = '#8fd8ff'
const NIGHT_SKY = '#1c2350'
const SAND = '#f2d59b'
const SAND_DARK = '#d9b978'
const CACTUS = '#3daa5c'
const CACTUS_DARK = '#2c8a47'
const DINO_BODY = '#5bc36a'
const DINO_BELLY = '#a6e3a1'
const PTERO = '#8f7bd4'

export interface Dino {
  destroy(): void
}

interface Obstacle {
  readonly group: Group
  /** Половина ширины по горизонтали — для столкновений. */
  readonly halfW: number
  /** Низ и верх препятствия по вертикали. */
  readonly bottom: number
  readonly top: number
  /** Птеродактиль машет крыльями, кактусу это не нужно. */
  readonly wings: Mesh[] | null
}

/**
 * Поднять игру внутри переданного узла.
 *
 * Наружу отдаётся один `destroy()` и больше ничего: снаружи про неё нечего
 * знать, а всё, что она умеет, ребёнок делает сам — пробелом или пальцем.
 */
export function dino(host: HTMLElement): Dino {
  const root = document.createElement('div')
  root.className = 'dino'
  root.tabIndex = 0

  const hud = document.createElement('div')
  hud.className = 'dino-hud'
  const scoreEl = document.createElement('b')
  const bestEl = document.createElement('i')
  hud.append(scoreEl, bestEl)

  const card = document.createElement('div')
  card.className = 'dino-card'

  root.append(hud, card)
  host.replaceChildren(root)

  // ── сцена ──────────────────────────────────────────────────────────────────

  const scene = new Scene()
  const sky = new Color(DAY_SKY)
  scene.background = sky
  // Туман съедает дальние кактусы до того, как они появятся из ниоткуда: без
  // него кактус возникает в кадре рывком, и это читается как подтормаживание.
  const fog = new Fog(sky.getHex(), 28, 48)
  scene.fog = fog

  const camera = new PerspectiveCamera(50, 1, 0.5, 100)
  camera.position.set(2.4, 2.9, 13.2)
  camera.lookAt(2, 2.3, 0)

  const ambient = new AmbientLight(0xffffff, 1.9)
  scene.add(ambient)
  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.position.set(6, 12, 14)
  scene.add(sun)

  const renderer = new WebGLRenderer({ antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  root.append(renderer.domElement)

  // Земля. Длинная плита под всем миром: игра боковая, вглубь смотреть не на что.
  const ground = new Mesh(
    new BoxGeometry(90, 3, 22),
    new MeshStandardMaterial({ color: SAND, roughness: 0.95 }),
  )
  ground.position.set(0, GROUND_Y - 1.5, -2)
  scene.add(ground)

  /**
   * Камешки на песке. Сами по себе ничего не значат, но без них ровная плита
   * не едет: скорость мира видна только по тому, что мимо что-то проносится.
   */
  const pebbleMaterial = new MeshStandardMaterial({ color: SAND_DARK, roughness: 1 })
  const pebbles = Array.from({ length: 26 }, (_, i) => {
    const pebble = new Mesh(new BoxGeometry(0.5 + (i % 3) * 0.25, 0.14, 0.3), pebbleMaterial)
    pebble.position.set(-20 + i * 1.7, GROUND_Y + 0.07, -4 + ((i * 2.9) % 8))
    pebble.rotation.y = i * 0.7
    scene.add(pebble)
    return pebble
  })

  // ── динозавр ───────────────────────────────────────────────────────────────

  const dinoMaterial = new MeshStandardMaterial({ color: DINO_BODY, roughness: 0.55 })
  const bellyMaterial = new MeshStandardMaterial({ color: DINO_BELLY, roughness: 0.6 })

  const hero = new Group()
  hero.position.set(DINO_X, GROUND_Y, 0)
  scene.add(hero)

  /** Всё, что выше ног, — в отдельной группе: пригибаясь, динозавр её наклоняет. */
  const torso = new Group()
  torso.position.y = 0.75
  hero.add(torso)

  const body = new Mesh(new BoxGeometry(1.1, 0.95, 0.8), dinoMaterial)
  body.position.set(0, 0.45, 0)
  torso.add(body)

  const belly = new Mesh(new BoxGeometry(0.7, 0.55, 0.82), bellyMaterial)
  belly.position.set(0.12, 0.3, 0)
  torso.add(belly)

  const neck = new Mesh(new BoxGeometry(0.5, 0.6, 0.6), dinoMaterial)
  neck.position.set(0.45, 1.05, 0)
  torso.add(neck)

  const head = new Mesh(new BoxGeometry(0.95, 0.6, 0.66), dinoMaterial)
  head.position.set(0.72, 1.4, 0)
  torso.add(head)

  const eyeWhite = new Mesh(new SphereGeometry(0.13, 12, 10), new MeshBasicMaterial({ color: '#ffffff' }))
  eyeWhite.position.set(0.98, 1.5, 0.3)
  torso.add(eyeWhite)
  const pupil = new Mesh(new SphereGeometry(0.06, 10, 8), new MeshBasicMaterial({ color: '#17251d' }))
  pupil.position.set(1.05, 1.5, 0.36)
  torso.add(pupil)

  const tail = new Mesh(new BoxGeometry(0.9, 0.35, 0.4), dinoMaterial)
  tail.position.set(-0.85, 0.65, 0)
  tail.rotation.z = 0.35
  torso.add(tail)

  const arms = [1, -1].map((side) => {
    const arm = new Mesh(new BoxGeometry(0.35, 0.18, 0.16), dinoMaterial)
    arm.position.set(0.6, 0.55, side * 0.3)
    torso.add(arm)
    return arm
  })

  /** Ноги топают на бегу — по ним видно, что мир едет, а не динозавр стоит. */
  const legs = [1, -1].map((side) => {
    const leg = new Mesh(new BoxGeometry(0.34, 0.8, 0.3), dinoMaterial)
    leg.position.set(-0.1, 0.4, side * 0.28)
    hero.add(leg)
    return leg
  })

  // ── облака ─────────────────────────────────────────────────────────────────

  const cloudMaterial = new MeshStandardMaterial({ color: '#ffffff', roughness: 1 })
  const clouds = Array.from({ length: 7 }, (_, i) => {
    const cloud = new Group()
    for (let k = 0; k < 3; k += 1) {
      const puff = new Mesh(new SphereGeometry(1, 10, 8), cloudMaterial)
      puff.position.set((k - 1) * 1.1, k === 1 ? 0.35 : 0, 0)
      puff.scale.setScalar(k === 1 ? 1.25 : 0.95)
      cloud.add(puff)
    }
    cloud.position.set(-20 + i * 6.5, 6 + ((i * 2.3) % 4), -14 - (i % 3) * 3)
    scene.add(cloud)
    return cloud
  })

  /** Звёзды видны только ночью: днём они прозрачные. */
  const starMaterial = new MeshBasicMaterial({ color: '#fff6c9', transparent: true, opacity: 0 })
  const stars = Array.from({ length: 24 }, (_, i) => {
    const star = new Mesh(new SphereGeometry(0.1, 6, 5), starMaterial)
    star.position.set(-24 + ((i * 7.3) % 48), 7 + ((i * 3.1) % 9), -22 - (i % 4) * 2)
    scene.add(star)
    return star
  })

  // ── препятствия ────────────────────────────────────────────────────────────

  const cactusMaterial = new MeshStandardMaterial({ color: CACTUS, roughness: 0.7 })
  const cactusDarkMaterial = new MeshStandardMaterial({ color: CACTUS_DARK, roughness: 0.7 })
  const pteroMaterial = new MeshStandardMaterial({ color: PTERO, roughness: 0.6 })
  const obstacles: Obstacle[] = []

  /** Один кактус: столб и, у больших, две руки в стороны. */
  function cactus(x: number, big: boolean): { mesh: Group; halfW: number; height: number } {
    const r = big ? 0.4 : 0.3
    const height = big ? 1.9 + Math.random() * 0.3 : 1.2 + Math.random() * 0.3
    const group = new Group()
    group.position.x = x

    const trunk = new Mesh(new CylinderGeometry(r, r * 1.05, height, 12), cactusMaterial)
    trunk.position.y = height / 2
    group.add(trunk)

    const cap = new Mesh(new SphereGeometry(r, 12, 8), cactusMaterial)
    cap.position.y = height
    group.add(cap)

    let halfW = r
    if (big) {
      for (const side of [1, -1] as const) {
        const armH = height * 0.45
        const arm = new Mesh(new CylinderGeometry(r * 0.6, r * 0.6, armH, 10), cactusDarkMaterial)
        arm.position.set(side * r * 1.7, height * 0.55, 0)
        group.add(arm)
        const elbow = new Mesh(new CylinderGeometry(r * 0.6, r * 0.6, r * 2.2, 10), cactusDarkMaterial)
        elbow.rotation.z = Math.PI / 2
        elbow.position.set(side * r * 1.2, height * 0.55 - armH / 2 + r * 0.6, 0)
        group.add(elbow)
      }
      halfW = r * 2.3
    }
    return { mesh: group, halfW, height }
  }

  /**
   * Одно препятствие впереди.
   *
   * Кактусы бывают по одному, по два и по три в ряд; большие — с руками и
   * всегда по одному: ряд больших не перепрыгнуть.
   * Птеродактиль появляется не сразу, а когда ребёнок уже освоил прыжок, и
   * летит на высоте груди: стоя — врежешься, пригнувшись или в прыжке —
   * проскочишь. Так игра остаётся однокнопочной, а стрелка вниз — бонус для
   * тех, кто её нашёл.
   */
  function spawn(score: number): void {
    const group = new Group()
    group.position.x = SPAWN_X

    const ptero = score >= PTERO_FROM && Math.random() < 0.28
    if (ptero) {
      const fly = 1.35
      const bodyM = new Mesh(new BoxGeometry(1.3, 0.4, 0.45), pteroMaterial)
      bodyM.position.y = fly
      group.add(bodyM)
      const beakM = new Mesh(new BoxGeometry(0.6, 0.22, 0.22), pteroMaterial)
      beakM.position.set(-0.9, fly + 0.05, 0)
      group.add(beakM)
      const wings = [1, -1].map((side) => {
        const wing = new Mesh(new BoxGeometry(0.7, 0.1, 1.3), pteroMaterial)
        wing.position.set(0.05, fly + 0.1, side * 0.75)
        group.add(wing)
        return wing
      })
      scene.add(group)
      obstacles.push({ group, halfW: 0.75, bottom: fly - 0.3, top: fly + 0.3, wings })
      return
    }

    const big = score > 40 && Math.random() < 0.45
    const count = big ? 1 : 1 + Math.floor(Math.random() * 3)
    let x = 0
    let halfW = 0
    let top = 0
    for (let i = 0; i < count; i += 1) {
      const c = cactus(x, big)
      group.add(c.mesh)
      top = Math.max(top, c.height)
      x += c.halfW * 2 + 0.15
    }
    halfW = (x - 0.15) / 2
    // Ряд центрируем, чтобы `group.position.x` был серединой препятствия.
    for (const child of group.children) child.position.x -= halfW
    scene.add(group)
    obstacles.push({ group, halfW, bottom: GROUND_Y, top, wings: null })
  }

  function clearObstacles(): void {
    for (const o of obstacles) scene.remove(o.group)
    obstacles.length = 0
  }

  // ── состояние ──────────────────────────────────────────────────────────────

  type State = 'ready' | 'play' | 'over'

  let state: State = 'ready'
  let vy = 0
  let ducking = false
  let distance = 0
  let score = 0
  let best = Number(localStorage.getItem(BEST_KEY) ?? 0) || 0
  let untilSpawn = 0
  /**
   * Пока идёт этот отсчёт, нажатия не считаются.
   *
   * Тем самым нажатием, которое убило динозавра, ребёнок обычно начинает новую
   * игру — палец ещё на экране, а игра уже сменилась. Без задержки он теряет
   * вторую жизнь, не увидев даже своего счёта.
   */
  let lockUntil = 0

  function grounded(): boolean {
    return hero.position.y <= GROUND_Y + 1e-3
  }

  function paintHud(): void {
    scoreEl.textContent = String(score)
    bestEl.textContent = best > 0 ? `рекорд ${best}` : ''
  }

  function paintCard(): void {
    if (state === 'play') {
      card.hidden = true
      card.replaceChildren()
      return
    }
    card.hidden = false
    const title = document.createElement('b')
    const hint = document.createElement('i')
    if (state === 'ready') {
      title.textContent = '🦖 Перепрыгни кактусы'
      hint.textContent = 'Пробел или нажми пальцем'
    } else {
      title.textContent = score > 0 && score >= best ? `Рекорд! ${score}` : `Счёт: ${score}`
      hint.textContent = 'Нажми ещё раз'
    }
    card.replaceChildren(title, hint)
  }

  function reset(): void {
    clearObstacles()
    hero.position.set(DINO_X, GROUND_Y, 0)
    hero.rotation.z = 0
    vy = 0
    ducking = false
    distance = 0
    score = 0
    untilSpawn = GAP_FROM
    state = 'play'
    paintHud()
    paintCard()
  }

  function die(): void {
    state = 'over'
    if (score > best) {
      best = score
      try {
        localStorage.setItem(BEST_KEY, String(best))
      } catch {
        // Приватный режим и переполненное хранилище — не повод ронять игру:
        // рекорд просто не переживёт вкладку.
      }
    }
    lockUntil = performance.now() + 450
    paintHud()
    paintCard()
  }

  function jump(): void {
    const now = performance.now()
    if (now < lockUntil) return

    if (state !== 'play') {
      reset()
      vy = JUMP
      return
    }
    if (grounded()) {
      ducking = false
      vy = JUMP
    }
  }

  function duck(on: boolean): void {
    if (state !== 'play') return
    ducking = on
    // Нажали «вниз» в воздухе — падаем быстрее, как в оригинале: так можно
    // успеть приземлиться перед птеродактилем и проскочить под ним.
    if (on && !grounded()) vy = Math.min(vy, -JUMP)
  }

  // ── ввод ───────────────────────────────────────────────────────────────────

  /*
   * Клавиатура слушается на всей странице, но пробел — это не только «прыжок»,
   * это ещё и пробел в поле, где ребёнок пишет, что поменять в своей игре.
   * Поэтому нажатия из полей ввода мы пропускаем мимо себя целиком: игра рядом
   * с текстовым полем не имеет права воровать у него буквы.
   */
  function typing(target: EventTarget | null): boolean {
    const el = target as HTMLElement | null
    if (!el || !el.tagName) return false
    const tag = el.tagName.toLowerCase()
    return tag === 'input' || tag === 'textarea' || el.isContentEditable
  }

  function isJumpKey(e: KeyboardEvent): boolean {
    return e.code === 'Space' || e.code === 'ArrowUp' || e.key === ' ' || e.key === 'ArrowUp'
  }

  function isDuckKey(e: KeyboardEvent): boolean {
    return e.code === 'ArrowDown' || e.key === 'ArrowDown'
  }

  function onKeyDown(e: KeyboardEvent): void {
    if (typing(e.target)) return
    if (isJumpKey(e)) {
      e.preventDefault()
      if (!e.repeat) jump()
    } else if (isDuckKey(e)) {
      e.preventDefault()
      duck(true)
    }
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (typing(e.target)) return
    if (isDuckKey(e)) duck(false)
  }

  function onPointer(e: PointerEvent): void {
    e.preventDefault()
    root.focus({ preventScroll: true })
    jump()
  }

  addEventListener('keydown', onKeyDown)
  addEventListener('keyup', onKeyUp)
  root.addEventListener('pointerdown', onPointer)

  // ── кадр ───────────────────────────────────────────────────────────────────

  const resizer = new ResizeObserver(() => {
    const w = root.clientWidth || 1
    const h = root.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  })
  resizer.observe(root)

  const daySky = new Color(DAY_SKY)
  const nightSky = new Color(NIGHT_SKY)
  /** 0 — день, 1 — ночь; плавно, чтобы небо не щёлкало. */
  let night = 0

  let frame = 0
  let last = performance.now()
  let stride = 0

  function tick(now: number): void {
    frame = requestAnimationFrame(tick)
    // Вкладка была в фоне — назад прилетает секунда и больше. Без потолка
    // динозавр за один кадр пролетает сквозь три кактуса, и ребёнок,
    // вернувшийся во вкладку, обнаруживает себя проигравшим.
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now

    const speed = SPEED_FROM + (SPEED_TO - SPEED_FROM) * Math.min(1, score / RAMP)
    const moving = state === 'play'

    for (const cloud of clouds) {
      cloud.position.x -= dt * speed * 0.15
      if (cloud.position.x < -24) cloud.position.x = 24
    }

    if (moving) {
      for (const pebble of pebbles) {
        pebble.position.x -= dt * speed
        if (pebble.position.x < -22) pebble.position.x += 44
      }
    }

    // Ночь наступает каждые DAY_LENGTH очков и через столько же уходит.
    const wantNight = moving && Math.floor(score / DAY_LENGTH) % 2 === 1 ? 1 : 0
    night += (wantNight - night) * Math.min(1, dt * 1.5)
    sky.copy(daySky).lerp(nightSky, night)
    fog.color.copy(sky)
    ambient.intensity = 1.9 - night * 1.1
    sun.intensity = 2.2 - night * 1.4
    starMaterial.opacity = night
    starMaterial.visible = night > 0.02
    for (const [i, star] of stars.entries()) {
      star.scale.setScalar(0.8 + 0.4 * Math.sin(now / 300 + i))
    }

    if (state === 'ready') {
      // Динозавр слегка топчется на месте: неподвижный выглядит как картинка,
      // и непонятно, что игра ждёт нажатия.
      stride += dt * 6
      torso.rotation.z = Math.sin(stride) * 0.03
    }

    if (state === 'play') {
      vy += GRAVITY * dt
      hero.position.y += vy * dt
      if (hero.position.y <= GROUND_Y) {
        hero.position.y = GROUND_Y
        vy = 0
      }

      // Пригнувшись, динозавр вытягивает туловище вперёд и вниз.
      const duckNow = ducking && grounded()
      const wantTilt = duckNow ? 1.05 : 0
      torso.rotation.z += (-wantTilt - torso.rotation.z) * Math.min(1, dt * 18)
      torso.position.y = 0.75 - (duckNow ? 0.35 : 0)

      distance += speed * dt
      const shown = Math.floor(distance * 0.9)
      if (shown !== score) {
        score = shown
        paintHud()
      }

      untilSpawn -= speed * dt
      if (untilSpawn <= 0) {
        spawn(score)
        // Чем быстрее мир, тем длиннее промежуток: времени на реакцию должно
        // хватать одинаково и на первом, и на пятисотом очке.
        const stretch = speed / SPEED_FROM
        untilSpawn = (GAP_FROM + Math.random() * (GAP_TO - GAP_FROM)) * stretch
      }

      const heroH = duckNow ? DUCK_H : DINO_H
      const heroBottom = hero.position.y
      const heroTop = heroBottom + heroH
      for (const o of obstacles) {
        o.group.position.x -= speed * dt
        // Чуть уже, чем на глаз: столкновение «по касательной» ребёнок
        // считает нечестным, а сквозь угол кактуса — везением.
        const dx = Math.abs(o.group.position.x - DINO_X)
        if (dx < o.halfW + DINO_W / 2 - 0.25) {
          if (heroTop - 0.2 > o.bottom && heroBottom + 0.25 < o.top) {
            die()
            break
          }
        }
      }

      while (obstacles.length > 0 && (obstacles[0]?.group.position.x ?? 0) < DESPAWN_X) {
        const gone = obstacles.shift()
        if (gone) scene.remove(gone.group)
      }
    }

    // Ноги шагают на земле, в прыжке — поджаты.
    if (moving && grounded()) {
      stride += dt * speed * 1.6
      for (const [i, leg] of legs.entries()) {
        leg.rotation.x = Math.sin(stride + (i === 0 ? 0 : Math.PI)) * 0.7
      }
    } else if (moving) {
      for (const leg of legs) leg.rotation.x += (0.9 - leg.rotation.x) * Math.min(1, dt * 12)
    } else if (state === 'ready') {
      for (const leg of legs) leg.rotation.x += (0 - leg.rotation.x) * Math.min(1, dt * 8)
    }
    for (const [i, arm] of arms.entries()) {
      arm.rotation.z = moving ? Math.sin(stride * 0.5 + i) * 0.25 : 0
    }

    // Птеродактили машут крыльями всегда — даже тот, что уже пролетел мимо.
    for (const o of obstacles) {
      if (!o.wings) continue
      const flap = Math.sin(now / 110) * 0.55
      o.wings[0]!.rotation.x = flap
      o.wings[1]!.rotation.x = -flap
    }

    if (state === 'over') {
      // После проигрыша динозавр валится на спину: мгновенная остановка
      // выглядит как зависание, а падение — как «всё, добегался».
      if (hero.position.y > GROUND_Y) {
        vy += GRAVITY * dt
        hero.position.y = Math.max(GROUND_Y, hero.position.y + vy * dt)
      }
      hero.rotation.z = Math.min(1.2, hero.rotation.z + dt * 4)
    }

    renderer.render(scene, camera)
  }

  paintHud()
  paintCard()
  frame = requestAnimationFrame(tick)

  return {
    /**
     * Убрать игру целиком.
     *
     * Слушатели клавиатуры висят на `window`, а не на своём узле, и без снятия
     * пережили бы страницу: ребёнок, вернувшийся к готовой игре, нажимал бы
     * пробел в никуда, а браузер тратил бы кадры на сцену, которой не видно.
     * Геометрию и материалы тоже освобождаем — WebGL их сам не отпустит.
     */
    destroy() {
      cancelAnimationFrame(frame)
      resizer.disconnect()
      removeEventListener('keydown', onKeyDown)
      removeEventListener('keyup', onKeyUp)
      root.removeEventListener('pointerdown', onPointer)
      // Обход по сцене идёт до `clearObstacles()`: убранное из сцены
      // препятствие обходом не найдётся, а геометрия у него своя на каждое —
      // за десять минут ожидания их набегает сотня. Материалы, наоборот,
      // общие, поэтому собираем их в множество и освобождаем по разу.
      const materials = new Set<{ dispose(): void }>()
      scene.traverse((obj) => {
        if (!(obj instanceof Mesh)) return
        obj.geometry.dispose()
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m)
      })
      for (const m of materials) m.dispose()
      clearObstacles()
      renderer.dispose()
      root.remove()
    },
  }
}
