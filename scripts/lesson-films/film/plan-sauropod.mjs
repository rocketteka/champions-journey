/**
 * Screenplay of the sauropod (lesson 2) intro film — the FLAT CARTOON style
 * trial: thick-outline 2D cut-outs (art.mjs, `flat: true`), the same beats and
 * host as the Dimetrodon film, a shorter program teaser instead of a full
 * block-by-block explanation.
 *
 *   node scripts/lesson-films/film/plan-sauropod.mjs --lang=ru|en
 */
import fs from 'node:fs/promises'
import path from 'node:path'
import { FILMS } from './paths.mjs'
import { plan, write, seconds } from './plan-lib.mjs'

const lang = process.argv.find((a) => a.startsWith('--lang='))?.slice(7) || 'ru'
const DIR = path.join(FILMS, 'sauropod'), NARR = path.join(DIR, 'audio/narration', lang)
const durations = {}
for (const f of (await fs.readdir(NARR)).filter((f) => /^\d+\.wav$/.test(f))) durations[f.slice(0, -4)] = seconds(path.join(NARR, f))

const A = (id) => `/artifacts/lesson-films/sauropod/art/${id}.png`
const T = {
  ru: { name: 'ЗАУРОПОД', biggest: 'САМЫЕ БОЛЬШИЕ', house: 'ВЫШЕ ДОМА!', elephants: 'СЛОНОВ', you: 'ТЫ', superpower: 'СУПЕРСИЛА', neck: 'ШЕЯ!', feet: 'НОГИ СТОЯТ', plants: 'ТОЛЬКО РАСТЕНИЯ', mountain: 'ГОРА ЛИСТЬЕВ', neckWord: 'ШЕЯ', legs4: '4 НОГИ', herd: 'СТАДО', yours: 'ТВОЙ ЗАУРОПОД', motor: 'МОТОР', gears: 'ШЕСТЕРЁНКИ', legs: 'НОГИ', hub: 'ХАБ', build: 'Собираем!',
    bStart: 'запустить', bSpeed: 'скорость', bRepeat: 'повторить', bMotor: 'крутить', bWait: 'ждать', sec: 'сек', times: 'раз' },
  en: { name: 'SAUROPOD', biggest: 'THE BIGGEST', house: 'TALLER THAN A HOUSE!', elephants: 'ELEPHANTS', you: 'YOU', superpower: 'SUPERPOWER', neck: 'NECK!', feet: 'FEET STAY PUT', plants: 'ONLY PLANTS', mountain: 'A MOUNTAIN OF LEAVES', neckWord: 'NECK', legs4: '4 LEGS', herd: 'HERD', yours: 'YOUR SAUROPOD', motor: 'MOTOR', gears: 'GEARS', legs: 'LEGS', hub: 'HUB', build: "Let's build!",
    bStart: 'start', bSpeed: 'speed', bRepeat: 'repeat', bMotor: 'run', bWait: 'wait', sec: 'sec', times: 'times' },
}[lang]

const MOTOR = '#f2a33c', FLOW = '#5b8def', PATH = '#3ea7f2', STAR = '#ffc531', INK = '#0f2540'
const slide = { kind: 'slide', dur: 0.28 }, zoom = { kind: 'zoom', dur: 0.3 }, iris = (x, y) => ({ kind: 'iris', dur: 0.55, x, y })
const sticker = (text, x, y, size, color, at, more = {}) => ({ kind: 'word', style: 'sticker', text, x, y, size, color, at, ...more })
const shout = (text, x, y, size, at, more = {}) => ({ kind: 'word', style: 'shout', text, x, y, size, at, ...more })
const scene = (bg, actors, more = {}) => ({ src: { kind: 'scene', bg: A(bg), actors, ...more } })
const robot = (r) => ({ src: { kind: 'robot' }, robot: r })
const GROUND = 960
const FRAMES = [A('sauro-walk-a'), A('sauro-walk-b')]
const walker = (x0, x1, t0, t1, w, y = GROUND, more = {}) => ({ frames: FRAMES, fps: 3, w, shadow: true, keys: [{ t: t0, x: x0, y }, { t: t1, x: x1, y, ease: 'linear' }], ...more })
const herd = () => [walker(1500, 1150, 0, 9, 260, 700), walker(1800, 1000, 0, 9, 380, 790), walker(2300, 300, 0, 9, 960)]
const leaves = (n, at, x0 = 300, x1 = 1600, yTop = 40, dur = 2.2) => Array.from({ length: n }, (_, i) => ({ file: A('leaf'), w: 90 + (i % 3) * 30, anchor: [0.5, 0.5], keys: [{ t: 0, x: x0 + ((x1 - x0) * ((i * 7) % n)) / n, y: yTop, a: 0, r: 0 }, { t: at + i * 0.14, x: x0 + ((x1 - x0) * ((i * 7) % n)) / n, y: yTop, a: 1, r: 0 }, { t: at + i * 0.14 + dur, x: x0 + ((x1 - x0) * ((i * 7) % n)) / n + (i % 2 ? 90 : -90), y: GROUND + 20, a: 1, r: i % 2 ? 160 : -160, ease: 'linear' }] }))

