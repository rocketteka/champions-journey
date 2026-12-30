import { test } from 'node:test'
import assert from 'node:assert/strict'
import { classify, directAnswer, localAnswer, nowWhat, suggestAsks, type LessonSnapshot, type Scene } from '../local.ts'

/**
 * Бип в уроке без модели: экран и медиа, «повтори», задание по ступеням,
 * факты урока, программа пилота. Сцены — те, что отдают плееры.
 */

const BASE: Scene = {
  part: 'watch', screen: 'episode', index: 0, total: 6, title: 'Знакомство', text: null,
  said: 'Привет! Я Дима. Я диметродон.', task: null, options: [], answer: null, solved: false,
  canNext: false, canPrev: false,
  video: { playing: false, at: 0, duration: 20, failed: false, real: true },
  status: null, hub: null, program: null,
}

function snap(scene: Partial<Scene> = {}, extra: Partial<LessonSnapshot> = {}): LessonSnapshot {
  return {
    place: 'lesson',
    lesson: { id: 'dimetrodon', title: 'Диметродон', about: 'Собери шагающего диметродона с парусом из набора WeDo 2.0.', hardware: 'wedo' },
    scene: { ...BASE, ...scene },
    story: [],
    secondsHere: 30,
    voiceOn: true,
    watched: false,
    ...extra,
  }
}

const FIND: Partial<Scene> = {
  screen: 'find', index: 1, title: 'Найди Диму', said: 'Найди мой оранжевый парус!', video: null,
  task: 'Найди Диму', options: ['Камень', 'Оранжевый парус', 'Растения'], answer: 'Оранжевый парус', canPrev: true,
}

test('мультик: не начат — зелёный кружок; не загрузился — ещё раз; досмотрен — стрелка', () => {
  assert.equal(nowWhat(snap()).focus, 'play')
  assert.match(nowWhat(snap({ video: { ...BASE.video!, failed: true } })).say, /не загрузился/)
  assert.equal(nowWhat(snap({ canNext: true })).focus, 'next')
  assert.equal(directAnswer(snap(), 'видео не играет')?.focus, 'play')
  assert.equal(classify('мультик завис', snap()), 'media')
})

test('звук: выключен — кнопка в шапке; включён — громкость планшета', () => {
  assert.equal(directAnswer(snap({}, { voiceOn: false }), 'нет звука')?.focus, 'voice')
  assert.match(directAnswer(snap(), 'не слышно')?.say ?? '', /громкость/)
})

test('«повтори» — ровно то, что прозвучало на экране', () => {
  assert.equal(directAnswer(snap(), 'повтори')?.say, 'Привет! Я Дима. Я диметродон.')
  assert.equal(directAnswer(snap(), 'что он сказал?')?.focus, 'repeat')
})

test('«найди Диму» по ступеням: наводка без ответа → где → куда нажать', () => {
  const s = snap(FIND)
  assert.equal(classify('где он прячется?', s), 'answer')
  const hint = localAnswer(s, 'где он прячется?', 'hint').say
  assert.doesNotMatch(hint, /посередине/)
  assert.match(hint, /оранжевый парус/)
  assert.match(localAnswer(s, 'не могу найти', 'explain').say, /посередине/)
  assert.match(localAnswer(s, 'подскажи', 'fix').say, /Нажми на кружок посередине/)
  assert.equal(localAnswer(snap({ ...FIND, solved: true }), 'что дальше', 'hint').focus, 'next')
})

test('вопрос слайда: ступень «показать» ответ не называет, «починить» — называет', () => {
  const s = snap({
    screen: 'quiz', index: 6, total: 11, title: 'Что у диметродона на спине?', video: null,
    said: 'Что у диметродона на спине? Крылья, парус или рога?', task: 'Что у диметродона на спине?',
    options: ['Крылья', 'Парус', 'Рога'], answer: 'Парус', canNext: true, canPrev: true,
  })
  assert.doesNotMatch(localAnswer(s, 'какой ответ', 'hint').say, /«Парус»/)
  assert.match(localAnswer(s, 'какой ответ', 'explain').say, /«Крылья» — точно нет/)
  assert.match(localAnswer(s, 'какой ответ', 'fix').say, /«Парус»/)
})

test('факты урока: не динозавр, парус не выдаём за точное, скелет', () => {
  const s = snap()
  assert.match(directAnswer(s, 'Диметродон — динозавр?')?.say ?? '', /не динозавр/)
  assert.match(directAnswer(s, 'а зачем ему парус')?.say ?? '', /не знает никто|исследуют/)
  assert.match(directAnswer(s, 'откуда знают какой он был')?.say ?? '', /ископаемые/)
  // В другом уроке про диметродона не отвечаем: там свой герой.
  assert.equal(directAnswer(snap({}, { lesson: { id: 'sauropod', title: 'Зауропод', about: '…', hardware: 'wedo' } }), 'зачем парус'), null)
  // Вопрос шире фактов — модели.
  assert.equal(directAnswer(s, 'почему динозавры вымерли'), null)
})

test('пропустить: история закрыта — досмотри; уже смотрел — стрелка', () => {
  assert.match(directAnswer(snap(), 'хочу пропустить')?.say ?? '', /Досмотри/)
  assert.equal(directAnswer(snap({ canNext: true }, { watched: true }), 'уже смотрел')?.focus, 'next')
})

test('программа пилота: хаб, «Держи», следующий кубик', () => {
  const play: Partial<Scene> = { part: 'play', screen: 'connect', index: 0, total: 4, title: 'Оживим Диму!', video: null, hub: { connected: false, motorReady: false, simulation: false }, program: { placed: 0, seconds: 1 } }
  assert.equal(localAnswer(snap(play), 'как подключить хаб', 'hint').focus, 'connect')
  assert.match(localAnswer(snap({ ...play, hub: { connected: true, motorReady: false, simulation: false } }), 'робот не идёт', 'hint').say, /штекер/)
  assert.match(nowWhat(snap({ ...play, screen: 'program', program: { placed: 1, seconds: 1 } })).say, /«Ждём»/)
  assert.ok(suggestAsks(snap(play)).includes('Как подключить хаб?'))
})

test('набор букв и расстройство', () => {
  assert.match(directAnswer(snap(), 'asdfghjkl')?.say ?? '', /не понял/)
  assert.match(localAnswer(snap(FIND), 'мне скучно', 'hint').say, /^Не получается сразу/)
})

test('готовые вопросы под экран: задание, звук, факт', () => {
  const asks = suggestAsks(snap(FIND))
  assert.equal(asks[0], 'Где он прячется?')
  assert.ok(suggestAsks(snap()).includes('Нет звука'))
})

test('точки в программе пилота: пока ждём, робот идёт', () => {
  const s = snap({ part: 'play', screen: 'program', video: null, program: { placed: 3, seconds: 1 }, hub: { connected: false, motorReady: false, simulation: true } })
  assert.match(directAnswer(s, 'а если поставить 3 точки что будет')?.say ?? '', /мотор крутится/)
})
