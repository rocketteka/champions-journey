/**
 * Screenplay of the sauropod (lesson 2) intro film, as data.
 *
 *   node scripts/lesson-films/film/plan-sauropod.mjs   → artifacts/lesson-films/sauropod/timeline.json
 *
 * Bip hosts. Two threads braided: the animal (size, superpower neck, plants,
 * legs, herd, the move–pause–move rhythm) and the robot (build, motor → gears →
 * legs, hub, the five-block program). Shots change every 2–4 s; every fact gets
 * one big word on screen; the child is asked one thing out loud (point at the
 * neck). Narration lines live in audio/narration/lines.json.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { FILMS } from './paths.mjs'
import { plan, write, seconds } from './plan-lib.mjs'

const DIR = path.join(FILMS, 'sauropod'), NARR = path.join(DIR, 'audio/narration')
const durations = {}
for (const f of (await fs.readdir(NARR)).filter((f) => /^\d+\.wav$/.test(f))) durations[f.slice(0, -4)] = seconds(path.join(NARR, f))

const L = '/artifacts/lesson-concepts/production-v2'
const V = {
  opening: `${L}/sauropod-lesson-v1/opening-audio.mp4`,
  kling: `${L}/forward-flight-single-test/kling-3-forward-flight.mp4`,
  feedWide: `${L}/sauropod-lesson-v1/feeding-wide.mp4`,
  feet: `${L}/sauropod-lesson-v1/footsteps.mp4`,
  feedClose: `${L}/sauropod-lesson-v1/feeding-close.mp4`,
  departure: `${L}/sauropod-lesson-v1/departure.mp4`,
}
const IMG = { house: `${L}/images/sauropod-scale-house-v1.png`, elephants: `${L}/images/sauropod-scale-elephants-v1.png` }
const video = (file, inn = 0, extra = {}) => ({ src: { kind: 'video', file, in: inn, ...extra } })
const image = (file) => ({ src: { kind: 'image', file } })
const robot = (r) => ({ src: { kind: 'robot' }, robot: r })
const slide = { kind: 'slide', dur: 0.28 }, zoom = { kind: 'zoom', dur: 0.3 }, iris = (x, y) => ({ kind: 'iris', dur: 0.55, x, y })
const MOTOR = '#f2a33c', FLOW = '#5b8def', PATH = '#3ea7f2', STAR = '#ffc531', INK = '#0f2540'
const sticker = (text, x, y, size, color, at, more = {}) => ({ kind: 'word', style: 'sticker', text, x, y, size, color, at, ...more })
const shout = (text, x, y, size, at, more = {}) => ({ kind: 'word', style: 'shout', text, x, y, size, at, ...more })

const beats = [
  { id: 'hook', lead: 0.35, gap: 0.25, tail: 0.3, lines: ['01', '02'],
    shots: [
      { ...video(V.feet, 0.2), dur: 2.7, cam: { zoom: [1.0, 1.08], ease: 'out' } },
      { ...video(V.opening, 0.0), until: ['02', 2.9], transition: slide, cam: { zoom: [1.02, 1.0] } },
      { ...video(V.kling, 3.0), transition: { kind: 'cut' } },
    ],
    overlays: [
      { kind: 'shake', at: 0.95, dur: 0.45, amp: 16 },
      { kind: 'bip', mood: 'oops', x: 270, y: 840, w: 330, at: ['01', 0.1], until: ['01', 0.2, 'end'] },
      shout('ЗАУРОПОД', 960, 250, 150, ['02', 0.15], { rotate: -3, dur: 2.6 }),
      sticker('САМЫЕ БОЛЬШИЕ', 960, 180, 88, STAR, ['02', 2.9], { text_color: INK, until: 'beat' }),
    ],
    sfx: [{ name: 'boom', at: 0.95, gain: -6 }, { name: 'boom', at: ['01', 3.1], gain: -11 }],
  },
  { id: 'size', lead: 0.15, gap: 0.3, tail: 0.35, lines: ['03', '04'],
    shots: [
      { ...image(IMG.house), until: ['04', 0.05], transition: zoom, cam: { zoom: [1.12, 1.02], pan: [[-40, 20], [0, 0]], ease: 'out' } },
      { ...image(IMG.elephants), until: ['04', 3.1], transition: slide, cam: { zoom: [1.0, 1.08], ease: 'linear' } },
      { ...image(IMG.house), transition: zoom, cam: { zoom: [1.9, 2.25], focus: [1830, 1349], place: [960, 760], ease: 'out' } },
    ],
    overlays: [
      sticker('ВЫШЕ ДОМА!', 960, 160, 100, STAR, ['03', 0.9], { text_color: INK, rotate: -2, until: ['03', 0.4, 'end'] }),
      { kind: 'counter', from: 1, to: 10, count_dur: 1.5, size: 230, x: 1500, y: 250, at: ['04', 0.5], until: ['04', 3.05] },
      sticker('СЛОНОВ', 1500, 430, 80, PATH, ['04', 1.9], { until: ['04', 3.05] }),
      { kind: 'ring', x: 960, y: 775, r: 110, at: ['04', 3.4], until: 'beat' },
      shout('ТЫ', 960, 500, 150, ['04', 3.6], { until: 'beat' }),
    ],
  },
  { id: 'power', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['05', '06', '07'],
    shots: [
      { ...video(V.feedWide, 0.0), until: ['05', 3.3], transition: zoom, cam: { zoom: [1.0, 1.06], ease: 'linear' } },
      { ...video(V.feedWide, 3.6), until: ['06', -0.05], cam: { zoom: [1.06, 1.12], ease: 'linear' } },
      { ...video(V.feedClose, 0.4), until: ['06', 3.0], transition: slide },
      { ...video(V.feedWide, 0.5), until: ['07', -0.05], transition: zoom, cam: { zoom: [1.0, 1.0] } },
      { ...video(V.feedClose, 3.4), until: ['07', 2.5], transition: slide },
      { ...video(V.departure, 0.0), transition: { kind: 'cut' }, cam: { zoom: [1.15, 1.0], ease: 'out' } },
    ],
    overlays: [
      shout('СУПЕРСИЛА', 960, 210, 140, ['05', 0.4], { color: STAR, rotate: -2, dur: 2.6 }),
      shout('ШЕЯ!', 1180, 330, 190, ['05', 4.4], { rotate: 5, until: ['06', 0.2] }),
      { kind: 'ring', x: 600, y: 880, r: 150, at: ['06', 3.2], until: ['07', 0] },
      sticker('НОГИ СТОЯТ', 600, 640, 72, PATH, ['06', 3.4], { until: ['07', 0] }),
      sticker('ТОЛЬКО РАСТЕНИЯ', 960, 170, 84, PATH, ['07', 0.3], { dur: 2.3 }),
      shout('ГОРА ЛИСТЬЕВ', 960, 230, 120, ['07', 2.7], { rotate: -3, until: 'beat' }),
    ],
  },
  { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: ['08', 1.7, '09'],
    shots: [{ ...video(V.feedWide, 1.2, { speed: 0.35 }), transition: zoom }],
    overlays: [
      { kind: 'bip', mood: 'think', x: 1660, y: 830, w: 330, at: ['08', 0.0], until: ['09', -0.1] },
      { kind: 'bip', mood: 'happy', x: 1660, y: 830, w: 330, at: ['09', -0.1], until: 'beat' },
      { kind: 'ring', x: 1150, y: 410, r: 250, at: ['09', 0.05], until: 'beat' },
      sticker('ШЕЯ', 1450, 190, 110, STAR, ['09', 0.6], { text_color: INK, rotate: 4, until: 'beat' }),
    ],
    sfx: [{ name: 'tick', at: ['08', 0.3, 'end'] }, { name: 'tick', at: ['08', 0.8, 'end'] }, { name: 'tick', at: ['08', 1.3, 'end'] }, { name: 'ding', at: ['09', 0.05], gain: -10 }],
  },
  { id: 'walk', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['10', '11'],
    shots: [
      { ...video(V.feet, 1.0), until: ['10', 5.0], transition: slide, cam: { zoom: [1.0, 1.05], ease: 'linear' } },
      { ...video(V.kling, 0.6), until: ['10', 7.4], transition: { kind: 'cut' } },
      { ...video(V.departure, 2.4), until: ['11', -0.05] },
      { ...video(V.kling, 4.6), transition: slide },
    ],
    overlays: [
      shout('4 НОГИ', 960, 200, 150, ['10', 0.5], { dur: 2.8 }),
      { kind: 'shake', at: ['10', 3.3], dur: 0.35, amp: 12 }, { kind: 'shake', at: ['10', 4.3], dur: 0.35, amp: 12 },
      sticker('СТАДО', 960, 170, 100, PATH, ['10', 5.4], { until: ['10', 0.2, 'end'] }),
      { kind: 'pictos', x: 960, y: 900, scale: 1.0, cycle: 2.2, at: ['11', 0.9], until: 'beat' },
    ],
    sfx: [{ name: 'boom', at: ['10', 3.3], gain: -9 }, { name: 'boom', at: ['10', 4.3], gain: -9 }],
  },
  { id: 'yours', lead: 0.25, gap: 0.3, tail: 0.5, lines: ['12'],
    shots: [{ ...robot({ build: [0, 1], orbit: [-2.7, -2.25], elev: [0.55, 0.42], dist: [1.2, 1.1], ease: 'inout', y: -40 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'wave', x: 300, y: 800, w: 380, at: 0.3, until: 'beat' },
      sticker('ТВОЙ ЗАУРОПОД', 1000, 150, 96, PATH, ['12', 2.3], { until: 'beat' }),
    ],
    sfx: [0.6, 1.1, 1.6, 2.1, 2.6, 3.1, 3.6, 4.1].map((at) => ({ name: 'click', at, gain: -14 })),
  },
  { id: 'motor', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['13', '14'],
    shots: [
      { ...robot({ target: 'motor', focus: 1, dist: [0.6, 0.5], orbit: [-2.35, -2.05], elev: [0.5, 0.45], glow: 'motor', ring: true, ring_r: 170 }), until: ['13', 4.2], transition: zoom },
      { ...robot({ target: 'gears', focus: 1, dist: [0.5, 0.42], orbit: [-1.95, -1.65], elev: [0.6, 0.5], glow: 'gears', ring: true, ring_r: 190 }), until: ['13', 6.9], transition: slide },
      { ...robot({ target: 'legs', focus: 0.9, dist: [0.75, 0.65], orbit: [-2.6, -2.85], elev: [0.22, 0.2], glow: 'legs' }), until: ['14', -0.05], transition: slide },
      { ...robot({ target: 'hub', focus: 0.7, dist: [0.95, 0.85], orbit: [-2.3, -2.5], elev: [0.55, 0.5], glow: 'hub', ring: true, ring_r: 200 }), transition: zoom },
    ],
    overlays: [
      sticker('МОТОР', 960, 150, 110, MOTOR, ['13', 0.3], { until: ['13', 4.1] }),
      sticker('1', 400, 940, 110, STAR, ['13', 3.9], { text_color: INK, until: ['14', 0] }),
      sticker('ШЕСТЕРЁНКИ', 960, 150, 96, PATH, ['13', 4.4], { until: ['13', 6.8] }),
      sticker('2', 960, 940, 110, STAR, ['13', 6.4], { text_color: INK, until: ['14', 0] }),
      sticker('НОГИ', 960, 150, 110, PATH, ['13', 7.0], { until: ['14', -0.1] }),
      sticker('3', 1520, 940, 110, STAR, ['13', 8.6], { text_color: INK, until: ['14', 0] }),
      sticker('ХАБ', 960, 150, 110, PATH, ['14', 0.5], { until: 'beat' }),
      { kind: 'bip', mood: 'think', x: 1660, y: 840, w: 320, at: ['14', 0.3], until: 'beat' },
    ],
  },
  { id: 'program', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['15', '16'],
    shots: [
      { ...robot({ orbit: [-2.4, -2.3], elev: [0.42, 0.4], dist: [1.25, 1.22], x: 520, y: 40 }), until: ['16', 2.2], transition: iris(1480, 540) },
      { ...video(V.departure, 0.8), transition: slide, cam: { zoom: [1.0, 1.06], ease: 'linear' } },
    ],
    overlays: [
      { kind: 'blocks', x: 120, y: 150, scale: 1.0, at: ['15', 0.0], until: ['16', 2.2], program: [
        { at: 0.2, icon: 'start', colour: FLOW, label: 'запустить', width: 520 },
        { at: 1.3, icon: 'motor-speed', colour: MOTOR, label: 'скорость', value: '40', width: 520 },
        { at: 7.6, icon: 'repeat', colour: FLOW, label: 'повторить', value: '2 раз', width: 560, children: [
          { at: 2.9, icon: 'motor-for', colour: MOTOR, label: 'крутить', value: '2 сек', width: 520 },
          { at: 5.6, icon: 'wait', colour: FLOW, label: 'ждать', value: '1 сек', width: 520 },
        ] },
      ] },
      { kind: 'pictos', x: 1480, y: 960, scale: 0.72, cycle: 2.2, at: ['15', 3.4], until: ['16', 2.2] },
      sticker('× 2', 1790, 960, 80, STAR, ['15', 7.9], { text_color: INK, until: ['16', 2.2] }),
      { kind: 'pictos', x: 960, y: 900, scale: 1.0, cycle: 2.2, times: 2, at: ['16', 2.3], until: 'beat' },
    ],
  },
  { id: 'go', lead: 0.3, tail: 2.0, lines: ['17'],
    shots: [{ ...robot({ orbit: [-2.2, -2.6], elev: [0.4, 0.38], dist: [1.05, 1.02], y: -70 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'happy', x: 330, y: 780, w: 400, at: 0.2, until: 'beat' },
      { kind: 'button', text: 'Собираем!', x: 1320, y: 880, w: 640, h: 150, size: 76, at: ['17', 1.1], press: ['17', 0.1, 'end'], until: 'beat' },
      { kind: 'fade', color: '#ffffff', from: 0, to: 1, at: ['17', 1.2, 'end'], until: 'beat' },
    ],
    sfx: [{ name: 'tap', at: ['17', 0.1, 'end'], gain: -8 }, { name: 'sparkle', at: ['17', 0.3, 'end'], gain: -12 }],
  },
]

const timeline = plan({
  narrationDir: NARR, durations, beats,
  robot: { model: 'sauropod', lesson: '/lessons/sauropod/lesson.json', parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], hub: ['19071c01.dat'] } },
  extra: { audio: { music: 'music-a.wav', musicDb: -16, ambienceDb: -21, duckThreshold: 0.1, duckRatio: 3, duckRelease: 500, musicFadeOut: 2.5 }, poster: 3.0, lesson: 'sauropod', title: 'Зауропод — интро урока' },
})
const file = await write(path.join(DIR, 'timeline.json'), timeline)
console.log(JSON.stringify({ file, duration: Number(timeline.duration.toFixed(2)), shots: timeline.shots.length, overlays: timeline.overlays.length, sfx: timeline.sfx.length, lines: timeline.narration.length }))
console.log(timeline.shots.map((s) => `${s.id.padEnd(10)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padStart(6)}  ${(s.end - s.start).toFixed(2)}s  ${s.src.kind}${s.src.in != null ? ' in=' + s.src.in : ''}${s.robot?.target ? ' ' + s.robot.target : ''}`).join('\n'))
