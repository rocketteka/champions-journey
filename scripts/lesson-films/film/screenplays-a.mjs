/** Screenplays of lessons 2–4 (sauropod, plesiosaurus, stegosaurus) as data; see screenplays.mjs. */
import { MOTOR, FLOW, DIST, OUTPUT, PATH, STAR, INK, slide, zoom, cut, iris, zin, zout, sticker, shout, bip, ring, pictos, shake, boom, bipL, bipR, ticks, ding, VIEW, robotBeat, mechanismBeat, programBeat, goBeat, B, COMMON } from './plan-common.mjs'

export const sauropod = {
  poster: 8.5,
  parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'ЗАУРОПОД', biggest: 'САМЫЕ БОЛЬШИЕ', house: 'ВЫШЕ ДОМА!', elephants: 'СЛОНОВ', neck: 'ШЕЯ!', neckWord: 'ШЕЯ', feet: 'НОГИ СТОЯТ', plants: 'ТОЛЬКО РАСТЕНИЯ', leaves: 'ГОРА ЛИСТЬЕВ', legs4: '4 НОГИ', herd: 'СТАДО', yours: 'ТВОЙ ЗАУРОПОД' },
    en: { ...COMMON.en, name: 'SAUROPOD', biggest: 'THE BIGGEST', house: 'TALLER THAN A HOUSE!', elephants: 'ELEPHANTS', neck: 'NECK!', neckWord: 'NECK', feet: 'FEET STAY', plants: 'ONLY PLANTS', leaves: 'A MOUNTAIN OF LEAVES', legs4: '4 LEGS', herd: 'HERD', yours: 'YOUR SAUROPOD' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2] = L.who, [p1, p2, p3] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm, [pr] = L.program
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [clip('foot', 0, {}, { until: [h2, -0.05] }), still('s1-herd-valley', zout(1.12, 1.0))],
        overlays: [bipL('oops', [h1, 0.2], [h2, 0]), shake(1.3, 18, 0.5), shout(T.name, 960, 230, 150, [h2, 0.3], { rotate: -3, until: cue(h2, { ru: 'Самые', en: 'biggest' }) }), sticker(T.biggest, 960, 190, 96, STAR, cue(h2, { ru: 'Самые', en: 'biggest' }), { text_color: INK, rotate: -4, until: 'beat' }), bipR('happy', [h2, 2.2])],
        sfx: [boom(1.3)] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2],
        shots: [still('c1-house', zout(1.15, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-scale', zin(1.0, 1.06), { until: cue(w2, { ru: 'Рядом', en: 'Next to' }), transition: zoom }), still('s2-ant', { zoom: [1.0, 1.12], focus: [1900, 1180], place: [1325, 822], ease: 'linear' }, { transition: zoom })],
        overlays: [sticker(T.house, 960, 170, 96, STAR, [w1, 0.5], { text_color: INK, rotate: -3, until: [w2, 0] }),
          { kind: 'counter', from: 1, to: 10, x: 1320, y: 330, size: 200, count_dur: 1.6, at: cue(w2, { ru: 'десять', en: 'ten' }), until: cue(w2, { ru: 'Рядом', en: 'Next to' }) }, sticker(T.elephants, 1320, 520, 84, PATH, cue(w2, { ru: 'слонов', en: 'elephants' }), { until: cue(w2, { ru: 'Рядом', en: 'Next to' }) }),
          ring(1325, 822, 120, cue(w2, { ru: 'муравей', en: 'ant' }, 0)), shout(T.you, 1325, 600, 150, cue(w2, { ru: 'муравей', en: 'ant' }, 0.1), { until: 'beat' })],
        sfx: [ding(cue(w2, { ru: 'муравей', en: 'ant' }, 0))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2, p3],
        shots: [still('s4-stand-side', zin(1.0, 1.1), { until: [p2, -0.05], transition: slide }), clip('neck', 0, {}, { until: [p3, -0.05], transition: zoom }), still('s3-chew', zin(1.0, 1.06), { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, { ru: 'Суперсила зауропода', en: "sauropod's" }) }), shout(T.neck, 760, 300, 190, cue(p1, { ru: 'шея', en: 'neck' }), { rotate: 5, until: [p2, 0] }),
          ring(960, 900, 170, cue(p2, { ru: 'ноги', en: 'feet' }), [p3, 0]), sticker(T.feet, 960, 700, 90, STAR, cue(p2, { ru: 'ноги', en: 'feet' }, 0.1), { text_color: INK, until: [p3, 0] }),
          sticker(T.plants, 960, 170, 96, PATH, [p3, 0.3], { until: cue(p3, { ru: 'гору', en: 'mountain' }) }), sticker(T.leaves, 960, 170, 96, STAR, cue(p3, { ru: 'гору', en: 'mountain' }), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', [p3, 0.2])] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.7, a2],
        shots: [still('s4-stand-side', zin(1.02, 1.06), { transition: zoom })],
        overlays: [bipR('think', [a1, 0], [a2, -0.1]), bipR('happy', [a2, -0.1]), ring(710, 387, 230, [a2, 0.05]), sticker(T.neckWord, 1350, 220, 110, STAR, [a2, 0.6], { text_color: INK, rotate: 4, until: 'beat' })],
        sfx: [...ticks(a1), ding([a2, 0.05])] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('walk', 0, {}, { until: cue(r1, { ru: 'Зауроподы ходят', en: 'Sauropods walk' }), transition: slide }), still('s1-herd-valley', zout(1.1, 1.0), { until: [r2, -0.05], transition: zoom }), clip('walk', 0.5, {}, { transition: slide })],
        overlays: [sticker(T.legs4, 960, 170, 110, PATH, [r1, 0.3], { until: cue(r1, { ru: 'Зауроподы', en: 'Sauropods' }) }), shake(cue(r1, { ru: 'Шаг', en: 'Step' }, 0), 12, 0.35), shake(cue(r1, { ru: 'шаг... з', en: 'step… s' }, 0), 12, 0.35),
          sticker(T.herd, 960, 170, 110, STAR, cue(r1, { ru: 'стадом', en: 'herd' }), { text_color: INK, until: [r2, 0] }), pictos(['play', 'pause', 'play'], [r2, 0.2])],
        sfx: [boom(cue(r1, { ru: 'Шаг', en: 'Step' }, 0), -12), boom(cue(r1, { ru: 'шаг... з', en: 'step… s' }, 0), -12)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], { ru: 'раз', en: 'one' }), until: cue(L.mechanism[0], { ru: 'Шестерёнки', en: 'gears' }) },
        { view: 'gears', label: T.gears, num: '2', numAt: cue(L.mechanism[0], { ru: 'два', en: 'two' }), until: cue(L.mechanism[0], { ru: 'Ноги', en: 'The legs' }) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], { ru: 'три', en: 'three' }), until: [L.mechanism[1], -0.05] }],
        second: { view: 'hub', label: T.hub, color: PATH, labelAt: 0.5 } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.8, 'motor-speed', MOTOR, T.bSpeed, { value: '40' }),
        B(1.5, 'repeat', FLOW, T.bRepeat, { value: '2', width: 600, children: [B(2.2, 'motor-for', MOTOR, T.bFor, { value: `2 ${T.sec}`, width: 500 }), B(2.9, 'wait', FLOW, T.bWait, { value: `1 ${T.sec}`, width: 500 })] })],
        picto: { icons: ['play', 'pause', 'play'], more: { times: 2 } } }),
      goBeat(c, T),
    ]
  },
}

