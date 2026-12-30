/** Screenplays of lessons 9–12 (meiolania, t-rex, dino-x, finale); see screenplays.mjs. */
import { MOTOR, FLOW, DIST, OUTPUT, PATH, STAR, INK, TILT, slide, zoom, cut, iris, zin, zout, sticker, shout, bip, ring, pictos, shake, boom, bipL, bipR, ticks, ding, VIEW, robotBeat, mechanismBeat, programBeat, goBeat, B, COMMON } from './plan-common.mjs'
const w = (ru, en) => ({ ru, en })
const DINOX_PARTS = { motor: ['21980.dat'], gears: ['4716.dat', '3648b.dat', '6588.dat'], legs: ['3743.dat'], hub: ['19071c01.dat'] }

export const meiolania = {
  poster: 7.5,
  parts: { motor: ['21980.dat'], gears: ['10928.dat', '3648b.dat', '85544-meiolania.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'МЕЙОЛАНИЯ', sofa: 'ДЛИНОЙ С ДИВАН', horns: 'РОГА', club: 'БУЛАВА', shield: 'ЩИТ', after: 'ПОСЛЕ ДИНОЗАВРОВ', noHurry: 'НЕ СПЕШИЛА', freeze: 'ЗАМЕРЕТЬ!', stone: 'КАМЕНЬ', tryFind: 'ПОПРОБУЙ НАЙДИ!', unfreeze: 'ОТОМРИ!', didIt: 'ПОЛУЧИЛОСЬ!', frozen: 'ЗАМЕРЛА', gone: 'УШЛА', yours: 'ТВОЯ МЕЙОЛАНИЯ', noIf: 'БЕЗ «ЕСЛИ»' },
    en: { ...COMMON.en, name: 'MEIOLANIA', sofa: 'AS LONG AS A SOFA', horns: 'HORNS', club: 'A CLUB', shield: 'SHIELD', after: 'AFTER THE DINOSAURS', noHurry: 'NEVER IN A HURRY', freeze: 'FREEZE!', stone: 'A STONE', tryFind: 'TRY AND FIND HER!', unfreeze: 'UNFREEZE!', didIt: 'YOU DID IT!', frozen: 'FROZEN', gone: 'GONE', yours: 'YOUR MEIOLANIA', noIf: "NO 'IF'" },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    const count = { ru: ['Раз', 'два', 'три'], en: ['One', 'two', 'three'] }[c.lang]
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-boulder', zin(1.0, 1.12), { until: cue(h1, w('моргнул', 'blinked')) }), clip('blink', 0, {}, { until: cue(h2, w('Черепаха', 'A turtle')), transition: cut }), still('c1-sofa', zout(1.12, 1.0), { transition: slide })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, w('моргнул', 'blinked'))), bipL('oops', cue(h1, w('моргнул', 'blinked')), [h2, 0]), shout(T.name, 960, 230, 140, [h2, 0.3], { rotate: -3, until: cue(h2, w('Черепаха', 'A turtle')) }), sticker(T.sofa, 960, 170, 96, STAR, cue(h2, w('диван', 'sofa')), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', cue(h2, w('Черепаха', 'A turtle')))],
        sfx: [ding(cue(h1, w('моргнул', 'blinked'), 0))] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('s2-club-tail', zin(1.0, 1.08), { until: cue(w1, w('А панцирь', 'And a shell')), transition: slide }), still('c2-shield', zin(1.0, 1.06), { until: [w2, -0.05], transition: zoom }), still('c3-time-road', zout(1.15, 1.0), { until: [w3, -0.05], transition: slide }), still('s5-crawl', zin(1.0, 1.06), { transition: zoom })],
        overlays: [sticker(T.horns, 960, 170, 110, STAR, cue(w1, w('рога', 'Horns')), { text_color: INK, until: cue(w1, w('На хвосте', 'A club')) }), sticker(T.club, 960, 170, 110, PATH, cue(w1, w('булава', 'club')), { until: cue(w1, w('А панцирь', 'And a shell')) }), shout(T.shield, 960, 250, 150, cue(w1, w('щит', 'shield')), { rotate: -4, until: [w2, 0] }),
          sticker(T.after, 960, 170, 96, STAR, [w2, 0.3], { text_color: INK, until: [w3, 0] }), sticker(T.noHurry, 960, 170, 96, PATH, cue(w3, w('не спешила', 'never in a hurry')), { until: 'beat' }), bipR('happy', [w3, 0.2])] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('s3-freeze', zin(1.0, 1.06), { until: cue(p2, w('Она превращается', 'She turns')), transition: slide }), clip('freeze', 0, {}, { transition: cut })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('замереть', 'freezing')) }), shout(T.freeze, 960, 300, 170, cue(p1, w('замереть', 'freezing')), { rotate: 5, until: [p2, 0] }), bipL('oops', cue(p2, w('Опасность', 'Danger')), cue(p2, w('Она превращается', 'She turns'))), sticker(T.stone, 960, 170, 110, PATH, cue(p2, w('камень', 'stone')), { until: cue(p2, w('Попробуй', 'Try')) }), sticker(T.tryFind, 960, 170, 96, STAR, cue(p2, w('Попробуй', 'Try')), { text_color: INK, rotate: -3, until: 'beat' }), bipL('happy', cue(p2, w('Попробуй', 'Try')))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.2, a2],
        shots: [still('s1-boulder', zin(1.0, 1.04), { transition: zoom })],
        overlays: [bipL('oops', [a1, 0], cue(a1, w('отомри', 'unfreeze'))), shout(T.unfreeze, 960, 250, 150, cue(a1, w('отомри', 'unfreeze')), { rotate: 4, until: [a2, 0] }), bipL('happy', cue(a1, w('отомри', 'unfreeze'))), sticker(T.didIt, 960, 170, 100, STAR, cue(a2, w('Получилось', 'You did it')), { text_color: INK, until: 'beat' })],
        sfx: [...count.map((x) => ({ name: 'tick', at: cue(a1, x, 0) })), ding(cue(a1, w('отомри', 'unfreeze'), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('crawl', 0, {}, { until: cue(r1, w('близко', 'close')), transition: slide }), still('s3-freeze', zin(1.0, 1.05), { until: cue(r1, w('ушла', 'gone')), transition: cut }), clip('crawl', 1.0, {}, { transition: cut })],
        overlays: [sticker(T.frozen, 960, 170, 110, PATH, cue(r1, w('замерла', 'frozen')), { until: cue(r1, w('ушла', 'gone')) }), sticker(T.gone, 960, 170, 110, STAR, cue(r1, w('ушла', 'gone')), { text_color: INK, until: [r2, 0] }), pictos(['play', 'stop', 'play'], [r2, 0.2])] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Две шестерёнки', 'Two gears')) },
        { view: 'gears', label: T.gears, num: '2', numAt: cue(L.mechanism[0], w('два!', 'two!')), until: cue(L.mechanism[0], w('Ноги', 'The legs')) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyes, labelAt: 0.6, robot: { elev: [0.15, 0.12] } } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.8, 'motor-on', MOTOR, T.bMotor, { value: T.on }), B(1.6, 'wait-distance', DIST, T.bWaitNear), B(2.4, 'motor-on', MOTOR, T.bMotor, { value: T.off }), B(3.2, 'wait-distance', DIST, T.bWaitFar), B(4.0, 'motor-on', MOTOR, T.bMotor, { value: T.on })],
        picto: { icons: ['play', 'stop', 'play'] }, extra: [sticker(T.noIf, 1480, 760, 90, STAR, cue(L.program[0], w('без', 'no')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

const trex = {
  poster: 8.5,
  parts: { motor: ['21980.dat'], gears: ['t-rex-belt.dat', '32270.dat', '32269.dat', '32198.dat', '32198a.dat', '4185.dat', '4185a.dat'], legs: ['3743.dat'], sensor: ['20844.dat'], hub: ['19071c01.dat'] },
  T: {
    ru: { ...COMMON.ru, name: 'Т-РЕКС', roar: 'Р-Р-РЫК!', famous: 'САМЫЙ ЗНАМЕНИТЫЙ', banana: 'ЗУБ С БАНАН', bite: 'УКУС', arms: 'МАЛЕНЬКИЕ РУЧКИ', nose: 'НЮХ', bus: 'ДЛИНОЙ С АВТОБУС', bike: 'КАК НА ВЕЛОСИПЕДЕ', biteShout: 'УКУС!', andNose: 'И НЮХ', far: 'ЧУЕТ ИЗДАЛЕКА', whoa: 'ОГО!', s40: '40', s100: '100', yours: 'ТВОЙ ТИРАННОЗАВР', beltGears: 'РЕМЕНЬ И ШЕСТЕРЁНКИ', eyesGrass: 'ГЛАЗА НАД ТРАВОЙ', speedUp: '40 → 100' },
    en: { ...COMMON.en, name: 'T. REX', roar: 'ROAR!', famous: 'THE MOST FAMOUS', banana: 'A TOOTH LIKE A BANANA', bite: 'BITE', arms: 'TINY ARMS', nose: 'NOSE', bus: 'AS LONG AS A BUS', bike: 'LIKE YOU ON A BIKE', biteShout: 'BITE!', andNose: 'AND THE NOSE', far: 'SMELLS FROM FAR AWAY', whoa: 'WHOA!', s40: '40', s100: '100', yours: 'YOUR TYRANNOSAURUS', beltGears: 'BELT AND GEARS', eyesGrass: 'EYES OVER THE GRASS', speedUp: '40 → 100' },
  },
  beats(c, T) {
    const { L, cue, still, clip } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [still('s1-puddle', zin(1.0, 1.12), { until: cue(h1, w('РЫК', 'ROAR')) }), clip('roar', 0, {}, { transition: { kind: 'flash', dur: 0.3 } })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, w('РЫК', 'ROAR'))), shake(cue(h1, w('Шаг', 'A step'), 0), 10, 0.35), shake(cue(h1, w('Ещё', 'Another'), 0), 12, 0.35), shake(cue(h1, w('РЫК', 'ROAR'), 0), 22, 0.6), shout(T.roar, 960, 250, 170, cue(h1, w('РЫК', 'ROAR'), 0), { rotate: -4, until: [h2, 0.2] }), bipL('oops', cue(h1, w('РЫК', 'ROAR')), [h2, 0.6]),
          shout(T.name, 960, 230, 150, [h2, 0.3], { rotate: -3, until: cue(h2, w('Самый', 'The most')) }), sticker(T.famous, 960, 190, 96, STAR, cue(h2, w('Самый', 'The most')), { text_color: INK, rotate: -3, until: 'beat' }), bipR('happy', cue(h2, w('Самый', 'The most')))],
        sfx: [boom(cue(h1, w('Шаг', 'A step'), 0), -14), boom(cue(h1, w('Ещё', 'Another'), 0), -12), boom(cue(h1, w('РЫК', 'ROAR'), 0), -6)] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-tooth-banana', zout(1.12, 1.0), { until: [w2, -0.05], transition: slide }), still('s3-jaws', zin(1.0, 1.06), { until: cue(w2, w('А ручки', 'Tiny arms')), transition: zoom }), still('s2-arms-nose', zin(1.0, 1.08), { until: [w3, -0.05], transition: slide }), still('c2-bus', zout(1.1, 1.0), { until: cue(w3, w('Бегал', "He didn't")), transition: zoom }), still('c3-bike', zin(1.0, 1.06), { transition: slide })],
        overlays: [sticker(T.banana, 960, 170, 90, STAR, [w1, 0.3], { text_color: INK, until: [w2, 0] }), sticker(T.bite, 960, 170, 110, PATH, [w2, 0.3], { until: cue(w2, w('А ручки', 'Tiny arms')) }), sticker(T.arms, 960, 170, 96, STAR, cue(w2, w('ручки', 'Tiny arms')), { text_color: INK, until: cue(w2, w('Зато', 'but')) }), sticker(T.nose, 960, 170, 110, PATH, cue(w2, w('нюх', 'nose')), { until: [w3, 0] }),
          sticker(T.bus, 960, 170, 96, STAR, [w3, 0.3], { text_color: INK, until: cue(w3, w('Бегал', "He didn't")) }), sticker(T.bike, 960, 170, 90, PATH, cue(w3, w('велосипеде', 'bike')), { until: 'beat' }), bipR('happy', cue(w3, w('велосипеде', 'bike'), 0.3))] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('s3-jaws', zin(1.0, 1.1), { until: [p2, -0.05], transition: slide }), still('s2-arms-nose', zin(1.0, 1.08), { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('укус', 'the bite')) }), shout(T.biteShout, 960, 300, 190, cue(p1, w('укус', 'the bite')), { rotate: 5, until: [p2, 0] }), sticker(T.andNose, 960, 170, 110, PATH, [p2, 0.2], { until: cue(p2, w('Он чувствовал', 'He could')) }), bipR('think', [p2, 0.2], cue(p2, w('издалека', 'far away'))), sticker(T.far, 960, 170, 96, STAR, cue(p2, w('издалека', 'far away')), { text_color: INK, until: 'beat' }), bipR('happy', cue(p2, w('издалека', 'far away')))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.6, a2],
        shots: [still('s1-roar', zin(1.0, 1.06), { transition: zoom })],
        overlays: [bipL('oops', [a1, 0], cue(a2, w('Даже', 'Even'))), shake([a1, 0.4, 'end'], 8, 1.2), shake(cue(a2, w('Ого', 'Whoa'), 0), 12, 0.5), sticker(T.whoa, 960, 170, 110, STAR, cue(a2, w('Ого', 'Whoa')), { text_color: INK, rotate: -3, until: 'beat' }), bipL('happy', cue(a2, w('Даже', 'Even')))],
        sfx: [...ticks(a1)] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [clip('creep', 0, {}, { until: cue(r1, w('близко', 'close')), transition: slide }), still('s1-roar', zin(1.0, 1.08), { until: cue(r1, w('полный', 'full')), transition: cut }), clip('creep', 0, { speed: 2.2 }, { transition: cut })],
        overlays: [sticker(T.s40, 300, 170, 120, PATH, [r1, 0.3], { until: cue(r1, w('близко', 'close')) }), shake(cue(r1, w('рык', 'roar'), 0), 16, 0.4), shout(T.roar, 960, 250, 160, cue(r1, w('рык', 'roar'), 0), { rotate: -4, until: cue(r1, w('полный', 'full')) }), sticker(T.s100, 300, 170, 120, STAR, cue(r1, w('полный', 'full')), { text_color: INK, until: [r2, 0] }), pictos(['play', 'sound', 'fast'], [r2, 0.2])],
        sfx: [boom(cue(r1, w('рык', 'roar'), 0), -8)] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Ремень', 'A belt')) },
        { view: 'gears', label: T.beltGears, num: '2', numAt: cue(L.mechanism[0], w('два', 'two')), until: cue(L.mechanism[0], w('Ноги', 'The legs')) },
        { view: 'legs', label: T.legs, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'sensor', label: T.eyesGrass, labelAt: 0.6, robot: { elev: [0.55, 0.5] } } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart), B(0.7, 'motor-speed', MOTOR, T.bSpeed, { value: '40' }), B(1.3, 'motor-on', MOTOR, T.bMotor, { value: T.on }),
        B(2.0, 'forever', FLOW, T.bForever, { width: 600, children: [B(2.7, 'if-distance', DIST, T.bIf, { value: T.near, children: [B(3.3, 'sound', OUTPUT, T.bSound, { width: 500 }), B(3.9, 'motor-speed', MOTOR, T.bSpeed, { value: '100', width: 500 })] })] })],
        picto: { icons: ['play', 'sound', 'fast'] }, extra: [sticker(T.speedUp, 1480, 760, 96, STAR, cue(L.program[0], w('сто', 'one hundred')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T),
    ]
  },
}

