/**
 * Screenplay of the Dimetrodon (lesson 1) intro film, as data — one structure,
 * two languages. Narration lines: audio/narration/<lang>/lines.json; on-screen
 * words: the T table below.
 *
 *   node scripts/lesson-films/film/plan-dimetrodon.mjs --lang=ru
 *   node scripts/lesson-films/film/plan-dimetrodon.mjs --lang=en
 *
 * Everything on screen is our own clay world (art.mjs): Dima the app's
 * dimetrodon as a cut-out puppet, Bip hosting, clay comparison cards, and the
 * real lesson model for the robot half.
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { FILMS } from './paths.mjs'
import { plan, write, seconds } from './plan-lib.mjs'

const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || 'ru'
const DIR = path.join(FILMS, 'dimetrodon'), NARR = path.join(DIR, 'audio/narration', lang)
const durations = {}
for (const f of (await fs.readdir(NARR)).filter((f) => /^\d+\.wav$/.test(f))) durations[f.slice(0, -4)] = seconds(path.join(NARR, f))

const A = (id) => `/artifacts/lesson-films/dimetrodon/art/${id}.png`
const T = {
  ru: { name: 'ДИМЕТРОДОН', notDino: 'НЕ ДИНОЗАВР', before: 'ЗАДОЛГО ДО\nДИНОЗАВРОВ', car: 'ДЛИНОЙ С МАШИНУ', you: 'ТЫ', family: 'РОДНЯ ЗВЕРЕЙ', superpower: 'СУПЕРСИЛА', sail: 'ПАРУС!', battery: 'КАК БАТАРЕЯ', sailWord: 'ПАРУС', hunter: 'ОХОТНИК', teeth: 'ДВА ВИДА ЗУБОВ', stop: 'СТОП!', growl: 'Р-Р-Р!', yours: 'ТВОЙ ДИМЕТРОДОН', motor: 'МОТОР', gears: 'ШЕСТЕРЁНКИ', legs: 'НОГИ', eyes: 'ГЛАЗА', build: 'Собираем!',
    bStart: 'запустить', bForever: 'всегда', bIf: 'если', near: 'близко', far: 'далеко', bMotor: 'мотор', on: 'вкл', off: 'выкл', bSound: 'звук' },
  en: { name: 'DIMETRODON', notDino: 'NOT A DINOSAUR', before: 'LONG BEFORE\nDINOSAURS', car: 'AS LONG AS A CAR', you: 'YOU', family: 'A MAMMAL COUSIN', superpower: 'SUPERPOWER', sail: 'SAIL!', battery: 'LIKE A BATTERY', sailWord: 'SAIL', hunter: 'HUNTER', teeth: 'TWO KINDS OF TEETH', stop: 'STOP!', growl: 'GRRR!', yours: 'YOUR DIMETRODON', motor: 'MOTOR', gears: 'GEARS', legs: 'LEGS', eyes: 'EYES', build: "Let's build!",
    bStart: 'start', bForever: 'forever', bIf: 'if', near: 'near', far: 'far', bMotor: 'motor', on: 'on', off: 'off', bSound: 'sound' },
}[lang]

const MOTOR = '#f2a33c', FLOW = '#5b8def', DIST = '#2ea3c9', OUTPUT = '#b57bee', PATH = '#3ea7f2', STAR = '#ffc531', INK = '#0f2540'
const slide = { kind: 'slide', dur: 0.28 }, zoom = { kind: 'zoom', dur: 0.3 }, iris = (x, y) => ({ kind: 'iris', dur: 0.55, x, y })
const sticker = (text, x, y, size, color, at, more = {}) => ({ kind: 'word', style: 'sticker', text, x, y, size, color, at, ...more })
const shout = (text, x, y, size, at, more = {}) => ({ kind: 'word', style: 'shout', text, x, y, size, at, ...more })
const scene = (bg, actors, more = {}) => ({ src: { kind: 'scene', bg: A(bg), actors, ...more } })
const robot = (r) => ({ src: { kind: 'robot' }, robot: r })
const GROUND = 950 // where feet stand on the sand of the dawn/day backgrounds (frame px)
const walk = (x0, x1, t0, t1, more = {}) => ({ frames: [A('dima-walk-a'), A('dima-walk-b')], fps: 4, w: 660, shadow: true, keys: [{ t: t0, x: x0, y: GROUND }, { t: t1, x: x1, y: GROUND, ease: 'linear' }], ...more })
const ferns = (x, y, w = 520) => ({ file: A('ferns'), x, y, w, parallax: 1.8 })

const beats = [
  { id: 'dawn', lead: 0.4, gap: 0.3, tail: 0.3, lines: ['01', '02'],
    shots: [
      { ...scene('bg-dawn', [
          { file: A('dima-sleep'), w: 760, shadow: true, keys: [{ t: 0, x: 900, y: GROUND, a: 1 }, { t: ['02', 2.8], x: 900, y: GROUND, a: 1 }, { t: ['02', 3.2], x: 900, y: GROUND, a: 0 }] },
          { file: A('dima-stand'), w: 780, shadow: true, keys: [{ t: 0, x: 900, y: GROUND, a: 0 }, { t: ['02', 2.8], x: 900, y: GROUND, a: 0 }, { t: ['02', 3.1], x: 900, y: GROUND - 70, a: 1, ease: 'out' }, { t: ['02', 3.45], x: 900, y: GROUND, a: 1, ease: 'in' }] },
        ], { tint: { color: '#14285a', keys: [{ t: 0, a: 0.5 }, { t: ['02', 0], a: 0.5 }, { t: ['02', 3.0], a: 0 }] } }), cam: { zoom: [1.06, 1.0], ease: 'out' } },
    ],
    overlays: [
      { kind: 'bip', mood: 'think', x: 270, y: 840, w: 330, at: ['01', 0.1], until: ['02', 0] },
      { kind: 'glow', x: 960, y: 300, r: 900, color: 'rgba(255,197,49,0.55)', pulse: 0.05, in: 2.4, at: ['02', 0.0], until: 'beat' },
      { kind: 'flash', at: ['02', 2.9], dur: 0.45 },
      { kind: 'bip', mood: 'happy', x: 270, y: 840, w: 330, at: ['02', 2.9], until: 'beat' },
    ],
    sfx: [{ name: 'sparkle', at: ['02', 0.3], gain: -14 }, { name: 'ding', at: ['02', 2.9], gain: -8 }],
  },
  { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['03', '04', '05', '06'],
    shots: [
      { ...scene('bg-day', [walk(1180, 560, 0, 5.2)], { props: [ferns(160, 1085, 560)] }), until: ['04', -0.05], transition: slide, cam: { zoom: [1.0, 1.05], ease: 'linear' } },
      { src: { kind: 'image', file: A('card-time') }, until: ['05', -0.05], transition: zoom, cam: { zoom: [1.15, 1.0], pan: [[0, -60], [0, 0]], ease: 'out' } },
      { src: { kind: 'image', file: A('card-scale') }, until: ['06', -0.05], transition: slide, cam: { zoom: [1.0, 1.08], ease: 'linear' } },
      { src: { kind: 'image', file: A('card-family') }, until: ['06', 4.2], transition: zoom, cam: { zoom: [1.06, 1.0], ease: 'out' } },
      { src: { kind: 'image', file: A('card-family') }, transition: zoom, cam: { zoom: [1.4, 1.5], focus: [800, 900], place: [860, 640], ease: 'linear' } },
    ],
    overlays: [
      shout(T.name, 960, 230, 150, ['03', 0.2], { rotate: -3, until: ['03', 2.2] }),
      { kind: 'bip', mood: 'oops', x: 1650, y: 830, w: 340, at: ['03', 2.3], until: ['04', 0] },
      sticker(T.notDino, 960, 190, 96, STAR, ['03', 2.6], { text_color: INK, rotate: -4, until: ['04', 0] }),
      sticker(T.before, 520, 330, 84, PATH, ['04', 0.6], { rotate: -3, until: ['05', 0] }),
      sticker(T.car, 960, 170, 96, STAR, ['05', 0.4], { text_color: INK, until: ['05', 2.4] }),
      { kind: 'ring', x: 955, y: 900, r: 95, at: ['05', 2.3], until: ['06', 0] },
      shout(T.you, 955, 690, 150, ['05', 2.4], { until: ['06', 0] }),
      sticker(T.family, 960, 170, 96, PATH, ['06', 2.2], { until: 'beat' }),
      { kind: 'bip', mood: 'happy', x: 1650, y: 830, w: 340, at: ['06', 3.6], until: 'beat' },
    ],
  },
  { id: 'power', lead: 0.2, gap: 0.3, tail: 0.5, lines: ['07', '08', '09', 1.7, '10'],
    shots: [
      { ...scene('bg-day', [{ file: A('dima-stand'), w: 1050, shadow: true, keys: [{ t: 0, x: 860, y: 1030 }] }]), until: ['08', -0.05], transition: zoom, cam: { zoom: [1.0, 1.06], ease: 'linear' } },
      { ...scene('bg-dawn', [
          { file: A('dima-stand'), w: 1050, shadow: true, keys: [{ t: 0, x: 860, y: 1030 }] },
          { file: A('sun'), w: 260, anchor: [0.5, 0.5], bob: 14, bobHz: 1.2, keys: [{ t: 0, x: 1230, y: 260, s: 0 }, { t: 0.5, x: 1230, y: 260, s: 1, ease: 'out' }] },
        ], { tint: { color: '#14285a', keys: [{ t: 0, a: 0.25 }, { t: ['08', 3.0], a: 0 }] } }), until: ['08', 4.6], transition: { kind: 'cut' } },
      { ...scene('bg-day', [walk(1300, 250, 0, 3.0, { fps: 6, w: 760 })], { props: [ferns(1750, 1085, 520)] }), until: ['09', -0.05], transition: slide },
      { ...scene('bg-day', [{ file: A('dima-stand'), w: 1050, shadow: true, keys: [{ t: 0, x: 860, y: 1030 }] }]), transition: zoom, cam: { zoom: [1.0, 1.03], ease: 'linear' } },
    ],
    overlays: [
      shout(T.superpower, 960, 200, 140, ['07', 0.3], { color: STAR, rotate: -2, until: ['07', 2.8] }),
      shout(T.sail, 1000, 330, 190, ['07', 3.3], { rotate: 5, until: ['08', 0] }),
      { kind: 'glow', x: 900, y: 430, r: 520, color: 'rgba(255,150,60,0.6)', pulse: 0.12, at: ['08', 0.4], until: ['08', 4.5] },
      sticker(T.battery, 960, 170, 96, STAR, ['08', 1.8], { text_color: INK, rotate: -3, until: ['08', 4.4] }),
      { kind: 'bip', mood: 'think', x: 1660, y: 830, w: 330, at: ['09', 0.0], until: ['10', -0.1] },
      { kind: 'bip', mood: 'happy', x: 1660, y: 830, w: 330, at: ['10', -0.1], until: 'beat' },
      { kind: 'ring', x: 900, y: 430, r: 300, at: ['10', 0.05], until: 'beat' },
      sticker(T.sailWord, 1400, 190, 110, STAR, ['10', 0.6], { text_color: INK, rotate: 4, until: 'beat' }),
    ],
    sfx: [{ name: 'tick', at: ['09', 0.3, 'end'] }, { name: 'tick', at: ['09', 0.8, 'end'] }, { name: 'tick', at: ['09', 1.3, 'end'] }, { name: 'ding', at: ['10', 0.05], gain: -10 }],
  },
  { id: 'hunt', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['11', '12'],
    shots: [
      { ...scene('bg-day', [{ file: A('dima-teeth'), w: 1500, anchor: [0.5, 0.5], keys: [{ t: 0, x: 1120, y: 700, s: 0.95 }, { t: 1.2, x: 1190, y: 690, s: 1, ease: 'out' }] }]), until: ['11', 2.8], transition: zoom },
      { ...scene('bg-day', [{ file: A('dima-teeth'), w: 1500, anchor: [0.5, 0.5], keys: [{ t: 0, x: 1300, y: 800, s: 1.4 }, { t: 5, x: 1340, y: 820, s: 1.5, ease: 'linear' }] }]), until: ['12', -0.05], transition: zoom },
      { ...scene('bg-day', [
          walk(1350, 1000, 0, 2.3, { keys: [{ t: 0, x: 1350, y: GROUND }, { t: ['12', 2.3], x: 1000, y: GROUND, ease: 'linear' }, { t: ['12', 2.35], x: 1000, y: GROUND, a: 0 }] }),
          { file: A('bug'), w: 230, shadow: true, keys: [{ t: 0, x: 560, y: GROUND, s: 0 }, { t: ['12', 1.5], x: 560, y: GROUND, s: 0 }, { t: ['12', 1.9], x: 560, y: GROUND, s: 1, ease: 'out' }], bobX: 6, bobHz: 5 },
          { file: A('dima-growl'), w: 720, shadow: true, keys: [{ t: 0, x: 1000, y: GROUND, a: 0 }, { t: ['12', 2.35], x: 1000, y: GROUND, a: 0 }, { t: ['12', 2.36], x: 1000, y: GROUND, a: 1 }] },
        ], { props: [ferns(150, 1085, 560)] }), transition: slide },
    ],
    overlays: [
      sticker(T.hunter, 960, 170, 110, PATH, ['11', 0.3], { until: ['11', 2.6] }),
      sticker(T.teeth, 960, 170, 84, STAR, ['11', 2.7], { text_color: INK, until: ['12', 0] }),
      { kind: 'shake', at: ['12', 2.35], dur: 0.4, amp: 14 },
      shout(T.stop, 620, 300, 150, ['12', 2.35], { color: STAR, until: ['12', 4.4] }),
      shout(T.growl, 1200, 330, 150, ['12', 3.2], { rotate: 6, until: ['12', 4.4] }),
      { kind: 'pictos', icons: ['play', 'stop', 'sound'], x: 960, y: 900, scale: 1.0, cycle: 1.8, at: ['12', 4.5], until: 'beat' },
    ],
    sfx: [{ name: 'pop', at: ['12', 1.9], gain: -10 }, { name: 'boom', at: ['12', 2.35], gain: -9 }],
  },
  { id: 'yours', lead: 0.25, gap: 0.3, tail: 0.5, lines: ['13'],
    shots: [{ ...robot({ build: [0, 1], orbit: [-2.7, -2.25], elev: [0.55, 0.42], dist: [1.2, 1.1], ease: 'inout', y: -40 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'wave', x: 300, y: 800, w: 380, at: 0.3, until: 'beat' },
      sticker(T.yours, 1000, 150, 96, PATH, ['13', 2.0], { until: 'beat' }),
    ],
    sfx: [0.6, 1.1, 1.6, 2.1, 2.6, 3.1, 3.6, 4.1].map((at) => ({ name: 'click', at, gain: -14 })),
  },
  { id: 'motor', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['14', '15'],
    shots: [
      { ...robot({ target: 'motor', focus: 1, dist: [0.6, 0.5], orbit: [-2.35, -2.05], elev: [0.5, 0.45], glow: 'motor', ring: true, ring_r: 170 }), until: ['14', 3.9], transition: zoom },
      { ...robot({ target: 'gears', focus: 1, dist: [0.5, 0.42], orbit: [-1.95, -1.65], elev: [0.6, 0.5], glow: 'gears', ring: true, ring_r: 190 }), until: ['14', 6.8], transition: slide },
      { ...robot({ target: 'legs', focus: 0.9, dist: [0.75, 0.65], orbit: [-2.6, -2.85], elev: [0.22, 0.2], glow: 'legs' }), until: ['15', -0.05], transition: slide },
      { ...robot({ target: 'sensor', focus: 0.8, dist: [0.7, 0.6], orbit: [-2.0, -2.2], elev: [0.35, 0.3], glow: 'sensor', ring: true, ring_r: 180 }), transition: zoom },
    ],
    overlays: [
      sticker(T.motor, 960, 150, 110, MOTOR, ['14', 0.3], { until: ['14', 3.8] }),
      sticker('1', 400, 940, 110, STAR, ['14', 3.2], { text_color: INK, until: ['15', 0] }),
      sticker(T.gears, 960, 150, 96, PATH, ['14', 4.1], { until: ['14', 6.7] }),
      sticker('2', 960, 940, 110, STAR, ['14', 6.2], { text_color: INK, until: ['15', 0] }),
      sticker(T.legs, 960, 150, 110, PATH, ['14', 7.0], { until: ['15', -0.1] }),
      sticker('3', 1520, 940, 110, STAR, ['14', 8.6], { text_color: INK, until: ['15', 0] }),
      sticker(T.eyes, 960, 150, 110, DIST, ['15', 0.8], { until: 'beat' }),
      { kind: 'bip', mood: 'think', x: 1660, y: 840, w: 320, at: ['15', 0.3], until: 'beat' },
    ],
  },
  { id: 'program', lead: 0.2, gap: 0.3, tail: 0.4, lines: ['16'],
    shots: [{ ...robot({ orbit: [-2.4, -2.3], elev: [0.42, 0.4], dist: [1.25, 1.22], x: 520, y: 40 }), transition: iris(1480, 540) }],
    overlays: [
      { kind: 'blocks', x: 100, y: 120, scale: 0.86, at: ['16', 0.0], until: 'beat', program: [
        { at: 0.1, icon: 'start', colour: FLOW, label: T.bStart, width: 560 },
        { at: 0.9, icon: 'forever', colour: FLOW, label: T.bForever, width: 600, children: [
          { at: 1.8, icon: 'if-distance', colour: DIST, label: T.bIf, value: T.near, width: 560, children: [
            { at: 2.6, icon: 'motor-on', colour: MOTOR, label: T.bMotor, value: T.off, width: 500 },
            { at: 3.2, icon: 'sound', colour: OUTPUT, label: T.bSound, width: 500 },
          ] },
          { at: 4.4, icon: 'if-distance', colour: DIST, label: T.bIf, value: T.far, width: 560, children: [
            { at: 5.2, icon: 'motor-on', colour: MOTOR, label: T.bMotor, value: T.on, width: 500 },
          ] },
        ] },
      ] },
      { kind: 'pictos', icons: ['play', 'stop', 'sound'], x: 1480, y: 960, scale: 0.72, cycle: 1.8, at: ['16', 6.0], until: 'beat' },
    ],
  },
  { id: 'go', lead: 0.3, tail: 2.0, lines: ['17'],
    shots: [{ ...robot({ orbit: [-2.2, -2.6], elev: [0.4, 0.38], dist: [1.05, 1.02], y: -70 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'happy', x: 330, y: 780, w: 400, at: 0.2, until: 'beat' },
      { kind: 'button', text: T.build, x: 1320, y: 880, w: 640, h: 150, size: 76, at: ['17', 1.0], press: ['17', 0.1, 'end'], until: 'beat' },
      { kind: 'fade', color: '#ffffff', from: 0, to: 1, at: ['17', 1.2, 'end'], until: 'beat' },
    ],
    sfx: [{ name: 'tap', at: ['17', 0.1, 'end'], gain: -8 }, { name: 'sparkle', at: ['17', 0.3, 'end'], gain: -12 }],
  },
]

const timeline = plan({
  narrationDir: NARR, durations, beats,
  robot: { model: 'dimetrodon', lesson: '/lessons/dimetrodon/lesson.json', parts: { motor: ['21980.dat'], gears: ['10928.dat', '3648b.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] } },
  extra: { lang, audio: { music: 'music-a.wav', musicDb: -16, duckThreshold: 0.1, duckRatio: 3, duckRelease: 500, musicFadeOut: 2.5 }, poster: 12.0, lesson: 'dimetrodon', title: lang === 'ru' ? 'Диметродон — интро урока' : 'Dimetrodon — lesson intro' },
})
const file = await write(path.join(DIR, `timeline.${lang}.json`), timeline)
console.log(JSON.stringify({ file, lang, duration: Number(timeline.duration.toFixed(2)), shots: timeline.shots.length, overlays: timeline.overlays.length, lines: timeline.narration.length }))
console.log(timeline.shots.map((s) => `${s.id.padEnd(10)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padStart(6)}  ${(s.end - s.start).toFixed(2)}s  ${s.src.kind}${s.robot?.target ? ' ' + s.robot.target : ''}`).join('\n'))
