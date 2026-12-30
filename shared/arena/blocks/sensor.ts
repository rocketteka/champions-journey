import type { Arg, BlockExample, CondBlock, DisciplineId, Seen, Side, Thing } from '../core/types.ts'
import { SIDES } from '../core/types.ts'

/**
 * Датчик «[где] [что]»: один блок на каждую вещь, которую робот умеет
 * видеть, и сторона — вариантом. Так «впереди стена», «слева стена» и
 * «подо мной звезда» — не три блока с разными именами, а один датчик с
 * двумя списками: ребёнок выучил его один раз и дальше только выбирает.
 *
 * Это и есть вся «система» датчиков: `Seen` в ядре, по строке на вещь
 * здесь, и ни одного слова про «слева» в самих блоках — сторону читает
 * `sideOf`, одна на всех.
 */

/** Сторона из варианта; без варианта датчик смотрит вперёд. */
export function sideOf(arg?: Arg): Side {
  return arg === 'left' || arg === 'right' || arg === 'under' ? arg : 'ahead'
}

interface SensorSpec {
  readonly id: Thing
  readonly text: string
  /** С каких сторон вещь имеет смысл; по умолчанию — со всех четырёх. */
  readonly sides?: readonly Side[]
  /** Что значит «вижу»: по умолчанию — одноимённое поле `Seen`. */
  readonly read?: (seen: Seen) => boolean
  readonly worksIn: readonly DisciplineId[]
  readonly teachesAt: string
  readonly real: CondBlock['real']
  readonly example: BlockExample
}

export function sensor(spec: SensorSpec): CondBlock {
  const read = spec.read ?? ((seen: Seen): boolean => seen[spec.id as keyof Seen])
  return {
    id: spec.id,
    kind: 'cond',
    ui: { icon: spec.id, text: spec.text, speech: spec.text, color: 'sense' },
    args: spec.sides ?? SIDES,
    worksIn: spec.worksIn,
    teachesAt: spec.teachesAt,
    sim: (ctx, arg) => read(ctx.sense[sideOf(arg)]),
    real: spec.real,
    example: spec.example,
  }
}

/** Игры, где есть стены и шипы, — все с клетками. */
export const CELL_GAMES: readonly DisciplineId[] = ['race', 'maze', 'line', 'mission', 'sumo']
