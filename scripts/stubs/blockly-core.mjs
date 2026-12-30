/**
 * Заглушка `blockly/core` для генератора каталога.
 *
 * Настоящий Blockly в Node поднимается, но ради каталога он не нужен: нам
 * важен только массив, который `blocks.ts` передаёт в
 * `defineBlocksWithJsonArray`. Заглушка его запоминает и больше ничего не
 * делает. `utils.toolbox` — потому что `blocks.ts` берёт оттуда только тип,
 * а типы при загрузке через Vite стираются.
 */
export const defined = []

export function defineBlocksWithJsonArray(list) {
  defined.push(...list)
}

export const utils = { toolbox: {} }
