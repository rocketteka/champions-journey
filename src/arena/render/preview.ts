/**
 * Вертушка для примерочной.
 *
 * Робот на пьедестале медленно крутится, чтобы ребёнок увидел его со всех
 * сторон, пока выбирает цвет. Камера здесь перспективная и ближе, чем на
 * арене: в примерочной интересны детали — глаз, наклейка, колёса, — а не
 * место на карте. Фон прозрачный, вертушка лежит прямо на листе выбора.
 *
 * Смена внешности перекрашивает того же робота, а не собирает нового: так
 * он не мигает и не сбрасывает угол поворота при каждом нажатии на фишку.
 */

import {
  AmbientLight,
  CircleGeometry,
  DirectionalLight,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
  WebGLRenderer,
} from 'three'
import type { Skin } from '../../../shared/arena/core/types'
import { buildRobot, repaintRobot } from './robot'

export function robotPreview(host: HTMLElement, skin: Skin): { setSkin(skin: Skin): void; destroy(): void } {
  const scene = new Scene()
  const camera = new PerspectiveCamera(32, 1, 0.1, 20)
  camera.position.set(1.7, 1.35, 2.1)
  camera.lookAt(0, 0.36, 0)

  scene.add(new AmbientLight(0xffffff, 0.8))
  scene.add(new HemisphereLight(0xdfefff, 0xc9b58f, 0.8))
  const sun = new DirectionalLight(0xffffff, 2.2)
  sun.position.set(-2, 5, 3)
  scene.add(sun)

  // Диск-подставка вместо теней: тень стоит целой карты теней, а тут она
  // нужна только чтобы робот не висел в воздухе.
  const disc = new Mesh(
    new CircleGeometry(0.62, 32),
    new MeshStandardMaterial({ color: '#dcd3bf', roughness: 1 }),
  )
  disc.rotation.x = -Math.PI / 2
  disc.position.y = -0.005
  scene.add(disc)

  const robot = buildRobot(skin)
  // Стартовый поворот — мордой к камере: первое, что видит ребёнок, — глаз.
  robot.rotation.y = Math.PI + 0.5
  scene.add(robot)

  const renderer = new WebGLRenderer({ antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2))
  renderer.domElement.style.display = 'block'
  renderer.domElement.style.width = '100%'
  renderer.domElement.style.height = '100%'
  host.append(renderer.domElement)

  const resizer = new ResizeObserver(() => {
    const w = host.clientWidth || 1
    const h = host.clientHeight || 1
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
  })
  resizer.observe(host)

  let raf = 0
  let last = performance.now()
  function loop(now: number): void {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.05, (now - last) / 1000)
    last = now
    robot.rotation.y += dt * 0.9
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  return {
    setSkin(next) {
      repaintRobot(robot, next)
    },
    destroy() {
      cancelAnimationFrame(raf)
      resizer.disconnect()
      const materials = new Set<{ dispose(): void }>()
      scene.traverse((obj) => {
        if (!(obj instanceof Mesh)) return
        obj.geometry.dispose()
        for (const m of Array.isArray(obj.material) ? obj.material : [obj.material]) materials.add(m)
      })
      for (const m of materials) m.dispose()
      renderer.dispose()
      renderer.domElement.remove()
    },
  }
}
