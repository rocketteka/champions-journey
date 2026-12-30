/** Image pages and geometry steps are different: check/cable pages add no bricks. */
export interface BuildFrame {
  readonly n: number
  readonly modelStep: number
  readonly addsParts: boolean
  readonly hint?: string
  readonly partStates?: readonly BuildPartState[]
}

/** A named physical part may be used as a support, removed, then reused. */
export interface BuildPartState {
  readonly id: string
  readonly visible: boolean
  readonly position: readonly number[]
  readonly rotation: readonly number[]
}

export function buildTimeline(modelSteps: number, source?: readonly BuildFrame[]): readonly BuildFrame[] {
  if (!source) return Array.from({ length: modelSteps }, (_, i) => ({ n: i + 1, modelStep: i, addsParts: true }))
  if (!source.length) throw new Error('Пустая последовательность сборки')
  let previous = -1
  for (const frame of source) {
    if (!Number.isInteger(frame.modelStep) || frame.modelStep < previous || frame.modelStep >= modelSteps || frame.modelStep < 0) {
      throw new Error(`Шаг ${frame.n}: модель и инструкция не совпадают`)
    }
    previous = frame.modelStep
    const ids = new Set<string>()
    for (const state of frame.partStates ?? []) {
      if (!/^build-part-\d+\.ldr$/.test(state.id) || ids.has(state.id)
        || typeof state.visible !== 'boolean' || state.position.length !== 3
        || state.rotation.length !== 9 || ![...state.position, ...state.rotation].every(Number.isFinite)) {
        throw new Error(`Шаг ${frame.n}: неверное положение детали`)
      }
      ids.add(state.id)
    }
  }
  return source
}