const dinox = {
  poster: 6.0,
  parts: DINOX_PARTS,
  T: {
    ru: { ...COMMON.ru, name: 'ДИНО-X', q: '?', riddle: 'ЗАГАДКА', youInvent: 'ПРИДУМАЕШЬ ТЫ', newEveryYear: 'КАЖДЫЙ ГОД — НОВЫЕ!', horns: 'РОГА', crest: 'ГРЕБЕНЬ', sail: 'ПАРУС', neck: 'ШЕЯ', notFound: 'ЕЩЁ НЕ НАШЛИ', imagination: 'ВООБРАЖЕНИЕ!', yoursShout: 'ТВОЁ!', printHead: 'НАПЕЧАТАЕШЬ САМ', nameYourself: 'ИМЯ — САМ', hornsQ: 'РОГА?', crestQ: 'ГРЕБЕНЬ?', sailQ: 'ПАРУС?', greatHead: 'ОТЛИЧНАЯ ГОЛОВА!', twoFwd: 'ДВА ШАГА ВПЕРЁД', sound: 'ЗВУК!', stepBack: 'ШАГ НАЗАД', x3: '×3', smile: 'УЛЫБКА', yours: 'ТВОЙ ДИНО-X', legs4: 'ЧЕТЫРЕ НОГИ', headHub: 'ГОЛОВА — ХАБ', youDecide: 'ТЫ РЕШАЕШЬ!', build: 'Собираем и придумываем!' },
    en: { ...COMMON.en, name: 'DINO-X', q: '?', riddle: 'A MYSTERY', youInvent: 'YOU INVENT HIM', newEveryYear: 'NEW ONES EVERY YEAR!', horns: 'HORNS', crest: 'CREST', sail: 'SAIL', neck: 'NECK', notFound: 'NOT FOUND YET', imagination: 'IMAGINATION!', yoursShout: 'YOURS!', printHead: 'PRINT IT YOURSELF', nameYourself: 'NAME IT YOURSELF', hornsQ: 'HORNS?', crestQ: 'CREST?', sailQ: 'SAIL?', greatHead: 'GREAT HEAD!', twoFwd: 'TWO STEPS FORWARD', sound: 'SOUND!', stepBack: 'A STEP BACK', x3: '×3', smile: 'SMILE', yours: 'YOUR DINO-X', legs4: 'FOUR LEGS', headHub: 'THE HEAD IS THE HUB', youDecide: 'YOU DECIDE!', build: "Let's build and invent!" },
  },
  beats(c, T) {
    const { L, cue, still, robot } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [robot({ ...VIEW.full, orbit: [-2.8, -2.2], y: 0 }, { until: [h2, -0.05] }), robot({ ...VIEW.full, orbit: [-2.2, -2.45], dist: [1.1, 1.0], y: 0 }, { transition: zoom })],
        overlays: [bipL('think', [h1, 0.2], cue(h1, w('нет головы', 'no head'))), bipL('oops', cue(h1, w('нет головы', 'no head')), [h2, 0]), shout(T.q, 1100, 300, 220, cue(h1, w('нет головы', 'no head')), { rotate: 8, until: [h2, 0.3] }), shout(T.name, 960, 230, 150, [h2, 0.3], { rotate: -3, until: cue(h2, w('Загадка', 'A mystery')) }), sticker(T.riddle, 960, 190, 100, STAR, cue(h2, w('Загадка', 'A mystery')), { text_color: INK, rotate: -3, until: cue(h2, w('Потому', 'Because')) }), shout(T.youInvent, 960, 250, 130, cue(h2, w('придумаешь', 'you will invent')), { rotate: 3, until: 'beat' }), bipR('happy', cue(h2, w('Потому', 'Because')))] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-thousand', zout(1.15, 1.0), { until: [w2, -0.05], transition: slide }), still('c2-parade', zin(1.0, 1.06), { until: [w3, -0.05], transition: zoom }), still('c3-empty-silhouette', zin(1.0, 1.06), { transition: slide })],
        overlays: [{ kind: 'counter', from: 1, to: 1000, x: 960, y: 200, size: 180, count_dur: 2.0, suffix: '+', at: cue(w1, w('больше', 'more than')), until: cue(w1, w('И каждый', 'And new')) }, sticker(T.newEveryYear, 960, 170, 84, STAR, cue(w1, w('каждый', 'new ones')), { text_color: INK, until: [w2, 0] }),
          sticker(T.horns, 190, 220, 76, STAR, cue(w2, w('рогами', 'horns')), { text_color: INK, rotate: -4, until: [w3, 0] }), sticker(T.crest, 590, 220, 76, PATH, cue(w2, w('гребнем', 'crest')), { rotate: 3, until: [w3, 0] }), sticker(T.sail, 1000, 220, 76, STAR, cue(w2, w('парусом', 'sail')), { text_color: INK, rotate: -3, until: [w3, 0] }), sticker(T.neck, 1440, 220, 76, PATH, cue(w2, w('шеей', 'long neck')), { rotate: 4, until: [w3, 0] }),
          shout(T.q, 1330, 430, 260, cue(w3, w('твой', 'your')), { rotate: 6, until: 'beat' }), sticker(T.notFound, 960, 170, 96, STAR, cue(w3, w('не нашли', "haven't found")), { text_color: INK, until: 'beat' }), bipL('think', [w3, 0.2])] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [still('c4-printer-heads', zout(1.12, 1.0), { until: [p2, -0.05], transition: slide }), still('c4-printer-heads', { zoom: [1.0, 1.25], focus: [1000, 1100], place: [960, 640], ease: 'linear' }, { transition: cut })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('воображение', 'imagination')) }), shout(T.imagination, 960, 300, 150, cue(p1, w('воображение', 'imagination')), { rotate: 4, until: cue(p1, w('Твоё', 'Yours')) }), shout(T.yoursShout, 960, 300, 190, cue(p1, w('Твоё', 'Yours')), { rotate: -5, until: [p2, 0] }), sticker(T.printHead, 960, 170, 96, PATH, cue(p2, w('напечатаешь', 'print')), { until: cue(p2, w('И имя', 'And invent')) }), sticker(T.nameYourself, 960, 170, 96, STAR, cue(p2, w('имя', 'name')), { text_color: INK, until: 'beat' }), bipR('happy', [p2, 0.2])] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.6, a2],
        shots: [still('c4-printer-heads', { zoom: [1.3, 1.35], focus: [2100, 1150], place: [960, 640], ease: 'linear' }, { transition: zoom })],
        overlays: [bipL('think', [a1, 0], [a2, -0.1]), sticker(T.hornsQ, 330, 200, 84, STAR, [a1, 0.3, 'end'], { text_color: INK, rotate: -4, until: [a2, 0] }), sticker(T.crestQ, 900, 200, 84, PATH, [a1, 0.75, 'end'], { rotate: 3, until: [a2, 0] }), sticker(T.sailQ, 1480, 200, 84, STAR, [a1, 1.2, 'end'], { text_color: INK, rotate: -3, until: [a2, 0] }), bipL('happy', [a2, -0.1]), sticker(T.greatHead, 960, 170, 100, STAR, cue(a2, w('Отличная', 'Great')), { text_color: INK, until: 'beat' })],
        sfx: [...ticks(a1), ding(cue(a2, w('Отличная', 'Great'), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [robot({ ...VIEW.full, orbit: [-2.6, -2.1], y: 0 }, { until: cue(r1, w('звук', 'a sound')), transition: iris(960, 540) }), robot({ ...VIEW.full, orbit: [-2.1, -2.1], y: 0 }, { until: cue(r1, w('шаг назад', 'a step back')), transition: cut }), robot({ ...VIEW.full, orbit: [-2.1, -2.3], y: 0 }, { until: cue(r1, w('улыбка', 'a smile')), transition: cut }), robot({ ...VIEW.hub }, { transition: zoom })],
        overlays: [sticker(T.twoFwd, 960, 170, 96, PATH, cue(r1, w('два шага', 'two steps')), { until: cue(r1, w('звук', 'a sound')) }), shout(T.sound, 960, 300, 150, cue(r1, w('звук', 'a sound')), { rotate: -4, until: cue(r1, w('шаг назад', 'a step back')) }), sticker(T.stepBack, 960, 170, 96, STAR, cue(r1, w('шаг назад', 'a step back')), { text_color: INK, until: cue(r1, w('И так', 'Three times')) }), sticker(T.x3, 960, 170, 130, PATH, cue(r1, w('три раза', 'Three times')), { until: cue(r1, w('улыбка', 'a smile')) }), pictos(['smile'], cue(r1, w('улыбка', 'a smile')), { x: 960, y: 420, scale: 1.4, until: [r2, 0], active: false }), sticker(T.smile, 960, 170, 110, STAR, cue(r1, w('улыбка', 'a smile')), { text_color: INK, until: [r2, 0] }), pictos(['fast', 'sound', 'back'], [r2, 0.2], { times: 3 })] },
      robotBeat(c, T),
      mechanismBeat(c, T, { stages: [
        { view: 'motor', label: T.motor, num: '1', numAt: cue(L.mechanism[0], w('раз', 'one')), until: cue(L.mechanism[0], w('Шестерёнка', 'The worm')) },
        { view: 'gears', label: T.worm, num: '2', numAt: cue(L.mechanism[0], w('два', 'two')), until: cue(L.mechanism[0], w('Четыре', 'Four')) },
        { view: 'legs', label: T.legs4, num: '3', numAt: cue(L.mechanism[0], w('три', 'three')), until: [L.mechanism[1], -0.05] }],
        second: { view: 'hub', label: T.headHub, color: PATH, labelAt: 0.5, extra: [shout(T.q, 960, 380, 200, cue(L.mechanism[1], w('Пока что', 'For now')), { rotate: 6, until: 'beat' })] } }),
      programBeat(c, T, { program: [
        B(0.1, 'start', FLOW, T.bStart),
        B(0.8, 'repeat', FLOW, T.bRepeat, { value: '3', width: 600, children: [B(1.5, 'motor-for', MOTOR, T.bFor, { value: `2 ${T.sec}`, width: 500 }), B(2.1, 'sound', OUTPUT, T.bSound, { width: 500 }), B(2.7, 'motor-for', MOTOR, `${T.bFor} ${T.bBack}`, { value: `1 ${T.sec}`, width: 520 })] }),
        B(3.6, 'led', OUTPUT, T.bScreen, { value: T.smile })],
        picto: { icons: ['fast', 'sound', 'back'], more: { times: 3 } }, extra: [sticker(T.youDecide, 1480, 760, 90, STAR, cue(L.program[0], w('Ты сам', 'You decide')), { text_color: INK, rotate: -4, until: 'beat' })] }),
      goBeat(c, T, { button: T.build }),
    ]
  },
}