export const plesiosaurus = {
  poster: 7.5, lessonJson: true,
  parts: { motor: ['21980.dat'], gears: ['85546-crossed.dat', '4185.dat', '4185a.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'ПЛЕЗИОЗАВР', notDino: 'НЕ ДИНОЗАВР', boat: 'ДЛИНОЙ С ЛОДКУ', oars: 'ЧЕТЫРЕ ВЕСЛА', penguin: 'КАК ПИНГВИН', stones: 'КАМНИ В ЖИВОТЕ', flippers: 'ЛАСТЫ!', forward: 'ВПЕРЁД', turn: 'ПОВОРОТ', gulp: 'ГЛОТОК', wait1: '1 СЕК', yours: 'ТВОЙ ПЛЕЗИОЗАВР', belt: 'РЕМЕНЬ', flippersWord: 'ЛАСТЫ', eyesNeck: 'ГЛАЗА НАД ШЕЕЙ', right: 'ТОЧНО!' },
    en: { ...COMMON.en, name: 'PLESIOSAUR', notDino: 'NOT A DINOSAUR', boat: 'AS LONG AS A BOAT', oars: 'FOUR OARS', penguin: 'LIKE A PENGUIN', stones: 'STONES IN THE BELLY', flippers: 'FLIPPERS!', forward: 'FORWARD', turn: 'TURN', gulp: 'GULP', wait1: '1 SEC', yours: 'YOUR PLESIOSAUR', belt: 'BELT', flippersWord: 'FLIPPERS', eyesNeck: 'EYES ABOVE THE NECK', right: 'RIGHT!' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    const FL = [[538, 580], [1150, 580], [576, 822], [1200, 822]]
    const count = { ru: ['Раз', 'два', 'три', 'четыре'], en: ['One', 'two', 'three', 'four'] }[c.lang]
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-bubbles-neck', zout(1.18, 1.0), { until: cue(h1, { ru: 'шея', en: 'a neck' }) }), clip('surface', 0, {}, { until: cue(h2, { ru: 'Морской', en: 'A sea' }), transition: zoom }), still('s1-surface', zin(1.0, 1.06), { transition: cut })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, { ru: 'зауропод', en: 'sauropod' })), bipL('oops', cue(h1, { ru: 'зауропод', en: 'sauropod' }), [h2, 0]), shout(T.name, 960, 230, 140, cue(h2, { ru: 'плезиозавр', en: 'plesiosaur' }), { rotate: -3, until: cue(h2, { ru: 'тоже', en: 'not a dinosaur' }) }), sticker(T.notDino, 960, 190, 96, STAR, cue(h2, { ru: 'тоже', en: 'not a dinosaur' }), { text_color: INK, rotate: -4, until: 'beat' }), bipR('happy', cue(h2, { ru: 'Морской', en: 'A sea' }))] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-boat', zout(1.12, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-oars', zin(1.0, 1.06), { until: cue(w2, { ru: 'Под водой', en: 'Underwater' }), transition: zoom }), still('c3-penguin', zin(1.0, 1.08), { until: [w3, -0.05], transition: slide }), still('s2-stone', zin(1.0, 1.08), { transition: zoom })],
        overlays: [sticker(T.boat, 960, 170, 96, STAR, [w1, 0.4], { text_color: INK, until: [w2, 0] }), sticker(T.oars, 960, 170, 96, PATH, [w2, 0.4], { until: cue(w2, { ru: 'Под водой', en: 'Underwater' }) }), sticker(T.penguin, 960, 170, 96, STAR, cue(w2, { ru: 'пингвин', en: 'penguin' }), { text_color: INK, rotate: -3, until: [w3, 0] }),
          sticker(T.stones, 960, 170, 96, PATH, cue(w3, { ru: 'камни', en: 'stones' }), { until: 'beat' }), bipR('oops', cue(w3, { ru: 'камни', en: 'stones' }, 0.3))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [clip('glide', 0, {}, { until: cue(p2, { ru: 'Тише', en: 'Quieter' }), transition: slide }), still('s3-glide', zin(1.0, 1.06), { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, { ru: 'ласты', en: 'flippers' }) }), shout(T.flippers, 960, 300, 190, cue(p1, { ru: 'ласты', en: 'flippers' }), { rotate: 5, until: [p2, 0.2] }), sticker(T.forward, 560, 200, 96, STAR, cue(p2, { ru: 'вперёд', en: 'forward' }), { text_color: INK, until: cue(p2, { ru: 'Тише', en: 'Quieter' }) }), sticker(T.turn, 1360, 200, 96, PATH, cue(p2, { ru: 'поворот', en: 'turn' }), { until: cue(p2, { ru: 'Тише', en: 'Quieter' }) }), bipR('happy', cue(p2, { ru: 'Тише', en: 'Quieter' }))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.4, a2],
        shots: [still('s4-count', zin(1.0, 1.05), { transition: zoom })],
        overlays: [bipR('think', [a1, 0], [a2, -0.1]), bipR('happy', cue(a2, { ru: 'Точно', en: 'Right' }, 0)),
          ...FL.map(([x, y], i) => ring(x, y, 110, cue(a2, count[i]), 'beat')), ...FL.map(([x, y], i) => sticker(String(i + 1), x, y - 170, 100, STAR, cue(a2, count[i], 0), { text_color: INK, until: 'beat' })),
          sticker(T.right, 960, 170, 110, STAR, cue(a2, { ru: 'Точно', en: 'Right' }, 0), { text_color: INK, rotate: -3, until: 'beat' })],
        sfx: [...ticks(a1), ...count.map((w) => ding(cue(a2, w, 0), -12))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('gulp', 0, {}, { until: cue(r1, { ru: 'Секунду', en: 'He waits' }), transition: slide }), still('s5-fish-stop', zin(1.0, 1.06), { until: [r2, -0.05], transition: cut }), clip('glide', 0, {}, { transition: slide })],
        overlays: [shake(cue(r1, { ru: 'стоп', en: 'stop' }, 0), 12, 0.35), shout(T.stop, 620, 300, 150, cue(r1, { ru: 'стоп', en: 'stop' }, 0), { color: STAR, until: cue(r1, { ru: 'Глоток', en: 'Gulp' }) }), shout(T.gulp, 1200, 330, 140, cue(r1, { ru: 'Глоток', en: 'Gulp' }), { rotate: 6, until: cue(r1, { ru: 'Секунду', en: 'He waits' }) }),
          sticker(T.wait1, 960, 170, 110, PATH, cue(r1, { ru: 'Секунду', en: 'He waits' }), { until: [r2, 0] }), pictos(['play', 'stop', 'timer', 'play'], [r2, 0.2])],
        sfx: [boom(cue(r1, { ru: 'стоп', en: 'stop' }, 0), -12)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], { ru: 'раз', en: 'one' }), until: cue(L.mechanism[0], { ru: 'Ремень', en: 'A crossed' }) },
        { view: 'gears', label: T.belt, num: '2', numAt: cue(L.mechanism[0], { ru: 'два', en: 'two' }), until: cue(L.mechanism[0], { ru: 'Два ласта', en: 'Two flippers' }) },
        { view: 'legs', label: T.flippersWord, num: '3', numAt: cue(L.mechanism[0], { ru: 'три', en: 'three' }), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyesNeck, labelAt: 0.6 } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.7, 'motor-on', MOTOR, T.bMotor, { value: T.on }),
        B(1.4, 'forever', FLOW, T.bForever, { width: 600, children: [B(2.0, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(2.6, 'motor-on', MOTOR, T.bMotor, { value: T.off, width: 500 }), B(3.1, 'sound', OUTPUT, T.bSound, { width: 500 }), B(3.7, 'wait', FLOW, T.bWait, { value: `1 ${T.sec}`, width: 500 }), B(4.3, 'motor-on', MOTOR, T.bMotor, { value: T.on, width: 500 })] })] })],
        picto: { icons: ['play', 'stop', 'timer', 'play'] }, extra: [sticker(T.newBlock, 1480, 760, 78, STAR, cue(L.program[0], { ru: 'Новый', en: 'A new' }), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

export const stegosaurus = {
  poster: 7.0,
  parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'СТЕГОЗАВР', plates: 'ПЛАСТИНЫ НА СПИНЕ', bus: 'ДЛИНОЙ С АВТОБУС', dog: 'ГОЛОВА КАК У СОБАКИ', warmOrShow: 'ГРЕЛСЯ ИЛИ КРАСОВАЛСЯ?', spike: 'ДЛИНОЙ С РУКУ', tago: 'ТАГОМАЙЗЕР', tail: 'ХВОСТ!', four: 'ЧЕТЫРЕ!', hiss: 'Ш-Ш-Ш!', back2: 'НАЗАД 2 СЕК', yours: 'ТВОЙ СТЕГОЗАВР', goodJob: 'МОЛОДЕЦ!' },
    en: { ...COMMON.en, name: 'STEGOSAURUS', plates: 'PLATES ON THE BACK', bus: 'AS LONG AS A BUS', dog: "A HEAD LIKE A DOG'S", warmOrShow: 'WARMING UP OR SHOWING OFF?', spike: 'AS LONG AS YOUR ARM', tago: 'THAGOMIZER', tail: 'TAIL!', four: 'FOUR!', hiss: 'HISS!', back2: 'BACK 2 SEC', yours: 'YOUR STEGOSAURUS', goodJob: 'WELL DONE!' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    const SP = [[922, 541], [1046, 570], [1325, 541], [1421, 570]]
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [clip('tail', 0, {}, { until: [h2, -0.05] }), still('s1-reveal', zout(1.1, 1.0), { transition: zoom })],
        overlays: [shake(0.5, 20, 0.5), bipL('oops', [h1, 0.3], [h2, 0]), shout(T.name, 960, 230, 150, [h2, 0.3], { rotate: -3, until: cue(h2, { ru: 'пластинами', en: 'plates' }) }), sticker(T.plates, 960, 190, 90, STAR, cue(h2, { ru: 'пластинами', en: 'plates' }), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', cue(h2, { ru: 'Динозавр', en: 'The dinosaur' }))],
        sfx: [boom(0.5)] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-bus', zout(1.12, 1.0), { until: cue(w1, { ru: 'А голова', en: 'And a head' }), transition: slide }), still('c2-dog-head', zin(1.0, 1.06), { until: [w2, -0.05], transition: zoom }), still('s2-plates-sun', zin(1.0, 1.08), { until: [w3, -0.05], transition: slide }), still('c3-spike-arm', zout(1.1, 1.0), { until: cue(w3, { ru: 'смешное', en: 'funny' }), transition: zoom }), still('s4-tail-count', zin(1.0, 1.06), { transition: slide })],
        overlays: [sticker(T.bus, 960, 170, 96, STAR, [w1, 0.4], { text_color: INK, until: cue(w1, { ru: 'А голова', en: 'And a head' }) }), sticker(T.dog, 960, 170, 84, PATH, cue(w1, { ru: 'голова', en: 'head' }, 0.1), { until: [w2, 0] }),
          sticker(T.warmOrShow, 960, 170, 78, STAR, cue(w2, { ru: 'спорят', en: 'argue' }), { text_color: INK, until: [w3, 0] }), bipR('think', cue(w2, { ru: 'спорят', en: 'argue' }, 0.2), [w3, 0]),
          sticker(T.spike, 960, 170, 90, PATH, cue(w3, { ru: 'длиной', en: 'as long' }), { until: cue(w3, { ru: 'смешное', en: 'funny' }) }), shout(T.tago, 960, 250, 130, cue(w3, { ru: 'тагомайзер', en: 'thagomizer' }), { rotate: -4, until: 'beat' }), bipR('happy', cue(w3, { ru: 'тагомайзер', en: 'thagomizer' }, 0.2))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('s3-predator', zin(1.0, 1.06), { until: [p2, -0.05], transition: slide }), clip('predator', 0, {}, { transition: cut })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, { ru: 'хвост', en: 'the tail' }) }), shout(T.tail, 960, 300, 190, cue(p1, { ru: 'хвост', en: 'the tail' }), { rotate: 5, until: [p2, 0] }), bipL('oops', [p2, 0], cue(p2, { ru: 'Он разворачивается', en: 'He turns' })), bipL('happy', cue(p2, { ru: 'Он разворачивается', en: 'He turns' }))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.6, a2],
        shots: [still('s4-tail-count', zin(1.0, 1.05), { transition: zoom })],
        overlays: [bipL('think', [a1, 0], [a2, -0.1]), bipL('happy', [a2, -0.1]),
          ...SP.map(([x, y], i) => ring(x, y, 70, [a1, 0.4 + i * 0.45, 'end'], 'beat')), ...SP.map(([x, y], i) => sticker(String(i + 1), x, y - 150, 90, STAR, [a1, 0.4 + i * 0.45, 'end'], { text_color: INK, until: 'beat' })),
          shout(T.four, 960, 230, 150, cue(a2, { ru: 'Четыре', en: 'Four' }, 0), { rotate: -3, until: cue(a2, { ru: 'Молодец', en: 'Well' }) }), sticker(T.goodJob, 960, 190, 100, STAR, cue(a2, { ru: 'Молодец', en: 'Well' }), { text_color: INK, until: 'beat' })],
        sfx: [...SP.map((_, i) => ({ name: 'tick', at: [a1, 0.4 + i * 0.45, 'end'] })), ding(cue(a2, { ru: 'Четыре', en: 'Four' }, 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('walk', 0, {}, { until: cue(r1, { ru: 'близко', en: 'close' }), transition: slide }), still('s5-walk', { zoom: [1.06, 1.06], pan: [[0, 0], [90, 0]], ease: 'linear' }, { until: cue(r1, { ru: 'Две секунды', en: 'Two seconds' }), transition: cut }), still('s5-walk', { zoom: [1.06, 1.06], pan: [[90, 0], [-140, 0]], ease: 'linear' }, { until: [r2, -0.05], transition: cut }), clip('walk', 0.5, {}, { transition: slide })],
        overlays: [shake(cue(r1, { ru: 'ш-ш-ш', en: 'hiss' }, 0), 12, 0.35), shout(T.hiss, 620, 300, 150, cue(r1, { ru: 'ш-ш-ш', en: 'hiss' }, 0), { color: STAR, until: cue(r1, { ru: 'Две', en: 'Two' }) }), sticker(T.back2, 1300, 250, 96, PATH, cue(r1, { ru: 'Две', en: 'Two' }), { until: [r2, 0] }), bipL('happy', cue(r1, { ru: 'передумал', en: 'changes' }), [r2, 0]), pictos(['play', 'sound', 'back'], [r2, 0.2])],
        sfx: [boom(cue(r1, { ru: 'ш-ш-ш', en: 'hiss' }, 0), -12)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], { ru: 'раз', en: 'one' }), until: cue(L.mechanism[0], { ru: 'Шестерёнка', en: 'A worm' }) },
        { view: 'gears', label: T.worm, num: '2', numAt: cue(L.mechanism[0], { ru: 'два', en: 'two' }), until: cue(L.mechanism[0], { ru: 'Ноги', en: 'The legs' }) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], { ru: 'три', en: 'three' }), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyes, labelAt: 0.8 } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart),
        B(0.8, 'forever', FLOW, T.bForever, { width: 600, children: [
          B(1.5, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(2.1, 'sound', OUTPUT, T.bSound, { width: 500 }), B(2.7, 'motor-for', MOTOR, `${T.bFor} ${T.bBack}`, { value: `2 ${T.sec}`, width: 520 })] }),
          B(3.6, 'if-distance', DIST, T.bIf, { value: T.far, children: [B(4.2, 'motor-on', MOTOR, T.bMotor, { value: T.on, width: 500 })] })] })],
        picto: { icons: ['play', 'sound', 'back'] }, extra: [sticker(T.newBlock, 1480, 760, 78, STAR, cue(L.program[0], { ru: 'Новый', en: 'A new' }), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}