const beats = [
  { id: 'hook', lead: 0.35, gap: 0.25, tail: 0.3, lines: ['01', '02'],
    shots: [
      { ...scene('bg-day', [{ file: A('sauro-foot'), w: 2300, shadow: true, keys: [{ t: 0, x: 900, y: -900 }, { t: ['01', 0.05], x: 900, y: -900 }, { t: ['01', 0.4], x: 900, y: GROUND + 40, ease: 'in' }] }]), until: ['02', -0.05], cam: { zoom: [1.0, 1.06], ease: 'out' } },
      { ...scene('bg-day', herd()), transition: slide, cam: { zoom: [1.02, 1.0] } },
    ],
    overlays: [
      { kind: 'shake', at: ['01', 0.42], dur: 0.5, amp: 20 },
      { kind: 'bip', mood: 'oops', x: 1650, y: 840, w: 330, at: ['01', 0.7], until: ['02', 0] },
      shout(T.name, 960, 230, 150, ['02', 0.15], { rotate: -3, dur: 2.6 }),
      sticker(T.biggest, 960, 180, 88, STAR, ['02', 2.9], { text_color: INK, until: 'beat' }),
    ],
    sfx: [{ name: 'boom', at: ['01', 0.42], gain: -5 }],
  },
  { id: 'size', lead: 0.15, gap: 0.3, tail: 0.35, lines: ['03', '04'],
    shots: [
      { src: { kind: 'image', file: A('card-house') }, until: ['04', 0.05], transition: zoom, cam: { zoom: [1.12, 1.02], pan: [[-40, 20], [0, 0]], ease: 'out' } },
      { src: { kind: 'image', file: A('card-elephants') }, until: ['04', 3.1], transition: slide, cam: { zoom: [1.0, 1.08], ease: 'linear' } },
      { src: { kind: 'image', file: A('card-house') }, transition: zoom, cam: { zoom: [1.9, 2.25], focus: [1590, 1323], place: [960, 760], ease: 'out' } },
    ],
    overlays: [
      sticker(T.house, 960, 160, 96, STAR, ['03', 0.9], { text_color: INK, rotate: -2, until: ['03', 0.4, 'end'] }),
      { kind: 'counter', from: 1, to: 10, count_dur: 1.5, size: 230, x: 1500, y: 250, at: ['04', 0.5], until: ['04', 3.05] },
      sticker(T.elephants, 1500, 430, 80, PATH, ['04', 1.9], { until: ['04', 3.05] }),
      { kind: 'ring', x: 960, y: 775, r: 105, at: ['04', 3.4], until: 'beat' },
      shout(T.you, 960, 500, 150, ['04', 3.6], { until: 'beat' }),
    ],
  },
  { id: 'power', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['05', '06', '07'],
    shots: [
      { ...scene('bg-day', [{ file: A('sauro-stand'), w: 1000, shadow: true, keys: [{ t: 0, x: 900, y: 1000 }] }]), until: ['06', -0.05], transition: zoom, cam: { zoom: [1.0, 1.06], ease: 'linear' } },
      { ...scene('bg-day', [
          { file: A('tree'), w: 460, keys: [{ t: 0, x: 430, y: GROUND + 10 }] },
          { file: A('sauro-reach'), w: 1000, shadow: true, keys: [{ t: 0, x: 980, y: 1000 }] },
          ...leaves(4, 1.0, 330, 560, 230, 1.6),
        ]), until: ['06', 3.0], transition: slide },
      { ...scene('bg-day', [{ file: A('sauro-stand'), w: 1000, shadow: true, keys: [{ t: 0, x: 900, y: 1000 }] }]), until: ['07', -0.05], transition: zoom },
      { ...scene('bg-day', [{ file: A('sauro-head'), w: 1150, anchor: [0.5, 0.5], keys: [{ t: 0, x: 860, y: 580, s: 0.95 }, { t: 3, x: 900, y: 570, s: 1.05, ease: 'linear' }] }, ...leaves(6, 0.2)]), until: ['07', 2.5], transition: slide },
      { ...scene('bg-day', [{ file: A('sauro-stand'), w: 900, shadow: true, keys: [{ t: 0, x: 1300, y: 990 }] }, ...leaves(16, 0.1, 100, 1500, 40, 2.6)]), transition: { kind: 'cut' }, cam: { zoom: [1.1, 1.0], ease: 'out' } },
    ],
    overlays: [
      shout(T.superpower, 960, 200, 140, ['05', 0.4], { color: STAR, rotate: -2, dur: 2.6 }),
      shout(T.neck, 1000, 250, 190, ['05', 4.4], { rotate: 5, until: ['06', 0.2] }),
      { kind: 'ring', x: 800, y: 930, r: 150, at: ['06', 3.2], until: ['07', 0] },
      sticker(T.feet, 800, 690, 72, PATH, ['06', 3.4], { until: ['07', 0] }),
      sticker(T.plants, 960, 170, 84, PATH, ['07', 0.3], { dur: 2.3 }),
      shout(T.mountain, 760, 230, 120, ['07', 2.7], { rotate: -3, until: 'beat' }),
    ],
  },
  { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: ['08', 1.7, '09'],
    shots: [{ ...scene('bg-day', [{ file: A('sauro-stand'), w: 1000, shadow: true, keys: [{ t: 0, x: 900, y: 1000 }] }]), transition: zoom, cam: { zoom: [1.0, 1.03], ease: 'linear' } }],
    overlays: [
      { kind: 'bip', mood: 'think', x: 1660, y: 830, w: 330, at: ['08', 0.0], until: ['09', -0.1] },
      { kind: 'bip', mood: 'happy', x: 1660, y: 830, w: 330, at: ['09', -0.1], until: 'beat' },
      { kind: 'ring', x: 590, y: 380, r: 230, at: ['09', 0.05], until: 'beat' },
      sticker(T.neckWord, 1350, 190, 110, STAR, ['09', 0.6], { text_color: INK, rotate: 4, until: 'beat' }),
    ],
    sfx: [{ name: 'tick', at: ['08', 0.3, 'end'] }, { name: 'tick', at: ['08', 0.8, 'end'] }, { name: 'tick', at: ['08', 1.3, 'end'] }, { name: 'ding', at: ['09', 0.05], gain: -10 }],
  },
  { id: 'walk', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['10', '11'],
    shots: [
      { ...scene('bg-day', [{ file: A('sauro-foot'), w: 2300, shadow: true, keys: [{ t: 0, x: 900, y: -900 }, { t: ['10', 0.05], x: 900, y: -900 }, { t: ['10', 0.4], x: 900, y: GROUND + 40, ease: 'in' }, { t: ['10', 2.6], x: 900, y: GROUND + 40 }, { t: ['10', 2.85], x: 900, y: GROUND - 300, ease: 'out' }, { t: ['10', 3.1], x: 900, y: GROUND + 40, ease: 'in' }, { t: ['10', 3.7], x: 900, y: GROUND + 40 }, { t: ['10', 3.95], x: 900, y: GROUND - 300, ease: 'out' }, { t: ['10', 4.2], x: 900, y: GROUND + 40, ease: 'in' }] }]), until: ['10', 5.2], transition: slide },
      { ...scene('bg-day', [walker(1400, 1100, 0, 6, 260, 700), walker(1900, 1150, 0, 6, 380, 790), walker(1700, 200, 0, 6, 960)]), until: ['11', -0.05], transition: { kind: 'cut' } },
      { ...scene('bg-day', [
          { frames: FRAMES, fps: 3, w: 900, shadow: true, keys: [{ t: 0, x: 1500, y: GROUND, a: 1 }, { t: ['11', 1.2], x: 1000, y: GROUND, a: 1, ease: 'linear' }, { t: ['11', 1.21], x: 1000, y: GROUND, a: 0 }, { t: ['11', 3.0], x: 1000, y: GROUND, a: 0 }, { t: ['11', 3.01], x: 1000, y: GROUND, a: 1 }, { t: ['11', 5.5], x: 500, y: GROUND, a: 1, ease: 'linear' }] },
          { file: A('sauro-stand'), w: 900, shadow: true, keys: [{ t: 0, x: 1000, y: GROUND, a: 0 }, { t: ['11', 1.2], x: 1000, y: GROUND, a: 0 }, { t: ['11', 1.21], x: 1000, y: GROUND, a: 1 }, { t: ['11', 3.0], x: 1000, y: GROUND, a: 1 }, { t: ['11', 3.01], x: 1000, y: GROUND, a: 0 }] },
        ]), transition: slide },
    ],
    overlays: [
      shout(T.legs4, 960, 200, 150, ['10', 0.5], { dur: 2.8 }),
      { kind: 'shake', at: ['10', 0.42], dur: 0.4, amp: 16 }, { kind: 'shake', at: ['10', 3.1], dur: 0.35, amp: 12 }, { kind: 'shake', at: ['10', 4.2], dur: 0.35, amp: 12 },
      sticker(T.herd, 960, 170, 100, PATH, ['10', 5.6], { until: ['10', 0.2, 'end'] }),
      { kind: 'pictos', x: 960, y: 900, scale: 1.0, cycle: 3.6, at: ['11', 0.9], until: 'beat' },
    ],
    sfx: [{ name: 'boom', at: ['10', 0.42], gain: -6 }, { name: 'boom', at: ['10', 3.1], gain: -9 }, { name: 'boom', at: ['10', 4.2], gain: -9 }],
  },
  { id: 'yours', lead: 0.25, gap: 0.3, tail: 0.5, lines: ['12'],
    shots: [{ ...robot({ build: [0, 1], orbit: [-2.7, -2.25], elev: [0.55, 0.42], dist: [1.2, 1.1], ease: 'inout', y: -40 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'wave', x: 300, y: 800, w: 380, at: 0.3, until: 'beat' },
      sticker(T.yours, 1000, 150, 96, PATH, ['12', 2.0], { until: 'beat' }),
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
      sticker(T.motor, 960, 150, 110, MOTOR, ['13', 0.3], { until: ['13', 4.1] }),
      sticker('1', 400, 940, 110, STAR, ['13', 3.9], { text_color: INK, until: ['14', 0] }),
      sticker(T.gears, 960, 150, 96, PATH, ['13', 4.4], { until: ['13', 6.8] }),
      sticker('2', 960, 940, 110, STAR, ['13', 6.4], { text_color: INK, until: ['14', 0] }),
      sticker(T.legs, 960, 150, 110, PATH, ['13', 7.0], { until: ['14', -0.1] }),
      sticker('3', 1520, 940, 110, STAR, ['13', 8.6], { text_color: INK, until: ['14', 0] }),
      sticker(T.hub, 960, 150, 110, PATH, ['14', 0.5], { until: 'beat' }),
      { kind: 'bip', mood: 'think', x: 1660, y: 840, w: 320, at: ['14', 0.3], until: 'beat' },
    ],
  },
  { id: 'program', lead: 0.2, gap: 0.3, tail: 0.3, lines: ['15'],
    shots: [
      { ...robot({ orbit: [-2.4, -2.3], elev: [0.42, 0.4], dist: [1.25, 1.22], x: 520, y: 40 }), until: ['15', 4.3], transition: iris(1480, 540) },
      { ...scene('bg-day', [
          { frames: FRAMES, fps: 3, w: 900, shadow: true, keys: [{ t: 0, x: 1400, y: GROUND, a: 1 }, { t: 1.0, x: 1050, y: GROUND, a: 1, ease: 'linear' }, { t: 1.01, x: 1050, y: GROUND, a: 0 }, { t: 2.0, x: 1050, y: GROUND, a: 0 }, { t: 2.01, x: 1050, y: GROUND, a: 1 }, { t: 4, x: 500, y: GROUND, a: 1, ease: 'linear' }] },
          { file: A('sauro-stand'), w: 900, shadow: true, keys: [{ t: 0, x: 1050, y: GROUND, a: 0 }, { t: 1.0, x: 1050, y: GROUND, a: 0 }, { t: 1.01, x: 1050, y: GROUND, a: 1 }, { t: 2.0, x: 1050, y: GROUND, a: 1 }, { t: 2.01, x: 1050, y: GROUND, a: 0 }] },
        ]), transition: slide },
    ],
    overlays: [
      { kind: 'blocks', x: 120, y: 150, scale: 0.95, at: ['15', 0.0], until: ['15', 4.3], program: [
        { at: 0.1, icon: 'start', colour: FLOW, label: T.bStart, width: 520 },
        { at: 0.5, icon: 'motor-speed', colour: MOTOR, label: T.bSpeed, value: '40', width: 520 },
        { at: 1.6, icon: 'repeat', colour: FLOW, label: T.bRepeat, value: `2 ${T.times}`, width: 560, children: [
          { at: 0.9, icon: 'motor-for', colour: MOTOR, label: T.bMotor, value: `2 ${T.sec}`, width: 520 },
          { at: 1.25, icon: 'wait', colour: FLOW, label: T.bWait, value: `1 ${T.sec}`, width: 520 },
        ] },
      ] },
      { kind: 'pictos', x: 1480, y: 960, scale: 0.72, cycle: 2.0, times: 2, at: ['15', 2.2], until: ['15', 4.3] },
      { kind: 'pictos', x: 960, y: 900, scale: 1.0, cycle: 2.0, times: 2, at: ['15', 4.4], until: 'beat' },
    ],
  },
  { id: 'go', lead: 0.3, tail: 2.0, lines: ['16'],
    shots: [{ ...robot({ orbit: [-2.2, -2.6], elev: [0.4, 0.38], dist: [1.05, 1.02], y: -70 }), transition: iris(960, 540) }],
    overlays: [
      { kind: 'bip', mood: 'happy', x: 330, y: 780, w: 400, at: 0.2, until: 'beat' },
      { kind: 'button', text: T.build, x: 1320, y: 880, w: 640, h: 150, size: 76, at: ['16', 1.0], press: ['16', 0.1, 'end'], until: 'beat' },
      { kind: 'fade', color: '#ffffff', from: 0, to: 1, at: ['16', 1.2, 'end'], until: 'beat' },
    ],
    sfx: [{ name: 'tap', at: ['16', 0.1, 'end'], gain: -8 }, { name: 'sparkle', at: ['16', 0.3, 'end'], gain: -12 }],
  },
]

const timeline = plan({
  narrationDir: NARR, durations, beats,
  robot: { model: 'sauropod', lesson: '/lessons/sauropod/lesson.json', parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], hub: ['19071c01.dat'] } },
  extra: { lang, bipDir: '/artifacts/lesson-films/sauropod/art/bip-', audio: { music: 'music-a.wav', musicDb: -16, duckThreshold: 0.1, duckRatio: 3, duckRelease: 500, musicFadeOut: 2.5 }, poster: 14.0, lesson: 'sauropod', title: lang === 'ru' ? 'Зауропод — интро урока (плоский стиль)' : 'Sauropod — lesson intro (flat style)' },
})
const file = await write(path.join(DIR, `timeline.${lang}.json`), timeline)
console.log(JSON.stringify({ file, lang, duration: Number(timeline.duration.toFixed(2)), shots: timeline.shots.length, overlays: timeline.overlays.length, lines: timeline.narration.length }))
console.log(timeline.shots.map((s) => `${s.id.padEnd(10)} ${s.start.toFixed(2).padStart(6)}–${s.end.toFixed(2).padStart(6)}  ${(s.end - s.start).toFixed(2)}s  ${s.src.kind}${s.robot?.target ? ' ' + s.robot.target : ''}`).join('\n'))
