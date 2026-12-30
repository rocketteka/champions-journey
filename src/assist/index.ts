/**
 * Бип-помощник. Точка входа для страниц.
 *
 *   const handle = mountAssist(module, { host })
 *
 * Модуль — реализация `AssistModule` (`src/assist/modules/*`), у каждого
 * модуля свой файл и свой словарь действий в `shared/assist/`. Устройство —
 * в docs/ASSIST-MODULE.md.
 */
export { mountAssist, type AssistHandle, type MountOptions } from './widget'
export type { AssistModule, Applied, Mode, Snapshot, ToolCall, ToolSpec } from './types'
