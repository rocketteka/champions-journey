/**
 * Shared screenplay helpers for `screenplays.mjs` / `plan-lesson.mjs`:
 * narration-aware context (durations, line texts, beat → line ids from the
 * locked scenario), word-timed cues, shot/overlay builders, and the four beats
 * every lesson shares (your robot, mechanism, program, go), parameterised.
 * Positions are frame pixels (1920×1080); anchors are `['03', 0.4]` as in plan-lib.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { FILMS } from './paths.mjs'
import { seconds } from './plan-lib.mjs'
import { LESSONS, BEATS } from './scenarios.mjs'

export const MOTOR = '#f2a33c', FLOW = '#5b8def', DIST = '#2ea3c9', OUTPUT = '#b57bee', PATH = '#3ea7f2', STAR = '#ffc531', INK = '#0f2540', TILT = '#e0649a'
export const slide = { kind: 'slide', dur: 0.28 }, zoom = { kind: 'zoom', dur: 0.3 }, cut = { kind: 'cut' }
export const iris = (x = 960, y = 540) => ({ kind: 'iris', dur: 0.55, x, y })
export const zin = (a = 1.0, b = 1.08) => ({ zoom: [a, b], ease: 'linear' })
export const zout = (a = 1.1, b = 1.0) => ({ zoom: [a, b], ease: 'out' })
export const sticker = (text, x, y, size, color, at, more = {}) => ({ kind: 'word', style: 'sticker', text, x, y, size, color, at, ...more })
export const shout = (text, x, y, size, at, more = {}) => ({ kind: 'word', style: 'shout', text, x, y, size, at, ...more })
export const bip = (mood, x, y, w, at, until = 'beat') => ({ kind: 'bip', mood, x, y, w, at, until })
export const ring = (x, y, r, at, until = 'beat', more = {}) => ({ kind: 'ring', x, y, r, at, until, ...more })
export const pictos = (icons, at, more = {}) => ({ kind: 'pictos', icons, x: 960, y: 900, scale: 1.0, cycle: 1.8, at, until: 'beat', ...more })
export const shake = (at, amp = 14, dur = 0.4) => ({ kind: 'shake', at, dur, amp })
export const boom = (at, gain = -9) => ({ name: 'boom', at, gain })
// Bip's two usual spots
export const BL = [270, 840, 330], BR = [1650, 830, 340]
export const bipL = (mood, at, until = 'beat') => bip(mood, BL[0], BL[1], BL[2], at, until)
export const bipR = (mood, at, until = 'beat') => bip(mood, BR[0], BR[1], BR[2], at, until)
export const ticks = (id, from = 0.3) => [from, from + 0.5, from + 1.0].map((o) => ({ name: 'tick', at: [id, o, 'end'] }))
export const ding = (at, gain = -10) => ({ name: 'ding', at, gain })

// Camera views on the robot, by mechanism stage (from the approved Dimetrodon film).
export const VIEW = {
  motor: { target: 'motor', focus: 1, dist: [0.6, 0.5], orbit: [-2.35, -2.05], elev: [0.5, 0.45], glow: 'motor', ring: true, ring_r: 170 },
  gears: { target: 'gears', focus: 1, dist: [0.5, 0.42], orbit: [-1.95, -1.65], elev: [0.6, 0.5], glow: 'gears', ring: true, ring_r: 190 },
  legs: { target: 'legs', focus: 0.9, dist: [0.75, 0.65], orbit: [-2.6, -2.85], elev: [0.22, 0.2], glow: 'legs' },
  sensor: { target: 'sensor', focus: 0.8, dist: [0.7, 0.6], orbit: [-2.0, -2.2], elev: [0.35, 0.3], glow: 'sensor', ring: true, ring_r: 180 },
  hub: { target: 'hub', focus: 0.8, dist: [0.75, 0.65], orbit: [-2.3, -2.5], elev: [0.5, 0.42], glow: 'hub', ring: true, ring_r: 200 },
  tilt: { target: 'tilt', focus: 0.8, dist: [0.7, 0.6], orbit: [-2.9, -3.1], elev: [0.35, 0.3], glow: 'tilt', ring: true, ring_r: 170 },
  full: { orbit: [-2.4, -2.3], elev: [0.42, 0.4], dist: [1.25, 1.22] },
}

/** Everything a screenplay needs for one lesson in one language. */
export async function context(lesson, lang) {
  const DIR = path.join(FILMS, lesson), NARR = path.join(DIR, 'audio/narration', lang)
  const durations = {}, lines = {}
  for (const l of JSON.parse(await fs.readFile(path.join(NARR, 'lines.json'), 'utf8'))) { lines[l.id] = l.text; durations[l.id] = seconds(path.join(NARR, `${l.id}.wav`)) }
  const scen = LESSONS.find((l) => l.id === lesson)
  const L = {}; let n = 0
  for (const [key] of BEATS) L[key] = scen.beats[key].lines.map(() => String(++n).padStart(2, '0'))
  const HERO = (id, l = lesson) => `/artifacts/lesson-films/${l}/hero/${id}.png`
  const CLIP = (id) => `/artifacts/lesson-films/${lesson}/clips/${id}.mp4`
  const still = (id, cam, more = {}) => ({ src: { kind: 'image', file: HERO(id) }, ...(cam ? { cam } : {}), ...more })
  const stillOf = (l, id, cam, more = {}) => ({ src: { kind: 'image', file: HERO(id, l) }, ...(cam ? { cam } : {}), ...more })
  const clip = (id, inn = 0, extra = {}, more = {}) => ({ src: { kind: 'video', file: CLIP(id), in: inn, ...extra }, ...more })
  const robot = (r, more = {}) => ({ src: { kind: 'robot' }, robot: r, ...more })
  /** Anchor at the word `needle` ({ru, en} or string) inside line `id`; time is proportional to characters. */
  const cue = (id, needle, off = -0.12) => {
    const text = lines[id] || ''; const nd = typeof needle === 'object' ? needle[lang] : needle
    const i = nd == null ? -1 : text.toLowerCase().indexOf(String(nd).toLowerCase())
    if (nd != null && i < 0) console.error(`[cue] ${lesson}/${lang} line ${id}: "${nd}" not in "${text}"`)
    const frac = i < 0 ? (typeof needle === 'number' ? needle : 0.5) : i / text.length
    return [id, Math.max(0, frac * durations[id] + off)]
  }
  const t = (obj) => (typeof obj === 'string' ? obj : obj[lang])
  return { lesson, lang, DIR, NARR, durations, lines, L, HERO, still, stillOf, clip, robot, cue, t }
}

