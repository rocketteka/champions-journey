import type { GuideBlock } from '../lesson/programs'

/**
 * Карточки знакомства с кубиками — данные без DOM, чтобы их мог прочитать и
 * экран (`intro.ts`), и скрипт озвучки (`scripts/gen-voice.mjs`): реплики
 * Бипа записаны в файлы, и файл должен слово в слово совпадать с тем, что
 * прочитает синтезатор, если файла не окажется.
 *
 * Поменял `say` — перезапусти `node scripts/gen-voice.mjs`, иначе Бип будет
 * говорить одно, а в коде будет написано другое.
 */

export type Scene = 'stack' | 'start' | 'walk' | 'speed' | 'timer' | 'loop' | 'sensor' | 'sound' | 'go'

export interface IntroCard {
  readonly title: string
  readonly say: string
  readonly scene: Scene
  readonly block?: GuideBlock
  /** Записанная реплика: public/voice/intro/<n>.m4a. */
  readonly audio: string
}

export const START: GuideBlock = { type: 'robolab_start' }
export const FORWARD: GuideBlock = { type: 'robolab_motor_direction', fields: { DIRECTION: 'FORWARD' } }
export const SPEED: GuideBlock = { type: 'robolab_motor_speed', fields: { SPEED: 60 } }
export const FOR: GuideBlock = { type: 'robolab_motor_for', fields: { DIRECTION: 'FORWARD', SECONDS: 3 } }
export const FOREVER: GuideBlock = { type: 'robolab_forever' }
export const NEAR: GuideBlock = { type: 'robolab_if_distance', fields: { DISTANCE: 'NEAR' } }
export const SOUND: GuideBlock = { type: 'robolab_sound', fields: { NOTE: '262', SECONDS: 0.5 } }
export const SCREEN: GuideBlock = { type: 'robolab_screen', fields: { WHAT: 'HAPPY' } }

const card = (n: number, c: Omit<IntroCard, 'audio'>): IntroCard => ({ ...c, audio: `/voice/intro/${n}.m4a` })

export const CARDS: readonly IntroCard[] = [
  card(0, { title: 'Кубики', scene: 'stack', say: 'Робот сам ничего не умеет. Мы говорим ему, что делать, кубиками. Кубик — это картинка. Сложил кубики столбиком — получилась программа.' }),
  card(1, { title: 'Запустить', scene: 'start', block: START, say: 'С этого кубика всё начинается. Он уже стоит на столе, и он всегда один.' }),
  card(2, { title: 'Мотор', scene: 'walk', block: FORWARD, say: 'Оранжевые кубики — про мотор. Этот включает мотор, и робот идёт.' }),
  card(3, { title: 'Скорость', scene: 'speed', block: SPEED, say: 'А этот говорит, сколько силы дать. Число больше — робот быстрее.' }),
  card(4, { title: 'Секунды', scene: 'timer', block: FOR, say: 'Этот покрутит мотор столько секунд, сколько написано, и сам остановится.' }),
  card(5, { title: 'Всегда', scene: 'loop', block: FOREVER, say: 'Синий кубик с петлёй. Всё, что положишь внутрь, робот повторяет снова и снова.' }),
  card(6, { title: 'Глаза', scene: 'sensor', block: NEAR, say: 'Голубые кубики — про глаза робота. Этот смотрит вперёд: если что-то близко, робот делает то, что внутри.' }),
  card(7, { title: 'Голос', scene: 'sound', block: SOUND, say: 'Фиолетовые — голос и экран. Этот пищит, а его сосед показывает рожицу на экране.' }),
  card(8, { title: 'Поехали', scene: 'go', say: 'Складывай кубики столбиком под «запустить», потом жми большую зелёную кнопку — и робот оживёт. Я подскажу, какой кубик следующий.' }),
]
