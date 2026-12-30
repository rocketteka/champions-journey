import { DINOSAUR_WORLD } from '../curriculum/semester-1'
import type { CurriculumLesson } from '../curriculum/types'

/**
 * Двенадцать точек острова — как `JourneyStop` на iPad.
 *
 * В курсе одиннадцать настоящих уроков; двенадцатая точка — «придумай своего
 * динозавра», пока только как цель на горизонте. Порядок на острове — порядок
 * уроков, а вид динозавра привязан к уроку, а не к месту: T. rex — босс, где бы
 * он ни стоял.
 */

export interface JourneyStop {
  readonly id: number
  readonly title: string
  readonly lesson?: CurriculumLesson
  /** Месяц экспедиции: четыре урока — месяц. */
  readonly month: 1 | 2 | 3
  readonly isBoss: boolean
  readonly isCreative: boolean
  readonly creatureKind: number
  /** Что ребёнок откроет: одна-две фразы для карточки, их же читает Бип. */
  readonly discovery: string
}

export const CHAPTERS = ['Тропическая долина', 'Древние джунгли', 'Территория T. rex'] as const

const DISCOVERY: Record<string, string> = {
  dimetrodon: 'Парус на спине и настоящая походка. Собери своего первого древнего робота!',
  sauropod: 'Длинная шея, сильные ноги. Научи этого великана делать первые шаги.',
  plesiosaurus: 'Четыре ласта и длинная шея. Собери морского исследователя и оживи его движения!',
  stegosaurus: 'Пластины на спине и необычный хвост. Узнай, как оживает бронированный гигант.',
  pteranodon: 'Расправь большие крылья и собери собственного покорителя древнего неба.',
  parasaurolophus: 'Узнай героя по длинному гребню. Собери его и придумай программу движения.',
  meganeura: 'Четыре крыла древней стрекозы. Исследуй, как детали передают движение.',
  triceratops: 'Три рога, крепкий щит и твоя программа. Собери защитника древнего мира.',
  meiolania: 'Панцирь и рогатая голова. Преврати детали в необычную древнюю черепаху.',
  't-rex': 'Главный босс экспедиции! Собери могучего T. rex и оживи его. Здесь пригодится всё, чему ты научился.',
  'dino-x': 'Необычный динозавр для твоего следующего открытия. Собери, исследуй, оживи!',
}
const CREATIVE = 'Каким будет твой динозавр? Придумай ему имя, собери из деталей и создай свою программу движения.'

const KIND: Record<string, number> = { 't-rex': 10, 'dino-x': 11 }

export function journeyStops(): JourneyStop[] {
  return Array.from({ length: 12 }, (_, i) => {
    const id = i + 1
    const lesson = DINOSAUR_WORLD.lessons.find((l) => l.n === id)
    const isBoss = lesson?.id === 't-rex'
    const stop: JourneyStop = {
      id,
      title: lesson?.title ?? 'Создай своего дино',
      month: (Math.floor(i / 4) + 1) as 1 | 2 | 3,
      isBoss,
      isCreative: id === 12,
      creatureKind: lesson ? KIND[lesson.id] ?? id : id,
      discovery: lesson ? DISCOVERY[lesson.id] ?? lesson.about : CREATIVE,
    }
    return lesson ? { ...stop, lesson } : stop
  })
}

export const BOSS_ID = 't-rex'