/** Beat 6: iris to the sky, the lesson model builds itself, Bip waves. */
export function robotBeat(c, T) {
  const [id] = c.L.robot
  return { id: 'yours', lead: 0.25, gap: 0.3, tail: 0.5, lines: [id],
    shots: [c.robot({ build: [0, 1], orbit: [-2.7, -2.25], elev: [0.55, 0.42], dist: [1.2, 1.1], ease: 'inout', y: -40 }, { transition: iris(960, 540) })],
    overlays: [bip('wave', 300, 800, 380, 0.3), sticker(T.yours, 1000, 150, 96, PATH, [id, 2.0], { until: 'beat' })],
    sfx: [0.6, 1.1, 1.6, 2.1, 2.6, 3.1, 3.6, 4.1].map((at) => ({ name: 'click', at, gain: -14 })) }
}

/**
 * Beat 7: motor (1) → transmission (2) → working part (3) on line 1, the sensor
 * (or hub) on line 2. `stages`: [{ view, label, color, until, num, numAt }].
 */
export function mechanismBeat(c, T, { stages, second }) {
  const [l1, l2] = c.L.mechanism
  const shots = [], overlays = []
  stages.forEach((s, i) => {
    shots.push(c.robot({ ...VIEW[s.view], ...(s.robot || {}) }, { until: s.until, transition: i === 0 ? zoom : slide }))
    overlays.push(sticker(s.label, 960, 150, s.label.length > 12 ? 84 : 110, s.color ?? (i === 0 ? MOTOR : PATH), s.at ?? (i === 0 ? [l1, 0.3] : shots[i - 1].until), { until: s.until ?? [l2, -0.1] }))
    if (s.num) overlays.push(sticker(s.num, [400, 960, 1520][i] ?? 960, 940, 110, STAR, s.numAt, { text_color: INK, until: [l2, 0] }))
  })
  shots.push(c.robot({ ...VIEW[second.view], ...(second.robot || {}) }, { transition: zoom }))
  overlays.push(sticker(second.label, 960, 150, second.label.length > 14 ? 78 : 110, second.color ?? DIST, [l2, second.labelAt ?? 0.8], { until: 'beat' }))
  overlays.push(bip('think', 1660, 840, 320, [l2, 0.3]))
  if (second.extra) overlays.push(...second.extra)
  return { id: 'motor', lead: 0.2, gap: 0.3, tail: 0.3, lines: [l1, l2], shots, overlays }
}

