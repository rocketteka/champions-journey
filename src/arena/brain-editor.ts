import type { Arg, BlockId, Brain, Cond, CondId } from '../../shared/arena/index'

/**
 * Контракт редактора мозга. Единственная реализация — блоки Blockly
 * (`blockly-brain.ts`); плиточного редактора больше нет: две морды одного
 * мозга были второй вещью, которую ребёнку надо было понять, а понять
 * надо одну — правило «когда → делай».
 *
 * Контракт остаётся отдельным файлом, потому что страница арены, автошкола и
 * кабинет организатора говорят с редактором только через него, а Blockly
 * приезжает отдельным куском по требованию.
 */
export interface BrainEditor {
  getBrain(): Brain
  /** Чего не хватает на холсте: пустая шапка, действия без шапки. Пусто — всё собрано. */
  problems(): string[]
  setBrain(b: Brain): void
  /** Подсветить правило, которое сейчас рулит роботом. `null` — снять. */
  highlight(rule: number | null): void
  /** Посерить правила, которые ни разу не сработали. `null` — вернуть всем цвет. */
  markUsed(used: number[] | null): void
  setBlocks(blocks: readonly BlockId[], maxRules: number): void
  /**
   * Шапки холста сверху вниз, включая пустые. `getBrain()` пустую шапку не
   * отдаёт, а автошколе важно заметить её: «шапку положил — теперь действие».
   */
  hats(): readonly HatInfo[]
  /**
   * Где на экране лежит блок или холст — чтобы показать на него кольцом.
   * Блок в палитре по дороге прокручивается в видимое. `null` — не найти.
   */
  locate(spot: EditorSpot): Element | null
  destroy(): void
}

export interface HatInfo {
  /** Условие шапки; `null` — шапка «когда» без датчика в гнезде. */
  readonly when: Cond | null
  /** Сколько блоков стоит под шапкой. Ноль — шапка пустая. */
  readonly steps: number
}

/**
 * Что показать кольцом в редакторе: блок в палитре (`starter` — готовый
 * скрипт первым в ряду, `when` — шапка «когда» с датчиком в гнезде; id
 * датчика — сам датчик среди проверок), первая шапка с таким условием на
 * холсте (а со `arg` — с такой стороной: на линии шапок «когда линия»
 * три, и кольцо должно попасть в нужную), правило по номеру (как считает
 * мозг: только шапки с шагами, с нуля), сам холст.
 */
export type EditorSpot =
  | { readonly kind: 'palette'; readonly block: BlockId | 'starter' | 'when' }
  | { readonly kind: 'hat'; readonly when: CondId; readonly arg?: Arg }
  | { readonly kind: 'rule'; readonly index: number }
  | { readonly kind: 'canvas' }

export interface BrainEditorOptions {
  readonly blocks: readonly BlockId[]
  readonly maxRules: number
  onChange(brain: Brain): void
}
