import { Matrix4, type Object3D } from 'three'
import type { BuildPartState } from './build-timeline'

/** Called after ordinary step visibility, so removed supports remain hidden. */
export function applyPartStates(root: Object3D, states?: readonly BuildPartState[]): void {
  if (!states?.length) return
  const groups = new Map<string, Object3D>()
  root.traverse(node => { if (node.name.startsWith('build-part-')) groups.set(node.name, node) })
  for (const state of states) {
    const node = groups.get(state.id)
    if (!node) throw new Error(`Не найдена деталь ${state.id}`)
    const p = state.position, r = state.rotation
    new Matrix4().set(r[0]!, r[1]!, r[2]!, p[0]!, r[3]!, r[4]!, r[5]!, p[1]!,
      r[6]!, r[7]!, r[8]!, p[2]!, 0, 0, 0, 1).decompose(node.position, node.quaternion, node.scale)
    node.visible = node.visible && state.visible
    node.updateMatrix()
  }
}
