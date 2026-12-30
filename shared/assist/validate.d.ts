/** Типы к `validate.js` — сам файл обычный JS, общий с облачными функциями. */

export interface ToolSpec {
  readonly name: string
  readonly description: string
  readonly input_schema: Record<string, unknown>
  /** Упрощённая схема для модели; проверка — всегда по `input_schema`. */
  readonly model_schema?: Record<string, unknown>
}

export interface ToolCall {
  readonly tool: string
  readonly args: Record<string, unknown>
}

export interface Reply {
  readonly say: string
  readonly focus?: string | null
  readonly calls?: readonly ToolCall[]
}

export function check(schema: unknown, value: unknown, path?: string): string[]
export function checkCall(tools: readonly ToolSpec[], call: unknown): string[]
export function checkReply(
  tools: readonly ToolSpec[],
  reply: unknown,
  options?: { allowCalls?: boolean; maxCalls?: number },
): string[]
export function replySchema(
  tools: readonly ToolSpec[],
  options?: { allowCalls?: boolean; maxCalls?: number },
): Record<string, unknown>
export function unflattenCalls(tools: readonly ToolSpec[], calls: unknown): unknown