export const finale = {
  poster: 3.0, model: 'dino-x',
  parts: DINOX_PARTS,
  T: {
    ru: { ...COMMON.ru, summit: 'ВЕРШИНА!', sail: 'ПАРУС', neck: 'ШЕЯ', flippers: 'ЛАСТЫ', tail: 'ХВОСТ', wings: 'КРЫЛЬЯ', trumpet: 'ТРУБА', flight: 'ПОЛЁТ', horns: 'РОГА', shield: 'ЩИТ', bite: 'УКУС', riddle: 'ЗАГАДКА', yoursShout: 'ТВОЯ!', robots: 'РОБОТОВ', engineer: 'ТЫ — РОБОТОТЕХНИК!', greatChoice: 'ОТЛИЧНЫЙ ВЫБОР!', programs: 'ЭТО ПРОГРАММЫ', yourDino: 'ТВОЙ ДИНОЗАВР', thousand: 'БОЛЬШЕ 1000 ВИДОВ', hornsQ: 'РОГА?', wingsQ: 'КРЫЛЬЯ?', sailNeckQ: 'ПАРУС + ШЕЯ?', draw: 'НАРИСУЙ', superpowerWord: 'СУПЕРСИЛА', printHead: 'НАПЕЧАТАЙ ГОЛОВУ', sensor: 'ДАТЧИК', yourProgram: 'ТВОЯ ПРОГРАММА', invented: 'ПРИДУМАЛ', built: 'СОБРАЛ', programmed: 'ЗАПРОГРАММИРОВАЛ', yourSuperpower: 'ТВОЯ СУПЕРСИЛА', invent: 'Придумываем!' },
    en: { ...COMMON.en, summit: 'THE SUMMIT!', sail: 'SAIL', neck: 'NECK', flippers: 'FLIPPERS', tail: 'TAIL', wings: 'WINGS', trumpet: 'TRUMPET', flight: 'FLIGHT', horns: 'HORNS', shield: 'SHIELD', bite: 'BITE', riddle: 'MYSTERY', yoursShout: 'YOURS!', robots: 'ROBOTS', engineer: "YOU'RE AN ENGINEER!", greatChoice: 'GREAT CHOICE!', programs: 'THOSE ARE PROGRAMS', yourDino: 'YOUR DINOSAUR', thousand: 'MORE THAN 1000 KINDS', hornsQ: 'HORNS?', wingsQ: 'WINGS?', sailNeckQ: 'SAIL + NECK?', draw: 'DRAW', superpowerWord: 'SUPERPOWER', printHead: 'PRINT THE HEAD', sensor: 'SENSOR', yourProgram: 'YOUR PROGRAM', invented: 'INVENT', built: 'BUILD', programmed: 'PROGRAM', yourSuperpower: 'YOUR SUPERPOWER', invent: "Let's invent!" },
  },
  beats(c, T) {
    const { L, cue, still, stillOf, clip, robot } = c
    const [h1, h2] = L.hook, [w1, w2, w3] = L.who, [p1, p2] = L.power, [a1, a2] = L.ask, [r1, r2] = L.rhythm, [b1, b2] = L.robot, [m1, m2] = L.mechanism, [g1, g2] = L.program
    const PARADE = [['dimetrodon', 'e2-friendly'], ['sauropod', 's4-stand-side'], ['plesiosaurus', 's3-glide'], ['stegosaurus', 's1-reveal'], ['pteranodon', 's1-sky'], ['parasaurolophus', 's1-reveal-trumpet'], ['meganeura', 's1-landing'], ['triceratops', 's1-reveal'], ['meiolania', 's1-blink'], ['t-rex', 's2-arms-nose']]
    const ROW = { meganeura: 125, meiolania: 288, dimetrodon: 470, pteranodon: 634, plesiosaurus: 797, parasaurolophus: 931, stegosaurus: 1094, triceratops: 1277, 't-rex': 1459, sauropod: 1680 }
    const tag = (text, x, y, at, color = STAR) => sticker(text, x, y, 60, color, at, { text_color: color === STAR ? INK : '#ffffff', until: [w3, 0] })
    const palette = (at) => ({ kind: 'blocks', x: 100, y: 120, scale: 0.8, at, until: 'beat', program: [B(0.1, 'forever', FLOW, T.bForever), B(0.6, 'if-distance', DIST, T.bIf), B(1.1, 'wait', FLOW, T.bWait), B(1.6, 'repeat', FLOW, T.bRepeat), B(2.1, 'sound', OUTPUT, T.bSound), B(2.6, 'led', OUTPUT, T.bScreen)] })
    return [
      { id: 'hook', lead: 0.4, gap: 0.3, tail: 0.3, lines: [h1, h2],
        shots: [clip('trail', 0, {}, { until: [h2, -0.05] }), ...PARADE.map(([l, id], i) => stillOf(l, id, zin(1.0, 1.05), { dur: Math.max(0.25, (c.durations[h2] - 0.3) / PARADE.length), transition: i === 0 ? zoom : cut })), still('c1-ten-row', zout(1.08, 1.0), { transition: slide })],
        overlays: [bipR('wave', [h1, 0.2], [h2, 0]), shout(T.summit, 960, 230, 150, cue(h1, w('вершина', 'summit')), { rotate: -3, until: [h2, 0] }), bipL('happy', [h2, 0.2])] },
      { id: 'who', lead: 0.2, gap: 0.3, tail: 0.3, lines: [w1, w2, w3],
        shots: [still('c1-ten-row', zin(1.0, 1.05), { until: [w3, -0.05], transition: cut }), robot({ ...VIEW.motor }, { until: cue(w3, w('шестерёнки', 'gears')), transition: iris(960, 540) }), robot({ ...VIEW.gears }, { until: cue(w3, w('глаза', 'sensor')), transition: slide }), robot({ ...VIEW.hub }, { transition: slide })],
        overlays: [tag(T.sail, ROW.dimetrodon, 620, cue(w1, w('парусом', 'sail'))), tag(T.neck, ROW.sauropod, 300, cue(w1, w('шеей', 'neck')), PATH), tag(T.flippers, ROW.plesiosaurus, 620, cue(w1, w('ластами', 'flippers'))),
          tag(T.tail, ROW.stegosaurus, 560, cue(w2, w('Стегозавр', 'Stegosaurus')), PATH), tag(T.wings, ROW.pteranodon, 540, cue(w2, w('птеранодон', 'pteranodon'))), tag(T.trumpet, ROW.parasaurolophus, 500, cue(w2, w('паразауролоф', 'parasaurolophus')), PATH), tag(T.flight, ROW.meganeura, 600, cue(w2, w('меганевра', 'meganeura'))), tag(T.horns, ROW.triceratops, 620, cue(w2, w('трицератопс', 'triceratops')), PATH), tag(T.shield, ROW.meiolania, 660, cue(w2, w('мейолания', 'meiolania'))), tag(T.bite, ROW['t-rex'], 540, cue(w2, w('тираннозавр', 'tyrannosaurus')), PATH), tag(T.riddle, 1730, 700, cue(w2, w('Дино-X', 'Dino-X'))),
          sticker(T.motor, 960, 150, 110, MOTOR, cue(w3, w('мотор', 'motor')), { until: cue(w3, w('шестерёнки', 'gears')) }), sticker(T.gears, 960, 150, 110, PATH, cue(w3, w('шестерёнки', 'gears')), { until: cue(w3, w('глаза', 'sensor')) }), sticker(T.eyes, 960, 150, 110, DIST, cue(w3, w('глаза', 'sensor')), { until: 'beat' })] },
      { id: 'power', lead: 0.2, gap: 0.3, tail: 0.4, lines: [p1, p2],
        shots: [robot({ ...VIEW.full, orbit: [-2.7, -2.2], y: 0 }, { until: [p2, -0.05], transition: iris(960, 540) }), still('c1-ten-row', zin(1.0, 1.06), { until: cue(p2, w('Ты научил', 'You taught')), transition: slide }), robot({ ...VIEW.full, orbit: [-2.2, -2.5], y: 0 }, { transition: zoom })],
        overlays: [shout(T.superpower, 960, 200, 140, [p1, 0.3], { color: STAR, rotate: -2, until: cue(p1, w('Твоя', 'Yours')) }), shout(T.yoursShout, 960, 300, 190, cue(p1, w('Твоя', 'Yours')), { rotate: 5, until: [p2, 0] }),
          { kind: 'counter', from: 1, to: 11, x: 760, y: 330, size: 200, count_dur: 1.4, at: cue(p2, w('одиннадцать', 'eleven')), until: cue(p2, w('Ты научил', 'You taught')) }, sticker(T.robots, 1200, 330, 96, PATH, cue(p2, w('роботов', 'robots')), { until: cue(p2, w('Ты научил', 'You taught')) }),
          pictos(['play', 'stop', 'sound'], cue(p2, w('ходить', 'walk')), { until: cue(p2, w('Ты —', "You're")) }), shout(T.engineer, 960, 250, 110, cue(p2, w('робототехник', 'engineer')), { rotate: -3, until: 'beat' }), bipR('happy', cue(p2, w('робототехник', 'engineer')))],
        sfx: [ding(cue(p2, w('робототехник', 'engineer'), 0))] },
      { id: 'ask', lead: 0.2, gap: 0.3, tail: 0.5, lines: [a1, 1.6, a2],
        shots: [still('c1-ten-row', zin(1.0, 1.06), { transition: zoom })],
        overlays: [bipL('think', [a1, 0], [a2, -0.1]), bipL('happy', [a2, -0.1]), sticker(T.greatChoice, 960, 170, 100, STAR, cue(a2, w('Отличный', 'Great')), { text_color: INK, until: 'beat' })],
        sfx: [...ticks(a1), ding(cue(a2, w('Отличный', 'Great'), 0))] },
      { id: 'rhythm', lead: 0.2, gap: 0.3, tail: 0.3, lines: [r1, r2],
        shots: [stillOf('dimetrodon', 's7-growl-beetle', zin(1.0, 1.06), { until: cue(r1, w('Иду — стою', 'Walk — stop — walk')), transition: slide }), stillOf('sauropod', 's5-walk', zin(1.0, 1.06), { until: cue(r1, w('Хвост', 'Tail')), transition: slide }), stillOf('triceratops', 's3-charge', zin(1.0, 1.06), { until: [r2, -0.05], transition: slide }), robot({ ...VIEW.full, x: 520, y: 40 }, { transition: iris(1480, 540) })],
        overlays: [pictos(['play', 'stop', 'sound'], cue(r1, w('Иду — стоп', 'Walk — stop — growl')), { until: cue(r1, w('Иду — стою', 'Walk — stop — walk')) }), pictos(['play', 'pause', 'play'], cue(r1, w('Иду — стою', 'Walk — stop — walk')), { until: cue(r1, w('Хвост', 'Tail')) }), pictos(['up', 'sound', 'play'], cue(r1, w('Хвост', 'Tail')), { until: [r2, 0] }), palette([r2, 0.2]), sticker(T.programs, 1480, 760, 84, STAR, cue(r2, w('программы', 'programs')), { text_color: INK, rotate: -4, until: 'beat' })] },
      { id: 'yours', lead: 0.25, gap: 0.3, tail: 0.5, lines: [b1, b2],
        shots: [still('c2-your-dino', zout(1.12, 1.0), { transition: iris(960, 540) })],
        overlays: [sticker(T.yourDino, 960, 150, 100, PATH, [b1, 0.6], { until: cue(b1, w('тысячи', 'thousand')) }), sticker(T.thousand, 960, 150, 84, STAR, cue(b1, w('тысячи', 'thousand')), { text_color: INK, until: [b2, 0] }), sticker(T.hornsQ, 300, 220, 84, STAR, cue(b2, w('рогами', 'Horns')), { text_color: INK, rotate: -4, until: 'beat' }), sticker(T.wingsQ, 820, 220, 84, PATH, cue(b2, w('крыльями', 'Wings')), { rotate: 3, until: 'beat' }), sticker(T.sailNeckQ, 1450, 220, 80, STAR, cue(b2, w('парусом', 'sail')), { text_color: INK, rotate: -3, until: 'beat' }), bipR('think', [b1, 0.3], cue(b2, w('Какой', 'What'))), bipR('happy', cue(b2, w('Какой', 'What')))] },
      { id: 'motor', lead: 0.2, gap: 0.3, tail: 0.3, lines: [m1, m2],
        shots: [still('c2-your-dino', zin(1.0, 1.08), { until: cue(m1, w('Напечатай', 'Print')), transition: zoom }), stillOf('dino-x', 'c4-printer-heads', zin(1.0, 1.1), { until: [m2, -0.05], transition: slide }), robot({ ...VIEW.motor }, { until: cue(m2, w('шестерёнки', 'gears')), transition: iris(960, 540) }), robot({ ...VIEW.gears }, { until: cue(m2, w('датчик', 'sensor')), transition: slide }), robot({ ...VIEW.hub }, { transition: slide })],
        overlays: [sticker(T.draw, 960, 150, 110, PATH, [m1, 0.3], { until: cue(m1, w('Придумай', 'Invent')) }), sticker(T.superpowerWord, 960, 150, 110, STAR, cue(m1, w('суперсилу', 'superpower')), { text_color: INK, until: cue(m1, w('Напечатай', 'Print')) }), sticker(T.printHead, 960, 150, 96, PATH, cue(m1, w('Напечатай', 'Print')), { until: [m2, 0] }),
          sticker(T.motor, 960, 150, 110, MOTOR, cue(m2, w('Мотор', 'Motor')), { until: cue(m2, w('шестерёнки', 'gears')) }), sticker(T.gears, 960, 150, 110, PATH, cue(m2, w('шестерёнки', 'gears')), { until: cue(m2, w('датчик', 'sensor')) }), sticker(T.sensor, 960, 150, 110, DIST, cue(m2, w('датчик', 'sensor')), { until: 'beat' }), bipL('wave', [m1, 0.2], [m2, 0])] },
      { id: 'program', lead: 0.2, gap: 0.3, tail: 0.4, lines: [g1, g2],
        shots: [robot({ ...VIEW.full, x: 520, y: 40 }, { transition: iris(1480, 540) })],
        overlays: [palette([g1, 0.3]), sticker(T.yourProgram, 1480, 760, 84, STAR, [g1, 0.4], { text_color: INK, rotate: -4, until: [g2, 0] }), bipL('think', [g1, 1.0], [g2, 0]),
          sticker(T.invented, 1480, 280, 72, PATH, cue(g2, w('Придумал', 'Invent')), { until: 'beat' }), sticker(T.built, 1480, 400, 72, PATH, cue(g2, w('собрал', 'build')), { until: 'beat' }), sticker(T.programmed, 1480, 520, 66, PATH, cue(g2, w('запрограммировал', 'program')), { until: 'beat' }), shout(T.yourSuperpower, 1250, 950, 84, cue(g2, w('суперсила', 'superpower')), { rotate: -3, until: 'beat' }), bipL('happy', cue(g2, w('суперсила', 'superpower')))] },
      goBeat(c, T, { shot: clip('flag', 0, {}, { transition: iris(960, 540) }), button: T.invent }),
    ]
  },
}

export { trex as 't-rex', dinox as 'dino-x' }
