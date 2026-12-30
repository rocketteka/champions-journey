/** Screenplays of lessons 5–8 (pteranodon, parasaurolophus, meganeura, triceratops); see screenplays.mjs. */
import { MOTOR, FLOW, DIST, OUTPUT, PATH, STAR, INK, TILT, slide, zoom, cut, iris, zin, zout, sticker, shout, bip, ring, pictos, shake, boom, bipL, bipR, ticks, ding, VIEW, robotBeat, mechanismBeat, programBeat, goBeat, B, COMMON } from './plan-common.mjs'
const w = (ru, en) => ({ ru, en })

export const pteranodon = {
  poster: 7.0, lessonJson: true,
  parts: { motor: ['21980.dat'], gears: ['pteranodon-belt--1.dat', 'pteranodon-belt-1.dat', '4185.dat', '4185a.dat'], legs: ['32524.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'ПТЕРАНОДОН', flying: 'ЛЕТАЮЩИЙ ЯЩЕР', notDino: 'НЕ ДИНОЗАВР', wider: 'КРЫЛЬЯ ШИРЕ МАШИНЫ', noTeeth: 'БЕЗ ЗУБОВ', wingNoTeeth: '«КРЫЛО БЕЗ ЗУБОВ»', crest: 'ГРЕБЕНЬ', fish: 'РЫБА НАД ВОЛНАМИ', wings: 'КРЫЛЬЯ!', trees: 'ВЫШЕ ДЕРЕВЬЕВ', sea: 'НАД МОРЕМ', oneTwo: 'РАЗ-ДВА!', fly: 'ПОЛЕТЕЛИ!', cry: 'КРИК!', faster: 'БЫСТРЕЕ!', yours: 'ТВОЙ ПТЕРАНОДОН', belts: 'ДВА РЕМНЯ', wingsWord: 'КРЫЛЬЯ', speedUp: '50 → 100' },
    en: { ...COMMON.en, name: 'PTERANODON', flying: 'A FLYING REPTILE', notDino: 'NOT A DINOSAUR', wider: 'WINGS WIDER THAN A CAR', noTeeth: 'NO TEETH', wingNoTeeth: '"WING WITHOUT TEETH"', crest: 'A CREST', fish: 'FISH ABOVE THE WAVES', wings: 'WINGS!', trees: 'HIGHER THAN THE TREES', sea: 'OVER THE SEA', oneTwo: 'ONE-TWO!', fly: "LET'S FLY!", cry: 'CRY!', faster: 'FASTER!', yours: 'YOUR PTERANODON', belts: 'TWO BELTS', wingsWord: 'WINGS', speedUp: '50 → 100' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-shadow', { zoom: [1.05, 1.05], pan: [[80, 0], [-80, 0]], ease: 'linear' }, { until: cue(h1, w('самолёт', 'plane')) }), clip('sky', 0, {}, { transition: zoom })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, w('самолёт', 'plane'))), bipL('oops', cue(h1, w('самолёт', 'plane')), cue(h1, w('Нет', 'No'))), shout(T.name, 960, 230, 140, cue(h1, w('Птеранодон', 'A pteranodon')), { rotate: -3, until: [h2, 0.9] }), sticker(T.flying, 960, 190, 96, PATH, [h2, 0.2], { until: cue(h2, w('тоже', 'not a dinosaur')) }), sticker(T.notDino, 960, 190, 96, STAR, cue(h2, w('тоже', 'not a dinosaur')), { text_color: INK, rotate: -4, until: 'beat' }), bipR('happy', [h2, 0.3])] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-car-wingspan', zout(1.12, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-head', zin(1.0, 1.06), { until: cue(w3, w('А ловил', 'And he caught')), transition: zoom }), clip('fish', 0, {}, { transition: slide })],
        overlays: [sticker(T.wider, 960, 170, 90, STAR, [w1, 0.4], { text_color: INK, until: [w2, 0] }), sticker(T.noTeeth, 960, 170, 96, PATH, [w2, 0.4], { until: cue(w2, w('Так и зовут', "That's what")) }), sticker(T.wingNoTeeth, 960, 170, 84, STAR, cue(w2, w('крыло', 'wing')), { text_color: INK, rotate: -3, until: [w3, 0] }),
          sticker(T.crest, 960, 170, 96, PATH, cue(w3, w('гребень', 'crest')), { until: cue(w3, w('А ловил', 'And he caught')) }), sticker(T.fish, 960, 170, 90, STAR, cue(w3, w('рыбу', 'fish')), { text_color: INK, until: 'beat' }), bipR('happy', cue(w3, w('рыбу', 'fish'), 0.4))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('s3-flap-trees', zin(1.0, 1.1), { until: cue(p2, w('Ещё', 'Another')), transition: slide }), clip('flap', 0, {}, { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('крылья', 'wings')) }), shout(T.wings, 960, 300, 190, cue(p1, w('крылья', 'wings')), { rotate: 5, until: [p2, 0.3] }), sticker(T.trees, 960, 170, 96, PATH, cue(p2, w('выше', 'higher')), { until: cue(p2, w('Ещё', 'Another')) }), sticker(T.sea, 960, 170, 96, STAR, cue(p2, w('над морем', 'over the sea')), { text_color: INK, until: 'beat' }), bipR('happy', [p2, 0.2])] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.5, a2],
        shots: [still('s4-flap-front', zin(1.0, 1.06), { transition: zoom })],
        overlays: [bipL('wave', [a1, 0], [a2, -0.1]), sticker(T.oneTwo, 960, 170, 110, STAR, cue(a1, w('Раз-два', 'One-two')), { text_color: INK, rotate: -3, until: [a2, 0] }), bipL('happy', [a2, -0.1]), shout(T.fly, 960, 250, 150, cue(a2, w('Полетели', "Let's fly")), { rotate: 4, until: 'beat' })],
        sfx: [...ticks(a1), ding(cue(a2, w('Полетели', "Let's fly"), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('flap', 0, {}, { until: cue(r1, w('близко', 'close')), transition: slide }), still('s2-fish-waves', zin(1.0, 1.08), { until: cue(r1, w('быстрее', 'faster')), transition: cut }), clip('flap', 0, { speed: 1.6 }, { transition: cut })],
        overlays: [shake(cue(r1, w('кричит', 'cries'), 0), 10, 0.3), shout(T.cry, 620, 300, 150, cue(r1, w('кричит', 'cries'), 0), { color: STAR, until: cue(r1, w('быстрее', 'faster')) }), shout(T.faster, 1200, 330, 150, cue(r1, w('быстрее', 'faster')), { rotate: 6, until: [r2, 0] }), pictos(['play', 'sound', 'fast'], [r2, 0.2])] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Два ремня', 'Two belts')) },
        { view: 'gears', label: T.belts, num: '2', numAt: cue(L.mechanism[0], w('два!', 'two!')), until: cue(L.mechanism[0], w('Крылья', 'The wings')) },
        { view: 'legs', label: T.wingsWord, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyes, labelAt: 0.6 } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.7, 'motor-speed', MOTOR, T.bSpeed, { value: '50' }), B(1.3, 'motor-on', MOTOR, T.bMotor, { value: T.on }),
        B(1.9, 'forever', FLOW, T.bForever, { width: 600, children: [
          B(2.5, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(3.0, 'sound', OUTPUT, T.bSound, { width: 500 }), B(3.5, 'motor-speed', MOTOR, T.bSpeed, { value: '100', width: 500 })] }),
          B(4.2, 'if-distance', DIST, T.bIf, { value: T.far, children: [B(4.8, 'motor-speed', MOTOR, T.bSpeed, { value: '50', width: 500 })] })] })],
        picto: { icons: ['play', 'sound', 'fast'] }, extra: [sticker(T.speedUp, 1480, 760, 96, STAR, cue(L.program[0], w('сто', 'one hundred')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

export const parasaurolophus = {
  poster: 7.5,
  parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'ПАРАЗАУРОЛОФ', trumpetHead: 'ТРУБА НА ГОЛОВЕ', crestLong: 'ДЛИНОЙ ПОЧТИ С ТЕБЯ', tube: 'ТРУБА', tuba: 'КАК ТУБА', twoFour: 'НА ДВУХ И НА ЧЕТЫРЁХ', herd: 'СТАДО', voice: 'ГОЛОС!', herdHeard: 'ВСЁ СТАДО УСЛЫШАЛО', toot: 'ТУ-У-У!', loud: 'ГРОМКО!', edge: 'КРАЙ!', trumpets: 'ТРУБИТ', yours: 'ТВОЙ ПАРАЗАУРОЛОФ', eyesDown: 'ГЛАЗА ВНИЗ', cliff: 'ОБРЫВ!', farDanger: 'ДАЛЕКО = ОПАСНОСТЬ' },
    en: { ...COMMON.en, name: 'PARASAUROLOPHUS', trumpetHead: 'A TRUMPET ON ITS HEAD', crestLong: 'ALMOST AS LONG AS YOU', tube: 'A TUBE', tuba: 'LIKE A TUBA', twoFour: 'ON TWO LEGS AND ON FOUR', herd: 'HERD', voice: 'VOICE!', herdHeard: 'THE WHOLE HERD HEARS', toot: 'TOOOOT!', loud: 'LOUD!', edge: 'EDGE!', trumpets: 'TRUMPET', yours: 'YOUR PARASAUROLOPHUS', eyesDown: 'EYES DOWN', cliff: 'A CLIFF!', farDanger: 'FAR = DANGER' },
  },
  beats(c, T) {
    const { L, cue, still, clip, robot } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-fog-crest', { zoom: [1.0, 1.14], ease: 'linear' }, { until: [h2, -0.05] }), still('s1-reveal-trumpet', zout(1.1, 1.0), { transition: zoom })],
        overlays: [bipL('think', [h1, 0.2], [h2, 0]), shout(T.name, 960, 230, 130, [h2, 0.3], { rotate: -3, until: cue(h2, w('Динозавр', 'The dinosaur')) }), sticker(T.trumpetHead, 960, 190, 90, STAR, cue(h2, w('трубой', 'trumpet')), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', cue(h2, w('Динозавр', 'The dinosaur')))] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-crest-child', zout(1.12, 1.0), { until: cue(w1, w('И он пустой', "And it's")), transition: slide }), still('c2-tube-tuba', zin(1.0, 1.06), { until: [w3, -0.05], transition: zoom }), still('c3-two-poses', zin(1.0, 1.06), { until: cue(w3, w('И жил', 'And lived')), transition: slide }), still('s2-herd', zout(1.1, 1.0), { transition: zoom })],
        overlays: [sticker(T.crestLong, 960, 170, 84, STAR, [w1, 0.4], { text_color: INK, until: cue(w1, w('И он пустой', "And it's")) }), sticker(T.tube, 960, 170, 110, PATH, cue(w1, w('труба', 'trumpet')), { until: [w2, 0] }), bipR('think', cue(w2, w('Учёные', 'Scientists')), cue(w2, w('Звук', 'The sound'))), sticker(T.tuba, 960, 170, 96, STAR, cue(w2, w('тубы', 'tuba')), { text_color: INK, rotate: -3, until: [w3, 0] }), bipR('happy', cue(w2, w('тубы', 'tuba')), [w3, 0]),
          sticker(T.twoFour, 960, 170, 84, PATH, [w3, 0.4], { until: cue(w3, w('И жил', 'And lived')) }), sticker(T.herd, 960, 170, 110, STAR, cue(w3, w('стадом', 'herd')), { text_color: INK, until: 'beat' })] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [clip('trumpet', 0, {}, { until: cue(p2, w('Даже', 'Even')), transition: slide }), still('s3-trumpet-herd', zin(1.0, 1.06), { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('голос', 'the voice')) }), shout(T.voice, 960, 300, 190, cue(p1, w('голос', 'the voice')), { rotate: 5, until: [p2, 0.2] }), sticker(T.herdHeard, 960, 170, 84, STAR, cue(p2, w('стадо', 'herd')), { text_color: INK, until: 'beat' }), bipR('happy', cue(p2, w('Даже', 'Even')))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.6, a2],
        shots: [still('s1-reveal-trumpet', zin(1.0, 1.06), { transition: zoom })],
        overlays: [bipL('wave', [a1, 0], [a2, -0.1]), shout(T.toot, 960, 250, 150, cue(a1, w('Ту-у-у', 'Toooot')), { rotate: -4, until: [a2, 0] }), bipL('happy', [a2, -0.1]), shout(T.loud, 960, 250, 150, cue(a2, w('Громко', 'Loud')), { rotate: 4, until: 'beat' })],
        sfx: [...ticks(a1), ding(cue(a2, w('Громко', 'Loud'), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [robot({ ...VIEW.full, orbit: [-2.7, -2.2], y: 0 }, { until: cue(r1, w('край', 'edge')), transition: iris(960, 540) }), robot({ ...VIEW.sensor }, { until: [r2, -0.05], transition: zoom }), clip('walk', 0, {}, { transition: slide })],
        overlays: [shake(cue(r1, w('край', 'edge'), 0), 14, 0.4), shout(T.edge, 620, 300, 150, cue(r1, w('край', 'edge'), 0), { color: STAR, until: cue(r1, w('стоп', 'stop')) }), shout(T.stop, 1200, 330, 150, cue(r1, w('стоп', 'stop')), { rotate: 6, until: cue(r1, w('трубит', 'trumpet')) }), sticker(T.trumpets, 960, 170, 110, PATH, cue(r1, w('трубит', 'trumpet')), { until: [r2, 0] }), pictos(['play', 'warn', 'stop', 'sound'], [r2, 0.2])],
        sfx: [boom(cue(r1, w('край', 'edge'), 0), -12)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Шестерёнка', 'The worm')) },
        { view: 'gears', label: T.worm, num: '2', numAt: cue(L.mechanism[0], w('два', 'two')), until: cue(L.mechanism[0], w('Ноги', 'The legs')) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyesDown, labelAt: 0.6, robot: { elev: [0.15, 0.1] }, extra: [shout(T.cliff, 960, 300, 150, cue(L.mechanism[1], w('обрыв', 'a cliff')), { color: STAR, until: 'beat' })] } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart),
        B(0.8, 'forever', FLOW, T.bForever, { width: 600, children: [
          B(1.5, 'if-distance', DIST, T.bIf, { value: T.far, children: [B(2.1, 'motor-on', MOTOR, T.bMotor, { value: T.off, width: 500 }), B(2.7, 'sound', OUTPUT, T.bSound, { width: 500 })] }),
          B(3.5, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(4.1, 'motor-on', MOTOR, T.bMotor, { value: T.on, width: 500 })] })] })],
        picto: { icons: ['play', 'warn', 'stop', 'sound'] }, extra: [sticker(T.farDanger, 1480, 760, 78, STAR, cue(L.program[0], w('Хитрость', 'The trick')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

export const meganeura = {
  poster: 7.5, lessonJson: true,
  parts: { motor: ['21980.dat'], gears: ['32198.dat', '32270.dat', '32269.dat', '32198a.dat', '10928.dat'], legs: ['32524.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'], tilt: ['20841.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'МЕГАНЕВРА', giant: 'ГИГАНТСКАЯ СТРЕКОЗА', wider: 'КРЫЛЬЯ ШИРЕ РУКИ', before: 'ДО ДИНОЗАВРОВ', air: 'ВОЗДУХ БЫЛ ДРУГИМ', heli: 'КАК ВЕРТОЛЁТ', flight: 'ПОЛЁТ!', fourWings: 'ЧЕТЫРЕ КРЫЛА', fwd: 'ВПЕРЁД', back: 'НАЗАД', hover: 'ЗАВИСНУТЬ', left: 'ВЛЕВО', right: 'ВПРАВО', inAir: 'ТЫ В ВОЗДУХЕ!', tiltFlap: 'НАКЛОН — МАШУ', levelStop: 'РОВНО — СТОП', bzz: 'Ж-Ж-Ж!', yours: 'ТВОЯ МЕГАНЕВРА', angled: 'ШЕСТЕРЁНКИ УГОЛКОМ', wingsWord: 'КРЫЛЬЯ', hubTilt: 'ХАБ ЧУВСТВУЕТ НАКЛОН', threeIf: 'ТРИ «ЕСЛИ»' },
    en: { ...COMMON.en, name: 'MEGANEURA', giant: 'A GIANT DRAGONFLY', wider: 'WINGS WIDER THAN YOUR ARM', before: 'BEFORE THE DINOSAURS', air: 'THE AIR WAS DIFFERENT', heli: 'LIKE A HELICOPTER', flight: 'FLIGHT!', fourWings: 'FOUR WINGS', fwd: 'FORWARD', back: 'BACKWARD', hover: 'HOVER', left: 'LEFT', right: 'RIGHT', inAir: "YOU'RE AIRBORNE!", tiltFlap: 'TILT — FLAP', levelStop: 'LEVEL — STOP', bzz: 'BZZZ!', yours: 'YOUR MEGANEURA', angled: 'ANGLED GEARS', wingsWord: 'WINGS', hubTilt: 'THE HUB FEELS THE TILT', threeIf: "THREE 'IF'S" },
  },
  beats(c, T) {
    const { L, cue, still, clip, robot } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-shadow-fern', zin(1.0, 1.1), { until: cue(h1, w('Стрекоза', 'A dragonfly')) }), clip('landing', 0, {}, { until: cue(h2, w('Самая', 'The biggest')), transition: zoom }), still('s1-landing', zin(1.0, 1.05), { transition: cut })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, w('чайку', 'seagull'))), bipL('oops', cue(h1, w('чайку', 'seagull')), [h2, 0]), shout(T.name, 960, 230, 150, [h2, 0.3], { rotate: -3, until: cue(h2, w('Самая', 'The biggest')) }), sticker(T.giant, 960, 190, 90, STAR, cue(h2, w('Самая', 'The biggest')), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', [h2, 1.0])] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-crow', zout(1.12, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-time-road', zout(1.15, 1.0), { until: [w3, -0.05], transition: zoom }), clip('hunt', 0, {}, { transition: slide })],
        overlays: [sticker(T.wider, 960, 170, 90, STAR, [w1, 0.3], { text_color: INK, until: [w2, 0] }), sticker(T.before, 960, 170, 96, PATH, [w2, 0.3], { until: cue(w2, w('Учёные', 'Scientists')) }), bipR('think', cue(w2, w('Учёные', 'Scientists')), [w3, 0]), sticker(T.air, 960, 170, 84, STAR, cue(w2, w('воздух', 'the air')), { text_color: INK, until: [w3, 0] }), sticker(T.heli, 960, 170, 96, PATH, cue(w3, w('вертолёт', 'helicopter')), { until: 'beat' }), bipR('happy', cue(w3, w('вертолёт', 'helicopter'), 0.3))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('s3-four-wings', zin(1.0, 1.08), { until: cue(p2, w('Вперёд', 'Forward')), transition: slide }), clip('hover', 0, {}, { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('полёт', 'flight')) }), shout(T.flight, 960, 300, 190, cue(p1, w('полёт', 'flight')), { rotate: 5, until: [p2, 0] }), sticker(T.fourWings, 960, 170, 96, PATH, [p2, 0.2], { until: cue(p2, w('Вперёд', 'Forward')) }),
          sticker(T.fwd, 380, 200, 84, STAR, cue(p2, w('Вперёд', 'Forward')), { text_color: INK, until: cue(p2, w('стрекозы', 'dragonflies')) }), sticker(T.back, 900, 200, 84, PATH, cue(p2, w('назад', 'backward')), { until: cue(p2, w('стрекозы', 'dragonflies')) }), sticker(T.hover, 1480, 200, 84, STAR, cue(p2, w('зависнуть', 'hover')), { text_color: INK, until: cue(p2, w('стрекозы', 'dragonflies')) }), bipR('happy', cue(p2, w('стрекозы', 'dragonflies')))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.5, a2],
        shots: [still('s4-tilt', { zoom: [1.06, 1.06], pan: [[-70, 0], [70, 0]], ease: 'inout' }, { transition: zoom })],
        overlays: [bipL('think', [a1, 0], [a2, -0.1]), sticker(T.left, 560, 200, 96, STAR, cue(a1, w('Влево', 'Left')), { text_color: INK, until: cue(a1, w('вправо', 'right')) }), sticker(T.right, 1360, 200, 96, STAR, cue(a1, w('вправо', 'right')), { text_color: INK, until: [a2, 0] }), bipL('happy', [a2, -0.1]), sticker(T.inAir, 960, 170, 100, PATH, cue(a2, w('воздухе', 'airborne')), { until: 'beat' })],
        sfx: [...ticks(a1), ding(cue(a2, w('Отлично', 'Great'), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [robot({ ...VIEW.full, orbit: [-2.5, -2.3], elev: [0.25, 0.55], y: 0 }, { until: cue(r1, w('Ровно', 'Level')), transition: iris(960, 540) }), robot({ ...VIEW.full, orbit: [-2.3, -2.3], elev: [0.55, 0.55], y: 0 }, { until: cue(r1, w('близко', 'close')), transition: cut }), robot({ ...VIEW.sensor }, { until: [r2, -0.05], transition: zoom }), clip('hover', 0, {}, { transition: slide })],
        overlays: [sticker(T.tiltFlap, 960, 170, 96, STAR, cue(r1, w('Наклонил', 'Tilt')), { text_color: INK, until: cue(r1, w('Ровно', 'Level')) }), sticker(T.levelStop, 960, 170, 96, PATH, cue(r1, w('Ровно', 'Level')), { until: cue(r1, w('близко', 'close')) }), shout(T.bzz, 960, 300, 150, cue(r1, w('жужжит', 'buzzes')), { rotate: -4, until: [r2, 0] }), pictos(['up', 'play', 'pause', 'sound'], [r2, 0.2])] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Шестерёнки', 'Angled')) },
        { view: 'gears', label: T.angled, num: '2', numAt: cue(L.mechanism[0], w('два', 'two')), until: cue(L.mechanism[0], w('Крылья', 'The wings')) },
        { view: 'legs', label: T.wingsWord, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'hub', label: T.hubTilt, color: TILT, labelAt: 0.4, robot: { elev: [0.3, 0.55], orbit: [-2.2, -2.6] }, extra: [sticker(T.eyes, 960, 940, 96, DIST, cue(L.mechanism[1], w('Датчик', 'The sensor')), { until: 'beat' })] } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart),
        B(0.7, 'forever', FLOW, T.bForever, { width: 600, children: [
          B(1.4, 'if-tilt', TILT, T.bIf, { value: T.bTilt, children: [B(1.9, 'motor-on', MOTOR, T.bMotor, { value: T.on, width: 500 })] }),
          B(2.6, 'if-tilt', TILT, T.bIf, { value: T.level, children: [B(3.1, 'motor-on', MOTOR, T.bMotor, { value: T.off, width: 500 })] }),
          B(3.8, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(4.3, 'sound', OUTPUT, T.bSound, { width: 500 })] })] })],
        picto: { icons: ['up', 'play', 'pause', 'sound'] }, extra: [sticker(T.threeIf, 1480, 760, 90, STAR, cue(L.program[0], w('Три', 'Three')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

export const triceratops = {
  poster: 7.5,
  parts: { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], tilt: ['20841.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'ТРИЦЕРАТОПС', armHorn: 'ДЛИННЕЕ РУКИ', elephant: 'ТЯЖЕЛЕЕ СЛОНА', plants: 'ТОЛЬКО РАСТЕНИЯ', noFear: 'НЕ БОЯЛСЯ', shield: 'ЩИТ', horns: 'РОГА!', three: 'ТРИ!', right: 'ТОЧНО!', tailUp: 'ХВОСТ ВВЕРХ', snort: 'ФЫРК!', sec3: '3 СЕК', x3: '×3', yours: 'ТВОЙ ТРИЦЕРАТОПС', tailLever: 'ХВОСТ — РЫЧАГ' },
    en: { ...COMMON.en, name: 'TRICERATOPS', armHorn: 'LONGER THAN YOUR ARM', elephant: 'HEAVIER THAN AN ELEPHANT', plants: 'ONLY PLANTS', noFear: 'NOT AFRAID', shield: 'SHIELD', horns: 'HORNS!', three: 'THREE!', right: 'RIGHT!', tailUp: 'TAIL UP', snort: 'SNORT!', sec3: '3 SEC', x3: '×3', yours: 'YOUR TRICERATOPS', tailLever: 'THE TAIL IS A LEVER' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    const HORNS = [[960, 619, 90], [730, 271, 110], [1152, 280, 110]]
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [clip('burst', 0, {}, { until: [h2, -0.05] }), still('s4-head-count', zin(1.0, 1.05), { transition: zoom })],
        overlays: [shake(0.4, 20, 0.5), bipL('oops', [h1, 0.3], [h2, 0]), shout(T.name, 960, 230, 140, [h2, 0.3], { rotate: -3, until: cue(h2, w('Один', 'One')) }), ring(...HORNS[0], cue(h2, w('Один', 'One'))), ring(...HORNS[1], cue(h2, w('два', 'two'))), ring(...HORNS[2], cue(h2, w('два', 'two'))), bipR('happy', cue(h2, w('два', 'two'), 0.5))],
        sfx: [boom(0.4)] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-horn-arm', zout(1.12, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-scale-elephant', zin(1.0, 1.06), { until: cue(w2, w('А ел', 'And ate')), transition: zoom }), still('s1-reveal', zin(1.0, 1.06), { until: [w3, -0.05], transition: slide }), still('s2-trex-shield', zin(1.0, 1.08), { transition: zoom })],
        overlays: [sticker(T.armHorn, 960, 170, 96, STAR, [w1, 0.3], { text_color: INK, until: [w2, 0] }), sticker(T.elephant, 960, 170, 84, PATH, [w2, 0.3], { until: cue(w2, w('А ел', 'And ate')) }), sticker(T.plants, 960, 170, 96, STAR, cue(w2, w('растения', 'plants')), { text_color: INK, until: [w3, 0] }),
          bipR('oops', [w3, 0.2], cue(w3, w('не боялся', "wasn't afraid"))), bipR('happy', cue(w3, w('не боялся', "wasn't afraid"))), sticker(T.noFear, 960, 170, 96, PATH, cue(w3, w('не боялся', "wasn't afraid")), { until: cue(w3, w('Воротник', 'The frill')) }), shout(T.shield, 960, 250, 150, cue(w3, w('щит', 'shield')), { rotate: -4, until: 'beat' })] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [clip('charge', 0, {}, { until: cue(p2, w('Никто', 'Nobody')), transition: slide }), still('s3-charge', zin(1.0, 1.06), { transition: cut })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('рога', 'horns')) }), shout(T.horns, 960, 300, 190, cue(p1, w('рога', 'horns')), { rotate: 5, until: [p2, 0] }), shake(cue(p2, w('вперёд', 'charge'), 0), 14, 0.4), bipR('happy', cue(p2, w('Никто', 'Nobody')))],
        sfx: [boom(cue(p2, w('вперёд', 'charge'), 0), -10)] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.5, a2],
        shots: [still('s4-head-count', zin(1.0, 1.05), { transition: zoom })],
        overlays: [bipL('think', [a1, 0], [a2, -0.1]), ...HORNS.map(([x, y, r], i) => ring(x, y, r, cue(a2, w('Три', 'Three'), i * 0.22), 'beat')), ...HORNS.map(([x, y], i) => sticker(String(i + 1), x, y - (i === 0 ? 150 : 170), 90, STAR, cue(a2, w('Три', 'Three'), i * 0.22), { text_color: INK, until: 'beat' })), bipL('happy', [a2, -0.1]), sticker(T.right, 960, 940, 100, STAR, cue(a2, w('Точно', 'Right')), { text_color: INK, rotate: -3, until: 'beat' })],
        sfx: [...ticks(a1), ...[0, 0.22, 0.44].map((o) => ding(cue(a2, w('Три', 'Three'), o), -12))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('sleep', 0, {}, { until: cue(r1, w('фырк', 'snort')), transition: slide }), still('s5-sleep', zin(1.0, 1.06), { until: cue(r1, w('три секунды', 'three seconds')), transition: cut }), clip('charge', 0, {}, { until: [r2, -0.05], transition: cut }), clip('charge', 1.0, {}, { transition: cut })],
        overlays: [sticker(T.tailUp, 960, 170, 110, PATH, cue(r1, w('подняли', 'lift')), { until: cue(r1, w('фырк', 'snort')) }), shake(cue(r1, w('фырк', 'snort'), 0), 12, 0.35), shout(T.snort, 960, 300, 150, cue(r1, w('фырк', 'snort'), 0), { color: STAR, until: cue(r1, w('три секунды', 'three seconds')) }), sticker(T.sec3, 960, 170, 110, STAR, cue(r1, w('три секунды', 'three seconds')), { text_color: INK, until: cue(r1, w('И так', 'And so')) }), sticker(T.x3, 960, 170, 130, PATH, cue(r1, w('три раза', 'three times')), { until: [r2, 0] }), pictos(['zzz', 'up', 'sound', 'play'], [r2, 0.2], { times: 3 })],
        sfx: [boom(cue(r1, w('фырк', 'snort'), 0), -12)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Шестерёнка', 'The worm')) },
        { view: 'gears', label: T.worm, num: '2', numAt: cue(L.mechanism[0], w('два', 'two')), until: cue(L.mechanism[0], w('Ноги', 'The legs')) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'tilt', label: T.tailLever, color: TILT, labelAt: 0.5, robot: { elev: [0.3, 0.5] } } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.8, 'wait-tilt', TILT, T.bWaitTilt),
        B(1.6, 'repeat', FLOW, T.bRepeat, { value: '3', width: 600, children: [B(2.3, 'sound', OUTPUT, T.bSound, { width: 500 }), B(3.0, 'motor-for', MOTOR, T.bFor, { value: `3 ${T.sec}`, width: 500 })] })],
        picto: { icons: ['zzz', 'up', 'sound', 'play'], more: { times: 3 } }, extra: [sticker(T.newBlock, 1480, 760, 78, STAR, cue(L.program[0], w('Новый', 'A new')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}
