import { requireAccess } from './backend/guard'
import { AmbientLight, Box3, DirectionalLight, Mesh, Scene, PerspectiveCamera, Vector3, WebGLRenderer, type Material } from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { loadModel, showStep } from './player/model'
import { applyPartStates } from './player/model-state'
import type { Lesson } from './lesson/types'
import course from '../shared/dinosaur-world.json'

// Без входа и оплаты дальше не идём: см. backend/guard.ts.
await requireAccess()

// The card uses the same packed build and final part poses as the lesson.
// Assets are bundled: looking around the island needs no network request.
const params = new URLSearchParams(location.search)
const id = params.get('model')
document.body.classList.toggle('locked', params.get('locked') === '1')
const notify = (state: string) => {
  const bridge = (window as unknown as { webkit?: { messageHandlers?: { journeyPreview?: { postMessage(value: string): void } } } }).webkit
  bridge?.messageHandlers?.journeyPreview?.postMessage(state)
  // В браузере карточка острова держит превью в айфрейме и ждёт того же слова.
  if (window.parent !== window) {
    const target = location.protocol === 'robolab:' && location.origin === 'null' ? '*' : location.origin
    window.parent.postMessage({ journeyPreview: state, model: id }, target)
  }
  document.body.dataset.state = state
}

async function main(): Promise<void> {
  if (!id || !course.lessons.some(lesson => lesson.model === id)) throw new Error('Unknown preview model')
  const renderer = new WebGLRenderer({ alpha: true, antialias: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.setClearColor(0x000000, 0)
  document.body.append(renderer.domElement)
  renderer.domElement.setAttribute('aria-label', 'Модель робота. Проведи пальцем, чтобы повернуть.')
  const scene = new Scene()
  const camera = new PerspectiveCamera(35, 1, 1, 20000)
  const controls = new OrbitControls(camera, renderer.domElement)
  controls.enablePan = false
  controls.enableZoom = false
  controls.enableDamping = false
  controls.rotateSpeed = 0.65
  controls.minPolarAngle = Math.PI * 0.15
  controls.maxPolarAngle = Math.PI * 0.8
  scene.add(new AmbientLight(0xffffff, 2.1))
  const key = new DirectionalLight(0xfff4de, 2.8)
  key.position.set(-300, 600, 500)
  scene.add(key)
  const rim = new DirectionalLight(0xd1ebff, 1.5)
  rim.position.set(300, 200, -400)
  scene.add(rim)
  let disposed = false
  let cleanupModel = () => {}
  const draw = () => { if (!disposed && !document.hidden) renderer.render(scene, camera) }
  const resize = () => {
    renderer.setSize(innerWidth, innerHeight)
    camera.aspect = innerWidth / Math.max(1, innerHeight)
    camera.updateProjectionMatrix()
  }
  resize()
  controls.addEventListener('change', draw)
  window.addEventListener('pagehide', () => {
    disposed = true
    observer.disconnect()
    controls.dispose()
    cleanupModel()
    renderer.dispose()
  }, { once: true })
  const observer = new ResizeObserver(() => { resize(); frame(); draw() })
  let frame = () => {}
  observer.observe(document.body)
  document.addEventListener('visibilitychange', draw)
  const [model, lesson] = await Promise.all([
    loadModel(id, { bundled: true }),
    fetch(`/lessons/${id}/lesson.json`).then(async response => {
      if (!response.ok) throw new Error('Missing build metadata')
      return await response.json() as Lesson
    }),
  ])
  cleanupModel = () => {
    const materials = new Set<Material>()
    model.group.traverse(object => {
      if (!(object instanceof Mesh) && !('geometry' in object)) return
      const mesh = object as Mesh
      mesh.geometry?.dispose()
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) if (material) materials.add(material)
    })
    materials.forEach(material => material.dispose())
  }
  if (disposed) { cleanupModel(); return }
  showStep(model, model.steps - 1)
  const finalStep = lesson.tabs.find(tab => tab.kind === 'build')?.steps.at(-1)
  applyPartStates(model.group, finalStep?.partStates)
  scene.add(model.group)
  frame = () => {
    // Fit projected corners, so long, low builds fill the card as well as tall ones.
    const box = new Box3().setFromObject(model.group)
    const center = box.getCenter(new Vector3())
    const direction = new Vector3(0.55, 0.65, 1).normalize()
    camera.position.copy(center).add(direction)
    camera.lookAt(center)
    const right = new Vector3(1, 0, 0).applyQuaternion(camera.quaternion)
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion)
    const tanY = Math.tan(camera.fov * Math.PI / 360)
    const tanX = tanY * camera.aspect
    let distance = 0
    for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) {
      const corner = new Vector3(x, y, z).sub(center)
      distance = Math.max(distance, corner.dot(direction) + Math.max(Math.abs(corner.dot(right)) / tanX, Math.abs(corner.dot(up)) / tanY))
    }
    controls.target.copy(center)
    camera.position.copy(center).addScaledVector(direction, distance * 1.12)
    camera.near = Math.max(0.1, distance / 100)
    camera.far = distance * 10
    camera.updateProjectionMatrix()
    controls.update()
  }
  frame()
  draw()
  notify('ready')
  renderer.domElement.addEventListener('webglcontextlost', event => { event.preventDefault(); notify('error') })
}

main().catch(error => { console.warn('Robot preview:', error); notify('error') })