/** Beat 8: robot on the right, blocks on the left in time with the voice; `program` blocks carry `at` (seconds into the line). */
export function programBeat(c, T, { program, picto, extra = [], robotView }) {
  const [id] = c.L.program
  return { id: 'program', lead: 0.2, gap: 0.3, tail: 0.4, lines: [id],
    shots: [c.robot({ ...VIEW.full, x: 520, y: 40, ...(robotView || {}) }, { transition: iris(1480, 540) })],
    overlays: [
      { kind: 'blocks', x: 100, y: 120, scale: 0.86, at: [id, 0.0], until: 'beat', program },
      ...(picto ? [pictos(picto.icons, [id, picto.at ?? Math.max(1, c.durations[id] - 2.2)], { x: 1480, y: 960, scale: 0.72, ...(picto.more || {}) })] : []),
      ...extra,
    ] }
}

/** Beat 9: Bip cheers, the green button is pressed, fade to white. */
export function goBeat(c, T, { shot, button } = {}) {
  const [id] = c.L.go
  return { id: 'go', lead: 0.3, tail: 2.0, lines: [id],
    shots: [shot ?? c.robot({ orbit: [-2.2, -2.6], elev: [0.4, 0.38], dist: [1.05, 1.02], y: -70 }, { transition: iris(960, 540) })],
    overlays: [
      bip('happy', 330, 780, 400, 0.2),
      { kind: 'button', text: button ?? T.build, x: 1320, y: 880, w: button && button.length > 14 ? 900 : 640, h: 150, size: button && button.length > 14 ? 60 : 76, at: [id, 1.0], press: [id, 0.1, 'end'], until: 'beat' },
      { kind: 'fade', color: '#ffffff', from: 0, to: 1, at: [id, 1.2, 'end'], until: 'beat' },
    ],
    sfx: [{ name: 'tap', at: [id, 0.1, 'end'], gain: -8 }, { name: 'sparkle', at: [id, 0.3, 'end'], gain: -12 }] }
}

/** Blocks: one row of the program table. `at` in seconds into the program line. */
export const B = (at, icon, colour, label, more = {}) => ({ at, icon, colour, label, width: 560, ...more })

/** Common on-screen words of the robot half, per language. */
export const COMMON = {
  ru: { superpower: 'СУПЕРСИЛА', motor: 'МОТОР', gears: 'ШЕСТЕРЁНКИ', worm: 'ШЕСТЕРЁНКА-ЧЕРВЯЧОК', legs: 'НОГИ', eyes: 'ГЛАЗА', hub: 'ХАБ', build: 'Собираем!', newBlock: 'НОВЫЙ КУБИК',
    bStart: 'запустить', bForever: 'всегда', bIf: 'если', near: 'близко', far: 'далеко', bMotor: 'мотор', on: 'вкл', off: 'выкл', bSound: 'звук', bWait: 'ждать', bRepeat: 'повторить', bSpeed: 'скорость', bFor: 'крутить', bBack: 'назад', sec: 'с', bWaitTilt: 'ждать наклона', bWaitNear: 'ждать: близко', bWaitFar: 'ждать: далеко', bTilt: 'наклон', level: 'ровно', bScreen: 'экран', smile: 'улыбка', stop: 'СТОП!', you: 'ТЫ' },
  en: { superpower: 'SUPERPOWER', motor: 'MOTOR', gears: 'GEARS', worm: 'WORM GEAR', legs: 'LEGS', eyes: 'EYES', hub: 'HUB', build: "Let's build!", newBlock: 'NEW BLOCK',
    bStart: 'start', bForever: 'forever', bIf: 'if', near: 'near', far: 'far', bMotor: 'motor', on: 'on', off: 'off', bSound: 'sound', bWait: 'wait', bRepeat: 'repeat', bSpeed: 'speed', bFor: 'run', bBack: 'back', sec: 's', bWaitTilt: 'wait for tilt', bWaitNear: 'wait until near', bWaitFar: 'wait until far', bTilt: 'tilt', level: 'level', bScreen: 'screen', smile: 'smile', stop: 'STOP!', you: 'YOU' },
}
